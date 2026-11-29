//! `itsaresume serve`: the router behind a small HTTP endpoint.
//!
//! `POST /v1/complete` `{"prompt": "…", "system": "…"}` → 200 with the text,
//! 502 when a backend stopped the request, 503 when every backend failed with
//! a fallback kind; `GET /healthz` → 200 (docs/ARCHITECTURE.md, HTTP endpoint).
//! Every answer carries `"contract"`: [`CONTRACT`].

use crate::backend::{Audience, Kind, Request as Inference};
use crate::router::{Attempt, RouteError, Router};
use serde_json::{Value, json};
use std::io::Read;
use std::net::SocketAddr;
use std::sync::Arc;
use std::sync::atomic::{AtomicUsize, Ordering};
use tiny_http::{Header, Method, Response};

/// Where `serve` listens unless told otherwise: loopback only, because the
/// endpoint has no authentication and spends Nicolas's plan.
pub const DEFAULT_LISTEN: &str = "127.0.0.1:8787";

/// The version of the contract with the generator, in every answer as
/// `"contract"` (docs/ARCHITECTURE.md, Contract with the generator). The
/// major changes when a field is removed, renamed or changes meaning; the
/// minor when an optional field is added.
pub const CONTRACT: &str = "1.1";

/// The largest request body accepted, in bytes.
///
/// 2026-11-24: 8 MiB, so a phone screenshot sent as an image (a few MB of
/// PNG, once in base64) fits.
pub const MAX_BODY_BYTES: usize = 8 * 1024 * 1024;

/// Above this declared body size, the body is not even read (see
/// `refuse_unread`); between `MAX_BODY_BYTES` and this, tiny_http drains it.
pub const MAX_DRAIN_BYTES: usize = 64 * 1024 * 1024;

/// A bound, not yet running, HTTP endpoint.
pub struct Server {
    http: tiny_http::Server,
    router: Arc<Router>,
    address: SocketAddr,
    running: Arc<AtomicUsize>,
}

impl Server {
    /// Bind `address` (e.g. `127.0.0.1:8787`, or port 0 for any free port).
    pub fn bind(router: Router, address: &str) -> Result<Self, String> {
        let http = tiny_http::Server::http(address)
            .map_err(|error| format!("cannot listen on {address}: {error}"))?;
        let bound = http
            .server_addr()
            .to_ip()
            .ok_or_else(|| format!("{address} is not an IP address"))?;
        Ok(Self {
            http,
            router: Arc::new(router),
            address: bound,
            running: Arc::new(AtomicUsize::new(0)),
        })
    }

    /// 8.49: check every silent backend now, then every `period`, on a
    /// thread of its own (`Router::check`), so `/status` holds a recent state.
    pub fn with_checks(self, period: std::time::Duration) -> Self {
        let router = Arc::clone(&self.router);
        std::thread::spawn(move || {
            loop {
                let _ = router.check(period);
                std::thread::sleep(period);
            }
        });
        self
    }

    /// The address actually bound.
    pub fn local_addr(&self) -> SocketAddr {
        self.address
    }

    /// Serve requests until the process ends, one thread per request: a
    /// Claude answer can take minutes and must not hold up health checks.
    /// tiny_http stops accepting after its first `accept()` error, so that
    /// error ends the loop and is returned for `serve` to report.
    pub fn run(self) -> Result<(), String> {
        let error = drive(
            || self.http.recv(),
            |request| {
                let router = Arc::clone(&self.router);
                let running = Arc::clone(&self.running);
                std::thread::spawn(move || respond(&router, &running, request));
            },
        );
        Err(format!("stopped serving: {error}"))
    }
}

fn respond(router: &Router, running: &AtomicUsize, mut request: tiny_http::Request) {
    // Up to MAX_DRAIN_BYTES, tiny_http's own drain on drop is affordable and
    // lets a client still sending its body read the 413.
    if request
        .body_length()
        .is_some_and(|length| length > MAX_DRAIN_BYTES)
    {
        return refuse_unread(request);
    }
    let (status, body) = route(router, running, &mut request);
    let response = answer(status, body);
    // The client may have gone away; there is nobody left to tell.
    let _ = request.respond(response);
}

