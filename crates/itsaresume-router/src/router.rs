//! Tries backends in order; falls back on quota or outage, stops on anything else.

use crate::backend::{Audience, Backend, BackendError, Billing, Kind, Probe, Request};
use crate::journal::Journal;
use std::collections::HashMap;
use std::fmt;
use std::sync::Mutex;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

/// The tiny request of a check (8.49): a few tokens either way.
pub const CHECK_PROMPT: &str = "Reply with the single word: ok";

/// One backend that failed, in the order it was tried.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Attempt {
    /// The backend's name.
    pub backend: String,
    /// How it failed.
    pub error: BackendError,
}

/// A successful answer and who gave it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Answer {
    /// The name of the backend that answered.
    pub backend: String,
    /// The generated text.
    pub text: String,
    /// The backend's report on the plan's limits, if any (8.32).
    pub rate_limit: Option<serde_json::Value>,
    /// The tokens the answering backend reported (8.38).
    pub usage: Option<crate::backend::Usage>,
}

/// Why no answer came back.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum RouteError {
    /// A backend failed with an error that does not allow fallback
    /// ([`BackendError::Other`]); the backends after it were not tried.
    Stopped {
        /// The backend that stopped the request.
        backend: String,
        /// Its error.
        error: BackendError,
    },
    /// Every backend failed with an error that allows fallback.
    Exhausted,
    /// No configured backend serves the request's kind (8.34).
    Unserved {
        /// The kind asked for.
        kind: crate::backend::Kind,
    },
    /// 2026-11-24: the request carries an image and no backend that would
    /// serve it reads images: nothing was asked.
    NoVision,
    /// 2026-11-24: no backend this audience may use (a customer's request
    /// and only billings `customer_billing` leaves out): nothing was asked.
    NotAllowed {
        /// Whose request it was.
        audience: Audience,
    },
    /// 2026-11-24: the day's ceiling on customers' spend is reached
    /// (`customer_daily_tokens` or `customer_daily_requests`): nothing asked.
    OverBudget {
        /// Which ceiling: `tokens` or `requests`.
        what: &'static str,
    },
}

/// 2026-11-24: what customers' requests spent today (UTC), and the ceilings.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct CustomerBudget {
    /// The UTC day counted (`YYYY-MM-DD`).
    pub day: String,
    /// Tokens of the customer requests answered today (all kinds summed).
    pub tokens: u64,
    /// Customer requests answered today.
    pub requests: u64,
    /// The day's token ceiling, if any.
    pub tokens_limit: Option<u64>,
    /// The day's request ceiling, if any.
    pub requests_limit: Option<u64>,
}

fn today() -> String {
    humantime::format_rfc3339(SystemTime::now()).to_string()[..10].to_owned()
}

/// A new UTC day starts the count again; the ceilings stay.
fn roll(budget: &mut CustomerBudget) {
    let day = today();
    if budget.day != day {
        *budget = CustomerBudget {
            day,
            tokens_limit: budget.tokens_limit,
            requests_limit: budget.requests_limit,
            ..CustomerBudget::default()
        };
    }
}

fn usage_tokens(usage: &crate::backend::Usage) -> u64 {
    usage.input + usage.output + usage.cache_read + usage.cache_creation
}

impl fmt::Display for RouteError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Stopped { backend, error } => write!(f, "stopped by {backend}: {error}"),
            Self::Exhausted => write!(f, "every backend failed with a quota or an outage"),
            Self::Unserved { kind } => write!(f, "no configured backend serves {kind:?} requests"),
            Self::NoVision => write!(f, "no configured backend reads images"),
            Self::NotAllowed { audience } => write!(
                f,
                "no configured backend may serve a {} request ({})",
                audience.as_str(),
                match audience {
                    Audience::Owner => "never a per-token API",
                    Audience::Customer => "customer_billing",
                }
            ),
            Self::OverBudget { what } => {
                write!(f, "today's ceiling on customers' {what} is reached")
            }
        }
    }
}

impl std::error::Error for RouteError {}

/// Everything the router knows about one request.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Outcome {
    /// The answer, or why there is none.
    pub result: Result<Answer, RouteError>,
    /// Every backend that failed, in order (the one that stopped included).
    pub attempts: Vec<Attempt>,
    /// Set when the journal line could not be written. The answer is still
    /// returned: it has already been paid for in plan usage or GPU time.
    pub journal_error: Option<String>,
}

/// A router was built with no backend at all.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NoBackends;

