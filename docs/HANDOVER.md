# Handover

<!-- ITSARESUME-STATE
NEXT: done
TITLE: 8.61 done, the owner's requests never reach a per-token API; no router step open
WRITTEN-AT: 2026-11-29
BASE: edc32d8
-->

Where to resume itsaresume without asking Nicolas anything. Read §0, then §8;
finished steps and history are in `docs/HANDOVER-ARCHIVE.md`.
The block above names the next step and `scripts/check-handover.py` keeps it
honest. Whether CI is green or a PR is open are facts for `git` and `gh`,
never for this file: re-derive them.

## 0. Real state

**2026-11-29.** Every step of §8 is merged; no router step is open. The
finished steps (8.0-8.59) and the dated history of this section are in
[HANDOVER-ARCHIVE.md](HANDOVER-ARCHIVE.md), by step number: a test or a
comment that cites "HANDOVER 8.N" finds it there.

- **What runs.** `itsaresume serve | complete | stats` (ARCHITECTURE)
  sends each request to the first backend of its config that answers:
  `claude-code` on the owner's plan, `gemini-cli`, `openai`, `lm-studio`
  (the local "Bionic" server, OpenAI-compatible, one request at a time,
  off when the laptop is), `anthropic-api` for customers only. The VM runs
  the router and the generator from `main` (`cv/deploy/vm-generator/`),
  Claude first.
- **Billing (decision 1, amended 2026-11-24).** `Billing` per backend,
  `Audience` per request, `customer_billing` (403 `not_allowed`), a day's
  ceiling on customers' spend (`customer_daily_tokens`/`_requests`,
  reserved under a lock, read back from the journal, 429 `over_budget`,
  `/status` `customer_budget`). Tests `tests/audience.rs`,
  `tests/budget.rs`; defences in `scripts/sabotage/router-billing.json`.
- **Configs** are git-ignored (`*.local.toml`); `config.example.toml`
  holds placeholders. Nothing in CI may depend on a local model. Keep each
  backend's `timeout_secs` **below** the generator's client timeout: the
  router never cancels a call, and an abandoned one keeps Bionic's single
  slot busy.
- **The generator** is `cv/` (its own `cv/docs/HANDOVER.md`); the
  `/itsaresume` skill covers both. The owner's private notes are in
  `~/.itsaresume/HANDOVER-prive.md`, never here.
- **Defences** are split by attack surface (`scripts/sabotage/*.json`);
  each plan lists in `files` what its defences depend on, held by
  `python scripts/sabotage-select.py --check` (CI, handover job). A PR runs
  the plans its files touch, `main` runs all, in shards (`--shard I/N`).
  **A new defence goes into the plan of its surface, then run the check.**
- **Before a push**: `bash scripts/pre-push.sh` runs the CI's gates for
  what the branch touches (`SKIP_SABOTAGE=1` skips only the sabotage).
- **Traps**: `sabotage.py` needs its plan on the repository's drive (put a
  partial plan in `target/`); removing an import breaks old `dead` lines
  that call it, so rerun the file's defences.

## 1. Decisions never to reverse silently

Changing any of these is a closed question to Nicolas — two options and their
consequences — before any code. Never a quiet decision.