/// Every answer, stamped with the contract it speaks (8.37).
fn answer(status: u16, mut body: Value) -> Response<std::io::Cursor<Vec<u8>>> {
    body["contract"] = json!(CONTRACT);
    let header = Header::from_bytes(&b"Content-Type"[..], &b"application/json"[..])
        .expect("a constant, valid header");
    Response::from_string(body.to_string())
        .with_status_code(status)
        .with_header(header)
}

/// Answer 413 without ever dropping the unread body: tiny_http drains it on
/// drop into one buffer the size the client declared, and a huge declared
/// length aborts the process. `upgrade` hands the connection over; it is
/// leaked on purpose (one socket per such request, on a loopback endpoint).
fn refuse_unread(request: tiny_http::Request) {
    let (status, body) = too_large();
    let response = answer(status, body);
    std::mem::forget(request.upgrade("close", response));
}

/// Only loopback names: a page that rebinds its own name to 127.0.0.1 still
/// sends that name.
fn loopback_host(request: &tiny_http::Request) -> bool {
    let Some(host) = header(request, "Host") else {
        return false;
    };
    let (name, port) = match host.strip_prefix("[::1]") {
        Some(port) => ("[::1]", port),
        None => host.find(':').map_or((host, ""), |at| host.split_at(at)),
    };
    let port_ok = port.is_empty()
        || port
            .strip_prefix(':')
            .is_some_and(|number| number.parse::<u16>().is_ok());
    port_ok && (name == "[::1]" || name == "127.0.0.1" || name.eq_ignore_ascii_case("localhost"))
}

fn header<'a>(request: &'a tiny_http::Request, name: &'static str) -> Option<&'a str> {
    request
        .headers()
        .iter()
        .find(|h| h.field.equiv(name))
        .map(|h| h.value.as_str().trim())
}

fn route(router: &Router, running: &AtomicUsize, request: &mut tiny_http::Request) -> (u16, Value) {
    if !loopback_host(request) {
        return error(403, "forbidden", "only loopback host names are served");
    }
    let path = request
        .url()
        .split('?')
        .next()
        .unwrap_or_default()
        .to_owned();
    match (request.method(), path.as_str()) {
        (Method::Get, "/healthz") => (200, json!({"status": "ok"})),
        (Method::Get, "/status") => (200, status(router)),
        (Method::Post, "/v1/complete") => guarded(router, running, request),
        (_, "/healthz" | "/status" | "/v1/complete") => {
            error(405, "method_not_allowed", "wrong method")
        }
        _ => error(404, "not_found", "no such path"),
    }
}

/// Each backend's state, without spending a request (8.43).
fn status(router: &Router) -> Value {
    let backends: Vec<Value> = router
        .status()
        .into_iter()
        .map(|backend| {
            let mut entry =
                json!({"name": backend.name, "kind": backend.kind, "billing": backend.billing, "state": backend.state});
            if let Some(reason) = backend.reason {
                entry["reason"] = json!(reason);
            }
            if let Some(loaded) = backend.loaded {
                entry["loaded"] = json!(loaded);
            }
            if let Some(since) = backend.since {
                entry["since"] = json!(since);
            }
            if let Some(usage) = backend.usage {
                entry["usage"] = json!(usage);
            }
            entry
        })
        .collect();
    // 2026-11-24: customers' spend today against the day's ceilings.
    let budget = router.customer_budget();
    json!({
        "backends": backends,
        "customer_budget": {
            "day": budget.day,
            "tokens": budget.tokens,
            "requests": budget.requests,
            "tokens_limit": budget.tokens_limit,
            "requests_limit": budget.requests_limit,
        },
    })
}

/// No browser, JSON only, and at most `MAX_CONCURRENT_COMPLETIONS` at once.
fn guarded(
    router: &Router,
    running: &AtomicUsize,
    request: &mut tiny_http::Request,
) -> (u16, Value) {
    if header(request, "Origin").is_some() {
        return error(403, "forbidden", "browser requests are not served");
    }
    let json = header(request, "Content-Type").is_some_and(|value| {
        value
            .split(';')
            .next()
            .is_some_and(|kind| kind.trim().eq_ignore_ascii_case("application/json"))
    });
    if !json {
        return error(
            415,
            "unsupported_media_type",
            "Content-Type must be application/json",
        );
    }
    // The body first: a client that never sends it must not hold a slot.
    let raw = match read_body(request) {
        Ok(raw) => raw,
        Err(refusal) => return refusal,
    };
    let Some(_slot) = Slot::take(running) else {
        return error(503, "busy", "too many completions at once; retry later");
    };
    complete(router, &raw)
}