impl fmt::Display for NoBackends {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "a router needs at least one backend")
    }
}

impl std::error::Error for NoBackends {}

/// A request named a backend the router does not have.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct UnknownBackend {
    /// The name asked for.
    pub name: String,
    /// The names the router has, in order.
    pub configured: Vec<String>,
}

impl fmt::Display for UnknownBackend {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(
            f,
            "unknown backend \"{}\"; configured: {}",
            self.name,
            self.configured.join(", ")
        )
    }
}

impl std::error::Error for UnknownBackend {}

/// Sends each request to the first backend able to answer it.
pub struct Router {
    backends: Vec<Box<dyn Backend>>,
    journal: Journal,
    /// Each backend's last answer, by name: what `status` says of a backend
    /// that has no probe (8.43). In memory: a restart forgets it.
    seen: Mutex<HashMap<String, Seen>>,
    /// A backend's own check period, longer than the server's (a free-tier
    /// key allows fewer requests a day than 96 checks).
    check_periods: HashMap<String, Duration>,
    /// 8.59: the pause before an overloaded backend is tried once more;
    /// zero, never.
    overload_retry: Duration,
    /// 2026-11-24: the billings a customer's request may reach.
    customer_billing: Vec<Billing>,
    /// 2026-11-24: customers' spend today and its ceilings.
    budget: Mutex<CustomerBudget>,
}

/// Whether an outage is a model overloaded for a moment (503, "high
/// demand"), worth one more try after a pause, not a backend gone.
fn overloaded(error: &BackendError) -> bool {
    let BackendError::Unreachable(message) = error else {
        return false;
    };
    let message = message.to_lowercase();
    ["high demand", "overloaded", "503", "unavailable"]
        .iter()
        .any(|needle| message.contains(needle))
}

/// Whether a failed backend may have worked on the request, and billed it: an
/// answer nobody could use, or none in time. A limit, a refused connection
/// or a program that did not start cost nothing.
fn worked(error: &BackendError) -> bool {
    match error {
        BackendError::QuotaExceeded(_) => false,
        BackendError::Other(message) => {
            !message.contains("cannot start") && !message.contains("ANTHROPIC_API_KEY")
        }
        BackendError::Unreachable(message) => ["did not answer within", "timeout", "timed out"]
            .iter()
            .any(|needle| message.contains(needle)),
    }
}

/// A backend's last answer: when (Unix seconds), and its error if it failed.
#[derive(Debug, Clone)]
struct Seen {
    at: u64,
    error: Option<BackendError>,
    /// The rate limit's `status` of a successful answer (`allowed`,
    /// `allowed_warning`), when the backend reported one (8.44).
    usage: Option<String>,
    /// Its `quota_exceeded` answers in a row, to space its checks out.
    quota_strikes: u32,
}

/// The most a run of `quota_exceeded` answers stretches a backend's check
/// period: 16 times (15 minutes become 4 hours).
pub const QUOTA_BACKOFF_MAX: u32 = 16;

/// A backend's check period after `strikes` quota answers in a row: the
/// period itself for the first, then doubled at each, up to
/// [`QUOTA_BACKOFF_MAX`] times.
fn backed_off(period: Duration, strikes: u32) -> Duration {
    let factor = 1u32
        .checked_shl(strikes.saturating_sub(1))
        .unwrap_or(QUOTA_BACKOFF_MAX)
        .min(QUOTA_BACKOFF_MAX);
    period.saturating_mul(factor)
}

/// One backend's state for `GET /status` (8.43).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BackendStatus {
    /// Its configured name.
    pub name: String,
    /// What it is (`claude-code`, `lm-studio`).
    pub kind: String,
    /// How it is paid for (`subscription`, `api`, `free`, `local`).
    pub billing: &'static str,
    /// `up`, `down`, `limited` (a quota), `stopped` (an error that is not an
    /// outage: logged out, a tripwire), or `unknown` (no probe, never asked).
    pub state: &'static str,
    /// Why it is not up, when known.
    pub reason: Option<String>,
    /// Whether its model is in memory, when its probe tells.
    pub loaded: Option<bool>,
    /// When the state was last seen (Unix seconds); none for a probe.
    pub since: Option<u64>,
    /// How spent its allowance was at its last answer (`allowed`,
    /// `allowed_warning`), when it said (8.44).
    pub usage: Option<String>,
}

