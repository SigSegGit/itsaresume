//! The HTTP endpoint, over real sockets, in front of scripted backends:
//! completions, the contract and the status. The guards against hostile
//! clients are in tests/server_guards.rs.

mod http;

use http::{Scripted, agent, answers, fails, get, post, start};
use itsaresume_router::server::{MAX_BODY_BYTES, Server};
use itsaresume_router::{
    Backend, BackendError, Completion, Journal, Kind, Probe, Request, Router, Usage,
};
use serde_json::{Value, json};
use std::net::SocketAddr;
use std::thread;
use std::time::Duration;

#[test]
fn a_completion_returns_the_text_the_backend_and_the_failed_attempts() {
    let (address, _dir) = start(vec![
        fails(
            "claude-code",
            BackendError::QuotaExceeded("plan limit".into()),
        ),
        answers("lm-studio", "Bonjour."),
    ]);

    let (status, body) = post(address, r#"{"prompt": "hi", "system": "be brief"}"#);

    assert_eq!(status, 200, "{body}");
    assert_eq!(body["text"], "Bonjour.");
    assert_eq!(body["backend"], "lm-studio");
    assert_eq!(body["attempts"][0]["backend"], "claude-code");
    assert_eq!(body["attempts"][0]["kind"], "quota_exceeded");
}

/// An `Other` error is the caller's to see: 502, with the reason.
#[test]
fn a_stopped_request_is_502_with_the_reason() {
    let (address, _dir) = start(vec![
        fails("claude-code", BackendError::Other("not logged in".into())),
        answers("lm-studio", "never"),
    ]);

    let (status, body) = post(address, r#"{"prompt": "hi"}"#);

    assert_eq!(status, 502, "{body}");
    assert_eq!(body["error"]["kind"], "stopped");
    assert_eq!(body["error"]["backend"], "claude-code");
    assert!(
        body["error"]["message"]
            .as_str()
            .is_some_and(|message| message.contains("not logged in")),
        "{body}"
    );
}

#[test]
fn an_exhausted_request_is_503() {
    let (address, _dir) = start(vec![fails(
        "lm-studio",
        BackendError::Unreachable("refused".into()),
    )]);

    let (status, body) = post(address, r#"{"prompt": "hi"}"#);

    assert_eq!(status, 503, "{body}");
    assert_eq!(body["error"]["kind"], "exhausted");
    assert_eq!(body["error"]["attempts"][0]["kind"], "unreachable");
}

#[test]
fn a_malformed_request_is_400() {
    let (address, _dir) = start(vec![answers("lm-studio", "x")]);
    for body in [
        "not json",
        "{}",
        r#"{"prompt": 3}"#,
        r#"{"prompt": "   "}"#,
        r#"{"prompt": "hi", "system": 3}"#,
    ] {
        let (status, _) = post(address, body);
        assert_eq!(status, 400, "{body}");
    }
}

#[test]
fn an_oversized_request_is_413() {
    let (address, _dir) = start(vec![answers("lm-studio", "x")]);
    let prompt = "x".repeat(MAX_BODY_BYTES + 1);
    let (status, _) = post(address, &json!({ "prompt": prompt }).to_string());
    assert_eq!(status, 413);
}

#[test]
fn health_and_unknown_paths() {
    let (address, _dir) = start(vec![answers("lm-studio", "x")]);
    assert_eq!(get(address, "/healthz"), 200);
    assert_eq!(get(address, "/nope"), 404);
    assert_eq!(get(address, "/v1/complete"), 405);
}

/// 8.22: `"backend"` names the one backend to try; an unknown name is 400
/// listing the configured ones.
#[test]
fn a_request_may_name_its_backend() {
    let (address, _dir) = start(vec![
        answers("claude-code", "from claude"),
        answers("lm-studio", "from the local model"),
    ]);
    let (status, body) = post(address, r#"{"prompt": "p", "backend": "lm-studio"}"#);
    assert_eq!(status, 200, "{body}");
    assert_eq!(body["backend"], "lm-studio");
    assert_eq!(body["text"], "from the local model");

    let (status, body) = post(address, r#"{"prompt": "p", "backend": "gpt"}"#);
    assert_eq!(status, 400, "{body}");
    let message = body["error"]["message"].as_str().unwrap_or_default();
    assert!(message.contains("claude-code, lm-studio"), "{body}");

    let (status, _) = post(address, r#"{"prompt": "p", "backend": 3}"#);
    assert_eq!(status, 400);
}

/// 8.24: `"schema"` is a JSON Schema object, or the request is 400.
#[test]
fn a_schema_must_be_an_object() {
    let (address, _dir) = start(vec![answers("lm-studio", "{\"a\": 1}")]);
    let (status, body) = post(address, r#"{"prompt": "p", "schema": "not a schema"}"#);
    assert_eq!(status, 400, "{body}");
    let (status, body) = post(address, r#"{"prompt": "p", "schema": {"type": "object"}}"#);
    assert_eq!(status, 200, "{body}");
}

/// A backend that answers with the schema it was given (or "none").
struct EchoSchema;

impl Backend for EchoSchema {
    fn name(&self) -> &str {
        "echo"
    }

    fn complete(&self, request: &Request) -> Result<Completion, BackendError> {
        Ok(Completion {
            text: request
                .schema
                .as_ref()
                .map_or_else(|| "none".to_owned(), ToString::to_string),
            rate_limit: None,
            usage: None,
        })
    }
}

#[test]
fn the_schema_reaches_the_backend() {
    let (address, _dir) = start(vec![Box::new(EchoSchema)]);
    let (status, body) = post(address, r#"{"prompt": "p", "schema": {"type": "object"}}"#);
    assert_eq!(status, 200, "{body}");
    assert_eq!(body["text"], r#"{"type":"object"}"#);
    let (_, body) = post(address, r#"{"prompt": "p"}"#);
    assert_eq!(body["text"], "none");
}

/// 8.34: `"kind"` is `generate` or `classify`; anything else is 400.
#[test]
fn a_request_kind_is_generate_or_classify() {
    let (address, _dir) = start(vec![answers("lm-studio", "yes")]);
    assert_eq!(
        post(address, r#"{"prompt": "p", "kind": "classify"}"#).0,
        200
    );
    assert_eq!(
        post(address, r#"{"prompt": "p", "kind": "translate"}"#).0,
        400
    );
}

/// 8.39: the answer reports the tokens its backend reported, so the
/// generator can count them per run; none reported, no `usage` key.
#[test]
fn an_answer_reports_its_tokens() {
    let counted = Box::new(Scripted {
        name: "claude-code",
        reply: Ok(Completion {
            text: "hi".into(),
            rate_limit: None,
            usage: Some(Usage {
                input: 1,
                output: 2,
                cache_read: 3,
                cache_creation: 4,
            }),
        }),
        delay: Duration::ZERO,
    });
    let (address, _dir) = start(vec![counted]);
    let (status, body) = post(address, r#"{"prompt":"hi"}"#);
    assert_eq!(status, 200, "{body}");
    assert_eq!(
        body["usage"],
        serde_json::json!({"input": 1, "output": 2, "cache_read": 3, "cache_creation": 4}),
        "{body}"
    );

    let (address, _dir) = start(vec![answers("lm-studio", "hi")]);
    let (status, body) = post(address, r#"{"prompt":"hi"}"#);
    assert_eq!(status, 200, "{body}");
    assert!(body.get("usage").is_none(), "{body}");
}

fn get_body(address: SocketAddr, path: &str) -> Value {
    let mut response = agent()
        .get(&format!("http://{address}{path}"))
        .call()
        .expect("the server answers");
    let text = response.body_mut().read_to_string().expect("a body");
    serde_json::from_str(&text).unwrap_or(Value::Null)
}

fn keys(value: &Value) -> Vec<&str> {
    let mut keys: Vec<&str> = value
        .as_object()
        .map(|object| object.keys().map(String::as_str).collect())
        .unwrap_or_default();
    keys.sort_unstable();
    keys
}

/// 8.37: the contract with the generator is frozen. A request with every
/// field is understood, and the answer's key set is exactly the frozen one,
/// stamped with the contract version (docs/ARCHITECTURE.md, Contract).
#[test]
fn the_contract_answer_has_exactly_the_frozen_keys() {
    let counted = Box::new(Scripted {
        name: "claude-code",
        reply: Ok(Completion {
            text: "hi".into(),
            rate_limit: None,
            usage: Some(Usage {
                input: 1,
                output: 2,
                cache_read: 3,
                cache_creation: 4,
            }),
        }),
        delay: Duration::ZERO,
    });
    let (address, _dir) = start(vec![counted]);
    let every_field = json!({
        "prompt": "p",
        "system": "s",
        "backend": "claude-code",
        "schema": {"type": "object"},
        "kind": "generate",
    });

    let (status, body) = post(address, &every_field.to_string());

    assert_eq!(status, 200, "{body}");
    assert_eq!(
        keys(&body),
        ["attempts", "backend", "contract", "text", "usage"],
        "{body}"
    );
    assert_eq!(body["contract"], "1.1", "{body}");
    assert_eq!(
        keys(&body["usage"]),
        ["cache_creation", "cache_read", "input", "output"]
    );
}

/// 8.37: a refusal is stamped too, so the client can tell a router that
/// speaks another contract before reading its error.
#[test]
fn the_contract_stamps_every_answer() {
    let (address, _dir) = start(vec![fails(
        "claude-code",
        BackendError::Other("not logged in".into()),
    )]);

    let (status, body) = post(address, r#"{"prompt": "p"}"#);
    assert_eq!(status, 502, "{body}");
    assert_eq!(keys(&body), ["contract", "error"], "{body}");
    assert_eq!(
        keys(&body["error"]),
        ["attempts", "backend", "kind", "message"],
        "{body}"
    );
    assert_eq!(body["contract"], "1.1", "{body}");

    let (status, body) = post(address, r#"{"prompt": ""}"#);
    assert_eq!(status, 400, "{body}");
    assert_eq!(body["contract"], "1.1", "{body}");

    assert_eq!(get_body(address, "/healthz")["contract"], "1.1");
}

/// A backend that serves classifications only, so a generation is unserved.
struct ClassifyOnly;

impl Backend for ClassifyOnly {
    fn name(&self) -> &str {
        "micro"
    }

    fn serves(&self, kind: Kind) -> bool {
        kind == Kind::Classify
    }

    fn complete(&self, _request: &Request) -> Result<Completion, BackendError> {
        Err(BackendError::Other("never asked".into()))
    }
}

/// 8.42 (Rodin on 8.37): the three other refusals are frozen too, key by
/// key, so a key added to one of them is a contract change, not a detail.
#[test]
fn the_contract_freezes_the_keys_of_every_refusal() {
    let (address, _dir) = start(vec![fails(
        "lm-studio",
        BackendError::Unreachable("refused".into()),
    )]);
    let (status, body) = post(address, r#"{"prompt": "p"}"#);
    assert_eq!(status, 503, "{body}");
    assert_eq!(keys(&body), ["contract", "error"], "{body}");
    assert_eq!(
        keys(&body["error"]),
        ["attempts", "kind", "message"],
        "{body}"
    );
    assert_eq!(body["error"]["kind"], "exhausted", "{body}");

    let (status, body) = post(address, r#"{"prompt": ""}"#);
    assert_eq!(status, 400, "{body}");
    assert_eq!(keys(&body), ["contract", "error"], "{body}");
    assert_eq!(keys(&body["error"]), ["kind", "message"], "{body}");
    assert_eq!(body["error"]["kind"], "bad_request", "{body}");

    let (address, _dir) = start(vec![Box::new(ClassifyOnly)]);
    let (status, body) = post(address, r#"{"prompt": "p"}"#);
    assert_eq!(status, 400, "{body}");
    assert_eq!(keys(&body), ["contract", "error"], "{body}");
    assert_eq!(
        keys(&body["error"]),
        ["attempts", "kind", "message"],
        "{body}"
    );
    assert_eq!(body["error"]["kind"], "unserved", "{body}");
}

/// A backend that says it is down without being asked for anything.
struct ProbedDown;

impl Backend for ProbedDown {
    fn name(&self) -> &str {
        "lm-studio"
    }

    fn probe(&self) -> Option<Probe> {
        Some(Probe::Down("the laptop is off".into()))
    }

    fn complete(&self, _request: &Request) -> Result<Completion, BackendError> {
        Err(BackendError::Unreachable("never asked".into()))
    }
}

fn state_of<'a>(status: &'a Value, name: &str) -> &'a Value {
    status["backends"]
        .as_array()
        .and_then(|backends| backends.iter().find(|b| b["name"] == name))
        .unwrap_or(&Value::Null)
}

/// 8.43: `GET /status` names each backend with its kind and state, from
/// its probe when it has one, else from its last answer; nothing is spent.
#[test]
fn the_status_says_each_backend_state_without_spending_a_request() {
    let (address, _dir) = start(vec![
        fails(
            "claude-code",
            BackendError::QuotaExceeded("usage limit".into()),
        ),
        answers("lm-studio", "x"),
    ]);
    let status = get_body(address, "/status");
    assert_eq!(status["contract"], "1.1", "{status}");
    assert_eq!(
        state_of(&status, "claude-code")["kind"],
        "claude-code",
        "{status}"
    );
    assert_eq!(
        state_of(&status, "claude-code")["state"],
        "unknown",
        "{status}"
    );

    assert_eq!(post(address, r#"{"prompt": "p"}"#).0, 200);
    let status = get_body(address, "/status");
    let claude = state_of(&status, "claude-code");
    assert_eq!(claude["state"], "limited", "{status}");
    assert!(claude["since"].as_u64().is_some(), "{status}");
    assert_eq!(state_of(&status, "lm-studio")["state"], "up", "{status}");

    let (address, _dir) = start(vec![fails(
        "claude-code",
        BackendError::Other("not logged in".into()),
    )]);
    let _ = post(address, r#"{"prompt": "p"}"#);
    assert_eq!(
        state_of(&get_body(address, "/status"), "claude-code")["state"],
        "stopped"
    );

    let (address, _dir) = start(vec![Box::new(ProbedDown)]);
    let status = get_body(address, "/status");
    let local = state_of(&status, "lm-studio");
    assert_eq!(local["state"], "down", "{status}");
    assert_eq!(local["reason"], "the laptop is off", "{status}");
}

/// 8.44: Claude's usage level, from its last answer's rate limit, so the
/// generator can default to it while its use is light.
#[test]
fn the_status_carries_the_usage_level_of_the_last_answer() {
    let warned = Box::new(Scripted {
        name: "claude-code",
        reply: Ok(Completion {
            text: "x".into(),
            rate_limit: Some(json!({"status": "allowed_warning", "rateLimitType": "seven_day"})),
            usage: None,
        }),
        delay: Duration::ZERO,
    });
    let (address, _dir) = start(vec![warned, answers("lm-studio", "y")]);
    assert_eq!(post(address, r#"{"prompt": "p"}"#).0, 200);
    let status = get_body(address, "/status");
    assert_eq!(
        state_of(&status, "claude-code")["usage"],
        "allowed_warning",
        "{status}"
    );
    assert!(
        state_of(&status, "lm-studio").get("usage").is_none(),
        "{status}"
    );
}

/// 2026-11-24: a request says whose it is; a customer's never reaches a
/// billing `customer_billing` leaves out (the scripted backend is local, and
/// customers get the API alone by default).
#[test]
fn a_customer_request_with_no_allowed_backend_is_403_and_the_owner_is_served() {
    let (address, _dir) = start(vec![answers("local", "from local")]);
    let (status, body) = post(address, r#"{"prompt": "a CV", "audience": "customer"}"#);
    assert_eq!(status, 403, "{body}");
    assert_eq!(body["error"]["kind"], "not_allowed");
    let (status, body) = post(address, r#"{"prompt": "a CV", "audience": "owner"}"#);
    assert_eq!(status, 200, "{body}");
    let (status, _) = post(address, r#"{"prompt": "a CV"}"#);
    assert_eq!(status, 200, "the owner's when it does not say");
    let (status, body) = post(address, r#"{"prompt": "a CV", "audience": "everyone"}"#);
    assert_eq!(status, 400, "{body}");
}

/// 2026-11-24: past the day's ceiling a customer's request is 429; the
/// status shows the day's spend against the ceilings.
#[test]
fn a_customer_over_the_day_s_ceiling_is_429_and_the_status_shows_the_spend() {
    let dir = tempfile::tempdir().expect("temp dir");
    let router = Router::new(
        vec![answers("local", "ok")],
        Journal::new(dir.path().join("journal.jsonl")),
    )
    .expect("backends")
    .with_customer_billing(vec![itsaresume_router::Billing::Local])
    .with_customer_budget(None, Some(1));
    let server = Server::bind(router, "127.0.0.1:0").expect("bind");
    let address = server.local_addr();
    thread::spawn(move || server.run());
    assert_eq!(
        post(address, r#"{"prompt": "a", "audience": "customer"}"#).0,
        200
    );
    let (status, body) = post(address, r#"{"prompt": "b", "audience": "customer"}"#);
    assert_eq!(status, 429, "{body}");
    assert_eq!(body["error"]["kind"], "over_budget");
    let mut response = agent()
        .get(&format!("http://{address}/status"))
        .call()
        .expect("status");
    let status: Value =
        serde_json::from_str(&response.body_mut().read_to_string().expect("a body")).expect("json");
    assert_eq!(status["customer_budget"]["requests"], 1);
    assert_eq!(status["customer_budget"]["requests_limit"], 1);
}
