//! What a backend is, and the three ways it can fail.

use std::fmt;

/// One inference request.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Request {
    /// The user prompt. Never logged (docs/HANDOVER.md §1, decision 9).
    pub prompt: String,
    /// An optional system prompt.
    pub system: Option<String>,
    /// An optional JSON Schema the answer must follow (structured output):
    /// the answer is then a JSON document, or the request fails as `Other`.
    pub schema: Option<serde_json::Value>,
    /// What is asked (M2): a generation, or a classification a small model
    /// can serve. Generation by default.
    pub kind: Kind,
    /// An image the prompt is about (2026-11-24: a job offer as a phone
    /// screenshot). Only a backend that [`Backend::sees_images`] gets it.
    pub image: Option<Image>,
}

/// An image sent with a prompt: its media type and its bytes in base64.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Image {
    /// `image/png`, `image/jpeg`, `image/webp` or `image/gif`.
    pub media_type: String,
    /// The file's bytes, standard base64.
    pub base64: String,
}

/// The media types an [`Image`] may have: the raster formats Claude reads.
pub const IMAGE_TYPES: [&str; 4] = ["image/png", "image/jpeg", "image/webp", "image/gif"];

/// Whose request it is (2026-11-24): the owner's own use, or a customer's.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Audience {
    /// The owner, for himself: any configured backend.
    #[default]
    Owner,
    /// Someone the owner serves (a free trial, a paying customer): only the
    /// billings `customer_billing` allows.
    Customer,
}

impl Audience {
    /// As the journal and the HTTP API write it.
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Owner => "owner",
            Self::Customer => "customer",
        }
    }
}

/// How a backend is paid for (2026-11-24).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Billing {
    /// A personal subscription (Claude Pro/Max, a Google account): the
    /// holder's own use.
    Subscription,
    /// An API billed per token to the owner's account.
    Api,
    /// A free tier with no payment method behind it.
    Free,
    /// A model on the owner's own machine.
    Local,
}

impl Billing {
    /// As the configuration, the status and the journal write it.
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Subscription => "subscription",
            Self::Api => "api",
            Self::Free => "free",
            Self::Local => "local",
        }
    }
}

/// The kind of a request (M2): a backend serves the kinds it declares.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    /// A document or an answer of any length: the default.
    #[default]
    Generate,
    /// A short choice among given options.
    Classify,
}

impl Request {
    /// A request with a prompt and no system prompt.
    pub fn new(prompt: impl Into<String>) -> Self {
        Self {
            prompt: prompt.into(),
            system: None,
            schema: None,
            kind: Kind::Generate,
            image: None,
        }
    }

    /// The same request, about `image`.
    pub fn with_image(mut self, image: Image) -> Self {
        self.image = Some(image);
        self
    }

    /// The same request, of `kind`.
    pub fn with_kind(mut self, kind: Kind) -> Self {
        self.kind = kind;
        self
    }

    /// The same request, asking for an answer that follows `schema`.
    pub fn with_schema(mut self, schema: serde_json::Value) -> Self {
        self.schema = Some(schema);
        self
    }
}

/// A backend's answer.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Completion {
    /// The generated text.
    pub text: String,
    /// What the backend reported about the plan's limits with this answer
    /// (Claude's `rate_limit_event`), for the journal (M4); `None` when it
    /// reports nothing.
    pub rate_limit: Option<serde_json::Value>,
    /// The tokens the backend reported for this answer (8.38); `None` when
    /// it reports none.
    pub usage: Option<Usage>,
}

/// The tokens one answer took, as the backend reported them (8.38), so the
/// journal shows how much of the plan, or of the local machine, each request
/// used. A count the backend does not report is 0.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Usage {
    /// Tokens read and not cached: the prompt and the system prompt.
    pub input: u64,
    /// Tokens generated.
    pub output: u64,
    /// Tokens read from the prompt cache (Claude only).
    pub cache_read: u64,
    /// Tokens written to the prompt cache (Claude only).
    pub cache_creation: u64,
}

impl Usage {
    /// The counts as the journal and the HTTP answer write them, each under
    /// its own name.
    pub fn to_json(&self) -> serde_json::Value {
        serde_json::json!({
            "input": self.input,
            "output": self.output,
            "cache_read": self.cache_read,
            "cache_creation": self.cache_creation,
        })
    }
}

/// Why a backend did not answer. The kind decides whether the router tries
/// the next backend: see [`BackendError::allows_fallback`].
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum BackendError {
    /// A usage allowance is spent (a Claude plan limit, an HTTP 429).
    QuotaExceeded(String),
    /// The backend could not be reached or did not answer in time.
    Unreachable(String),
    /// Anything else: a refused request, an output nobody understood, a
    /// misconfiguration, a billing tripwire.
    Other(String),
}