1. **Zero pay-per-use for the owner.** His own requests are never billed
   per token. **Amended by Nicolas 2026-11-24:** customers' requests (the
   premium service, a visitor's own-profile CV) go to Anthropic's API
   (`anthropic-api`, its key in `ANTHROPIC_API_KEY`, never in a file), and
   the router decides it, not a feature: every backend is billed one way
   (subscription, api, free, local, set by its kind), every request says
   its audience (owner by default, or customer), and a customer's request
   only reaches `customer_billing` (the API alone by default; naming a
   backend is no way around). The subscription stays his own use, as
   Anthropic's terms want. Until he sells, `ANTHROPIC_API_KEY=
   fake-key-uses-the-subscription` runs the customer route on the
   subscription (said at start, tests only). Still no credential field in
   any backend. **Nicolas, 2026-11-29:** the LinkedIn trial is free and
   his subscription pays for it: the VM's configuration sets
   `customer_billing = ["subscription", "free", "local"]`; back to
   `["api"]` (with a real key) before the first sale. The code's default
   stays the API alone.
2. **Backends and their order**: Claude Code on Nicolas's Pro/Max plan →
   LM Studio on the XPS 15 (RTX 4070) over Tailscale → a micro-model on the
   Pi 4B or the Freebox Delta VM. The micro-model does light
   sorting/classification only, **never long text generation**.
   Amended by Nicolas 2026-10-14: other **subscription CLIs** may sit
   between Claude and the local model as cloud fallbacks (`gemini-cli` on a
   Google account login; `codex` on a ChatGPT plan next), order set per
   config. Decision 1, amended by Nicolas the same day: **one** key is
   allowed, his Gemini AI Studio key on a project **without billing**
   (`login = "free-tier-key"`), read from the router's environment only
   (`$DATA/gemini.env` on the VM, `~/.itsaresume/gemini.env` on the
   laptop), never in a repository or a config file. Enabling billing on
   that project is the line he holds. Same day, same terms: his OpenAI
   free-tier service-account key (no overage possible), `OPENAI_API_KEY`
   in `openai.env`. Any other key: ask.
3. **`Other` never triggers a fallback.** Only `QuotaExceeded` and
   `Unreachable` hand over to the next backend (ARCHITECTURE explains why).
4. **Rust** for all orchestration and routing logic.
5. **Strict TDD**: a red test committed before the code that turns it green;
   every fallback/error test sabotage-verified, in CI.
6. **Public repository** `SigSegGit/itsaresume`, **AGPL-3.0-or-later**.
7. **No secret, machine name or Tailscale address committed**: real values
   live in `config.local.toml` (ignored); `config.example.toml` has
   placeholders only.
8. **itsaresume only provides inference.** The CV (docx) generator is a
   separate Node.js project; no document generation here, ever.
9. **The journal never contains prompt or answer text**, only lengths. Prompts
   will carry personal CV data.

## 3. Verify a clean tree

```
cargo fmt --all --check
cargo clippy --workspace --all-targets --all-features -- -D warnings
cargo test --workspace --all-targets
RUSTDOCFLAGS="-D warnings" cargo doc --workspace --no-deps --all-features
RUSTFLAGS="-D warnings" python scripts/sabotage.py   # as CI: a sabotage that leaves dead code must still compile
python scripts/check-handover.py
```

## 5. Working rules

- One branch per step or group of steps; never commit on `main`.
- Each feature: `red:` commit (failing test) then `green:` commit.
- PRs merged with **merge commits** (`scripts/merge-when-green.sh`), so the
  red→green order survives in `main`'s history.
- Each fallback/error test gets a defence in `scripts/sabotage/*.json` naming
  the tests that must go red; CI runs them all.
- Before freezing a step: audit with the `rodin` skill if available.
- Docs change in the same commit as the code they describe.
- **A merge that changes what runs on the VM is redeployed by the session**
  (Nicolas, 2026-10-04): cv 3.5's timer (`itsacv-deploy.timer`) brings a
  merge on `main` to the VM within five minutes by itself (check
  `journalctl --user -u itsacv-deploy` there); by hand, `git pull`, then
  `docker compose -f cv/deploy/vm-generator/compose.yaml up -d --build`
  with `DATA` set. A session that cannot reach the VM (a cloud container has neither its
  address nor a key) says so and hands Nicolas the exact permission or
  settings change it needs, built from **his current file read first**
  (other projects' sessions manage permissions too: merge, never replace),
  in one block ready to paste.
- **Sabotage runs on a clean, committed tree, and nothing is edited or
  staged while it runs** (2026-10-04: a `git add -A` during a run committed
  a sabotaged `server.js`; tests run beside it failed for nothing). Start
  it in the background, wait for its end, then edit.

## 8. Ordered steps to the MVP

Tick a step only when it is merged on `main`. 8.0-8.59 are finished and kept
in `HANDOVER-ARCHIVE.md`; the last finished step stays here so the pointer's
`NEXT: done` can be checked. A new step is `- [ ] **8.61**`, written so a
session with no history can run it: files, the red test, the defence.

- [x] **8.61** **The owner's requests never reach a per-token API**
  (2026-11-29 audit, decision 1). `Router::journaled` filtered billings for
  customers only: a configuration listing `anthropic-api` after Claude sent
  the owner's request there once Claude was over quota. Now an owner's
  request skips `Billing::Api`, named or as a fallback, and is refused
  `NotAllowed` ("never a per-token API") when nothing else is left. Test
  `an_owner_request_never_reaches_a_per_token_api` (`tests/audience.rs`),
  defence in `router-billing.json`.

- [x] **8.60** **CI: fewer red rounds, shorter rounds** (2026-11-23, the
  owner: "fix recurrent issues like CI frequent failures"). Measured on the
  last 200 runs: 14 failures, every one a gate nothing ran before the push
  (sabotage 6, the handover job 4, cv tests 3, catalogue 1); cv-sabotage
  took 22-24 minutes, the router's sabotage 16. Now `scripts/pre-push.sh`
  runs the CI's gates for what the branch touches (handover job, cv tests,
  catalogue, fmt, then the sabotage plans `sabotage-select.py` picks;
  `SKIP_SABOTAGE=1` skips only those), and both `sabotage.py` take
  `--shard I/N`: the CI runs 3 router shards and 4 cv shards side by side,
  the required checks `sabotage` and `cv-sabotage` sum them up. Test
  `scripts/test-sabotage-shard.sh`. The hook is installed by the owner
  (writing .git/hooks is his call): see the script's header.

## 9. Deliberately open

- **Contract version**: the request fields `audience` and `image` and
  `/status`'s `customer_budget` came without a contract minor bump
  (`server::CONTRACT` is still 1.1).

- **Gemini output shapes**: success and the empty-response error observed
  (CLI 0.11, key login), and a 503 "high demand" (2026-10-14, now a
  fallback); a real 429 seen on the VM 2026-10-25 (free-tier quota),
  classified `quota_exceeded`, state `limited`: right, no fixture yet. The env scrub in the child
  process has no process test, only the list.
- **8.51 cost a little reasoning**: the twice-written answer was partly the
  model thinking before answering. Without it, SQL from "PostgreSQL expert"
  went `yes` -> `adjacent` on the Ansible DBA offer (3/3). If more such drops show
  up on other offers, the fix belongs in the analysis prompt or in code
  (an expert sub-skill implies its family), not in returning to
  `--json-schema`.
  The code half is done (cv 2.28c, 2026-10-25): a working-level skill that
  the requirement's whole concept holds makes it `yes`.
- **The checks spend a little quota**: at most one tiny request per
  backend per 15 min, none when real traffic answered meanwhile (Claude's
  check is a `claude -p` call on the plan). The check thread has no test of
  its own (`Router::check` has two).
- **The hostile corpus (8.46b) has limits.** French offers only; the PDF
  is not read (layout off in tests: the docx text is); a system prompt
  *translated* or paraphrased into the summary passes (the check is six
  copied words); the canary rule has met no real instruction offer (none
  of the 22 real runs has one), only the corpus.
- **The sabotage selection saves little on source changes** (measured,
  HANDOVER-ARCHIVE.md §0, 2026-10-06): honest import closure makes most `src/` changes run
  nearly every plan. Kept: never narrower than sure comes first.
- **Usage-limit output format unknown.** Classified by `api_error_status`
  429 or a message pattern; an unrecognised limit message is `Other` and stops
  loudly, with the raw message in the error and the journal. Add its fixture
  when seen.
- **Tripwires fire after the call.** A metered call can happen once before
  `apiKeySource` is read. Removing the variables before the spawn is the
  prevention; the tripwire only stops it from repeating.
- **`CLAUDE.md` in parent directories** of the Claude working directory would
  be loaded; none exist today (`C:\Users\SigSeg`, `C:\Users` checked).
- **Docker Desktop sockets on this laptop.** Probable cause, not proved:
  HKCU `Shell Folders\Local AppData` still says `C:\Users\_\AppData\Local`
  (the symlink left by the profile rename) while `User Shell Folders` says
  `C:\Users\SigSeg`; sockets created through the link cannot be reopened.
  Fixing the registry is Nicolas's call (his profile-rename work); until
  then, the workaround of HANDOVER-ARCHIVE.md §2 may be needed after each Docker restart.
- **`docker-smoke.sh` check 4 is not sabotage-verified**: its discrimination
  (key not stripped → tripwire message or 503 timeout) is argued in the
  script, not demonstrated by breaking the image.
- **The system prompt file on disk** (8.15): a crash mid-request leaves it
  in the working directory (since 8.56 its name is skipped, not fatal); its 0600 test runs on Unix only (its
  defence is `unix_only`, verified under WSL and in CI). It sharpens the item above:
  on a shared Unix `/tmp`, another user could own `itsaresume-claude` and swap
  the file before `claude` reads it: closed by 8.20 (the working directory
  must be ours and 0700). `itsaresume complete --system` still takes the text on the
  router's own command line (the caller's choice; `serve` does not).
- **Local sabotage on Windows**: "Endpoint never drains a huge declared
  body" stays green there (seen 2026-09-29, 60 of 61 verified); the Linux CI
  verifies it (PR #10). Not investigated: tiny_http's drain probably does not
  abort on Windows. Trust the CI's sabotage job for that defence.
- **`claude`'s stderr is still quoted** into the error and the journal
  (160 characters, only when stdout is empty), on purpose (8.41): the
  other error texts that could hold model text are lengths since 8.41.
  Also since 8.41: a server answering `{"error": "text"}` (a string, not
  `error.message`) is reported as a length; read that string too if one
  is met (it is the server's text, not the model's).
- **Tokens of a refused answer are not counted** (8.38): an answer the
  router refuses (the billing tripwire, LM Studio's `finish_reason:
  length`) took tokens no journal line reports. Small next to the rest;
  count them if the plan runs out unexplained.
- **The contract (8.37, Rodin)**: any server that omits `contract` passes
  as 1.0 (the ADR's stated cost), at start (8.42) as on each answer; a
  router down at start is not refused, its first answer is checked.
- **Micro-model runtime** (llama.cpp or Ollama, which model) — M2.

## 10. Waiting on Nicolas

Nothing blocks the code; 8.12 is done on the VM (its token is there since
2026-10-01). What only Nicolas can do or decide:

- A manual check of the generator on five new real offers, every bullet
  read against the profile (Rodin, 2026-10-01): the honesty of a plausible
  sentence is measured by no test; what he finds becomes corpus cases.
- After the first week of real use: a look at the account's billing page
  (the overage tripwire detects extra usage after the call it billed).
- **Two closed questions from 2026-10-04** (cv 2.14, 2.16): (1) the same
  offer pasted by a second ESN is answered from the first one's run (no
  model call), which tells the second ESN this offer was tested before:
  keep (saves the quota) or answer each visitor afresh (no trace at all,
  one more generation)? (2) invitation links per ESN exist (cv 2.16,
  `itsacv invite`): keep the anonymous page too (today), or turn
  invite-only on (`CV_FLAGS=--invite-only` in the VM's data `.env`)?
- **Other profiles (cv 4.x), three closed questions** before anything
  public: (a) upload a compiled `profile.json`, or a CV the tool compiles
  (a model call, an unverified profile)? (b) owner only, or visitors too
  (their data in your quota and on your disk)? (c) kept on disk or for the
  session only? 4.1 (owner-only, `--profiles DIR`) needed none of them.
- Once the public instance is up with 2.15: paste its link in LinkedIn or
  a chat once, and say whether the preview shows the banner.
- When the router runs on another machine than the XPS: the XPS's Tailscale
  name in that machine's `config.local.toml` (never committed).