/// The whole body, at most `MAX_BODY_BYTES`, or the refusal to send.
fn read_body(request: &mut tiny_http::Request) -> Result<Vec<u8>, (u16, Value)> {
    if request
        .body_length()
        .is_some_and(|length| length > MAX_BODY_BYTES)
    {
        return Err(too_large());
    }
    let mut raw = Vec::new();
    let limit = u64::try_from(MAX_BODY_BYTES).unwrap_or(u64::MAX) + 1;
    if request
        .as_reader()
        .take(limit)
        .read_to_end(&mut raw)
        .is_err()
    {
        return Err(error(400, "bad_request", "the body could not be read"));
    }
    if raw.len() > MAX_BODY_BYTES {
        return Err(too_large());
    }
    Ok(raw)
}

/// One of the `MAX_CONCURRENT_COMPLETIONS` slots, given back on drop.
struct Slot<'a>(&'a AtomicUsize);

impl<'a> Slot<'a> {
    fn take(running: &'a AtomicUsize) -> Option<Self> {
        // A compare-exchange loop, not `fetch_update`: deprecated in a newer
        // stable (renamed `try_update`, absent from older ones), and CI
        // builds with -D warnings (2026-10-01).
        let mut current = running.load(Ordering::SeqCst);
        loop {
            if current >= MAX_CONCURRENT_COMPLETIONS {
                return None;
            }
            match running.compare_exchange(current, current + 1, Ordering::SeqCst, Ordering::SeqCst)
            {
                Ok(_) => return Some(Self(running)),
                Err(actual) => current = actual,
            }
        }
    }
}

impl Drop for Slot<'_> {
    fn drop(&mut self) {
        self.0.fetch_sub(1, Ordering::SeqCst);
    }
}

fn complete(router: &Router, raw: &[u8]) -> (u16, Value) {
    let (inference, only, audience) = match parse(raw) {
        Ok(parsed) => parsed,
        Err(message) => return error(400, "bad_request", &message),
    };

    let outcome = match router.complete_as(&inference, only.as_deref(), audience) {
        Ok(outcome) => outcome,
        Err(unknown) => return error(400, "bad_request", &unknown.to_string()),
    };
    let attempts = attempts_json(&outcome.attempts);
    let (status, mut body) = match outcome.result {
        Ok(answer) => {
            let mut body =
                json!({"backend": answer.backend, "text": answer.text, "attempts": attempts});
            // The tokens, for the caller's own accounting (8.39).
            if let Some(usage) = answer.usage {
                body["usage"] = usage.to_json();
            }
            (200, body)
        }
        Err(RouteError::Stopped { backend, error }) => (
            502,
            json!({"error": {
                "kind": "stopped",
                "backend": backend,
                "message": error.to_string(),
                "attempts": attempts,
            }}),
        ),
        Err(RouteError::Unserved { kind }) => (
            400,
            json!({"error": {
                "kind": "unserved",
                "message": format!("no configured backend serves {kind:?} requests"),
                "attempts": attempts,
            }}),
        ),
        Err(RouteError::NoVision) => (
            400,
            json!({"error": {
                "kind": "no_vision",
                "message": "no configured backend reads images",
                "attempts": attempts,
            }}),
        ),
        Err(RouteError::NotAllowed { audience }) => (
            403,
            json!({"error": {
                "kind": "not_allowed",
                "message": format!("no configured backend may serve a {} request (customer_billing)", audience.as_str()),
                "attempts": attempts,
            }}),
        ),
        Err(RouteError::OverBudget { what }) => (
            429,
            json!({"error": {
                "kind": "over_budget",
                "message": format!("today's ceiling on customers' {what} is reached"),
                "attempts": attempts,
            }}),
        ),
        Err(RouteError::Exhausted) => (
            503,
            json!({"error": {
                "kind": "exhausted",
                "message": "every backend failed with a quota or an outage",
                "attempts": attempts,
            }}),
        ),
    };
    if let Some(problem) = outcome.journal_error {
        body["journal_error"] = json!(problem);
    }
    (status, body)
}