impl Router {
    /// A router over `backends`, tried in this order, recording every
    /// request in `journal`.
    pub fn new(backends: Vec<Box<dyn Backend>>, journal: Journal) -> Result<Self, NoBackends> {
        if backends.is_empty() {
            return Err(NoBackends);
        }
        Ok(Self {
            backends,
            journal,
            seen: Mutex::new(HashMap::new()),
            check_periods: HashMap::new(),
            overload_retry: Duration::ZERO,
            customer_billing: vec![Billing::Api],
            budget: Mutex::new(CustomerBudget::default()),
        })
    }

    /// The billings a customer's request may reach (the API alone unless told).
    #[must_use]
    pub fn with_customer_billing(mut self, billings: Vec<Billing>) -> Self {
        self.customer_billing = billings;
        self
    }

    /// Ceilings on customers' spend a day (tokens, requests); the day's
    /// spend so far is read back from the journal, so a restart forgets none.
    #[must_use]
    pub fn with_customer_budget(self, tokens: Option<u64>, requests: Option<u64>) -> Self {
        let day = today();
        let (mut spent, mut answered) = (0, 0);
        if let Ok(text) = std::fs::read_to_string(self.journal.path()) {
            for line in text.lines() {
                let Ok(entry) = serde_json::from_str::<serde_json::Value>(line) else {
                    continue;
                };
                let ours = entry["audience"] == "customer"
                    && entry["outcome"] == "answered"
                    && entry["ts"].as_str().is_some_and(|ts| ts.starts_with(&day));
                if !ours {
                    continue;
                }
                answered += 1;
                spent += ["input", "output", "cache_read", "cache_creation"]
                    .iter()
                    .map(|key| entry["usage"][key].as_u64().unwrap_or(0))
                    .sum::<u64>();
            }
        }
        if let Ok(mut budget) = self.budget.lock() {
            *budget = CustomerBudget {
                day,
                tokens: spent,
                requests: answered,
                tokens_limit: tokens,
                requests_limit: requests,
            };
        }
        self
    }

    /// Customers' spend today and the ceilings (a new day starts at zero).
    pub fn customer_budget(&self) -> CustomerBudget {
        self.budget
            .lock()
            .map(|mut budget| {
                roll(&mut budget);
                budget.clone()
            })
            .unwrap_or_default()
    }

