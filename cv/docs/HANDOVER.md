<!-- ITSACV-STATE
NEXT: 6.5f
TITLE: an analysis takes about 15 s on the laptop (Haiku) and the VM (Sonnet); the owner says if that closes 6.5
WRITTEN-AT: 2026-12-03
-->

# Handover — the CV generator (`cv/`)

Read §0 and §1 only, then act; finished work is in
`HANDOVER-ARCHIVE.md`. The router is the repository root (its own
`docs/HANDOVER.md`). The owner's private notes — his runs, his applications,
the decisions waiting for him, how to reach his machines — are in
`~/.itsaresume/HANDOVER-prive.md`, never in the repository.

## 0. Where things stand (2026-12-02)

Finished steps, the full text of the open ones as written before
2026-11-29 (measures, the owner's rulings) and this section's dated history
are in [HANDOVER-ARCHIVE.md](HANDOVER-ARCHIVE.md), by step number.

- **The product.** An offer pasted in the local page → the router (Claude
  on the owner's subscription first, never billed per token for him) → a
  one-page CV (docx + PDF, ATS-checked; or the A4 page laid out and printed
  by the browser, `/cv.html`) and a qualification report, in about two
  minutes. **The model reads, the code decides** (ADR-3): score and
  qualification (`src/score.js`), each match grounded in the profile
  (`src/coverage.js`), must or nice (`src/importance.js`), the skills
  column, the headline.
- **The public instance** (cv.<domain>) generates on the always-on VM,
  Claude first, the laptop's Bionic through a tunnel when the laptop is on
  (ADR-11); the VM follows `main` by itself (`deploy/vm-generator/`, a
  timer every 5 minutes). Service mode: a visitor brings their own profile
  for one CV, kept 30 minutes; on the VM only invited visitors may
  (`--service-invite-only`, `--per-invite 3`). Those calls are a
  customer's (`asCustomer` in `src/llm.js`): the router bills them to the
  API and caps them a day.
- **Premium** (`premium/`): accounts, credits, Stripe (test mode until the
  owner sells), an admin page (`PREMIUM_ADMINS`): counts, revenue, the
  day's API cost, invitations and their funnel, the backups' state. **No
  new premium feature** until the owner's decisions (sales status, VAT,
  terms of sale; the API when he sells).
- **Outreach**: an invitation link per person (`itsacv invite`, `--many`,
  `--funnel`, `--feedback`, or the admin page), their opinion on each
  finished CV (`$OUT/feedback.jsonl`), the owner's applications tracked
  (`src/applications.js`, `itsacv applications [--csv | --week]`).
- **Models**: Haiku by default while its use is light (`src/models.js`),
  else Sonnet, then the free tiers; the menu follows the router's
  `/status`. Router contract 1.1: `src/llm.js` refuses another major.
- **Manual checks**: what no test can do is a numbered sheet in
  `docs/RECETTE-MANUELLE.md`; a failed sheet becomes a step here.
- **Defences**: every rule has one in `scripts/sabotage/*.json`, one plan
  per attack surface; CI's `cv-sabotage` runs the plans whose `files` a PR
  touches, all of them on `main`. `test/hostile.test.js` runs hostile
  offers through the real pipeline; a new attack goes there as a
  single-field variant.
- **Measured limit**: real offers are few. The labelled corpus
  (`corpus/*.json`) measures the code; `test/corpus.test.js` holds it to
  its known misses.
- Open PRs and CI are facts for `gh`, never for this file: re-derive them.

## 1. Resume cheaply (the owner pays every token)

- Read §0–§1 and the step named in the pointer; nothing else first.
- Tests: `npm test 2>&1 | grep -E "^ℹ (pass|fail)"`; on a failure,
  `grep -A10 "failing tests"`. Sabotage: `grep -E "defence\(s\)|^FAIL"`.
  Never read a whole test, CI or sabotage log.
- CI: the app's PR status tool, not `gh run view --log`. The repository is
  public: CI minutes are not counted, but push when a step is whole, not
  sooner.
- No workflow / multi-agent unless the owner asks.
- Edit source with the Edit/Write tools; Git Bash heredocs eat backslashes.
- The session log lives in `~/.itsaresume/SESSIONS.md` (private), written
  only by `~/.claude/skills/itsaresume/sessions.py`.

## 2. How to run

From the repository root (copy the router binary first: a running one
blocks `cargo test`):

```bash
cp target/debug/itsaresume.exe target/itsaresume-run.exe && ./target/itsaresume-run.exe serve --config sonnet-qwen.local.toml --listen 127.0.0.1:8789
cd cv && node bin/itsacv.js serve --url http://127.0.0.1:8789 --timeout 1800 --out ~/.itsaresume/out
cd cv && bash deploy/laptop/public.sh    # public instance on 8791 + tunnel; settings in ~/.itsaresume/public.env
```

`--timeout` must exceed the sum of the router backends' `timeout_secs`
(sonnet-qwen: 600 + 1100). How to reach the VM front: the private handover.

## 3. Gates before a commit

`npm test` (includes hygiene: no CRLF, no invisible character, every
sabotage anchor present once), `python scripts/sabotage.py <plan>` for new
defences (the plan file must sit on the same drive as the repository),
`python scripts/catalogue.py` then `--check`. A new defence goes into the
plan of its surface, then `python scripts/sabotage-select.py --check`
(from the repository root). A branch and a PR per change.

Traps met, each cost time once:
- Git Bash heredocs eat backslashes: edit such lines with the Edit tool.
- Python on Windows writing in text mode turns LF into CRLF: `newline=""`.
- Literal bidi/invisible characters: build them from code points.
- A new test must be able to fail: run its sabotage before believing it.
- A test name holding a backslash (a `\n` from `JSON.stringify`) is escaped
  by TAP and no sabotage `expect` matches it: keep names free of them.
- A replay (`~/.itsaresume/migrations/runs-replay.mjs`) re-normalizes the
  stored, already normalized analysis: a rule acting on the model's own
  answer cannot show there (the raw answer is not kept; see 2.8).

## 8. Steps

Tick a step only when it is merged on `main` (or, for a manual sheet, when
the owner says it passed). Only open steps are here, NEXT first; each says
what is done, what is left and how to check it. Their history and every
finished step (1.1 to 6.15) are in `HANDOVER-ARCHIVE.md`.

- [ ] **6.4g** (2026-11-19, the owner) **An off-machine copy of the
  premium base, restored once.** Done and deployed: `premium/journal.js`
  (a base a day by `VACUUM INTO`, then a SQLite changeset per 5 minutes
  that saw writes, each an age v1 file for `PREMIUM_BACKUP_RECIPIENTS`, in
  `$DATA/premium/backup`, the last 7 chains kept),
  `deploy/vm-generator/itsanas-premium.sh` (an ITSaNAS account of its own
  syncs that folder), `premium/backup-watch.js` (mails `PREMIUM_ADMINS`
  when copies fall short or go stale; the admin page shows it). **Left, on
  the owner's machines only**: sheet 7 of `docs/RECETTE-MANUELLE.md` (his
  age key made on his PC, its public half in the VM's `$DATA/.env`,
  `docker compose up -d premium`, the script run again, then on his PC
  `node premium/journal-restore.js <folder> <identity> <out.db>` answers
  `"integrity": "ok"`). Tick when it does. Later: when ITSaNAS ships
  `itsanas copies --newest`, `readCopies` in `premium/backup-watch.js`
  becomes a call to it.