fn parse(raw: &[u8]) -> Result<(Inference, Option<String>, Audience), String> {
    let value: Value = serde_json::from_slice(raw)
        .map_err(|problem| format!("the body is not JSON: {problem}"))?;
    let prompt = value["prompt"]
        .as_str()
        .ok_or("\"prompt\" must be a string")?;
    if prompt.trim().is_empty() {
        return Err("\"prompt\" is empty".into());
    }
    let system = match &value["system"] {
        Value::Null => None,
        Value::String(system) => Some(system.clone()),
        _ => return Err("\"system\" must be a string".into()),
    };
    let only = match &value["backend"] {
        Value::Null => None,
        Value::String(name) => Some(name.clone()),
        _ => return Err("\"backend\" must be a string".into()),
    };
    let schema = match &value["schema"] {
        Value::Null => None,
        Value::Object(_) => Some(value["schema"].clone()),
        _ => return Err("\"schema\" must be a JSON Schema object".into()),
    };
    let kind = match &value["kind"] {
        Value::Null => Kind::Generate,
        Value::String(kind) if kind == "generate" => Kind::Generate,
        Value::String(kind) if kind == "classify" => Kind::Classify,
        _ => return Err("\"kind\" must be \"generate\" or \"classify\"".into()),
    };
    // 2026-11-24: whose request: the owner's unless it says a customer's.
    let audience = match &value["audience"] {
        Value::Null => Audience::Owner,
        Value::String(audience) if audience == "owner" => Audience::Owner,
        Value::String(audience) if audience == "customer" => Audience::Customer,
        _ => return Err("\"audience\" must be \"owner\" or \"customer\"".into()),
    };
    let image = match &value["image"] {
        Value::Null => None,
        image => Some(parse_image(image)?),
    };
    Ok((
        Inference {
            prompt: prompt.to_owned(),
            system,
            schema,
            kind,
            image,
        },
        only,
        audience,
    ))
}

fn attempts_json(attempts: &[Attempt]) -> Value {
    attempts
        .iter()
        .map(|attempt| {
            json!({
                "backend": attempt.backend,
                "kind": attempt.error.kind(),
                "message": attempt.error.message(),
            })
        })
        .collect()
}

fn too_large() -> (u16, Value) {
    error(
        413,
        "too_large",
        &format!("the body exceeds {MAX_BODY_BYTES} bytes"),
    )
}

fn error(status: u16, kind: &str, message: &str) -> (u16, Value) {
    (status, json!({"error": {"kind": kind, "message": message}}))
}

/// The most completions running at once (8.14(d)).
pub const MAX_CONCURRENT_COMPLETIONS: usize = 4;

/// Take items from `next` and hand each to `handle` until `next` fails;
/// return that error (8.14(c)).
pub fn drive<T>(
    mut next: impl FnMut() -> std::io::Result<T>,
    mut handle: impl FnMut(T),
) -> std::io::Error {
    loop {
        match next() {
            Ok(item) => handle(item),
            Err(error) => return error,
        }
    }
}

/// 2026-11-24: `{"media_type": "image/png", "base64": "..."}`, a raster type
/// Claude reads (no SVG: it is a document) and well-formed base64.
fn parse_image(value: &Value) -> Result<crate::backend::Image, String> {
    let shape =
        "\"image\" must be {\"media_type\": \"image/png|jpeg|webp|gif\", \"base64\": \"...\"}";
    let media_type = value["media_type"].as_str().ok_or(shape)?;
    let base64 = value["base64"].as_str().ok_or(shape)?;
    if !crate::backend::IMAGE_TYPES.contains(&media_type) {
        return Err(format!("{shape}; {media_type:?} is not one of them"));
    }
    let body = base64.trim_end_matches('=');
    let well_formed = !body.is_empty()
        && base64.len() % 4 == 0
        && base64.len() - body.len() <= 2
        && body
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'+' || byte == b'/');
    if !well_formed {
        return Err("\"image\".\"base64\" is not standard base64".into());
    }
    Ok(crate::backend::Image {
        media_type: media_type.to_owned(),
        base64: base64.to_owned(),
    })
}