    /// One customer request admitted, or the ceiling it would pass.
    fn reserve(&self) -> Option<&'static str> {
        let Ok(mut budget) = self.budget.lock() else {
            return Some("requests");
        };
        roll(&mut budget);
        if budget
            .tokens_limit
            .is_some_and(|limit| budget.tokens >= limit)
        {
            return Some("tokens");
        }
        if budget
            .requests_limit
            .is_some_and(|limit| budget.requests >= limit)
        {
            return Some("requests");
        }
        budget.requests += 1;
        None
    }

    /// An admitted customer request's end: its tokens, or its place back when
    /// no backend worked on it. One that timed out or gave an unusable answer
    /// may have been billed: it keeps its place (2026-12-22).
    fn settle(&self, outcome: &Outcome) {
        if let Ok(mut budget) = self.budget.lock() {
            match &outcome.result {
                Ok(answer) => budget.tokens += answer.usage.as_ref().map_or(0, usage_tokens),
                Err(_) if outcome.attempts.iter().any(|tried| worked(&tried.error)) => {}
                Err(_) => budget.requests = budget.requests.saturating_sub(1),
            }
        }
    }

    /// Pause `pause` and try an overloaded backend once more (8.59).
    #[must_use]
    pub fn with_overload_retry(mut self, pause: Duration) -> Self {
        self.overload_retry = pause;
        self
    }

    /// The pause before an overloaded backend is tried again; zero, never.
    pub fn overload_retry(&self) -> Duration {
        self.overload_retry
    }

    /// Check `backend` every `period` instead of the server's period.
    #[must_use]
    pub fn with_check_period(mut self, backend: &str, period: Duration) -> Self {
        self.check_periods.insert(backend.to_owned(), period);
        self
    }

    /// Each backend's state, from its probe when it has one, else from its
    /// last answer; no request is spent (8.43).
    pub fn status(&self) -> Vec<BackendStatus> {
        let seen = self
            .seen
            .lock()
            .map(|seen| seen.clone())
            .unwrap_or_default();
        self.backends
            .iter()
            .map(|backend| {
                let (state, reason, loaded, since) = match backend.probe() {
                    Some(Probe::Up { loaded }) => ("up", None, loaded, None),
                    Some(Probe::Down(why)) => ("down", Some(why), None, None),
                    None => match seen.get(backend.name()) {
                        None => ("unknown", None, None, None),
                        Some(Seen {
                            at, error: None, ..
                        }) => ("up", None, None, Some(*at)),
                        Some(Seen {
                            at,
                            error: Some(error),
                            ..
                        }) => {
                            let state = match error {
                                BackendError::QuotaExceeded(_) => "limited",
                                BackendError::Unreachable(_) => "down",
                                BackendError::Other(_) => "stopped",
                            };
                            (state, Some(error.to_string()), None, Some(*at))
                        }
                    },
                };
                BackendStatus {
                    name: backend.name().to_owned(),
                    kind: backend.kind().to_owned(),
                    billing: backend.billing().as_str(),
                    state,
                    reason,
                    loaded,
                    since,
                    usage: seen.get(backend.name()).and_then(|seen| seen.usage.clone()),
                }
            })
            .collect()
    }

    fn remember(&self, backend: &str, error: Option<BackendError>, usage: Option<String>) {
        let at = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_or(0, |elapsed| elapsed.as_secs());
        if let Ok(mut seen) = self.seen.lock() {
            let quota_strikes = match (&error, seen.get(backend)) {
                (Some(BackendError::QuotaExceeded(_)), Some(before)) => {
                    before.quota_strikes.saturating_add(1)
                }
                (Some(BackendError::QuotaExceeded(_)), None) => 1,
                _ => 0,
            };
            seen.insert(
                backend.to_owned(),
                Seen {
                    at,
                    error,
                    usage,
                    quota_strikes,
                },
            );
        }
    }

    /// 8.49: ask each backend that cannot probe itself one tiny request,
    /// unless it answered or failed within `period` (real traffic counts
    /// as a check: no quota spent twice). Returns the names asked; their
    /// state is then what [`Router::status`] reports.
    pub fn check(&self, period: Duration) -> Vec<String> {
        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_or(0, |elapsed| elapsed.as_secs());
        self.check_at(period, now)
    }

    /// [`Router::check`] as if it were `now` (Unix seconds). 2026-11-30: a
    /// backend that keeps answering `quota_exceeded` (no credits, a plan
    /// limit) is asked less and less often: its period doubles at each
    /// such answer after the first, up to [`QUOTA_BACKOFF_MAX`] times; any
    /// other answer brings the ordinary period back.
    pub fn check_at(&self, period: Duration, now: u64) -> Vec<String> {
        let period_of = |name: &str| self.check_periods.get(name).copied().unwrap_or(period);
        let recent: Vec<String> = self.seen.lock().map_or_else(
            |_| Vec::new(),
            |seen| {
                seen.iter()
                    .filter(|(name, s)| {
                        now.saturating_sub(s.at)
                            < backed_off(period_of(name), s.quota_strikes).as_secs()
                    })
                    .map(|(name, _)| name.clone())
                    .collect()
            },
        );
        let mut asked = Vec::new();
        for backend in &self.backends {
            let name = backend.name();
            if backend.probe().is_some() || recent.iter().any(|r| r == name) {
                continue;
            }
            let kind = if backend.serves(Kind::Classify) {
                Kind::Classify
            } else {
                Kind::Generate
            };
            let request = Request::new(CHECK_PROMPT).with_kind(kind);
            let _ = self.complete_on(&request, Some(name));
            asked.push(name.to_owned());
        }
        asked
    }

    /// Answer `request` from the first backend that can, and journal it.
    pub fn complete(&self, request: &Request) -> Outcome {
        let all: Vec<&dyn Backend> = self.backends.iter().map(AsRef::as_ref).collect();
        self.journaled(request, None, &all, Audience::Owner)
    }

    fn journaled(
        &self,
        request: &Request,
        asked: Option<&str>,
        backends: &[&dyn Backend],
        audience: Audience,
    ) -> Outcome {
        let started = Instant::now();
        // 2026-11-24: a customer's request sees only the billings allowed to
        // customers, a named backend included: naming one is no way around.
        // Decision 1: the owner's own requests never reach a per-token API,
        // not even as a fallback.
        let allowed: Vec<&dyn Backend> = backends
            .iter()
            .copied()
            .filter(|backend| match audience {
                Audience::Owner => backend.billing() != Billing::Api,
                Audience::Customer => self.customer_billing.contains(&backend.billing()),
            })
            .collect();
        let customer = audience == Audience::Customer && !allowed.is_empty();
        // Reserved under the lock: two customer requests at once cannot both
        // pass the last place under the ceiling.
        let over = if customer { self.reserve() } else { None };
        let refused = |error| Outcome {
            result: Err(error),
            attempts: Vec::new(),
            journal_error: None,
        };
        let mut outcome = if allowed.is_empty() {
            refused(RouteError::NotAllowed { audience })
        } else if let Some(what) = over {
            refused(RouteError::OverBudget { what })
        } else {
            self.route(request, &allowed)
        };
        if customer && over.is_none() {
            self.settle(&outcome);
        }
        if let Err(error) =
            self.journal
                .record_for(request, asked, &outcome, started.elapsed(), audience)
        {
            outcome.journal_error = Some(format!(
                "could not append to {}: {error}",
                self.journal.path().display()
            ));
        }
        outcome
    }

    /// Answer `request`, from the backend named `only` alone when given.
    ///
    /// Named, there is no fallback: the caller asked for that backend (to
    /// measure one model, say), so its quota or outage is the answer.
    pub fn complete_on(
        &self,
        request: &Request,
        only: Option<&str>,
    ) -> Result<Outcome, UnknownBackend> {
        self.complete_as(request, only, Audience::Owner)
    }

    /// As [`Router::complete_on`], for `audience`: a customer's request
    /// reaches only the billings `customer_billing` allows.
    pub fn complete_as(
        &self,
        request: &Request,
        only: Option<&str>,
        audience: Audience,
    ) -> Result<Outcome, UnknownBackend> {
        let chosen: Vec<&dyn Backend> = match only {
            None => self.backends.iter().map(AsRef::as_ref).collect(),
            // The configured name first, else the first backend of that kind.
            Some(name) => match (self.backends.iter().find(|b| b.name() == name))
                .or_else(|| self.backends.iter().find(|b| b.kind() == name))
            {
                Some(backend) => vec![backend.as_ref()],
                None => {
                    return Err(UnknownBackend {
                        name: name.to_owned(),
                        configured: self.backends.iter().map(|b| b.name().to_owned()).collect(),
                    });
                }
            },
        };
        Ok(self.journaled(request, only, &chosen, audience))
    }

    fn route(&self, request: &Request, backends: &[&dyn Backend]) -> Outcome {
        let mut attempts = Vec::new();
        // M2: a backend that does not serve the request's kind is not tried
        // at all: not an attempt, not a failure (a small model never gets
        // a generation).
        let serving: Vec<&dyn Backend> = backends
            .iter()
            .copied()
            .filter(|backend| backend.serves(request.kind))
            .collect();
        if serving.is_empty() {
            return Outcome {
                result: Err(RouteError::Unserved { kind: request.kind }),
                attempts,
                journal_error: None,
            };
        }
        // 2026-11-24: an image goes only to a backend that reads images; a
        // text-only model would answer about an image it never saw.
        let serving: Vec<&dyn Backend> = serving
            .into_iter()
            .filter(|backend| request.image.is_none() || backend.sees_images())
            .collect();
        if serving.is_empty() {
            return Outcome {
                result: Err(RouteError::NoVision),
                attempts,
                journal_error: None,
            };
        }
        for backend in serving {
            let mut first = backend.complete(request);
            if let Err(error) = &first
                && !self.overload_retry.is_zero()
                && overloaded(error)
            {
                std::thread::sleep(self.overload_retry);
                first = backend.complete(request);
            }
            let error = match first {
                Ok(completion) => {
                    let usage = completion
                        .rate_limit
                        .as_ref()
                        .and_then(|limit| limit["status"].as_str())
                        .map(str::to_owned);
                    self.remember(backend.name(), None, usage);
                    let answer = Answer {
                        backend: backend.name().to_owned(),
                        text: completion.text,
                        rate_limit: completion.rate_limit,
                        usage: completion.usage,
                    };
                    return Outcome {
                        result: Ok(answer),
                        attempts,
                        journal_error: None,
                    };
                }
                Err(error) => error,
            };
            self.remember(backend.name(), Some(error.clone()), None);
            let stop = !error.allows_fallback();
            attempts.push(Attempt {
                backend: backend.name().to_owned(),
                error: error.clone(),
            });
            if stop {
                let stopped = RouteError::Stopped {
                    backend: backend.name().to_owned(),
                    error,
                };
                return Outcome {
                    result: Err(stopped),
                    attempts,
                    journal_error: None,
                };
            }
        }
        Outcome {
            result: Err(RouteError::Exhausted),
            attempts,
            journal_error: None,
        }
    }
}