impl BackendError {
    /// Whether the router may hand this request to the next backend.
    ///
    /// Only a quota or an outage does: those describe the *backend's* state,
    /// which the next backend does not share. [`BackendError::Other`] never
    /// does, on purpose — it is either about the request (the next backend
    /// would fail the same way) or a condition a human must fix (not logged
    /// in, API-key billing, a changed output format). Falling back on it would
    /// turn a loud, fixable error into a silent, permanent downgrade.
    pub fn allows_fallback(&self) -> bool {
        match self {
            Self::QuotaExceeded(_) | Self::Unreachable(_) => true,
            Self::Other(_) => false,
        }
    }

    /// A stable machine name for the kind, as written in the journal.
    pub fn kind(&self) -> &'static str {
        match self {
            Self::QuotaExceeded(_) => "quota_exceeded",
            Self::Unreachable(_) => "unreachable",
            Self::Other(_) => "other",
        }
    }

    /// The human-readable detail.
    pub fn message(&self) -> &str {
        match self {
            Self::QuotaExceeded(m) | Self::Unreachable(m) | Self::Other(m) => m,
        }
    }
}

impl fmt::Display for BackendError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}: {}", self.kind(), self.message())
    }
}

impl std::error::Error for BackendError {}

/// The first `max_chars` characters of `text`, with `…` when something was cut.
pub(crate) fn excerpt(text: &str, max_chars: usize) -> String {
    let mut chars = text.chars();
    let kept: String = chars.by_ref().take(max_chars).collect();
    if chars.next().is_some() {
        kept + "…"
    } else {
        kept
    }
}

/// The first JSON object or array in `text` (a fenced block, or prose
/// around it, is tolerated), or `None`.
pub fn extract_json(text: &str) -> Option<serde_json::Value> {
    if let Ok(value) = serde_json::from_str::<serde_json::Value>(text.trim()) {
        if value.is_object() || value.is_array() {
            return Some(value);
        }
    }
    for (start, _) in text.match_indices(['{', '[']) {
        let mut stream =
            serde_json::Deserializer::from_str(&text[start..]).into_iter::<serde_json::Value>();
        if let Some(Ok(value)) = stream.next() {
            return Some(value);
        }
    }
    None
}

/// The rule appended to a request with a schema. Every backend without a
/// native schema option uses it, so that providers answer in one shape.
pub fn schema_rule(schema: &serde_json::Value) -> String {
    format!(
        "\n\nAnswer with one JSON value only, no prose and no code fence, valid against \
         this JSON Schema:\n{schema}"
    )
}

/// The prompt sent: the request's, plus [`schema_rule`] when it has a schema.
pub fn prompt_for(request: &Request) -> String {
    match &request.schema {
        Some(schema) => format!("{}{}", request.prompt, schema_rule(schema)),
        None => request.prompt.clone(),
    }
}

/// An inference backend. The set of implementations is closed; each says how
/// it is billed, and the router keeps a customer off what is not allowed.
pub trait Backend: Send + Sync {
    /// A short stable name, as written in the journal (`claude-code`, …).
    fn name(&self) -> &str;

    /// What it is (`claude-code`, `lm-studio`): its name unless configured otherwise.
    fn kind(&self) -> &str {
        self.name()
    }

    /// How it is paid for; local unless it says otherwise (the configuration
    /// sets it for every configured backend).
    fn billing(&self) -> Billing {
        Billing::Local
    }

    /// Whether this backend serves requests of `kind` (all, by default).
    fn serves(&self, kind: Kind) -> bool {
        let _ = kind;
        true
    }

    /// Whether it reads an image sent with the prompt (none does, by
    /// default): the router never gives an image to one that does not.
    fn sees_images(&self) -> bool {
        false
    }

    /// What it says of itself without spending a request (8.43), or `None`
    /// when it cannot tell without one (Claude: only an answer tells).
    fn probe(&self) -> Option<Probe> {
        None
    }

    /// Answer one request, or say which of the three ways it failed.
    fn complete(&self, request: &Request) -> Result<Completion, BackendError>;
}

/// A backend's own word on whether it can take a request now (8.43).
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Probe {
    /// It answers; its model is in memory (`Some(true)`), loads at the
    /// first request (`Some(false)`), or it cannot tell (`None`).
    Up {
        /// In memory, loads on demand, or unknown.
        loaded: Option<bool>,
    },
    /// It cannot take a request, and why.
    Down(String),
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The rule the whole router rests on: quota and outage fall back, and
    /// nothing else does.
    #[test]
    fn only_quota_and_unreachable_allow_fallback() {
        assert!(BackendError::QuotaExceeded("limit".into()).allows_fallback());
        assert!(BackendError::Unreachable("down".into()).allows_fallback());
        assert!(
            !BackendError::Other("bad request".into()).allows_fallback(),
            "Other must never fall back: it would hide a fixable error behind the next backend"
        );
    }

    /// The journal and the HTTP error bodies depend on these exact strings.
    #[test]
    fn kinds_have_stable_names() {
        assert_eq!(
            BackendError::QuotaExceeded(String::new()).kind(),
            "quota_exceeded"
        );
        assert_eq!(
            BackendError::Unreachable(String::new()).kind(),
            "unreachable"
        );
        assert_eq!(BackendError::Other(String::new()).kind(), "other");
    }
}
