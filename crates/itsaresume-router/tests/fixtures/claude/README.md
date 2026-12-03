# Claude Code CLI output fixtures

What `claude -p … --output-format json` prints, used as test input for the
classifier in `src/claude_code.rs`. Two kinds, and the name says which:

- **`observed-*`** — captured on 2026-09-23 on Nicolas's laptop (Windows 11,
  Claude Code **2.1.162**). Real output, redacted before commit: `cwd`,
  `memory_paths`, `agents`, `plugins`, `skills` and `slash_commands` removed
  (they carry local paths and plugin names); `session_id`, `uuid` and message
  `id` replaced by `REDACTED`. Nothing else was changed.
- **`synthetic-*`** — **built by hand** from an observed file, changing only
  the fields named below. They encode a *hypothesis* about output nobody has
  seen yet on this machine, and each one is to be replaced by an observed
  capture as soon as one exists (docs/HANDOVER.md §4, §9).

| File | Command | What it shows |
|---|---|---|
| `observed-not-logged-in.json` | `claude -p test --output-format json` | CLI not logged in: exit 1, **`subtype: "success"` with `is_error: true`**, `api_error_status: null` |
| `observed-not-logged-in.verbose.json` | the backend's real flag set, prompt on stdin | Same failure, as an array: `system/init` (with `apiKeySource: "none"`, `tools: []`, `mcp_servers: []`), a synthetic assistant message, then `result` |
| `observed-api-key-invalid.verbose.json` | `ANTHROPIC_API_KEY=<bogus>`, verbose, **default tools** | `apiKeySource: "ANTHROPIC_API_KEY"`, 32 tools, ten `system/api_retry` (401) over 183 s, then `api_error_status: 401` |
| `observed-docker-success.verbose.json` | the backend's real flag set, prompt on stdin, **inside the VM's router container** (2026-10-06, 2.1.162, Linux, subscription token from the environment) | A real answer `OK`: `system/init` with `apiKeySource: "none"` and `tools: []`, the assistant message, a `rate_limit_event` (`allowed`), then `result`. Redacted as above, plus `request_id` and the rate limit's `resetsAt`, `rateLimitType`, `overageDisabledReason` |
| `observed-docker-thinking.verbose.json` | the same flag set plus `--model haiku --effort low`, inside the VM's router container (2026-12-03, **2.1.322**, the image's pinned version), an invented four-line question | `system/thinking_tokens` messages and an empty `thinking` block before the answer, `usage.output_tokens_details.thinking_tokens`, a `rate_limit_event` `allowed_warning`. Kept: the fields the classifier reads and their neighbours; ids, signature and the limit's numbers `REDACTED`, `unifiedWindows` removed |
| `synthetic-schema-in-text.verbose.json` | — | From `synthetic-success.verbose.json`: the answer is prose plus a fenced JSON object (8.51, schema in the prompt) |
| `observed-image-stream.verbose.jsonl` | the backend's flag set plus `--input-format stream-json --output-format stream-json`, one user message (a synthetic PNG + a transcription request) on stdin, 2026-11-24, 2.1.322, `haiku`, `pro` | JSON lines, not an array: `system/init` (`apiKeySource: "none"`, `tools: []`), the assistant message, a `rate_limit_event`, a `system/post_turn_summary`, then `result` with the transcription. Kept: only the fields the classifier reads, ids `REDACTED` |
| `synthetic-success.verbose.json` | — | From `observed-not-logged-in.verbose.json`: `is_error: false`, `result` text, assistant content, usage counts |
| `synthetic-usage-limit.verbose.json` | — | Same base: `is_error: true`, `api_error_status: 429`, a limit message |
| `synthetic-overloaded.verbose.json` | — | Same base: `is_error: true`, `api_error_status: 529` |

## Observed without a fixture (2026-09-29, 2.1.162, logged in, `pro`)

`--system-prompt-file <path>` is not listed by `--help` (only named in the
help of `--bare`), but it works with the backend's flag set:

- a file saying "reply with exactly PAMPLEMOUSSE" → `result: "PAMPLEMOUSSE"`,
  `is_error: false`, and `apiKeySource: "none"` **on the OAuth path** (logged
  in; until then "none" had been seen logged out only);
- the file is read as UTF-8: accents, guillemets and an em dash came back
  intact;
- a missing file: exit 1, nothing on stdout, stderr `Error: System prompt
  file not found: <path>` (the backend then reports `Other`);
- with `--system-prompt` as well: exit 1, `Error: Cannot use both
  --system-prompt and --system-prompt-file`.
