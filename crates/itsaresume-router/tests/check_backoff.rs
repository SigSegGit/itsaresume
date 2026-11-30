//! 2026-11-30: the periodic check backs off a backend that keeps answering
//! `quota_exceeded` (seen on the VM: hundreds of checks against an account
//! with no credits, and Claude's plan limit asked every 15 minutes).

use itsaresume_router::{Backend, BackendError, Completion, Journal, Request, Router};
use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

/// A backend answering from a script, its last reply repeated.
struct Sequence {
    name: &'static str,
    replies: Mutex<Vec<Result<&'static str, BackendError>>>,
}

fn sequence(
    name: &'static str,
    replies: Vec<Result<&'static str, BackendError>>,
) -> Box<dyn Backend> {
    Box::new(Sequence {
        name,
        replies: Mutex::new(replies),
    })
}

impl Backend for Sequence {
    fn name(&self) -> &str {
        self.name
    }

    fn complete(&self, _request: &Request) -> Result<Completion, BackendError> {
        let mut replies = self.replies.lock().expect("lock");
        let reply = if replies.len() > 1 {
            replies.remove(0)
        } else {
            replies[0].clone()
        };
        reply.map(|text| Completion {
            text: text.into(),
            rate_limit: None,
            usage: None,
        })
    }
}

fn router(backends: Vec<Box<dyn Backend>>) -> (Router, tempfile::TempDir) {
    let dir = tempfile::tempdir().expect("temp dir");
    let journal = Journal::new(dir.path().join("journal.jsonl"));
    (Router::new(backends, journal).expect("backends"), dir)
}

fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .expect("after 1970")
        .as_secs()
}

fn quota() -> BackendError {
    BackendError::QuotaExceeded("HTTP 429: no credits remaining".into())
}

const PERIOD: Duration = Duration::from_secs(900);

#[test]
fn a_backend_that_keeps_answering_quota_exceeded_is_checked_less_and_less_often() {
    let (router, _dir) = router(vec![
        sequence("ok", vec![Ok("ok")]),
        sequence("spent", vec![Err(quota())]),
    ]);
    let start = now();
    assert_eq!(router.check_at(PERIOD, start + 1_000), vec!["ok", "spent"]);
    // One quota answer: the ordinary period still holds.
    assert_eq!(router.check_at(PERIOD, start + 1_000), vec!["ok", "spent"]);
    // Two in a row: twice the period.
    assert_eq!(router.check_at(PERIOD, start + 1_000), vec!["ok"]);
    assert_eq!(router.check_at(PERIOD, start + 2_000), vec!["ok", "spent"]);
    // Three: four times.
    assert_eq!(router.check_at(PERIOD, start + 3_000), vec!["ok"]);
    assert_eq!(router.check_at(PERIOD, start + 4_000), vec!["ok", "spent"]);
}

#[test]
fn the_quota_backoff_stops_at_sixteen_periods() {
    let (router, _dir) = router(vec![sequence("spent", vec![Err(quota())])]);
    let start = now();
    for _ in 0..10 {
        assert_eq!(router.check_at(PERIOD, start + 1_000_000), vec!["spent"]);
    }
    assert!(router.check_at(PERIOD, start + 16 * 900 - 100).is_empty());
    assert_eq!(
        router.check_at(PERIOD, start + 16 * 900 + 100),
        vec!["spent"]
    );
}

#[test]
fn an_answer_after_quota_errors_brings_the_ordinary_period_back() {
    let (router, _dir) = router(vec![sequence(
        "back",
        vec![Err(quota()), Err(quota()), Ok("ok")],
    )]);
    let start = now();
    assert_eq!(router.check_at(PERIOD, start + 1_000), vec!["back"]);
    assert_eq!(router.check_at(PERIOD, start + 1_000), vec!["back"]);
    assert_eq!(router.check_at(PERIOD, start + 2_000), vec!["back"]);
    assert_eq!(
        router.check_at(PERIOD, start + 1_000),
        vec!["back"],
        "answered: the ordinary period again"
    );
}

#[test]
fn an_outage_is_no_quota_and_keeps_the_ordinary_period() {
    let (router, _dir) = router(vec![sequence(
        "off",
        vec![Err(BackendError::Unreachable("connection refused".into()))],
    )]);
    let start = now();
    for _ in 0..4 {
        assert_eq!(router.check_at(PERIOD, start + 1_000), vec!["off"]);
    }
}