- [ ] **6.16** (seen 2026-12-14, an SRE offer run three times) **A named
  product the profile lacks reads "no" or "adjacent" by run.** Dynatrace
  (a must) was `no` twice, then `adjacent` through Prometheus, Grafana,
  ELK (score 54 then 58). Decide by code, as `coverage.js` does for
  names: a requirement naming one product (a `tech:` concept of
  `data/tech.json`) that no profile skill names is `no`, whatever the
  model says; or say why adjacent stands. A test in `test/coverage.test.js`
  with a sabotage line; then rerun one offer three times and compare
  `analysis.json` (`itsacv compare`).
- [~] **2.1** Measure quality. Left: **2.1d**, deferred: the grounding of
  the corpus labels against the synthetic profile (2.7's `relate()`).
  Label the expected grounding in `corpus/` first, or drop the step.
- [ ] **2.5** The owner's profile edits, recompiled (private data, on his
  machine; nothing in the repository).
- [ ] **2.24** (the owner, 2026-10-06) **The A4 page in the browser.**
  Code done (2.24a-d: `GET /api/jobs/:id/page`, `web/cv.html`, `cv.css`,
  `cv.js`). Left: sheet 2 of the recette (Firefox print: one A4 page, the
  colours, no toolbar printed). Known loss, said in the page: the server's
  ATS check of the PDF (the browser prints it, the server never sees it).
