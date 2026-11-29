//! The HTTP endpoint's test harness: scripted backends behind a real
//! server on a free loopback port, and a client for it.

#![allow(dead_code)]

use itsaresume_router::server::Server;
use itsaresume_router::{Backend, BackendError, Completion, Journal, Request, Router};
use serde_json::Value;
use std::net::SocketAddr;
use std::thread;
use std::time::Duration;

pub struct Scripted {
    pub name: &'static str,
    pub reply: Result<Completion, BackendError>,
    pub delay: Duration,
}

impl Backend for Scripted {
    fn name(&self) -> &str {
        self.name
    }

    fn complete(&self, _request: &Request) -> Result<Completion, BackendError> {
        thread::sleep(self.delay);
        self.reply.clone()
    }
}

pub fn answers(name: &'static str, text: &str) -> Box<dyn Backend> {
    Box::new(Scripted {
        name,
        reply: Ok(Completion {
            text: text.into(),
            rate_limit: None,
            usage: None,
        }),
        delay: Duration::ZERO,
    })
}

pub fn fails(name: &'static str, error: BackendError) -> Box<dyn Backend> {
    Box::new(Scripted {
        name,
        reply: Err(error),
        delay: Duration::ZERO,
    })
}

/// A server on a free loopback port, running on its own thread.
pub fn start(backends: Vec<Box<dyn Backend>>) -> (SocketAddr, tempfile::TempDir) {
    let dir = tempfile::tempdir().expect("temp dir");
    let router =
        Router::new(backends, Journal::new(dir.path().join("journal.jsonl"))).expect("backends");
    let server = Server::bind(router, "127.0.0.1:0").expect("bind");
    let address = server.local_addr();
    thread::spawn(move || server.run());
    (address, dir)
}

pub fn agent() -> ureq::Agent {
    ureq::Agent::config_builder()
        .http_status_as_error(false)
        .timeout_global(Some(Duration::from_secs(10)))
        .build()
        .into()
}

pub fn post(address: SocketAddr, body: &str) -> (u16, Value) {
    let mut response = agent()
        .post(&format!("http://{address}/v1/complete"))
        .header("Content-Type", "application/json")
        .send(body)
        .expect("the server answers");
    let status = response.status().as_u16();
    let text = response.body_mut().read_to_string().expect("a body");
    (status, serde_json::from_str(&text).unwrap_or(Value::Null))
}

pub fn get(address: SocketAddr, path: &str) -> u16 {
    agent()
        .get(&format!("http://{address}{path}"))
        .call()
        .expect("the server answers")
        .status()
        .as_u16()
}
