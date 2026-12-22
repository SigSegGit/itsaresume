<!-- ITSACV-STATE
NEXT: 6.23
TITLE: an invitee who clicks their link again finds their CV, and a failure is seen; then 6.24 to 6.26
WRITTEN-AT: 2026-12-23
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
- **Never open a browser from a test or a script on the owner's Windows PC**
  (2026-12-22): each Edge or Chrome opened on a new profile counts as one
  wrong Windows password (measured; none on a profile used before). Eleven
  per full run, in a loop, locked him out of his session (it locks at 10).
  `test/fixtures/local-browser.js` skips them on Windows and reads the count
  before any launch asked for by hand; the CI runs them on Linux.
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
finished step (1.1 to 6.21) are in `HANDOVER-ARCHIVE.md`.

- [ ] **6.22** (2026-12-22, Rodin on the whole project) **The first
  stranger.** Until ten strangers have had a CV, no step that is not on
  their way (6.23 to 6.26 are) (the figures are in the private handover):
  0. Done 2026-12-22: the front takes 9 MB on the two upload paths.
  1. Rehearsed on the real site 2026-12-22: a 900 kB CV and an offer, the
     PDF in 61 s, nothing invented. Again after each deploy that touches
     their way: `node bin/itsacv.js rehearse <link>` (a link labelled
     "repetition", revoked after); what it says stops them comes first here.
  2. **Waiting on the owner**: he sends the first links (`invite --many`,
     sheet 4), better once 6.23 and 6.24 are deployed.
  3. `invite --funnel` read each session: opened (the page ran, kept in
     `invites.json` by `markOpened`; a preview robot does not count), asked,
     made, opinions; the step where people stop is the next step of this
     section.
- [ ] **6.23 to 6.26** (2026-12-23, the owner: dense PRs, done alone) What
  can still stop a stranger, found by reading the way and the run log. One
  PR each, in this order; if the owner has made his own test (label "Nicolas
  test"), its run, opinion and remarks come first; if not, do not wait.
- [ ] **6.23 Come back, and never fail unseen.**
  a. Measured 2026-12-23: the link clicked again from LinkedIn shows none of
     the visitor's CVs. The cookie is `SameSite=Strict` (`pageToken`,
     `src/server.js`), so a click from another site does not send it and a
     new visitor replaces the first. Make it `Lax`: POSTs stay held by the
     CSRF header. Red test first: the cookie's attribute, then a real
     cross-site click in `test/browser.test.js` (CI only).
  b. The same link on a second device stays a new visitor (another person
     may hold it): say so on the page instead of showing an empty list.
  c. The funnel counts failures by kind (`failure.kind` is in the QA log),
     in `--funnel` and the admin page: today asked minus made is all it says.
  d. A failed run offers "try again" with the files and the offer still in
     the page. Done when each has its defence.
- [ ] **6.24 The LinkedIn PDF, which the page recommends, has no test.**
  a. A generator of invented PDFs laid out as LinkedIn's (side column of
     contact, skills and languages; "Page 1 of 3"; French and English),
     read through `tools/pdftext.py`: name, posts, dates and skills in a
     usable order, the footers gone.
  b. A PDF with no text layer (a scan, a picture) gets its own message.
  c. `rehearse --linkedin` sends that PDF to the real site.
  d. Three invented people outside IT (nurse, accountant, salesperson):
     nothing invented, a full page. The owner's real PDF is a private check.
- [ ] **6.25 Ten people the same evening.** One run at a time on the VM.
  a. A test with ten visitors on a fake router: all served, the wait said
     is the wait lived, none refused by `--max-queued 12` or an IP cap
     shared behind one office address.
  b. The run log holds failures that named one backend only (Groq answer
     truncated, Gemini 503, LM Studio 400): find out whether "auto" tried
     the next one; if not, the router must (its own HANDOVER §8, a red test
     in `tests/`).
  c. Two runs at once only if (a) shows waits over 5 minutes and the VM's
     caps (1 core, 2 GB) hold: measure first.
- [ ] **6.26 On a phone.** Most LinkedIn links are opened there. In
  `test/browser.test.js` (CI only, never on the owner's PC): the whole way
  at 375 px, in French and in English: no sideways scroll, the file picker,
  the progress, the PDF opened, the opinion sent. Fix what it shows.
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
- [ ] **2.5** The owner's profile edits, recompiled (private data, on his
  machine; nothing in the repository).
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
  the Chrome Web Store if the owner wants it (his account, his decision);
  sheet 1 is played by the CI (`test/browser.test.js`).

## 9. Open on purpose

- **The owner's own Bionic use** (2026-10-06, not tested): a visitor's
  local job loads qwen3-coder-next (48 GB) at its first request; if the
  owner is using another model in Bionic then, Bionic's JIT eviction may
  unload his, or memory may run short. Measure before calling it safe.
- The VM deploys whatever `main` holds (3.5): the gate is the CI that a
  merge needs. A failed build leaves the running containers as they
  were; a version that does not answer within 5 minutes is taken back to
  the previous images (3.6). One that answers but is wrong still needs a
  revert on `main`, and a base migrated by the new version is not undone.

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

- **6.22**: ten people to send a link to (sheet 4 of the recette). The site was
  rehearsed on 2026-12-22: ready.

In `~/.itsaresume/HANDOVER-prive.md` (private).