- [ ] **2.26** (the owner, 2026-10-13) **Run-to-run variance.** Sonnet
  measured: about 6 points, mostly from the listing. Left: sheet 3 of the
  recette (Bionic at temperature 0, `variance.mjs`, 5 runs); scores that
  still differ become a step here.
- [x] **2.57** (2026-12-02) Encryption work in the owner's profile: his
  answers, compiled (private data); copying it to the VM is his.
- [~] **4.x** (the owner, 2026-10-04: "later") **Another profile than the
  owner's.** Done: 4.1, a profile per job (`serve --profiles DIR`,
  `src/profiles.js`; public mode knows `default` alone). Left, waiting on
  the owner's three closed questions (router HANDOVER §10): (a) upload a
  compiled `profile.json` or a CV the tool compiles; (b) owner only or
  visitors; (c) kept on disk or for the session only. Service mode (6.x)
  already makes one CV from a visitor's own profile, kept 30 minutes.
- [ ] **5.x** (the owner, 2026-10-04) **Matchmaking, N offers × M
  profiles.** Done: 5.1 (`src/matrix.js`, `itsacv matrix`), 5.2a-c
  (`itsacv rank`, `POST /api/rank`, the page's "Classer"; the best-scored
  offer was in the top 3 by coverage in 21 of 21 batches of 7 offers;
  2026-12-02, 10 offers: 91 % of 252 batches, so the filter can drop the
  best one). Left: redo the 5.2c measure once 15 distinct real offers are run
  (`~/.itsaresume/migrations/rank-agree.mjs`, no model call); M profiles
  waits on 4.x.
- [ ] **6.5** (2026-11-19, the owner) **Haiku-first, code-first**: a CV in
  seconds, most of it decided by code. Done: (a) the `claude-haiku`
  backend, Haiku the default while its use is light; (b) Haiku against
  Sonnet on the 10 real offers: 95.2 % requirement agreement, the same
  qualification on all; (d) 2026-12-03, the duration (no prompt of 5k
  tokens keeps the honest rows): Haiku 5.5 thought for 50-75 % of its output
  in spite of `MAX_THINKING_TOKENS=0`, so the router passes `--effort low`
  to a Haiku model. 11 real offers, same listing, two runs each: 28-35 s
  an offer before, 14-16 s after, no refused answer, the same
  qualifications. Of the 163 "yes" both old runs gave, one run lost none,
  the other one row ("formation et conseil aux équipes", which the
  November run had adjacent too); the old setting loses 5 between its own
  two runs. `medium` gains no time. Two slips of the unthinking answers are
  closed by code: the stray `,"` (`extractJson`) and Centreon beside Geneos
  (`data/tech.json`). Replay: `~/.itsaresume/migrations/effort-replay.mjs`.
  Refused earlier, each losing honest "yes" rows or adding noise:
  a code-only listing, a slim catalogue, `noterms`, `offerterms`,
  `nobullets` (`ITSACV_PROMPT`, `src/prompt.js`).
  (e) 2026-12-03: the image's CLI goes from 2.1.162 (`haiku` = 4.5, `sonnet`
  = 4.6) to 2.1.322 (both 5.5), captured in the VM's container first
  (`observed-docker-thinking`; Sonnet does not think). Same 11 offers, Haiku
  4.5: 21 s an offer, one retry, 2 of the 163 "yes" lost and about ten
  given that no other run gives. The pin only moves with a new capture
  (`the_pinned_cli_is_the_one_observed_in_docker`).
  Deployed and checked on the VM the same day. Its `router.toml` has **no
  `claude-haiku` backend**: visitors get Sonnet, now 5.5: three real offers
  through the VM's router in 11-19 s, no stable "yes" lost. Haiku there would
  save quota, not time.
  **Left, (f)**, the owner's answer (§10): is about 15 s enough? Yes: tick
  6.5. No: the output is now the answer itself (1.6-3.3k tokens), so drop or
  shorten its fields, measured with `effort-replay.mjs`.
