//! 2026-12-22, sheets 9 and 11 of the manual recette, held by the CI: the
//! real `itsaresume serve`, a configuration a person would write, the fake API
//! key and a fake `claude` program. A customer's request is served by the
//! API's backend and journalled as a customer's; without that backend it is
//! refused; past the day's ceiling too, while the owner goes on.

use serde_json::Value;
use std::net::SocketAddr;
use std::path::Path;
use std::time::{Duration, Instant};

struct Serving(std::process::Child);

impl Drop for Serving {
    fn drop(&mut self) {
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

/// The router serving `config` (its journal line added), with the fake key.
fn serve(dir: &Path, config: &str) -> (Serving, SocketAddr) {
    let text = |path: &Path| Value::String(path.to_string_lossy().into_owned()).to_string();
    let port = std::net::TcpListener::bind("127.0.0.1:0")
        .expect("bind")
        .local_addr()
        .expect("address")
        .port();
    let file = dir.join("config.toml");
    std::fs::write(
        &file,
        format!(
            "journal = {}\n{}",
            text(&dir.join("j.jsonl")),
            config.replace(
                "@claude",
                &text(Path::new(env!("CARGO_BIN_EXE_itsaresume-fake-claude")))
            )
        ),
    )
    .expect("write config");
    let answer = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("tests/fixtures/claude/synthetic-success.verbose.json");
    let log = std::fs::File::create(dir.join("stderr.log")).expect("log");
    let child = std::process::Command::new(env!("CARGO_BIN_EXE_itsaresume"))
        .args([
            "serve",
            "--config",
            file.to_str().expect("utf-8"),
            "--listen",
        ])
        .arg(format!("127.0.0.1:{port}"))
        .env("ANTHROPIC_API_KEY", "fake-key-uses-the-subscription")
        .env("FAKE_CLAUDE_STDOUT", answer)
        .stdout(std::process::Stdio::null())
        .stderr(log)
        .spawn()
        .map(Serving)
        .expect("serve starts");
    let address: SocketAddr = format!("127.0.0.1:{port}").parse().expect("address");
    let deadline = Instant::now() + Duration::from_secs(20);
    while agent()
        .get(format!("http://{address}/healthz"))
        .call()
        .is_err()
    {
        assert!(
            Instant::now() < deadline,
            "never up: {}",
            std::fs::read_to_string(dir.join("stderr.log")).unwrap_or_default()
        );
        std::thread::sleep(Duration::from_millis(100));
    }
    (child, address)
}

fn agent() -> ureq::Agent {
    ureq::Agent::config_builder()
        .http_status_as_error(false)
        .timeout_global(Some(Duration::from_secs(30)))
        .build()
        .into()
}

/// One request; `audience` left out is the owner's. The status and the body.
fn ask(address: SocketAddr, audience: Option<&str>) -> (u16, Value) {
    let mut body = serde_json::json!({ "prompt": "Reply ok" });
    if let Some(audience) = audience {
        body["audience"] = audience.into();
    }
    let mut response = agent()
        .post(format!("http://{address}/v1/complete"))
        .header("Content-Type", "application/json")
        .send(body.to_string())
        .expect("an answer");
    let text = response.body_mut().read_to_string().expect("a body");
    (
        response.status().as_u16(),
        serde_json::from_str(&text).expect("JSON"),
    )
}

const SUBSCRIPTION: &str = "[[backend]]\nkind = \"claude-code\"\nprogram = @claude\n";
const API: &str =
    "[[backend]]\nkind = \"anthropic-api\"\nmodel = \"claude-haiku-5-5\"\nprogram = @claude\n";

#[test]
fn sheet_9_a_customer_is_served_by_the_api_backend_and_journalled_as_one() {
    let dir = tempfile::tempdir().expect("temp dir");
    let (_serving, address) = serve(
        dir.path(),
        &format!("customer_billing = [\"api\"]\n{SUBSCRIPTION}{API}"),
    );
    let (status, answer) = ask(address, Some("customer"));
    assert_eq!(status, 200, "{answer}");
    assert_eq!(answer["backend"], "anthropic-api", "{answer}");
    let (status, answer) = ask(address, None);
    assert_eq!(status, 200, "{answer}");
    assert_eq!(answer["backend"], "claude-code", "the owner's stays his");
    let journal = std::fs::read_to_string(dir.path().join("j.jsonl")).expect("journal");
    let lines: Vec<Value> = journal
        .lines()
        .map(|line| serde_json::from_str(line).expect("JSON"))
        .collect();
    assert_eq!(lines[0]["audience"], "customer", "{journal}");
    assert_ne!(lines[1]["audience"], "customer", "{journal}");
    let said = std::fs::read_to_string(dir.path().join("stderr.log")).expect("log");
    assert!(
        said.contains("WARNING") && said.contains("fake API key"),
        "{said}"
    );
    assert!(!said.contains("fake-key-uses"), "the key is never written");
}

#[test]
fn sheet_9_without_the_api_backend_a_customer_is_refused_and_nothing_is_asked() {
    let dir = tempfile::tempdir().expect("temp dir");
    let (_serving, address) = serve(
        dir.path(),
        &format!("customer_billing = [\"api\"]\n{SUBSCRIPTION}"),
    );
    let (status, answer) = ask(address, Some("customer"));
    assert_eq!(status, 403, "{answer}");
    assert!(answer.to_string().contains("not_allowed"), "{answer}");
    assert_eq!(ask(address, None).0, 200);
}

#[test]
fn sheet_11_past_the_day_s_ceiling_customers_wait_and_the_owner_goes_on() {
    let dir = tempfile::tempdir().expect("temp dir");
    let (_serving, address) = serve(
        dir.path(),
        &format!("customer_billing = [\"api\"]\ncustomer_daily_requests = 2\n{SUBSCRIPTION}{API}"),
    );
    assert_eq!(ask(address, Some("customer")).0, 200);
    assert_eq!(ask(address, Some("customer")).0, 200);
    let (status, answer) = ask(address, Some("customer"));
    assert_eq!(status, 429, "{answer}");
    assert!(answer.to_string().contains("over_budget"), "{answer}");
    assert_eq!(ask(address, None).0, 200, "the owner is not counted");
    let text = agent()
        .get(format!("http://{address}/status"))
        .call()
        .expect("status")
        .body_mut()
        .read_to_string()
        .expect("body");
    let shown: Value = serde_json::from_str(&text).expect("JSON");
    assert_eq!(shown["customer_budget"]["requests"], 2, "{text}");
    assert_eq!(shown["customer_budget"]["requests_limit"], 2, "{text}");
}