- [ ] **6.6** (2026-11-19, the owner) Paid CV coaching: a separate product,
  paid apart (not credits), on a stronger model (Sonnet or Opus 5.5): a guided
  session on the profile and a target offer, with a written plan. Price it
  from the measured tokens of a session; keep the honesty rules (the coach
  suggests, the profile is changed by the owner of the profile only).
- [ ] **6.x** (the owner, 2026-11-18) **Service mode**: a job seeker brings
  their own profile, gets one CV for one offer, nothing kept on the server.
  His rules: the Pro plan serves until its rate limit; tests never cost
  money; no paid API until he sells (2026-11-24). Done: 6.1 (server
  `--service`), 6.2 (the add-on, `addon/`), the add-on packed by CI
  (`tools/pack-addon.mjs`, artifact `itsaresume-addon`, README "Browser
  add-on"), 6.3's README screenshots (2026-12-02: the real add-on in a
  headless Edge, an invented offer; no CV was requested). Left, **6.3**:
  sheet 1 of the recette, then the Chrome Web Store if the owner wants it
  (his account, his decision).

## 9. Open on purpose

- **Seen 2026-10-06 on a real offer (both models, private run in
  `~/.itsaresume/out`): requirements matched to the wrong profile skill by
  name.** "stockage" became yes through the skill `p2p` (both runs), "AI"
  through `alerting` (Sonnet), "SRE" through `devops` (the local model);
  each "named like the profile skill" repair keeps that one skill and drops
  the right ones (PostgreSQL, Prometheus...). The local model also scored
  88 where Sonnet scored 70, and a misspelt requirement ("scalarment")
  passed the stated-in-the-offer rule. Not caused by router 8.46: no
  refusal, no leak (links and the recruiter's name absent from both PDFs).
  2.3b-i closed the terms ("stockage", "AI": a term no longer settles a
  requirement); the shortlist is 2.3b-ii.
- **The owner's own Bionic use** (2026-10-06, not tested): a visitor's
  local job loads qwen3-coder-next (48 GB) at its first request; if the
  owner is using another model in Bionic then, Bionic's JIT eviction may
  unload his, or memory may run short. Measure before calling it safe.
- **Calls that fail before an answer count no tokens** (left open by the
  2026-10-05 red team; its fixed items are in the archive).

- The VM deploys whatever `main` holds (3.5): the gate is the CI that a
  merge needs, nothing after it. No rollback but a revert on `main`; a
  failed build leaves the running containers as they were.

- An invitation code rides in the URL (`?i=`): it stays in the visitor's
  history and address bar and in the VM's Caddy access log. 96 random
  bits, revocable at once (2.16); not hidden further on purpose.

- **From 2.28b-iii (2026-10-27), left open on purpose:** (a yes through
  notions-level skills only: closed by 2.60, now adjacent); a name "X (Y)" is read as both concepts, so
  "Sécurité (IA)" is yes through SecOps and the alerting skill although it
  means the security of AI (accepted by the owner on 2026-10-27: nothing
  to change); a model's yes grounded only by a skill's term
  stays yes (leaving terms out of `grounded` lowered honest readings, 13
  real rows); stemming is not derivation ("ordonnanceur" vs
  "ordonnancement" needed explicit labels; prefix matching refused, it
  would make "product" "production"); siblings and bullets are "to verify"
  by design (half weight, a gap when a must).
- The honesty checks cannot judge a plausible sentence made of the profile's
  own words; the owner reads the report, and the tool sends nothing.
- A judged match ("à vérifier") trusts the model at half weight; an injected
  offer could raise the score by at most that, never the qualification.

## 10. Waiting for the owner

- **Before the next deploy (2026-11-29 audit)**: an admin address now has
  to be confirmed, or its account loses the admin page; the owner confirms
  his with the resend link. (Deployed 2026-12-02: premium read-only, Caddy
  2.10.0 hardened in `~/cv-front`, which never follows `main` by itself —
  copy `cv/deploy/vm/{compose.yaml,Caddyfile}` there when they change.)

- **6.4g**: his age key and sheet 7 of the recette (§8).
- **6.5f**: is an analysis in about 15 s (10 s was the aim) enough to close
  the step? Recommended: yes.

In `~/.itsaresume/HANDOVER-prive.md` (private).
