# Handover archive — the CV generator (`cv/`)

What `cv/docs/HANDOVER.md` no longer needs to resume, moved here on
2026-11-29: the dated history of §0 (up to 2026-11-25), every finished
step of §8, the open steps as written before they were shortened (their
measures and the owner's rulings) and the fixed items of §9. The
owner's decisions recorded here still hold. Step numbers are unchanged,
so "HANDOVER 3.1" in a test or a comment is found here.

## 0. History of where things stood (up to 2026-11-25)

- **2026-12-23, 6.23 to 6.26 in one PR, and more** (the owner: "trop peu
  ambitieux", dense PRs that a user sees). **6.23**: the candidate answers the
  offer's gaps, their sentence joins the profile (memory only, 30 minutes) and
  the CV is made again on the same listing, free, once (`POST
  /api/jobs/:id/complete`, `src/complete.js`); the CV's text corrected on the
  A4 page; the cookie `Lax` (the link clicked again from LinkedIn showed no
  CV); CVs made on another device explained; failures by kind and completed CVs
  in the funnel; "try again" on a failed run. **6.24**: the message to the
  recruiter and the interview sheet, by code (`src/kit.js`). **6.25**: the
  LinkedIn PDF ("Page 1 of 3" in a sentence made the honesty check drop it),
  a scan named as one, three invented people outside IT in `rehearse --as`,
  ten people at once in a test. "auto" already tries the next backend: the 21
  logged failures nearly all named one. Two runs at once refused: the router
  peaks at 484 MB of its 1 GB for one. **6.26**: the way at 375 px, in French
  and English, in `test/browser.test.js`. The ban: past 30 attempts an hour
  (the owner), no longer 10.

- **2026-11-25, the premium base journaled, encrypted for the owner**
  (`premium/journal.js`, `premium/age.js`): with `PREMIUM_BACKUP_RECIPIENTS`
  (his `age1…` key, in `$DATA/.env`), a base a day (VACUUM INTO) then a
  SQLite changeset per 5 minutes that saw writes (`createSession`), each an
  age v1 file (X25519, node:crypto only) written once under its final name
  in `$DATA/premium/backup`, the last 7 chains kept; the folder ITSaNAS now
  syncs (`itsanas-premium.sh`). Restore on his machine:
  `node premium/journal-restore.js <folder> <identity> <out.db>`; the
  official `age` opens every file (CI installs it and checks both ways).
  The admin card says the journal's state. 6 tests, 10 defences
  (premium.json). Plain hourly snapshots stay on the VM only. ITSaNAS's
  answer on a "live" mode (2026-11-25, study only): already 10-60 s per
  new file; the blocker is a second always-on holder for the account.

- **2026-11-24, the outreach from the admin page**: the premium admin
  page's "Invitations" card makes a link per person, lists each one's
  funnel (asked, made, opinions, mean, last activity) and its comments,
  copies and revokes (by label only; each action in the admin log).
  `funnelRows`/`outreachOf` (`src/invites.js`) feed it and the CLI's
  `--funnel`; the premium container mounts the generator's `out` folder
  (`--out /data/out --public-host`). 6 tests, 12 defences (premium.json).

- **2026-11-24, what a free CV is worth**: the opinion form asks,
  optionally, what the person would pay (0, 5, 10, 20 or 50 EUR;
  `PRICES`); the admin card shows the mean per invitation, the CLI's
  `--feedback` each one. 1 test, 3 defences.

- **2026-11-24, Haiku's unclosed "fit"** (issue #225): on two real offers
  Haiku left `fit` open, every later key inside it, the root unclosed:
  refused twice. `extractJson` now adds only the missing closers at the
  end; `liftFromFit` (`src/pipeline.js`) moves the answer's own keys found
  under `fit` back to the top (never over one the top has), said in the
  repairs. 2 tests, 5 defences; none of the 18 stored real answers changes.

- **2026-11-24, what customers cost, where the owner looks**: the premium
  admin page's "Coût API du jour" (`GET /api/admin/api-spend`: the router's
  `customer_budget`, `estimateCost` at the paid model's prices, the day's
  real revenue; the router down says so), the local page's header pill;
  never on the public status. 4 tests, 3 defences.

- **2026-11-24, the add-on carries its invitation** (0.3.1): its options
  take the link the owner sent; the code goes with the job (`invite`),
  names that invitation on the server (a revoked or wrong code is
  nobody) and counts on its quota. With `--service-invite-only` the
  add-on's own-profile CV works again for invited people. The router caps
  customers' spend a day (router HANDOVER §0).

- **2026-11-24, customers on the API, free trials red-teamed.** The router
  decides who may spend what (router HANDOVER decision 1): premium's calls
  and a visitor's own-profile runs are a customer's (`asCustomer` in
  `src/llm.js`; an own-profile run takes no hand-picked model), the owner's
  runs his own. Red team of the free trials, each closed with a test and a
  defence: a premium preview needs a confirmed address and has a daily
  ceiling per address (10) and for the site (200, `previewIp`,
  `previewAll`); an invitation gives 3 own-profile CVs whoever opens it
  (`--per-invite`, kept across a deploy); `--service-invite-only` (on, on
  the VM) keeps own-profile CVs for invited visitors (the add-on's service
  mode then needs an invitation too: left open). Applications: a contact
  and a channel each, `itsacv applications --week`, a follow-up draft from
  the facts only (no model; "Brouillon de relance"), `itsacv invite
  --funnel` per invitation (asked, made, opinions, last activity).

- **2026-11-24, applications tracked** (`src/applications.js`): every run
  folder is an application; the owner's page shows "Mes candidatures"
  (status: to send, sent, interview, offer received, rejected; a note; a
  filter; sent per week over eight weeks; CSV export). Kept in the run
  folder (`application.json`, the day first sent stays), so a restart
  loses nothing; never in public. 8 tests, 7 defences (content.json).
  Then: "À relancer" on what was sent over 7 days ago with no news, the
  card's counts (sent, interviews and their rate, follow-ups), each
  row's CV (PDF, Word; never another file of the run), and
  `itsacv applications [--csv]` in the terminal. 4 tests, 4 defences.

- **2026-11-24, after a Rodin review**: the premium gets no new feature
  until the owner's decisions (sales status, VAT, terms of sale; the API
  when he sells). What serves now is his outreach: a free CV for people met
  on LinkedIn through an invitation link, their opinion kept
  (`POST /api/jobs/:id/feedback`, `$OUT/feedback.jsonl`, "Votre avis sur ce
  CV" on each finished card). `itsacv invite --feedback` reads them per
  invitation; `--many FILE` makes one link per line; an invited visitor
  lands on "Mon propre profil" (the status says `invited`, never the
  label); the owner's page lists the opinions ("Avis reçus",
  `GET /api/feedback`, 404 in public). The A4 page says which offer
  keywords the visible CV holds and copies the CV as plain text. The A4 page follows the palette (4.x); role
  names are no longer asked (2.22). Every manual step is now a numbered
  sheet in `docs/RECETTE-MANUELLE.md` (add-on, Firefox print, Bionic
  variance, an invitation's whole journey, Stripe test mode, SMTP, 6.4g).
  A visitor brings their own profile from the public page too (service
  mode: the status says `service`, the page shows "Mon propre profil",
  files only, never links), so a person met on LinkedIn needs no add-on.
  6.5(c) measured: a listing by code alone finds 92 % of the corpus labels
  but lists 849 names for 246 (3.5x noise, each a scored row): refused.

- **2026-11-23, 6.13 and 6.14**: each premium account lists its orders
  with a receipt; Stripe's refunds, expired Checkouts and delayed methods
  are handled from their signed events; the invitations file has a lock.

- **2026-11-23, 2.62 a linear docx template** (`templates/linear.docx`,
  built by `tools/linear-template.mjs`): one column like the owner's own
  CV, chosen with `--template linear` or the page's "Présentation"
  select; palettes recolour it; Word fits it to one page as the other.

- **2026-11-20, one PR for 6.7, 6.8 and 6.4g's code**: four markets (EUR,
  GBP, USD, CHF) and every page in French and English (`web/i18n.js`, the
  French text is the key); the English privacy notice defers to the French.
  An admin page on premium (`PREMIUM_ADMINS`): counts, integrity, revenue,
  snapshots, accounts, logged credit changes. The snapshots' ITSaNAS
  account is a script the owner runs on the VM (he types the passphrase,
  keeps the 24 words); `premium/restore-check.js` proves a synced copy.
  The public page links premium; the premium page puts the add-on forward.

- **2026-11-19, 2.61 the A4 page's options** (`web/cv.js`, the owner's ask
  before publishing): a toolbar on `/cv.html` (and the same names in its
  address: `layout=linear|columns`, `highlight=0-3`, `detail=1-3`,
  `pages=1|2`) re-lays the page with no model call. Highlight bolds the
  offer's keywords (`page.keywords`, profile names only): first on the page,
  first per block, or everywhere (tinted). Detail 1 keeps two items per
  experience and no Env line; 3 lifts the reference cap and adds a
  "Keywords:" line of the offer keywords the experience already says.
  Two pages only when one page leaves ranked items out, else a notice. The
  docx is unchanged (two-column template, its own one-or-two-page rule).

- **2026-11-18, one PR for 2.43-2.45**: the score is capped at 30 when
  the title's lead technology is missed or the post is junior for a
  senior profile (the four far-IT corpus offers went from 36-52 to 30,
  nothing else moved on the VM's 22 real titles), and says why; the
  public site keeps its caps, bans, visitors and their finished CVs
  across a deploy; a failed VM build backs off and images are pruned.
  The compact prompt is measured and stays on (2.25e closed).

- **2026-11-06, cv.<domain> repaired twice**: the VM mounted `profile.json`
  alone, so a replaced profile was never seen and every run failed its quote
  check (#152, PR #153: the profile and its sources are one mounted folder,
  `$DATA/profile/`); the restart then lost the open pages' visitors, "a
  missing or wrong CSRF token" (#154, PR #155: a token sent as header and as
  its own cookie is adopted again). Both merged and deployed. 2.31a (name a
  run before, rename it after) is PR #156; 2.31b (comparison) is next.

- **2.28b-iv (2026-10-29), with Claude only** (Bionic off that evening):
  the compare on the Ansible DBA offer and one real run each of the two
  newest offers (Ansible DBA 100/100, 0.87 page; AI SRE 70/100).
  One wrong row: "déploiement des applications" was adjacent against GitLab
  CI and Jenkins; now a `tech:cicd` phrasing (test + defence). Replayed on
  every real run: only the two AI SRE runs change (70 → 80), nothing else.

- **The profile decides, not the model's first verdict (2.28b-iii,
  2026-10-27, the owner's ask)**: `src/coverage.js` answers each skill
  requirement from the whole profile and only raises the model's verdict:
  concepts held by a name or an alias (yes at working+, generic words
  aside), the skills' own names/aliases/terms, a practised sibling tool or
  a bullet (adjacent, to verify). "no" is left for what the profile lacks
  and the never list. Measured: on 229 distinct real rows 26 raised, none
  lowered; on 267 offer phrasings with the real profile, 84 "no" became 16
  (the rest absent from the v4). The owner's `same` rulings place their
  skill on a concept (alerting = AI, his decision of 2026-10-27).
- **MVP works end to end**: an offer pasted in the local page → the router
  (Claude on the owner's subscription, a local model as fallback; never
  billed per token, ADR-8) → a one-page CV (docx + PDF, ATS-checked) and a
  qualification report, in about 2 minutes. The public instance
  (cv.<domain>) generates on the always-on VM, Claude first, the laptop's
  Bionic through a tunnel when the laptop is on (ADR-11); the VM follows
  `main` by itself (3.5, timer installed 2026-10-05).
- **2.24 done 2026-10-13** (browser fill 0.95-1.00 on the 26 runs).
- **2.25 batch done 2026-10-13** (one PR): owner-ruled and mined links
  (`src/links.js`), the shortlist and a compact catalogue **behind
  `ITSACV_PROMPT`** (on by default since 2.25d, 2026-11-12; `ITSACV_PROMPT=off` for the whole prompt), 2.22d measured, 5.1
  coverage matrix in code (Spearman 0.62 vs the pipeline's score).
- **Order set by the owner (2026-10-06)**: 2.24 (the A4 page laid out and
  printed by the browser, docx kept as an option), then 2.25 (a shorter
  prompt through standard profiles), then 2.22c. A local model on the Pi
  or the VM is not wanted now: Claude then Bionic is enough.
- **Moved on 2026-09-30** from the private `itsaresume-cv` repository into
  `cv/` of the public `itsaresume` repository, as a fresh history (the
  private repository, archived, keeps the past; the owner's data never was
  in either).
- **The model reads, the code decides** (ADR-3). After the model's reading,
  code settles: the score and the qualification (`score.js`); each match's
  grounding in the profile's names and concepts (ESCO + `data/tech.json`: a
  pick the requirement's concept holds is grounded, a "no" whose concept
  holds profile skills is adjacent, skills are placed on whole labels);
  certifications (the profile's own lines, never a skill), languages and
  their level, migrations (the target only), personal qualities; must or
  nice where the offer gives a cue (`importance.js`); the skills column
  (every met visible skill); the headline (a must the page would not show
  brings the profile title naming it); short missions (only what the main
  missions leave open). "Before any model" (a shortlist to the model for
  what code cannot settle) is step 2.3b-ii; a skill's term no longer
  settles a requirement (2.3b-i). The analysis call's schema
  (closed ids) was measured (2.3a): no gain on Sonnet, a loss on the local
  model, so it is not sent.
- **Measured limit**: real offers are few (three distinct ones). Since
  2.1a, a labelled corpus (`corpus/*.json`: 8 synthetic offers, 75
  requirements labelled must/nice by a human reader, names the offer
  excludes) measures the code. After 2.1b `importanceIn` is right on 39,
  silent on 36 (no cue: the model decides), wrong on 0; a label it gets
  wrong must say so (`known`), `test/corpus.test.js` holds the code to
  exactly that list. The listing model (Bionic) finds 84-88 % of the labels
  and dropped whole "Nice to have" lists (2.1c); with the floor of 2.1e,
  92 % (69/75). Sonnet lists 75/75 (100 %), 5-16 s an offer.
- 2026-10-04: tokens per job in `qa-log.jsonl`, Claude and local apart
  (2.13); a public job readable by its own visitor only (2.14); favicon
  and link preview (2.15). Later, written as steps: another profile (4.x),
  matchmaking (5.x).
- 2026-10-05/06 (2.18-2.21, router 8.42-8.44): the model menu follows the
  router's `/status` (Claude by default while its use is light; the local
  model greyed when the laptop is off, offered "en veille" when it is on,
  then woken by `deploy/laptop/wake-watcher.sh` and the job waits); one
  tunnel at a time; two lanes (Claude, local) with the queue place shown.
  Verified live: a sleeping local model woken from the public page, a CV in
  434 s. The laptop runs its scripts from `~/.itsaresume/bin/` (a copy).
- The router contract is 1.1 (router 8.37, 8.43): `src/llm.js` refuses
  another major and reads no `contract` as 1.0; `serve()` checks it at
  start.
- `complete({kind})` marks a call `classify` (router 8.36); none is marked:
  `scripts/measure-split.mjs` gives the split Sonnet 14/14, the local model
  7/14.
- 2.22 (the owner, 2026-10-06): refining the profile from the app. A
  requirement no profile skill meets becomes a question; his "yes" (level,
  one sentence) joins the profile through `answers.json` (2.22a done);
  `itsacv questions` lists them (2.22b done: 36 on the 26 real runs); the local form (2.22c done 2026-10-13, ahead of 2.25 in the owner's order; its links are 2.22c-link), the measure (2.22d)
  follow. 2.3b-ii's shortlist then comes, as a hint, never a lock.
- 471 tests; every defence is sabotage-verified (`scripts/sabotage/*.json`,
  one plan per attack surface since router 8.46: injection, guard, public,
  http, billing, laptop, deploy, content; CI job `cv-sabotage` runs the
  plans whose `files` a PR touches, all of them on `main`).
- `test/hostile.test.js` (router 8.46b): hostile offers through the real
  pipeline and the public page with an obedient model; five leaks found
  and closed (#89-#93). A new attack goes there as a single-field variant.
- Open PRs and CI are facts for `gh`, never for this file: re-derive them.

## 8. Finished steps

- [x] **1.1** Publish, CI, issues (private, 2026-09-24); moved public
  2026-09-30 (§0).
- [x] **2.2** Sonnet measured (ADR-2). The local model alone, 2026-09-30:
  one synthetic offer (`corpus/fr-sre-banque.json`) end to end through a
  Bionic-only router (`qwen3-coder-next`): 239 s, first attempt valid,
  0.91 page, ATS ok, `raw.json` holding the two calls. The fallback is
  usable, at about the time Sonnet took per offer.
- [x] **2.3** Router contract: structured output, a model per call (router
  M3). A model per call: done (router 8.22, cv 8.23). Structured output:
  the router takes a schema (8.24) and the client sends one when asked
  (8.25, `complete({schema})`, `listRequirements({structured})`,
  `measure-listing.mjs --schema`). **Measured, 2026-09-30, three runs
  each: with the listing schema the local model finds 61-66/75, without
  68-70/75; Sonnet 75/75 either way. So the listing does not send it by
  default.**
  - [x] **2.3a** (2026-10-06) The analysis call's schema: `analysisSchema()`
    (src/prompt.js) closes skill, bullet, experience, group, title and
    fact ids to the catalogue; `analyse({structured})` sends it, off by
    default (2 tests, 5 defences). Measured with
    `scripts/measure-analysis.mjs` on the corpus, real profile: Sonnet
    74/75 labels, 0 retry, 0 refusal with or without it; verdicts
    unchanged on 80/83 with it against 82/85 between two plain runs (noise);
    scores move as much between two plain runs. The local model: without,
    65/75, 8/8 passed, 1 retry, 47 min; with, of the 6 offers run while the
    router was up, 3 passed (each on its second attempt; labels 4/7, 7/9,
    9/9 against 5/7, 7/9, 9/9 without), 1 refused invalid, 2 lost to Bionic
    (peer disconnected, global timeout; whether the schema caused them is
    not shown). **Verdict: not sent, for either model**: no gain on Sonnet,
    a loss on the local model. The measure stays for a later model.
  - [x] **2.3b** Carries 2.7's step (5): the code settles each requirement
    it can *before* the model, and only the rest goes to a narrow question
    with a shortlist ("which of these skills, or none"), maybe read as
    option probabilities (ADR-10). `relate()` in `src/lexicon.js` is its
    building block and has no production caller yet. Start from §9's
    wrong-skill matches (2026-10-06: "stockage" through `p2p`, "AI" through
    `alerting`, "SRE" through `devops`): red tests on those names with the
    synthetic profile, then the code rule; replay the real runs
    (`~/.itsaresume/migrations/rules-replay.mjs`) before shipping.
    - [x] **2.3b-i** (2026-10-06) Cause of "stockage"/"AI": the whole-name
      rule in `normalize.js` read a skill's *terms* as names, settled the
      requirement with that skill alone and dropped the model's. Now names
      and aliases only (one map, `byIdentity`, for whole names and parts).
      Replayed on the 26 real runs, old code vs new, on the raw answers
      (`raw.json` + `offer.txt`): 3 rows change; both 2026-10-06 runs keep
      Prometheus, Grafana, ELK… beside alerting; an old run's "Conteneurs"
      goes yes → adjacent (a docker term; grounding decides). "SRE" →
      `devops` is unchanged: SRE is an alias the v4 gives (a profile
      question, §10, not code).
    - [x] **2.3b-ii** (code 2026-10-13, opt-in `ITSACV_PROMPT=shortlist`
      until 2.25c) The shortlist: for a requirement no name settles,
      `relate()` gives the candidate skills and they are offered to the
      model first ("which of these, or none"). **Not a lock** (the owner,
      2026-10-06: "pas un matching artificiellement bas à cause d'un
      verrouillage"): a pick outside the shortlist is kept when the
      existing grounding keeps it (yes / adjacent as today); the shortlist
      adds candidates, never removes one. Red tests first on the synthetic
      profile, including a pick outside the shortlist that stays met;
      replay as in 2.3b-i before shipping, and the replay must show, row by
      row, no yes → no without a named reason. What stays "no" for want of
      a profile skill feeds 2.22's questions, not a lower bar.
- [x] **2.4** Public go-live (2026-09-28). Not checked by an agent: one
  offer end to end from a phone on 4G (the owner).
- [x] **2.4b** Manual QA (2026-10-02): the page picks the model per run
  (auto = the router's order, Claude alone, the local AI alone; `src/qa.js`
  maps them to the router's backend names), a hand-picked model is never
  answered from a reused run, and every run (reused ones too) appends one
  JSON line to `<out>/qa-log.jsonl`: offer, model, entry point (`vm` when
  the public name was used, else `laptop`), backend, attempts, step times,
  outcome, fit and the model's analysis. The entry point is the URL opened,
  not a choice: both run on the laptop. The owner reads the log; a study of
  it comes before any change of model or prompt.
- [x] **2.4c** (2026-10-04) A requirement whose every part, before any
  parenthesis, is a profile skill's name or alias ("Fortinet / FortiGate",
  "HA (haute disponibilité réseau)") is met by those skills; a term is too
  loose ("Sécurité (IA)" is not SecOps), one unnamed part leaves it. Measured
  on the 27 real runs: one change ("Prometheus / Grafana" gains Grafana).
  Same day: soft skills (pair work) are qualities and administrative
  conditions are to confirm, never "non" (#65).
- [x] **2.6** must/nice decided by code from the offer's cues (2026-09-29;
  `src/importance.js`, 9 defences). No real offer changed: the ones at hand
  hold almost no cue.
- [x] **2.7** Closed 2026-09-29 under what it delivered — deterministic
  checks and repairs after the model's reading — with 2.7a–h: concept
  membership grounds a pick and skills sit on whole labels (c), the
  must-stay-no set: certifications, migrations, NoSQL (d), language level
  (e), short missions and an unshown must (f), the skills column (g), the
  check under its name (h); a–b were private data.
- [x] **2.8** Keep the model's raw answer in the run directory
  (`raw.json`), so a replay can test rules acting on it (found 2026-09-29).
  Done 2026-09-30: `analyse()` records every call (`step`, `backend`,
  `text`, in order), `tailorOffer` writes `raw.json`; 1 test, 3 defences.
  Rejected runs still keep only `rejected-attempt-N.txt`.
- [x] **2.1g** (2026-09-30, found on a real offer) Languages an offer lists
  together ("trilingual (English, Spanish, and French or Italian)") were
  merged as examples into one row no longer read as a language, and the run
  was refused twice. Fixed: a language the profile names is never merged
  (`mergeExamples`); the rerun passed first time (126 s, 0.94 page, ATS
  ok); replays of past runs unchanged; one test, one defence.
- [x] **2.10** Near-duplicate rows count a must twice, seen on the same
  real run: (a) "IIS web server" and "Apache web server" stay beside the
  merged "NGINX / Tomcat / IIS / Apache" (a row naming a group member plus
  generic words is not folded into the group); (b) the listing's "Customer
  meetings" is added as an unmet must beside the analysed "Customer-facing
  meetings" (`mergeListed` matches exact names only). Fold (a) into the
  group when the row names one member and nothing but generic words
  ("web server"); for (b) match a listed name to an analysed one when
  either `statedIn` the other by content words. Red tests from those
  names; replay the real runs; rerun the offer and compare the score.
  Done 2026-09-30: (a) a row is read in an enumeration without its
  category words (`core()` in normalize.js); (b) a listed name whose every
  content-word stem one analysed row holds is not added (`mergeListed`).
  Three tests, three defences. The real run replayed from its `raw.json`
  (no model call, 2.8's purpose): 36 → 42, the web servers one gap, the
  duplicate "Customer meetings" gone; past runs' replays unchanged. Replay
  script: `~/.itsaresume/migrations/raw-replay.mjs <run dir>`.
- [x] **2.12** (2026-10-01) Red team of the 2026-09-30 work, every finding
  reproduced then fixed red/green with a defence: a denial judged per clause
  ("Terraform est obligatoire, Kubernetes n'est pas requis" no longer drops
  Terraform); a nice header ends at a blank or plain line; certifications
  never merged as examples; a listed must not absorbed by a longer or a nice
  row (SQL / SQL Server); "ASP.NET" a name, not a link; `pending` validated;
  public mode hides the evidence verdicts, the truth document, repairs and
  raw errors. Also the flaky server test (1 in 30): a declared oversize up
  to the drain limit is drained before its 413 (0 in 40 since).
- [x] **2.11** (2026-10-01) A gap the owner has not settled yet is a profile
  question, not a proved lack: the profile may carry `pending` (names that
  wait for his confirmation; compiled privately by
  `~/.itsaresume/migrations/2026-10-01-pending.py`, run after the v4 and
  addendum scripts), and the report marks such a gap "waiting for your
  confirmation" and counts them. Two tests, two defences. On the real Palo
  Alto run: "Windows Server administration" marked.
- [x] **2.9** The crude stem (`stem = word.slice(0, 6)` in `src/text.js`,
  copied in `src/evidence.js`) makes "product" and "production", "config"
  and "configuration", "develop" and "developer" one word: a requirement
  "Product ownership" is then "stated" by "production" (`statedIn`), and a
  bullet quoting "production" backs "product" (`evidence.js`). A stem that
  strips known endings (FR/EN: -s, -es, -tion(s), -ment(s), -er, -ing,
  -ed, -é(e)(s)...) and never shortens a word below its root. Red tests:
  "product"/"production" differ; "déploiement"/"déploiements",
  "deploy"/"deployed"/"deploying" stay one; replay the real runs
  (`runs-replay.mjs`, `rules-replay.mjs`) and list every changed verdict
  before shipping. Done 2026-09-30: `stem()` in `src/text.js` strips a
  plural then one ending of a table (`-ation`/`-ated`/`-ateur`/`-ator` meet
  at `-at`; roots keep 4 letters), `evidence.js` uses it; 19 cases, 4
  defences (`scripts/sabotage/stem.json`). Replay of the real runs: one
  verdict changed, the intended one ("product engineering" is no longer
  grounded by prod-ops: 20 → 17 on a run already not qualified); the first
  try also broke "Architectes"/architecture and "expérimenté"/expérience,
  kept since with their endings and tests. Profile provenance: 0 errors.
  The replay scripts' static imports were fixed (`CV_SRC`, dynamic).
- [x] **2.13** (2026-10-04, asked by the owner) Tokens traced on the
  server, Claude and the local model apart. The router journals each
  answer's `usage` and `stats` sums it per backend (router 8.38); its HTTP
  answer carries it (8.39); the client keeps it, the server counts every
  answer of a job (`addTokens`, `counted` in `src/llm.js`) into
  `qa-log.jsonl` as `tokens` per backend (`calls`, `input`, `output`,
  `cache_read`, `cache_creation`), a failed job's included, never in the
  page. `scripts/sabotage/tokens.json`. `/api/split` (owner only) is not
  counted per job: its tokens are in the router's journal only.
- [x] **2.14** (2026-10-04, asked by the owner: an ESN must not see what
  another tested) In public mode a job's detail and files were served to
  anyone holding its id (the list was already per visitor). Now only to
  its visitor: the page's header, or the cookie alone for a download link;
  404 to anyone else. Left as is: the same offer pasted by another visitor
  is answered from the earlier run (`reuse`), which tells them only that
  this offer was seen before, with the owner's CV they would get anyway.
- [x] **2.15** (2026-10-04, the owner: "a site with no favicon or banner")
  `web/favicon.svg`, `/favicon.ico` and the touch icon (PNG), Open Graph
  and Twitter tags whose image is `https://<public host>/banner.png`
  (1200×630). Rendered from `tools/brand/` by `tools/brand/render.sh`
  (`chromium-headless-shell`; a full Chromium in headless mode crops the
  viewport). Not checked: how LinkedIn or WhatsApp actually render the
  preview (needs the public instance up: the owner pastes the link once).
- [x] **2.16** (Rodin, 2026-10-04) **Name who consumes.** 2.13 traces
  tokens per *visitor*, a random token: the log cannot say which ESN spent
  what. Proposed in session, not yet answered by the owner: invitation
  links, one per ESN, made by the owner (`itsacv invite <label>` prints
  `https://<host>/?i=<code>`; codes in `<out>/invites.json`, owner only).
  A page opened with a valid code binds its visitor to the label; the QA
  log line gets `invite: <label>`; with `--invite-only`, a page without a
  valid code can read but not generate (403 on `POST /api/jobs`). No
  password, no account. Red tests in `test/server.test.js`: a code binds
  the label into the log line; an unknown or revoked code is no
  invitation; two invitees still see only their own jobs (2.14 holds);
  `--invite-only` refuses a job without one. Sabotage: the label dropped
  from the log; the invite-only check bypassed. Done 2026-10-04 without
  settling the owner's question: invite-only is a flag (`--invite-only`,
  on the VM `CV_FLAGS=--invite-only` in the data `.env`), off by default,
  so the anonymous page stays as today until the owner turns it on.
  `src/invites.js`, `itsacv invite` (`--list`, `--revoke`), the code read
  again at each job (a revocation holds at once, no restart). Rodin: the
  label was worth nothing without a reader, so `itsacv invite --usage`
  prints, per label, the jobs (reused, failed) and the tokens per backend
  from `qa-log.jsonl`. Ten tests, eleven defences
  (`scripts/sabotage/invitations.json`). Not done: the page does not say
  "on invitation" before a refused click.
- [x] **4.x** (the owner, 2026-11-14: "comparer une offre à un autre
  profil … importer un profil standard ou LinkedIn … un addon LinkedIn :
  un employeur trouve des profils pour son offre, une personne trouve une
  offre et génère le CV") **Other profiles, and the LinkedIn add-on**
  (ADR-12). Steps:
  - [x] **4.2** `src/import.js` `fromJsonResume(resume)` -> profile, and
    `itsacv import <resume.json> [--id ID] [--profiles DIR]` writing
    `DIR/<id>.json` (default `~/.itsaresume/profiles`), checked by
    `validateProfile` before it is written. Mapping: `basics` -> identity
    (missing email/phone: "—", listed in `to_confirm`); `work[]` ->
    experiences (all `main`, newest first, `startDate`/`endDate` as
    "MM/YYYY"), one bullet per highlight, else the summary, else
    "position — company"; each bullet cites the skills it names
    (`mentions`); `skills[]` -> a group per entry, its name and keywords as
    skills, level from the entry's words (master/expert -> expert,
    advanced -> proficient, intermediate -> working, beginner/basic ->
    notions, none -> working and listed); `education`, `certificates`,
    `languages` as lines. One language in, the same text in fr and en.
    Red tests on a fictional resume; defences on "no invented bullet" and
    the level default.
  - [x] **4.3** LinkedIn export: `fromLinkedInExport(files)` (CSV by name,
    from a folder or a ZIP) -> JSON Resume -> 4.2. Positions -> work
    (description split into highlights by line), Skills -> one skill group,
    Profile -> basics (headline as label, summary), Email Addresses ->
    email. Red tests on fictional CSVs with LinkedIn's real headers.
  - [x] **4.4** Employer side: `itsacv match <offer.txt> [--profiles DIR]
    [--top K] [--run]`: the offer's listing (cached), `coverage` of each
    profile, best first; with `--run`, `tailor` for the top K profiles.
    Reuses `rank` (5.2a) with the roles swapped.
  - [x] **4.5** The page: import a JSON Resume or LinkedIn export (owner's
    page only), pick it as the profile; "Classer les profils" for one
    offer. Public page: none until the owner rules on 4.1 (b), (c).
  - [x] **4.6** The add-on: a Manifest V3 extension (`addon/`), one button
    on a job page sends the page's offer text (or the user's selection) to
    the generator's URL set in its options; nothing read in the
    background, no profile page. Spec and a manual test first; the store
    listing is the owner's.
  Done 2026-11-14 (one PR): `src/import.js` (`fromJsonResume`,
  `parseCsv`, `linkedInToJsonResume`, `fromLinkedInExport`/`Files`,
  `writeProfile`), `itsacv import`, `itsacv match`, `rank.js` shared
  `rankBy`/`listingOf` (offers and profiles ranked by one helper), `POST
  /api/match` and `/api/profiles` (owner only, LinkedIn's CSV names only),
  the page's import and "Classer les profils", `cv/addon/` (MV3, activeTab,
  copies the offer and opens the generator). 13 tests, 9 defences. Not
  done: a ZIP export (unzip it first), the add-on loaded in a real browser
  (load `cv/addon` unpacked: chrome://extensions, developer mode), a real
  LinkedIn export tried. **4.7 done 2026-11-14**: `serve --addon-origin
  chrome-extension://<id>` with `ITSACV_ADDON_KEY` (48+ chars): that origin
  and key may `POST /api/jobs` only (owner's page, never public); the
  add-on's options take the URL and the key, grant that host on save
  (`optional_host_permissions`), and post the offer, else copy it. 2 tests,
  1 defence, 2 anchors moved.
  - [x] **4.8-4.11** (the owner, 2026-11-14: "à chaque run, on choisit
    les données sources … et l'offre … score + court rapport, CV idéal si
    > 75 %; pas de conservation, pas de RGPD"; "deux onglets pour ne pas
    perdre le mode actuel") Done: `src/sources.js` (`readSource`: JSON
    Resume, LinkedIn folder/ZIP, docx, pdf, text, link; `readOffer`;
    `mergeResumes`; `profileFromTexts`: the model reads free text, code
    keeps only highlights found word for word and skills the text names;
    `profileFromSources`), `loadedFrom` and `tailorOffer({ minScore })` in
    `src/run.js`, `itsacv fit <source>... --offer <text|file|link>
    [--threshold 75]`, `POST /api/jobs` with `sources` (base64), `links`,
    `threshold` (owner only), sources in a temp folder removed after the
    run, an offer given as a link fetched (owner only), the page's two
    tabs "Mon profil" / "Sources du run". 7 tests, 3 defences.
  - [x] **4.12** Templates and colour palettes for the CV, one default
    (the owner, 2026-11-14). Done 2026-11-15: `src/style.js` (`PALETTES`
    marine (default, the template as drawn), bordeaux, foret, ardoise,
    graphite; `recolour` swaps the template's three drawn colours in
    document, styles and theme; `listTemplates` = `templates/*.docx`, the
    default `two-column`; `resolveStyle`), `render(model, style)`,
    `tailorOffer({ style })`, `--template`/`--palette` (tailor, fit), `POST
    /api/jobs` `style` (400 when unknown), `/api/status` `styles`, the
    page's "Présentation" selects. 3 tests, 2 defences. Next for 4.x: a
    second template (a one-column .docx with the same tags, made in Word
    by the owner or from two-column with `tools/templatize.py`; done as
    2.62); the A4 browser page follows the palette since 2026-11-24 (the
    run's own, or the page's "Couleurs" select; `?palette=`).
- [x] **2.17** (2026-10-05, the owner, laptop off, public page on the VM)
  Two bugs. (1) A recruiter's LinkedIn approach (SRE senior) was refused
  as "not an offer": `looksLikeOffer` matched words exactly, so "rôle",
  "techniques", "postes" missed "role", "technique", "poste"; one hit, not
  four. Offer words are now compared stem to stem, accents removed, and
  the list holds the hiring verbs (recruter, rejoindre, opportunité,
  hiring, join). (2) The public page showed an empty "Profil" select:
  `.model { display: block }` beat the `hidden` attribute; a global
  `[hidden] { display: none !important; }` now wins. Two tests, two new
  defences, one rewritten (`intake.json`, `web.json`). Not done on
  purpose: a visitor's own profile upload on the public page is 4.1's
  question (a), still the owner's.
- [x] **2.18** (2026-10-05, the owner: "the menu must follow what is
  available") The model menu follows the router's `GET /status` (router
  8.43): `src/models.js` (`modelMenu`) greys a model that cannot answer
  with its own French note, never a router reason; the local model, when
  it can answer, is the default (loaded, or "chargé à la demande, 1 à 2
  min de plus"), else auto, else nothing and no generation; Claude after
  a limit is off for an hour, then offered again with the time it was
  seen; router down: "routeur injoignable"; a router without `/status`
  leaves the menu as it was. The page refreshes it every 30 s and when
  the menu is opened. Also: the VM compose health-checks the router on
  8789 (the image asks 8787: Docker called it unhealthy), and
  `deploy/laptop/bionic-tunnel.sh` starts Bionic's server before each
  round (`BIONIC_LMS` in `~/.itsaresume/public.env`). Owner's decision
  (A): a public generation may wake the local model; never at page load,
  never when Claude alone is chosen; Bionic unloads it after an idle
  hour. 10 tests, 9 defences (`models.json`, `runtime.json`); the tunnel
  test runs on Linux only (POSIX fakes; verified under WSL and in CI).
- [x] **2.19** (2026-10-05, the owner after Rodin: "Claude by default
  while my use is light; no Bionic at boot, wake it on demand; tell the
  visitor what was done, never make them retype the offer") The default
  is Claude while its last answer said `allowed` (router 8.44), else the
  local model when it can answer, else auto. The laptop runs only
  `deploy/laptop/wake-watcher.sh` at logon (`wake-watcher.vbs`, no
  window): one SSH call a minute marks it seen in `<out>/wake/` and takes
  a wake request. A laptop seen within 3 min whose model sleeps is offered
  ("en veille : réveil à l'envoi"); a job for it leaves the request,
  shows the step "Réveil de l'IA locale" with what was done, waits up to
  6 min (`src/wake.js`), then runs: the offer is never typed again. Not
  seen: "portable éteint ou hors ligne". 8 tests, 10 defences
  (`models.json`, `runtime.json`; watcher ones verified under WSL and in
  CI, POSIX fakes).
- [x] **2.20** (2026-10-06, seen live) **One tunnel at a time.** Four
  `bionic-tunnel.sh` ran at once (session tasks whose shells were stopped,
  not their scripts; an orphan `ssh` kept the forward): each round freed
  the VM's ports (`fuser -k`, which works since `psmisc` was installed on
  the VM), cutting the others and restarting Bionic, and the owner's local
  jobs failed "Peer disconnected". The tunnel now writes
  `~/.itsaresume/bionic-tunnel.pid` (the watcher's file) and a second one
  leaves at once while the first is alive. The laptop runs the scripts
  from `~/.itsaresume/bin/` (a copy), never from the checkout: a branch
  switch once removed the running watcher's file. 1 test, 1 defence
  (`runtime.json`, verified under WSL).
- [x] **2.21** (2026-10-06, the owner: "two visitors on my local model?")
  Two lanes in `src/server.js`, Claude (and auto) and the local model,
  each one job at a time: a Claude job never waits behind a slow local one
  (a real local run took 434 s), and the local model keeps its one slot
  (the router's `max_concurrent` 1 holds it too). A queued job carries
  `position` in its lane; the page shows "en attente : prochain / Ne dans
  la file", refreshed by the poll. The public cap counts both lanes; so
  does `busy`, which the auto-deploy waits on. Each job starts its own
  LibreOffice with its own profile, so two layouts never share one.
  Measured live the same night: a sleeping local model woken from the
  public page (watcher, Bionic, tunnel) and a CV in 434 s.
- [x] **2.22** (the owner, 2026-10-06: "je n'ai pas forcément mis toutes
  mes compétences en avant… des questions pour savoir si j'ai telle ou
  telle compétence et enrichir le profil petit à petit") **Refining the
  profile from the app.** A requirement the profile cannot meet is a
  question to the owner, not only a lower score. ADR-6 holds: the owner's
  own words are a source; a model never writes an answer, and the public
  host can neither read nor write them.
  - [x] **2.22a** (2026-10-06, 6 tests, 11 defences; checked on the real
    profile with a throwaway answer: merged, and a duplicate of a profile
    skill refused by name) Answers into the profile. `src/answers.js`: an
    `answers.json` beside `profile.json` (private), a list of
    `{id, asked, answer: "yes"|"no", name, level, group, said, at}`;
    `said` is the owner's sentence, kept as the skill's quote.
    `loadProfile` merges each "yes" as a skill (id `answer-<id>`, the
    owner's level, never raised; `provenance: {answer: id}`), so the
    pipeline, grounding and score use it like any other. Refused, named
    in the load error: a level outside LEVELS, an empty `said`, an unknown
    group, a name an existing skill already carries (the answer adds
    nothing; the v4 wins), a skill the evidence says is contradicted. A
    "no" adds nothing and is remembered (never asked again). Red tests on
    the synthetic profile; a defence per refusal.
  - [x] **2.22b** (2026-10-06, 9 tests, 22 defences; real runs: 36
    questions, counted per distinct offer) `src/questions.js`; older runs are
    re-read with today's kinds (`settledKind()` in normalize.js), a run
    without offer.txt is its slug's offer; what the profile now meets is not
    asked. Listing errors (roles such as "Architectes", "QA") are no longer
    asked (2026-11-24, `isRole` in `src/questions.js`, 1 test, 2 defences). The questions. From one run (the report's requirement
    table) and from all runs in `out/`: each requirement met by no profile
    skill (verdict no, not adjacent), grouped by its concept (`lookup()`
    in `src/lexicon.js`, else its text), minus what `answers.json`
    already answers, ranked by how many offers ask it. `itsacv questions`
    prints them.
  - [x] **2.22c** (2026-10-13) `/questions.html` + `web/questions.js`,
    `GET /api/questions` (`pageQuestions()`), `POST /api/answers`
    (`addAnswer()`: mergeAnswers must take it, an id once, stamped by the
    server, written atomically); all four 404 on the public host
    (`LOCAL_ONLY`). Checked on the real profile read-only: 36 questions,
    10 groups; a refusal shows in the page; nothing written.
  - [x] **2.22c-link** (2026-10-13) Link `/questions.html` from the local home page
    (the status says it is local; hidden in public) and, per finished
    job, its unmet requirements (`/questions.html?job=<id>` filtering to
    `runs` containing that run). Test in web.test.js.
  - [x] **2.22d** Measure: the 26 real runs replayed with the answers the
    owner gave; the score moves only through his answers. **2026-10-13**
    (`~/.itsaresume/migrations/answers-replay.mjs`, code only): 2 answers;
    6 runs keep raw.json, 2 moved (Active Directory no -> yes, score
    33->37, 38->42), 0 changes not through an answer. To redo when he has
    answered more of the 36 questions.
- [x] **2.23** (a tester, 2026-10-06: "ton front spam pour récup les
  status") The page asks `/api/jobs` every 5 s, not 1.5 s (measured on his
  capture: ~20 calls per 30 s, not 30/s), and a hidden tab asks nothing.
  SSE (one stream per job) stays possible; low value while the VM's load
  is 0.00. PR #100.
- [x] **2.27a** (2026-10-14, #120) Done another way, by the owner's ruling
  ("collaboration, communication, pédagogie, travail d'équipe … dynamisme,
  rigueur, sérieux, ponctualité, autonomie … ne peuvent sortir qu'en OK"):
  collaboration and soft-skill words are qualities, a quality is met (yes)
  and stays unscored; an all-caps acronym (DBA) is a team, not a product.
  Replayed on 26 real runs: only the DBA row changes. Open: the page fill
  and the "Profil expérimenté" line below; the Bionic run of the same offer
  scored 90 — its report sits on the VM, not read yet (the auto-mode
  classifier refused the VM read): find which rows cost the 3 more points.
- [x] **2.27** (the owner, 2026-10-14: "analyser les 10 % manquants") **A
  collaboration requirement met by a profile fact, not a skill.**
  **Closed 2026-10-29 by 2.28b-ii, measured on a real run of the same
  offer**: "Travail avec les DBA" is now a personal quality, counted
  neither in the score nor in the qualification (listed under "the offer
  asks for these" for the interview): 100/100, "qualified"; the summary
  quotes the profile's "en lien direct avec l'équipe DBA". The fact-id
  check below was not built: nothing it would change remains. Real run
  (offer known to be a near-perfect fit, interview passed): 93/100; the 7
  points are one must, "Capacité à travailler avec les DBA", capped to
  adjacent by `src/normalize.js` (`grounded` finds no skill naming "DBA")
  although a profile fact says "collaboration directe avec l'équipe DBA"
  (the model's note and the CV summary quote it). Same cap makes the
  qualification "partially qualified", which is false. Fix: a requirement
  of the form "travailler avec / en lien avec X" is met (yes) when a
  profile fact (bullet or summary fact, by id) contains X's content words;
  the model picks the fact id, the code checks the words. Red test on a
  fictional profile; sabotage: drop the fact check → the test stays red.
  Replay on the real runs (`rules-replay.mjs`) before shipping: list every
  row that changes. Secondary, same run: content fills 84 % of the page
  (goal: full page, see 2.24); "Profil expérimenté" (must, yes) is not on
  the page because no title names it — print the years in the headline or
  summary when such a must is met.
  - [x] **2.27b** (2026-10-25) The secondary point, by code: a must met
    (`yes` or `adjacent`) whose name asks for experience or seniority
    (`ASKS_EXPERIENCE` in `normalize.js`: expérimenté, senior, séniorité,
    "N ans", "N years") puts the profile's first `fact` stating years
    (`STATES_YEARS`) in the summary's supporting place, unless the hook
    already states years; said in the repairs. Verbatim profile text
    only. Sabotaged (guard.json). Owner: a `fact` like "15 ans en
    production." must exist in `profile_facts` for it to act. The page
    fill (84 %) is left to 2.24's measure.
- [x] **2.29** (the owner, 2026-10-31: "je veux que tu sois capable
  d'allumer Bionic pour les tests") **A session wakes Bionic; Bionic on
  the router's port.** Seen that day: `lms server start` without a port
  reuses the one it last ran on (1235), where neither the tunnel nor the
  router looks, so a remote wake (2.19) started a Bionic nobody reached.
  The watcher and the tunnel now pass `--port 54321`;
  `deploy/laptop/bionic-up.sh` (BIONIC_LMS from `~/.itsaresume/public.env`)
  starts it on 54321 and waits until `/v1/models` answers (exit 1 naming
  the port otherwise). Run for real 2026-10-31: the server moved from 1235
  to 54321, exit 0. 5 tests (WSL and CI; POSIX fakes), 6 defences
  (`laptop.json`). The laptop runs copies: after a merge, copy the three
  scripts to `~/.itsaresume/bin/` and restart the watcher
  (`wake-watcher.vbs`).
- [x] **2.29b** (the owner, 2026-11-02) A degree requirement is answered by the profile's education at the level asked, never by a skill (`degreeOf`, kind `degree`, `test/degree.test.js`, 5 defences). Seen: "no" beside a Master's level diploma, the model reading only the skill catalogue. The profile corrections of that session are private.
- [x] **2.30** (closed 2026-11-10: (c) measured, nothing ships) (the owner, 2026-10-31) **OpenJev: a question-answer
  structure on the local model, a spike, measure first.** The idea read
  that day (secondhand: blogs, not the READMEs): split one decision into
  small closed questions, each option scored by one tiny constrained call,
  the scores normalised into probabilities, instead of one large JSON
  answer. Here: per requirement of a run's table, "does the profile meet
  R: yes / adjacent / no?" asked of Bionic, verdict from the option
  probabilities. Hoped for: steadier verdicts (2.26: ~6 points of spread,
  mostly the listing) and less time per offer than one 14k-token analysis.
  Steps, in order, each one stops the step if it fails:
  (a) the code: several unrelated repos share the name (SiliconLabAI,
  TypeScript, no licence seen; a Python one said MIT, on Qwen3.5-4B);
  read the chosen README and LICENSE; nothing unlicensed is vendored, an
  idea re-implemented in `src/` is fine.
  **Done 2026-10-31** (GitHub API, READMEs read): `alanhuangyoo/OpenJev`
  (Apache-2.0, Python) answers typed questions with its own fine-tuned
  models (1.7B/4B/8B, Hugging Face), one forward pass, calibrated
  probabilities; trained on agent and browser decisions, not on job
  offers; it runs in its own Python/torch stack, not through Bionic.
  `SiliconLabAI/OpenJev` (MIT, TypeScript) has a `oneshot` backend (one
  JSON call to any OpenAI-compatible server) and a `decider` one (Qwen3.5
  fine-tunes, needs a CUDA server). `nico-martin/open-jev` (MIT, TS,
  browser), `IamBusy/OpenJev-Vision` (Apache-2.0, images), `zhihz/openjev`
  (no licence stated). **Reading**: none brings what (c) needs that
  Bionic's logprobs (b) do not already give; adding one is a second model
  stack on the laptop. So (c) re-implements the idea in a private script
  against Bionic, nothing vendored; one of these models is tried only if
  (c) shows Bionic's probabilities badly calibrated. (b) Bionic: after `bionic-up.sh`,
  one `curl /v1/chat/completions` with `max_tokens: 1, logprobs: true,
  top_logprobs: 5`: **done 2026-10-31, yes** (qwen3-coder-next: `yes`
  -0.11, `Yes` -2.65, `no` -3.49; `adjacent` not in the top 5, likely
  split into several tokens: score the options by their first token, or
  ask with one-token labels such as A/B/C). (c) a private
  measure (`~/.itsaresume/migrations/qa-replay.mjs`, never in the
  repository: real runs) over the real runs: each row's closed question,
  agreement with the run's final verdict and total time against the
  run's analysis time. Ship nothing unless agreement holds and time
  drops; then a red test first, and the code still decides (the answer is
  one more selection, settled by `normalize.js`'s rules).
  **(c) done 2026-11-10, nothing ships**: 80 rows of the 4 latest Claude
  runs, one closed question each to Bionic (qwen3-coder-next, one letter,
  top-5 logprobs): 66 % agree with the run's final verdict, 76 % of the 50
  answers given at p >= 0.9; and slower, not faster: about 3.3 s a row,
  110-120 s a run against 36-43 s for Claude's whole analysis. Part of the
  disagreement is the reference itself (rows judged before the profile of
  2026-11-06/09 gained Kubernetes, Datadog, IAM, EKS), but the time alone
  settles it. Script and rows: `~/.itsaresume/migrations/qa-replay.mjs`,
  `out/qa-replay-2026-11-10.json`.
- [x] **2.31** (the owner, 2026-11-06) **Find runs again, compare every
  model, recover what the profile lost.**
  - [x] **2.31a** (PR #156) A name typed before the run names its folder
    (`runName(offer, now, title)`); `POST /api/jobs/:id/title` renames a
    run at any time (plain name, the page's own job in public mode), kept as
    `title.txt` beside it; the page's name field is visibly editable and each
    card has "Renommer". `test/naming.test.js`, 6 defences (http.json).
  - [x] **2.31b** (built 2026-11-09; real run to read) "Comparer tous les modèles" in the page's model menu:
    `model: "compare"` makes one job per model the menu says is available
    (claude, gemini, openai, local; `auto` left out), same offer, same name
    suffixed " — <model>", one `group` id; counted as that many runs in the
    public quotas (`admit(request, count)`). When the group's last job ends,
    a pure `compareRuns(entries)` in `src/compare.js` (entries = what
    `log(job)` writes; refactor it into `entryOf(job)`) builds, per model:
    status, error, elapsed, tokens, score, verdict, qualification, attempts,
    repair count, page fill; `compareVerdicts` for the requirements where
    models disagree (DIFF first, each demotion's reason); and leads found by
    code (a failed model, a disagreement, a score spread over 15 points,
    more than one attempt, many repairs). Written by serve as
    `out/<stamp>-compare-<slug>/compare.{md,json}`; `GET /api/groups/:id`
    (+ `/compare.md`), the page's visitor only in public mode; the page
    shows one "Comparaison" card with the table and the download. TDD,
    sabotage (owner check, count, DIFF first), then one real comparison on
    the DevSecOps offer of 2026-11-06.
  - [x] **2.31c** (waits for the owner) Re-read every file of his claude.ai
    project "jobs" (the v4's origin; he believes knowledge and experience
    were lost on the way). He exports it to `~/.itsaresume/sources/jobs/`;
    then list, per fact found, whether the v4 holds it, and add what it
    lacks as a dated precisions source (as 2026-11-06), never a level he
    did not say, the doubtful to `A-CONFIRMER-preuves.md`.
    - [x] Done 2026-11-11: his export (one consolidated file, made by AI
      from the project and its memory; private, in `sources/jobs/`) is the
      v4 itself plus memory notes. Every skill, mission, tool attribution,
      date, language and "never" it holds is already in the profile; where
      they differ the profile wins (his rule: verified since): Kubernetes,
      Datadog (confirmed 2026-11-06/09, "never" in the old file), Docker and
      the LLM skills (levels raised since). Nothing lost. Left out on
      purpose: "Product Management, never held" (no skill claims it, a gap
      already), the small projects (quiz page, invoicing CLI), salary.
- [x] **2.32** (verified 2026-11-10 on a real comparison, "Test 1": one listing of 28 rows for all three models, Claude 92, Gemini 96, local 94, against 58/77 before; built 2026-11-09: the page's runs list through `auto`, whatever model judges, the chosen one if that fails; a comparison shares one listing; real run to read) (the owner, 2026-11-09) **One offer, one score, whatever the
  model.** Same offer: 58 with the local model, 77 with Gemini. The score is
  met/total over the rows the model listed, and the listing differs: 12 rows
  on the local run (named tools, the hardest ones) against 35 (responsibilities
  too). Build: a listing that does not depend on the model answering, for
  instance the richest listing kept for an offer (`fileListingCache` keeps the
  first writer's today, so the order of the runs decides) or the offer's
  mission lines added by code. Measure on the real runs before shipping
  (`rules-replay.mjs`): the score must not move for a model that lists well.
  - [x] Done 2026-11-09: "école d'ingénieurs" is a degree (PR #159).
- [x] **2.33** (2026-11-10, from the first real comparison; built 2026-11-11) **The
  comparison's leads say what to fix.** On "Test 1" every model got the
  "many repairs: the prompt guides it badly" lead (34, 29, 44), but most of
  those repairs are the code's ordinary work ("listed 2 times, counted
  once", "a personal quality, not scored", "named like the profile skill
  X, now yes with that skill alone"). In `src/compare.js`: count only the
  repairs that change a verdict the model gave (a row raised or lowered),
  per model, and name the three most frequent kinds; the lead then reads
  "the code changed N of the model's verdicts, mostly: ...". Red test from
  the repair strings of a real comparison (made fictional), sabotage on
  the filter.
  - [x] Done 2026-11-11: a repair that changes the model's verdict ends
    with "(was yes|adjacent|no)" (`src/normalize.js`, only when it did);
    `compareRuns` counts those per model (`verdicts_changed`, a column of
    both tables) and leads from 3 on, naming the three most frequent kinds.
- [x] **2.34** (the owner, 2026-11-10, built the same day) **A model that
  is down for a while comes back by itself, and stays in sight.**
  (a) Router: a refusal (`is_error: true`) flagged `isUsingOverage` no longer
  trips the billing latch: it served and billed nothing, it is the plan's
  limit (seen 2026-11-06 at the weekly limit, extra usage off: Claude was
  latched off the VM for three days). A served answer flagged overage still
  trips. (b) Router: Bionic's "Model is unloaded." (a bare string) and
  "Failed to load model" (a load that gave up while loading) are
  `unreachable`, like "No models loaded": `auto` goes on. (c) Generator: a
  local job on a running Bionic whose model is unloaded first sends one small
  request, retried until the model answers (`ensureLocal`'s `warm`), step
  "load". (d) Page: an unavailable model stays in the menu, greyed with its
  reason (reverses 2026-10-14's "only what can answer is shown").
  Not done: OpenAI. Its key is on the VM but the account has no credits
  ("You have no credits remaining"): the API bills per token, which §1
  forbids, and a ChatGPT subscription does not cover it. The plan-backed
  route would be a `codex` backend (Codex CLI logged in with ChatGPT), like
  claude-code: a router step of its own, for the owner to decide.
- [x] **2.36** (the owner, 2026-11-11) **Groq's free tier: built, measured,
  not used.** Router `kind = "groq"` (fixed address, `GROQ_API_KEY` only)
  and the page's "OpenAI gpt-oss via Groq" (PR #168). Measured the same night
  on the VM with `openai/gpt-oss-120b`: Groq's headers say 8 000 tokens a
  minute (`x-ratelimit-limit-tokens`), and the real run stopped at the
  listing (a 21 500-character prompt, about 5 500 tokens), its answer cut
  at "finish_reason length" in 7 s; the analysis (up to 14 500 tokens)
  cannot fit at all. A cut answer is `other`, which stops `auto` instead of
  falling back: Groq was taken out of the VM's `router.toml` again (kept as
  `router.toml.with-groq-20261111`, the key in `groq.env`). Its option shows
  "non configuré". Worth it only on a paid Groq tier, which §1 excludes.
- [x] **2.37** (the owner, 2026-11-11: "ne peut-on pas trouver un moyen de
  faire fonctionner groq ?") **Groq within its free minute.** Measured on
  the VM: gpt-oss-120b, gpt-oss-20b and qwen3.8-27b all allow 8 000 tokens
  a minute; a 6 000-token call passes, a 9 000-token one is refused at once
  (413, "Request too large ... tokens per minute (TPM)"). The listing goes
  to `auto` since 2.32; the analysis (about 6 700 in, 2 700 out) did not fit.
  (a) Router, Groq only: `reasoning_effort: low` (gpt-oss's thinking counts
  in the minute); a 429 with `retry-after` is waited out and asked again,
  at most 3 times and never past the timeout; a 413 over the minute's
  tokens is a quota (`auto` falls back). (b) Generator: `SPLIT` models
  (`src/qa.js`: groq) analyse in two calls (`buildSplitPrompts`): the
  requirements against the compact skills (no bullet), then the CV's
  choices given those requirements (skill ids only); merged, then the
  usual normalize and validation. Each call is about half the whole.
- [x] **2.37b** (2026-11-11) **Groq kept; the local model splits too.**
  Groq (gpt-oss-120b) back in the VM's `router.toml`. One real comparison
  ("2.37b caraz", one shared listing, 33 rows): Claude 98 in 58 s (2 759
  tokens, 2 verdicts changed by the code), Gemini 98 in 92 s (11 977, 4),
  **Groq 94 in 44 s (10 425, 0)**, local 96 in 426 s (9 215, 7). Groq's
  4 points: Trivy "no" (Gemini adjacent), "3 years of DevOps" adjacent.
  Qwen 3.8 (`qwen/qwen3.8-27b`) tried in its place: refused at once, its
  free tier allows 1 000 *output* tokens a minute (429 "output tokens per
  minute (OTPM): Limit 1000"); back to gpt-oss. The local model, whole
  against split (`measure-analysis.mjs --split`, two corpus offers): the
  same labels, verdicts and scores (fr-sre-banque 91, en-devsecops 46),
  208 s against 217 s, and 196 s against 379 s (whole needed a retry):
  `SPLIT` now holds `local` too.
  Seen, not fixed: Claude's rows carry other names than the three others'
  ("moindre privilège / iam" against "moindre privilège") although the
  listing is shared, which counted 11 disagreements of 33. Next: 2.38.
- [x] **2.38** (seen on 2.37b) **A comparison lines rows up by the listing,
  not by each model's names.** Found: the listing is a guide, every model
  names its rows (all four merged "Terraform" and "CloudFormation" into
  one; Claude alone merged "moindre privilège" and "IAM", and wrote
  "Détection et remédiation de vulnérabilités"), and `mergeListed` only
  adds the listed rows a model left out. `compareVerdicts` keys rows by
  lower-cased name, so one requirement named two ways is two
  "disagreements". In `src/compare.js`: key each model's row by the listed
  rows it covers (the words `mergeListed`'s `covered` already uses), fall
  back to its name; a red test from the 2.37b rows (made fictional), a
  sabotage on the key.
  Built 2026-11-12: `listedOf(name, listed)` (`src/listing.js`) gives the
  listed requirements a row stands for (its exact name, its head before
  "(", one of its parts split on `/ , ; + & et and`, or every content word
  of a listed name of two words at least); `compareVerdicts(runs, listed)`
  keys each row by them, else by its name; a row standing for two listed
  requirements gives its verdict to both. The run result and the QA log
  entry now carry `listed`; `compareRuns` uses the first entry's. Two
  tests in `test/compare.test.js`, two defences (content.json). Replayed
  on the VM's QA log with its `.listings`: the 4-model run 11/33 differ ->
  2/33; a 3-model run 3/28 -> 4/36 (the same "logs cloud / règles de
  détection" disagreement, now its two listed rows); a 2-model run 0 -> 0.
- [x] **2.39** **One real comparison reads its listing from the log.** Once
  `main` is deployed on the VM (it follows main), one "Comparer tous les
  modèles" on a corpus offer (the owner's quota: one run per model). Done
  when the new `qa-log.jsonl` entries carry `listed` and the group's
  `compare.md` shows rows named as the listing names them, with fewer DIFF
  than the same offer's comparison before 2.38. Read with `ssh` (see the
  private handover), never a full log: `tail -n 4 qa-log.jsonl | jq
  '.listed|length'`.
  Done 2026-11-12 on the VM, the 2.37b offer again ("2.39 caraz"): the
  four entries carry `listed` (34); Claude 98 in 56 s, Gemini 98 in 77 s,
  Groq 94 in 53 s, local 94 in 693 s; **2 disagreements of 33** (11 in
  2.37b). Both are real: Trivy (no profile skill names it: Claude and
  Gemini "adjacent, to verify" by their reading, Groq and local "no"), and
  "3 ans d'expérience DevOps" (Claude, Gemini yes; Groq, local adjacent).
- [x] **2.40** **"N years of X" settled by code.** Seen on 2.39: "3 ans
  d'expérience DevOps" is yes for two models, adjacent for two; the profile
  dates its experiences, so the code can count. In `src/normalize.js`
  (`ASKS_EXPERIENCE`/`STATES_YEARS` already read the years): a requirement
  stating N years of a skill or domain is yes when the experiences whose
  bullets cite that skill (or a skill of its concept) span N years or
  more (overlaps counted once), adjacent when they span less, no when none;
  the repair says the years counted. Red test on the synthetic profile
  (one skill over 2 then 4 years), a defence on the comparison of years;
  replay on the real runs (`rules-replay.mjs`) before shipping: list which
  verdicts change.
  Done 2026-11-12, **raise only**: the replay (`~/.itsaresume/migrations/
  years-replay.mjs`, 68 real analyses, 15 rows asking years) showed the
  rule as written refusing 10 honest yes: those rows go through umbrella
  skills (`devops`, `seniority`) that no bullet cites, so they count 0
  years. Now `yearsAsked`/`yearsCited` (`src/normalize.js`) only raise a
  row to yes when the experiences citing its skills span the years asked
  (overlaps once, "12/2019" read to the month, no end = now); otherwise
  the verdict stays. Replayed: 1 change of 15, the 2.39 row (Groq
  adjacent -> yes, 9 years). 4 tests (`test/years.test.js`), 1 defence.
  Lowering stays open: it needs the years per domain in the profile
  (§9).
- [x] **2.41** **A row the model translated is not added back.** Seen in
  2.25c: the listing named an offer's rows in English, the compact prompt
  answered them in French, and `mergeListed` (`src/listing.js`, matching
  names by words) added the 14 English rows back as "no": each requirement
  counted twice (the AI tech lead offer, 60 -> 47). Red test first: a
  listing `["Machine learning", "Cloud infrastructure"]` and an analysis
  answering `["Apprentissage automatique", "Infrastructure cloud"]` adds
  nothing. Code: a listed row is covered when the lexicon (`relate()`,
  `src/lexicon.js`) places it on the same concept as an analysis row, as
  well as by words; a defence on that branch. Then one A/B of that offer
  only (`~/.itsaresume/migrations/ab-2.25c.py`, 2 Claude calls, the owner
  already said yes on 2026-10-29 for the 2.25c runs): if no row is lost,
  switch `ITSACV_PROMPT=compact,shortlist` on by default (2.25d).
  Done 2026-11-12, **in part**: `mergeListed` also covers a listed row
  when the lexicon puts both names on the same concepts (`lookup`), a must
  only by a must. 2 tests, 2 defences (guard.json; the two older anchors
  follow). Replayed on 19 real analyses (main runs and both 2.25c arms,
  each arm's own `.listings`): 2 rows no longer re-added, both genuine
  ("GenAI tools for development", "AI governance"), none wrong. It does not
  fix 2.25c: 13 of its 15 rows are soft skills and phrases the lexicon
  does not know. Tried and **dropped**: pairing unmatched rows with the
  left-out listed rows in order, when as many: on the replay it renamed a
  "Kubernetes" row "Scalabilité des applications" and missed 2.25c (the
  counts differ). No A/B run: the gate is not met.
- [x] **2.42** **The analysis answers each listed row by its id.** The
  prompt numbers the listed rows (`L1`..`Ln`, `listedLines` in
  `src/prompt.js`); each requirement of the answer carries `listed: "L3"`
  (or none for a row the model adds); `mergeListed` matches by that id
  first (the row takes the listing's name, its verdict kept), then by
  words and concept as today; an id unknown or used twice is ignored and
  said in a repair. Red tests: the 2.25c shape made fictional (rows
  translated, ids kept) adds nothing; a wrong id is not trusted. Measure
  on the real runs (old answers carry no id: nothing changes), then the
  2.25c A/B of the AI tech lead offer (2 Claude calls): if no row is lost,
  2.25d switches the compact prompt on.
  Done 2026-11-12: `listedLines` numbers the rows (`- L1: Rigor (must)`),
  the shape and the schema carry an optional `listed`; `byListedId`
  (`src/listing.js`) runs first in `mergeListed`: a valid id renames the
  row to its listed name (verdict kept, a repair when the name differed),
  an id unknown or given twice is not trusted (repair), the id never
  leaves. 3 tests + the shortlist prompt test updated, 3 defences
  (guard.json). No real answer before this carries `listed` (0 raw.json):
  past runs replay unchanged.
- [x] **2.42b** **The 2.25c A/B, once more, on the AI tech lead offer.**
  Blocked 2026-11-12: the laptop's `claude` answered "OAuth session expired
  and could not be refreshed" (the owner logs in again; never by us). The
  arms are ready in `~/.itsaresume/out/ab-2.42/{off,on}` with the English
  listing of 2.25c in each `.listings`. Start the router (copy the binary
  first; `sonnet-qwen.local.toml`, `--listen 127.0.0.1:18789`), then
  `node bin/itsacv.js tailor <ab-2.25c/on/…genai…/offer.txt> --no-layout
  --profile ~/.itsaresume/profile.json --out <ab-2.42/ARM> --url
  http://127.0.0.1:18789`, with `ITSACV_PROMPT=` (off) and
  `ITSACV_PROMPT=compact,shortlist` (on): 2 Claude calls. Compare with
  `python ~/.itsaresume/migrations/ab-2.25c.py ~/.itsaresume/out/ab-2.42`.
  Done when "on" adds no listed row back and loses no verdict against
  "off"; then 2.25d: `compact,shortlist` on by default.
  Done 2026-11-12 (the owner logged in again): off 60/100, on 65/100
  (2.25c: 60 -> 47), 14 rows each (2.25c "on": 30), no listed row added
  back, no row lowered; one gain, "Ability to unite diverse profiles" no ->
  adjacent. 16 and 17 rows renamed by their listed id.
- [x] **2.25d** (2026-11-12) `promptOptions`: `compact,shortlist` when
  `ITSACV_PROMPT` is unset or empty, `off` for the whole prompt, a list
  as before. Test updated (red first), 1 new defence, the opt-in defence
  retargeted (a `compact` alone keeps the shortlist off). Deploying `main`
  turns it on for the VM too.
- [x] **2.25e** **The first real runs with the compact prompt.** After the
  VM deploys `main`, read the next real entries of `qa-log.jsonl` there
  (`tail -n 10`, fields `model`, `tokens`, `attempts`, `fit.score`; never
  the whole log) against the same models' entries before 2026-11-12: the
  input tokens of the analysis should drop (the compact catalogue), the
  attempts not rise. If attempts rise or a score falls by more than 15
  points on an offer run both ways, set `ITSACV_PROMPT=off` in the VM's
  `.env` and open a step. **Checked 2026-11-15: no run since the switch**
  (last entry 2026-11-12 13:19, #181 merged 15:35). Baseline, same offer
  ("test caraz"), input + cache tokens per call, one attempt each: claude
  7670 (score 98), gemini 9231 (98), groq 7354 over 2 calls (94), bionic
  6715-7738 (94-96). Rerun that offer once per model, or wait for the
  owner's next real runs; a run costs Claude calls, so not without his go.
  **Rerun 2026-11-17** ("Comparer tous les modèles", owner's go; compact
  prompt on, image of 2026-11-16): only groq and bionic were up. groq
  7648 over 2 calls (score 96), bionic 8100 over 2 calls (96), one attempt
  each. Attempts and scores hold (94 -> 96), so no rollback; but the input
  did not drop (+4 to +5 %): the shortlist block outweighs what the compact
  catalogue saves on this short offer. Still open: claude and gemini on the
  same offer. Claude was stopped on the VM by the billing tripwire
  (latched 2026-11-15 01:26: overage reported at the weekly limit; extra
  usage off on the account since, checked 2026-11-17); the latch is the
  owner's to clear (§10). Gemini answered 503 "high demand" (temporary).
  When both are up, rerun the compare on that offer and close 2.25e; if
  claude's input does not drop either, open a step to measure the
  shortlist's cost per offer length.
  **Closed 2026-11-18**: claude on the same offer 7244 input + cache
  tokens against 7670 (-6 %), score 96 (98), one attempt; gemini answered
  503 "high demand" twice (left: it is no regression of ours). Attempts
  hold everywhere, no score fell: the compact prompt stays on. The
  shortlist's cost on short offers (groq, bionic +4-5 %) is not worth a
  step now.
- [x] **2.43** (the corpus run of 2026-11-17, its proposal approved by the
  owner on 2026-11-18: "avance fort") **The job's core and level weigh in
  the score.** The COBOL, PHP, React and helpdesk offers stayed mid on
  generic rows (SQL, Git, Windows, ITIL). `capOf` (`src/score.js`) caps
  the score at `CORE_MISSED_CAP` when the technology the title leads with
  (the must named first in the offer's first line) is missed, or when the
  title is junior or first-level (`JUNIOR_TITLE`: junior, débutant,
  stagiaire, alternance, niveau 1, N1, entry-level...) for a senior
  profile (first experience `SENIOR_YEARS` = 8 years ago or more) and does
  not also ask for seniority (`SENIOR_TITLE`: lead, senior, confirmé...).
  `normalize` passes the offer, writes `fit.cap` and a repair saying why.
  Replayed on the 22 distinct real titles of the VM: no core cap; one
  junior cap ("Lead Architecte SecOps Junior"), removed by `SENIOR_TITLE`.
  4 tests, 8 defences (content.json), 3 retargeted. **Measured
  2026-11-18** on the six offers it concerns (`measure-analysis.mjs
  --only`, 6 Claude calls): COBOL 39 -> 30 (core: COBOL), PHP 52 -> 30
  (core: PHP), fullstack junior 36 -> 30 and helpdesk N1 51 -> 30 (level),
  all in their band now; the DBA offer stays high (78), the network one
  56, its band widened to 20-60 (a mid band, the measured spread is +-7).
  `measure-analysis.mjs` prints the normalised score and its cap.
- [x] **2.44** (2026-11-18, the 2026-10-05 redteam's open items, §9)
  **The public site survives a deploy, a failed build does not hammer.**
  The daily cap, the per-visitor hour, the bans and the visitors' tokens
  (with their invitation) are written down at each change
  (`deps.state`, `out/.public-state.json`, mode 600, renamed into place)
  and read back at start: a deploy no longer resets the cap nor logs a
  page out; entries past a day, bans past their end are dropped;
  unreadable or unwritable, memory only, never a crash. `auto-deploy.sh`:
  a failed build of a commit waits 5 minutes, doubled at each failure
  (6 hours at most), a new commit is built at once; a successful deploy
  prunes the dangling images. Tests: 2 in `server.test.js`, 3 cases in
  `test-auto-deploy.sh` (one rewritten); 6 defences (http.json), 4
  (auto-deploy.json), one retargeted. The visitors' job lists still die
  with the jobs (in memory): a restart shows an empty list (2.45).
- [x] **2.45** (2026-11-18) **The cap says why; a visitor's CVs survive a
  restart.** `fit.cap` reaches the job view (`src/view.js`), the report
  ("Score capped at 30: ...") and the page (`capLabel` in `web/app.js`,
  in French: the lead technology missed, or a junior post for a senior
  profile). The public state also keeps each finished job (id, visitor,
  title, model, run folder; at most `maxJobs`); at start
  `deps.restore(dir)` (`serve.js`: the run read back as `reuse` does)
  rebuilds it on its visitor's page; a folder gone is skipped. Tests: the
  junior-title test reads the report and the view; `a visitor finds its
  finished CVs again after a restart`. 4 defences. The page's French
  label is untested (no browser harness).
- [x] **2.46** **The whole corpus again, with the caps of 2.43.** Start
  the laptop router (copy the binary first, `sonnet-qwen.local.toml`,
  `--listen 127.0.0.1:18789`), then from `cv/`: `node
  scripts/measure-analysis.mjs --url http://127.0.0.1:18789 --profile
  ~/.itsaresume/profile.json > ~/.itsaresume/out/corpus-run-4.txt`, then
  `node scripts/corpus-check.mjs ~/.itsaresume/out/corpus-run-4.txt`.
  Done when every offer is in its band, or each one out is named with its
  cause (a row the model read differently, the spread of +-7). About 70
  Claude calls.
  **Done 2026-11-18** (`~/.itsaresume/out/corpus-run-4.txt`): 33 of 35
  in band, no refusal but one; the four far-IT offers capped at 30 by
  2.43, two off-track ones capped too (architect DPLG 14, kitesurf 10,
  already low). Out: `en-platform-startup` 57 (63 before, one row
  adjacent -> no, no cap) and `fr-near-ingenieur-production-sre-paiement`
  refused (an invalid analysis twice); rerun once each: 63 and 93, in
  band. The model's spread, not the caps.
- [x] **2.47** (the owner, 2026-11-18: "montrer le site aux recruteurs
  ASAP, un argument d'emploi") **The public page as a showcase.** A pitch
  above the form (public mode only, `#pitch` in `web/index.html`, shown
  by `showPitch` in `web/app.js`): whose CV and his first title (the
  status now carries `profile.title`, `serve.js`), three points (nothing
  invented, an honest score that says why it is capped, a tool he built:
  Rust router, Node generator, tests and sabotage, his own server) and a
  link to the source (`SOURCE_URL`, in the page only: the status carries
  no link, `hostile.test.js`). "Essayer avec une offre exemple" pastes
  `web/sample-offer.js` (fictional, admitted by the public intake, a test
  says so) and generates. Generate works on the pasted text, no "add"
  step; "Ajouter tel quel" and the router and layout pills are hidden in
  public; the templates and palettes have readable names; the footer
  speaks to a visitor. Unavailable models stay greyed (2.34). Tests: one
  in `server.test.js`, `web.test.js` tells links from loads (one link
  leaves the site, the source and its CI, `noopener`). 7 defences
  (http.json). The sample runs on "auto" (the one model a past run answers
  again): ran once on the VM on 2026-11-18 (99, qualified), every later
  click is served from that run with no model call. The README now opens
  on what the project is and how it is built (CI badge, architecture,
  method). Not shown yet in a real browser from outside: the Pi that
  routes 443 was down that morning (private notes).
- [x] **2.48** (2026-11-18, a real English offer the owner sent: a data
  support and reliability post) **A report that does not contradict
  itself.** It came out 70/100 "good" and "not qualified": eight musts
  "to verify" (adjacent, judged) counted as missing, three of them soft
  skills. `qualification` (`src/score.js`) now counts only the missing
  musts (no, never claimed, lab only) towards "not qualified"; rows to
  verify make it partial. `QUALITIES` (`src/text.js`) gains problem
  solving, independence and continuous learning (French and English).
  Replayed on the VM's 46 real runs: 7 move from not qualified to
  partial (scores 38-75), none the other way. 2 tests, 2 defences, one
  retargeted.
- [x] **2.49** (2026-11-18) **A comparison always fits the VM's queue.**
  The comparison of the CFM offer was refused: five models answered
  available (openai too, "unknown" since the restart), the queue held
  four. `--max-queued 6` in `deploy/vm-generator/compose.yaml`; the test
  ties it to `MODELS` (every model but auto, and one visitor more).
  Then (the owner: "very insufficient, even for my own tests"): the VM
  caps are 150 CVs a day, 40 per visitor per hour, 12 in the queue
  (`the VM caps leave room for a day of demos`), and a comparison counts
  once in the quotas while it holds one queue place per model
  (`admit(request, count, counted)`). The CFM offer, run on each model
  by hand: claude 71, gemini 74, groq 52, all partial (2.48); the local
  model failed after 647 s, Bionic answering HTTP 400 "terminated".
- [x] **2.50** (the owner, 2026-11-18) **How the CV was made, in its
  footer.** A long line in the narrow "at a glance" column cost the body
  its room. The profile's optional `made_by` ({fr, en}, checked like a
  glance line) becomes the docx footer (`addFooter` in `src/render.js`:
  footer1.xml, its relation and content type, the section's reference;
  footer distance 100 twips, one 6.5 pt grey line inside the 280 bottom
  margin, so the body keeps its height) and the A4 page's
  (`web/cv.js`, `.made-by`). None: no footer. 3 tests, 4 defences.
- [x] **2.51** (the owner, 2026-11-18) **A known ETL product is near his
  ETL pipelines.** `tech:etl` (`data/tech.json`, marked `"family": true`)
  holds Informatica, DataStage, Talend, SSIS, ODI, Ab Initio, Pentaho,
  NiFi, Glue, Data Factory, SAP Data Services, Fivetran, Airbyte,
  Matillion, dbt. `familyHolders` (`src/lexicon.js`) and coverage: a tool
  of a family a practised skill sits on is adjacent, to verify
  (`via: 'family'`), never yes; a lab skill brings nothing. Only marked
  families do (a monitoring skill does not bring Prometheus near). ODI
  and Glue are reached first through Oracle and AWS (adjacent too). The
  owner's profile skill is "ETL data pipelines (Kafka, CFT, MQ, TIBCO,
  PL/SQL, Control-M)", alias ETL (his precisions of 2026-11-18). 1 test,
  4 defences.
- [x] **2.52** (2026-11-18, the first CV with the footer) **The page is
  measured without the footer.** The footer sits at the very bottom
  (y 830 of 842 pt): every measured layout read as a full page and the
  skills column fell to two per group. `run.js` measures with `made_by`
  empty; the final docx and PDF carry it. 1 test, 1 defence.
- [x] **2.53** (the owner, 2026-11-18: "je ne peux pas utiliser de pdf pour
  une offre, pourquoi ?!") **An offer dropped as a pdf or docx.** The page
  sends it base64 to `POST /api/offer-text` (local and public; name with
  no path, `.pdf .docx .txt .md`, 180 KB at most on the page);
  `offerFromFile` (`src/sources.js`) reads a docx's paragraphs or a pdf
  through `tools/pdftext.py`, no model call; the text goes into the offer
  list. Also: the page refused a pasted real offer as "plusieurs offres"
  because "Compétences attendues :" came once per domain; that heading no
  longer counts (the other section headings still catch two offers in one
  text). 3 tests, 5 defences.
- [x] **2.54** (the owner, 2026-11-19: "PromQL manquant alors que je
  travaillais avec Prometheus") **PromQL is Prometheus.** `data/tech.json`
  gives Prometheus the alias PromQL (its query language): a requirement
  naming it is the same concept. 1 test, 1 defence.
- [x] **2.55** (seen 2026-11-18 on the public site, a comparison) **Groq
  cut short: a long listing in batches.** The router's journal: one Groq
  call of 23 511 characters (about 6 000 of the minute's 8 000 tokens),
  `finish_reason length` in 7 s; the offer listed about 30 requirements and
  their rows did not fit in the rest. Past `REQUIREMENTS_BATCH` (12) listed
  rows, a split analysis classifies them in batches (`buildSplitPrompts`
  `batches`, ids kept global), each with the offer and the skills; the
  choices call gets them all. Each batch is one Groq minute: about 4 min
  for 30 rows. Real run on the VM (2026-11-19): Groq done, 81, 275 s. Gemini in the
  same comparison: 429, free quota spent (not a bug). 1 test, 2 defences.
- [x] **2.56** (the owner, 2026-11-19: "le sens du service, c'est un soft
  skill de presta, évidemment que oui") **Service-minded is a personal
  quality.** `QUALITIES` (`src/text.js`) gains "sens du service / du
  client", "orientation client", customer focus, service-minded: met like
  every quality (2026-10-14), shown for the interview. Replayed on the
  386 requirement names of the VM's runs: only "Sens du service" changes.
  1 test, 1 defence.
- [x] **2.58** (the owner, 2026-11-19, after a recruiter's feedback:
  listing skills on the left is not enough, each must be told by what was
  done, experience by experience) **A skill shown is told by a bullet.**
  The bullets stay the profile's own sentences, chosen by code (no model
  writes them: no padding from small models, no robotic tone). After the
  picks and the per-experience limits, `defaultBullets` adds, for each
  matched skill no selected bullet tells, its best-ranked bullet. The
  report's "To anchor in the profile" lists the matched skills shown on
  the left that no bullet of the CV tells: one sentence to add to the
  profile when it matters, so the profile grows from real offers instead
  of an exhaustive list written up front. 2 tests, 3 defences. Real run:
  to measure (page fit, the bullets the layout cuts).
- [x] **2.59** (the owner, 2026-11-19) **The founder's R&D first.** When
  the R&D experience tells something (rule 3 of the profile still decides
  whether it does), `buildModel` puts it first; the main missions follow
  in order. Its title is the profile's (the compile script's), not code.
  1 test, 2 defences; two order tests rewritten.
- [x] **2.61** (2026-11-19, the owner) The A4 page's options: linear or
  two columns, keyword highlight density 0-3, detail 1-3 (keywords reused
  per experience at 3), one or two pages when content justifies it. Tests in
  `test/a4.test.js` and `test/page.test.js`, six defences in `public.json`.
  Open: the same options for the docx (a linear template) and a per-profile
  default stored with the profile (multi-profile publishing, 6.3).
- [x] **6.4** (2026-11-19, the owner) The paid part, apart from the local
  generator: `premium/` (server, accounts, credit packs, simulated payment,
  free preview that never sends the CV's text, paid generation refunded on
  failure, cost model, LinkedIn add-on). Demo only; `premium/README.md` lists
  what going public needs (API adapter for the paid and preview modes, real
  payment, legal texts). Tests `test/premium.test.js`, plan `scripts/sabotage/premium.json`.
  6.4b: impulse packs (1.49 to 35.99 EUR, Haiku 5.5), one charm-priced grid per
  market (8 currencies), checkout and receipt pages. 6.4c: GDPR (notice accepted,
  export, erasure, retention purge, no card stored).
  6.4d: a real use end to end in CI (`test/premium-e2e.test.js`); saving a
  profile and the profile chat need a purchase (the packs come with the 402);
  the chat: 20 messages with the first pack, then 1 credit = 20 messages;
  password recovery by a one-time mail link (demo mail: console + outbox);
  the privacy contact from `--contact` / `PREMIUM_CONTACT`, never in the repository.
  6.4e: online at cv.<domain>/premium/ (Caddy strips the prefix, the pages
  are relative; compose service `premium` on the VM, port 18791, accounts in
  $DATA/premium, PREMIUM_CONTACT in $DATA/.env).
  6.4f: SQLite (node:sqlite, no dependency), one file $DATA/premium/premium.db
  in the premium container; secure_delete; hourly consistent snapshots
  (VACUUM INTO) in $DATA/premium/snapshots, the last 48 kept.
- [x] **6.7** (2026-11-20, the owner) Fewer markets, every page in their
  language. Four currencies (EUR, GBP, USD, CHF; `en-*` elsewhere → USD,
  the rest → EUR). `web/i18n.js` (one classic script, both servers, loaded
  first): the French text is the key, `EN` its English; `data-i18n`,
  `data-i18n-attr`, `data-lang` blocks for prose; `?lang=` > stored > browser
  > French; an English/Français link on every page. Every page translated
  (generator, A4 page, questions, premium, checkout, admin, privacy); the
  English privacy notice says the French prevails (the owner). Test
  `test/i18n.test.js`: every marked key and `t('…')` has its English, no
  French left outside `t()` in the page scripts. The link preview
  (`og:description`) stays French: scrapers run no script. Also: a
  "try itsaresume premium" link in the public page's pitch, and the add-on
  put forward on the premium page (its own section, install steps, link).
- [x] **6.8** (2026-11-20, the owner) Database management and an admin page,
  first part: `premium/web/admin.html` (counts, integrity, revenue per
  currency, snapshots with the newest checked, accounts search, credit
  changes with a reason, logged in `admin_log`, never below zero). Admins:
  `PREMIUM_ADMINS` in $DATA/.env, none = nobody. Tests
  `test/premium-admin.test.js`, defences in `scripts/sabotage/premium.json`.
  Next (6.8b): refunds of an order, an account's erasure from the page (with
  the same log), CSV export of the orders for the accounts, and the admin's
  view of a failed job.
- [x] **6.8b** (2026-11-23) Admin, second part: an order refunded once
  (`refunded_at`; the credits it gave that are left are taken back; out of
  the revenue; the money itself at the payment provider), an account erased
  from the page (a reason, logged; never the admin's own), the orders as CSV
  (a cell never opens as a formula), the failed generations. Prices written
  in the page's language (`i18n.money`: €1.49 / 1,49 €).
- [x] **6.9** (2026-11-23, before going public) Attempts limited
  (`premium/limits.js`): failed logins per address and per network address
  (then even the right password waits; `Retry-After`), recovery mails per
  address and network address, new accounts per network address; the
  proxy's `X-Forwarded-For` trusted only from the machine itself. The
  premium server's messages in French on a French page
  (`i18n.serverText`, a test keeps every message translated). Tests
  `test/premium-limits.test.js`. Left before going public: e-mail
  verification, the real payment, the API adapter (`premium/README.md`).
- [x] **6.10** (2026-11-23, before going public) The address confirmed by
  a mailed one-time link (24 h) before buying or generating; a new link on
  request (3 an hour); an erased account's links go with it. Off until a
  real mailer exists (`PREMIUM_REQUIRE_VERIFIED=1`). Tests
  `test/premium-verify.test.js`; the sabotage found two tests too weak (a
  second use tried at the expiry instant; an erased link tried before the
  address signed up again), both fixed.
- [x] **6.11** (2026-11-23) A real mailer: `premium/smtp.js` (no
  dependency; implicit TLS or STARTTLS, AUTH PLAIN, refused in clear to
  another host; UTF-8 base64 body, RFC 2047 subject, an address with a line
  break refused). `PREMIUM_SMTP_URL` + `PREMIUM_MAIL_FROM` in `$DATA/.env`;
  set, the address check is on (`verificationRequired`,
  `PREMIUM_REQUIRE_VERIFIED=0` to keep it off). Tests
  `test/premium-smtp.test.js` (a fake SMTP server), 7 defences. Left to the
  owner: an SMTP account (his provider) in the VM's `.env`.
- [x] **6.12** (2026-11-23) Real payment through Stripe Checkout
  (`premium/stripe.js`, no dependency), off until `STRIPE_SECRET_KEY` and
  `STRIPE_WEBHOOK_SECRET`: the order waits in `pending_orders` and is
  credited only by the signed `checkout.session.completed` (paid, the
  order's amount and currency, once); `checkout.html?order=` shows the
  receipt and waits for the credits. Tests `test/premium-stripe.test.js`,
  8 defences. Left to the owner: his Stripe account, the webhook endpoint,
  invoices, VAT, terms of sale (`premium/README.md`).
- [x] **6.13** (2026-11-23) The customer's orders: `/api/me` lists the
  account's own (newest first, no address, no payment reference), the page
  shows "Mes commandes", each with a receipt (`GET
  /api/orders/:id/receipt[?lang=en]`, plain text, `premium/receipt.js`:
  order, date, pack, amount, "demo payment" or "refunded on" when so, "not
  an invoice"); none for a pending order or another account's.
  `test/premium-orders.test.js`, 4 defences.
- [x] **6.14** (2026-11-23) Stripe's other events, signed as 6.12: a full
  refund made in Stripe's dashboard (`charge.refunded`, `refunded: true`)
  takes back the credits left, once, logged as by `stripe` (the payment
  reference is kept on the order for that); a partial refund changes
  nothing (the owner's call, then the admin page); an expired Checkout
  (`checkout.session.expired`) drops its pending order; a delayed method
  (`checkout.session.async_payment_succeeded`) credits as a card. The
  owner subscribes the endpoint to those four events. 3 tests, 5 defences.
- [x] **6.5** (2026-11-19, the owner) **Haiku-first, code-first**: a CV in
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
  (f) 2026-12-17: the owner accepts about 15 s; closed.
- [x] **6.21** (2026-12-22) **`itsacv rehearse <link>`** plays an invited
  stranger's way on the real site: the link, a CV of 900 kB, the wait, the
  PDF read back (one page, the name, no invented skill). It would have
  shown that the front refused any file over 300 kB while the page said
  3 MB (`deploy/vm/Caddyfile`: 9 MB for the two paths that take files).
- [x] **6.20** (2026-12-22) **A run waits for a model's limit to lift.** The
  VM's failed runs were nearly all a quota or an outage. A
  refusal that says when it lifts, soon (30 min for a visitor, 6 h for the
  owner), puts the job aside with its files and runs it again, twice at
  most (`resumeAt`, `waitsForLimit`); later than that, the page says when to
  come back.
- [x] **6.19** (2026-12-22) **The manual recette, automated.** Sheets 1, 8
  and 10 in Chromium (`test/browser.test.js`, `test/fixtures/browser.js`),
  9 and 11 against the real router (`tests/customer_e2e.rs`). Found: the
  add-on's popup said "[object Object]", the follow-up draft button threw.
- [x] **Red team of the whole code** (2026-12-22, one Opus agent, 19
  findings, all closed; `test/hardening.test.js`,
  `test/honest-profile.test.js`, plan `hardening.json`). Servers: an
  unreadable address, a full disk or a restart no longer stop premium or
  lose a credit; a visitor's document is read in a process of its own,
  killed after 15 s (`src/reader.js`); nothing of a visitor outlives their
  CV. Honesty: every field of an uploaded profile is held to the file, not
  its sentences alone; years are the skill's own; a certification is the one
  named; a product has one identity under all its names (`sameProducts`).
  Money: a customer's call that may have been billed keeps its place in the
  day's ceiling. Deploy: only a version that answered is gone back to.
- [x] **6.18** (2026-12-17) A requirement the offer states by another of its
  names ("Postgres" for "PostgreSQL") was dropped as not stated: kept now
  when the whole name is the same curated technology (`otherName`,
  `src/lexicon.js`). The wrong matches seen on 2026-10-06 ("stockage"
  through `p2p`, "AI", "SRE", "scalarment") were replayed: closed since.
- [x] **3.6** (2026-12-17) **A version that never answers is taken back.**
  `auto-deploy.sh` keeps the serving images as `:previous`, waits up to 5
  minutes for the router, the generator and the accounts' page, else runs
  the previous images again and sets the commit aside. 2 cases, 5 defences.
- [x] **2.24** The A4 page in the browser. Sheet 2 of the recette is now
  `test/print.test.js`: Firefox and Chrome print it on the CI's Linux
  (one A4 page, selectable text, the colours, no toolbar). It found a blank
  second page when "two pages" held a few lines too many: closed. Known
  loss, said in the page: the server's ATS check of the PDF.
- [x] **Calls that fail before an answer** (red team, 2026-10-05) are
  counted in the QA log (`failed_calls`), their tokens unknown.
- [x] **6.17** (the owner, 2026-12-17) **How far a generation is.** He
  accepts about 15 s an analysis (6.5f closed; `ITSACV_PROMPT=slim` stays
  off, never measured on real runs) if the wait is plain to see. Each model's time
  is the median of its last 5 runs of the QA log (`src/eta.js`), shown in
  the menu and above the button; a running job has a bar, its percentage
  and what is left; a queued one, when it starts. No time known: a bar
  without a figure. `test/progress.test.js`, 9 defences.
- [x] **3.5b** (2026-12-17) **The VM's build is capped.** The deploy of PR
  245 took the VM to a load of 23 to 27 on 2 cores: compose caps the
  containers, not their build. `auto-deploy.sh` now builds in a
  `docker-container` builder (half a core, 64 shares, 2 GB), never without
  it, and runs the script it has just pulled. 3 cases, 3 defences.
- [x] **6.16** (seen 2026-12-14, an SRE offer run three times) A named
  product the profile lacks read "no" or "adjacent" by run (Dynatrace).
  It is adjacent: the owner's ruling of 2026-10-25, a tool of a practised
  family is near it. `data/tech.json` gained 8 monitoring products, so the
  code decides, whatever the model says. 1 test (24 cases), 1 defence.
- [x] **2.1d** (2026-12-17) The corpus says, for 156 technical
  requirements, the match the synthetic profile deserves (`match`), and
  `test/corpus-match.test.js` holds the code to it against a model that
  says "no" to everything, then "yes" through an unrelated skill. Found:
  "Go" or "z/OS" through Terraform was a full yes (no word long enough to
  check); now judged whole (`SHORT_PRODUCTS`, `src/kinds.js`). 15 products
  added. One known gap, `match_known`: Control Tower (AWS).
- [x] **6.15** (seen on an SRE offer, 2026-12-14) Three readings
  fixed. "Détection proactive des incidents" held a quality word
  ("proactiv") and was set apart, unscored: a name holding a technical
  activity (`OPERATIONS` in `src/text.js`: anomal, incident, monitor,
  supervis, alert, observab) is never a quality (`isQuality`,
  `src/kinds.js`). "Esprit critique", "sens critique", "critical thinking"
  are qualities (they counted as unmet must-haves). A layout failure names
  its engine (`name` on Word's and LibreOffice's engine, `src/run.js`):
  on Linux the report said "Word failed" when LibreOffice's PDF reader
  (PyMuPDF) was missing. 2 tests, 3 defences (one existing anchor moved).
- [x] **2.63** (seen on the RTE CV, 2026-11-23) The made_by footer took
  Times New Roman (no font on its run, the styles' default): it now takes
  the body's font (Calibri), in both templates. 1 test, 1 defence. The
  "Ubuntu yes" of the same run was read again: the requirement is
  "Linux / Enterprise Linux / Ubuntu/Debian" (RHEL and Debian attested),
  "Alma Linux 9.8" alone is adjacent: no rule to add.
- [x] **2.60** (seen in the 2026-11-19 comparison, done 2026-11-23) A
  "yes" whose skills are all at notions level (GCP "montée en compétence"
  read yes by Groq) is now adjacent, said in the repairs ("its skills are at
  notions level only"), scored and shown as near. Lab-only stays yes with
  half credit and "(lab only)" (unchanged). Measured on the 31 local runs:
  no notions-only yes there (the GCP case came from the VM's comparison),
  so nothing honest is lowered. Test `test/rules.test.js`; 2.40's GCP case
  in `test/years.test.js` now checks the count never lowers it.
- [x] **2.62** (the owner, 2026-11-23, done the same day) **A linear (single-column) docx
  template** beside `two-column`, shaped like his own one-column CV
  (name, headline, contact, a shaded focus line, then centred ruled
  headings: profile, experience, skills, education; experience header
  "org | title" with the dates right-aligned, bullets, a grey italic Env
  line; skills one line per group "Title: a, b, c"). Built by
  `tools/linear-template.mjs` from the two-column package (no personal
  text: the same "tags only" test), drawn in the marine roles so palettes
  recolour it, found by `listTemplates()` like any template, labelled in
  the page's select. Same tags as the model; lists joined in place by the
  render parser (`{items|join}`, `{glance|dots}`). Word fits it to one full
  page as it does the other.
  Defences in `scripts/sabotage/content.json`.
  Done: `test/linear.test.js` (5 tests), 2 defences; a real offer's CV
  came out at 0.98 page in Word (the two-column one at 0.88).

## 8b. Open steps as written up to 2026-11-25

- [~] **2.1** Measure quality: a labelled corpus of offers, recall of
  requirements, false refusals, per model; a deterministic requirement
  floor.
  - [x] **2.1a** (2026-09-30) The corpus (`corpus/`, written by hand, not
    by a model: labels a model wrote would measure the model against
    itself) and `src/measure.js` (`corpusProblems`, `measureImportance`,
    `recall`); 7 tests, 4 defences (`scripts/sabotage/corpus.json`).
  - [x] **2.1b** Fix the three misses `importanceIn` shows on the corpus,
    red first from the corpus lines: (1) negation, "n'est pas obligatoire
    mais sera appréciée" and "Kubernetes is not required" read as musts (a
    negated must cue is no must; "pas obligatoire mais appréciée" is nice);
    (2) "Une certification AWS est un atout" makes AWS itself nice while a
    mission needs it (a cue on "certification X" applies to the
    certification, not to X); (3) "would be a big plus" is silent (the NICE
    alternation misses "be a big plus"). Drop each `known` it fixes; add a
    corpus offer for each new phrase; replay the rules on real runs
    (`~/.itsaresume/migrations/rules-replay.mjs`) before shipping.
    Done 2026-09-30: `NEGATED` before every must cue, `onlyCertified`,
    "a big/real/huge plus"; 7 cases, 3 new defences; the replay of the real
    runs is unchanged (the replay scripts now take `CV_SRC`, default
    `D:/GitHub/itsaresume/cv/src`: they pointed at the archived repository).
  - [x] **2.1c** Listing recall per model: `scripts/measure-listing.mjs
    --url <router>` sends each corpus offer through `listRequirements` and
    prints recall and misses. **Bionic (`qwen3-coder-next`), 2026-09-30,
    two runs: 66/75 (88 %) then 63/75 (84 %)**, 10-108 s per offer. Missed
    in both runs: the whole "Nice to have:" list of `en-platform-startup`
    (Rust, Datadog, SOC 2, open source), GCP, the languages (Anglais,
    Spanish), OpenShift, Rigueur; it also listed the excluded "Kubernetes is
    not required" once. **Sonnet, 2026-09-30, one run: 75/75 (100 %)**,
    5-16 s an offer, 87 items listed; it also listed the excluded
    Kubernetes. Measured from one router with named backends (router 8.22,
    `measure-listing.mjs --backend sonnet|qwen`, cv 8.23: `complete()` sends
    `backend` only when asked).
  - [x] **2.1f** A name the offer only denies ("Kubernetes is not required
    for this role", "n'est pas requis") leaves the listing: both models list
    it, and the analysis would then count it. Code, after the listing: drop
    a listed name whose every mention in the offer sits in a clause with a
    negated must cue (`NEGATED` in `importance.js`) or "ne ... pas"; keep it
    if any mention is plain. Red test from the corpus's `excluded` names:
    the listing that holds them loses them; a plain mention keeps them.
    Done 2026-09-30: `onlyDenied` in `src/listing.js` (sentence level; a
    nice cue in the sentence keeps it); 2 tests, 2 defences. Replayed on the
    owner's real offers: it drops nothing; the floor adds only names the
    offers put under a must/nice header.
  - [x] **2.1e** A deterministic listing floor, from 2.1c's stable misses:
    the items of a list under a header (`Nice to have:`, `Must have:`,
    `Atouts :`, `Pré-requis :`...) and of a header line's own enumeration
    are requirements even when the model's listing drops them; added with
    the header's importance, named by the offer's own words. Red test: the
    corpus's `en-platform-startup` listing without its nice list gets it
    back. Measure again with 2.1c: recall must rise, excluded names stay
    out (a negated line adds nothing).
    Done 2026-09-30: `floorItems` and `withFloor` in `src/listing.js` (at
    most 6 words an item; also when the listing cannot be read); 7 tests, 7
    defences (`scripts/sabotage/floor.json`). Bionic with the floor: 69/75
    (92 %), `en-platform-startup` 12/13; still missed: GCP, the languages
    (Anglais, Spanish, permis B: language.js handles languages later),
    Rigueur, "open source".
  - [x] **2.1h** (2026-09-30) The eight corpus offers end to end on the
    owner's profile through the local model alone (Bionic): 8/8 valid at
    the first attempt, 132-205 s each, 0.83-0.91 page, ATS ok. The low
    scores (15-47 on SRE/platform offers) come from the profile (Kubernetes
    "never claimed", DNS/TCP/IP waiting for the owner), not from the code.
  - [x] **2.1d** Done 2026-12-17, above.

- [ ] **2.5** The owner's profile edits, recompiled (private data).

- [ ] **3.x** Generation on the VM, Claude first (ADR-11, the owner's
  decision of 2026-10-01; ADR-7 kept the pipeline on the laptop). Steps:
  - [x] **3.1** A LibreOffice layout engine (`src/libre.js`, same
    interface as `word.js`: `measure(docx, pdf?) -> {pages}`), used when
    Word is absent and `soffice` is present: docx -> PDF headless, page
    count and fill read from the PDF (PyMuPDF or pdf text). Red tests with
    a fake `soffice`; then measure on the corpus against Word (same CVs:
    pages and fill within 3 %?) before trusting it. Linux side checked in
    WSL (install libreoffice there) and on the VM.
  - [x] **3.2** An image for the generator (Node + LibreOffice + fonts of
    the template), and a compose on the VM: router (existing image, the
    `claude` CLI, `CLAUDE_CODE_OAUTH_TOKEN` from the owner's `claude
    setup-token`, never committed) + generator `--public-host`; Caddy
    points `cv.<domain>` at it instead of the laptop tunnel. The private
    profile (`~/.itsaresume/profile.json` and its truth document) copied to
    the VM by a script, never in the image.
  - [x] **3.3** The local model as a second backend when the laptop is on:
    the laptop opens a tunnel that exposes Bionic (54321) to the VM, the
    VM's router lists it after Claude (`timeout_secs` below the
    generator's); laptop off and Claude spent: the page says "réessaie plus
    tard" (an `Exhausted` mapped to a clear message), never a crash.
  - [x] **3.5** (2026-10-04, the owner: a merged change must reach the VM
    without him typing) The VM follows `main` by itself:
    `deploy/vm-generator/auto-deploy.sh` (fast-forward only, then `docker
    compose up -d --build`; refuses local edits, local commits, another
    branch; a failed build is retried after a doubling wait, 2.44) under a systemd
    user timer (`deploy/vm-generator/systemd/`, every 5 min). Pull, not
    push: no key or address of the VM leaves it, nothing in CI or a
    cloud session. Six cases in `test-auto-deploy.sh` (real git, fake
    docker; CI job `handover`), five defences
    (`scripts/sabotage/auto-deploy.json`). Waits on the owner: the
    one-time install (`compose.yaml`'s header).
  - [x] **3.4** Real check from outside, laptop OFF: one new offer on
    cv.<domain>, a CV served by Claude from the VM; then the Bionic path
    with the laptop on.
  Done 2026-10-01: `src/libre.js` + `tools/pdfmeasure.py` (5 tests);
  measured on the VM against Word on 14 CVs: LibreOffice reads 1-2 % shorter
  every time (never longer: no overflow), about 3 s a measure. `cv/Dockerfile`
  (1.05 GB on aarch64), `deploy/vm-generator/compose.yaml` (router and
  generator, host network, the generator on 127.0.0.1:18790 where Caddy
  already proxies), `deploy/laptop/bionic-tunnel.sh`; private data in
  `~/itsacv-data` on the VM (0700). Real check from outside: a new offer on
  cv.<domain> generated ON THE VM through Bionic (tunnel), 173 s, 0.90 page,
  ATS ok, PDF and Word served. The public intake refused a 286-character
  offer as "not an offer": look at its rule with real short offers.
  Waits on the owner: `claude setup-token`, the token in the VM's
  `~/itsacv-data/.env`; then router.toml takes the claude block first
  (router.example.toml) and `docker compose up -d router`.
  3.4 done 2026-10-01: the owner's token on the VM, router.toml Claude
  then Bionic; with the laptop tunnel cut, a new offer on cv.<domain> was
  served by Claude from the VM (108 s, 0.92 page, PDF and Word). Found on
  the way and fixed: the CLI lost output past 128 KiB written into a pipe
  (router #54); a reload lost the visitor's jobs (cookie, #53); CI's newer
  stable deprecated fetch_update (#55). The intake refusing a short real
  offer stays to look at.

- [~] **4.x** (the owner, 2026-10-04: "later") **Another profile than the
  owner's.** Today one profile is loaded at start (`--profile`,
  `loadProfile`), compiled privately with its truth document and verdicts.
  Before any code, settle with the owner (closed questions):
  (a) what is uploaded: the compiled `profile.json` (schema of
  `src/profile.js`, only someone with the tooling can make one) or a CV
  (docx/PDF) the tool compiles (a model call, and every honesty check
  rests on a profile nobody verified); (b) who may: the owner only (local
  page, `--profile-dir`), or public visitors (their personal data on the
  owner's machine and in the owner's Claude quota: GDPR, retention,
  deletion); (c) where it lives: memory only for the visitor's session, or
  disk. Recommended first step, whatever (b) says: **4.1** the server
  takes a profile per job, not per process: `deps.tailor({ profile })`,
  `POST /api/jobs` with a `profile` id from a closed list of files in a
  directory the owner fills (`--profiles DIR`); the job, its log line and
  its run directory name the profile; reuse (`findReusable`) keys on
  (offer, profile), never the offer alone. Red tests in
  `test/server.test.js`: two profiles, one offer, two different CVs; an
  unknown profile id 400; a reuse never crosses profiles; in public mode
  the profile list is the owner's choice (`--public-profiles`), never the
  directory. Sabotage: the reuse key without the profile.
  **4.1 done 2026-10-04** (`cv/profile-per-job`): `src/profiles.js`,
  `serve --profiles DIR`, the page's profile choice (shown only with
  several), `run.json` records the profile, reuse matches it, public mode
  knows `default` alone and lists none (`publicStatus` drops `profiles`:
  other people's names). Eight tests, thirteen defences
  (`scripts/sabotage/profiles.json`). Not done, waiting on the owner's
  answers to (a)-(c): an upload, a public choice, retention. `itsacv
  tailor` has no `--profiles` (use `--profile FILE`). Next: 5.1, the
  code-only matrix, now unblocked.

- [ ] **2.24** (the owner, 2026-10-06, before 2.22c) **The A4 page in the
  browser.** Some CVs fill less than 80 % of the page. The browser lays out
  a fixed A4 template (thin margins, our fonts served locally, no remote
  asset) and fills it exactly; the PDF is the browser's print (`@page`
  A4, an "Exporter en PDF" button). The docx stays, as an option, without
  the full-page promise. The split keeps "the model selects, the code
  decides": the server sends only what the honesty checks allow, ranked;
  the browser only chooses how many of them fit. Steps:
  - [x] **2.24a** (2026-10-12) The server's ranked content: `GET /api/jobs/:id/page`
    returns the CV as data (header, summary, sections, items each with a
    rank and a "must" flag: main missions always), no layout. Red tests:
    nothing the docx would refuse appears; the order is the docx's.
    Done: `pageData` (src/tailor.js), stored as `result.page` by serve.js
    (fresh and reused runs), `GET /api/jobs/:id/page` (404 when absent,
    same visitor check as files); items `{id, text, rank, must}`, rank 0 =
    a main mission's floor bullet not ranked; 3 defences (public.json).
    **For 2.24b**: the docx caps every other experience at the reference
    experience's bullet count (`most` in buildModel); the fill must keep
    that cap when it adds by rank, or the page shows what the docx would not.
    Known: the "Invite 0600" defence stays green on Windows (chmod is a
    no-op there); Linux CI verifies it.
  - [x] **2.24b** (2026-10-13) Done: `web/cv.html` + `cv.css` + `cv.js`,
    served at `/cv.html?job=<id>` (STATIC, same CSP). `fill(page, sheet)`:
    musts first (spacing shrinks 1.15 → 1.0 if they overflow, said in
    `#notice`), then items by rank under the docx cap (an experience waits
    until the reference has as many), stop at the first overflow; then
    spacing widens by 0.05 up to 1.5 while under 95 %. `pageData` now gives
    each experience `reference` and `when_empty` (null: a short mission is
    dropped; `{title, env: ''}`: an R&D project goes sober). Tested in
    `test/a4.test.js` over a fake sheet (heights given), not the page.js
    DOM; 5 defences (public.json). **Not yet seen in a real browser**: no
    link to it from the job page, fonts are installed ones (Calibri,
    Carlito fallback), not served.
    The spec: the A4 template (`web/cv.html` + `cv.css`, served by
    `serve`, same CSP: no inline script or style) and the fill in
    `web/cv.js`: add items by rank while the page does not overflow
    (`scrollHeight` against the A4 box), then widen the line spacing
    within fixed bounds until the fill reaches >= 95 % or the bound.
    Must items never dropped; if they overflow, shrink within bounds and
    say so. Tested over the fake DOM of `test/fixtures/page.js` with
    item heights given.
  - [x] **2.24c** A link « Page A4 » per done job (web/app.js, new tab);
    a button « Imprimer / PDF » calls `window.print()`; `@page` A4 margin 0
    and `@media print` hide all but the sheet. 3 defences (http.json).
  - [x] **2.24d** (2026-10-13) Measured on the 26 real runs (bench:
    `~/.itsaresume/migrations/a4-fill-bench.mjs`): the browser fills
    0.95-1.00, spacing 1.15-1.35, no overflow; the Word/LibreOffice PDFs
    fill 0.67-1.03 (11 under 0.95). Two bugs of 2.24b found and fixed:
    the fill was read on the fixed A4 box (scrollHeight >= clientHeight,
    so 1.00 everywhere and the spacing never widened), now on an inner
    block; the float:right dates came out before every title in Chrome's
    PDF text, now a flex head (title, org, dates). Chrome headless
    print: one page, text selectable, button hidden. **Left to the
    owner**: the same print by hand in Firefox.
  - Lost, said in the page: the server's ATS check of the PDF (the server
    no longer sees the printed PDF).

- [ ] **2.25** (the owner, 2026-10-06) **A shorter prompt, same
  quality.** Today the whole profile goes into every prompt (<= 14.5k
  tokens at worst). Standard profiles built on **ESCO** (the EU's
  skills/occupations taxonomy, free, in French, SKOS: stable URIs,
  broader/narrower/related links, essential/optional skills per
  occupation). The v4 compilation maps each skill to its ESCO URI (by
  code and a reviewed table, never invented; unmapped skills stay, flagged);
  the offer's requirements map to ESCO concepts, code picks the closest
  occupation(s), and the prompt carries only the profile's skills and
  experiences linked to them. ESCO's links may also replace or feed the
  home lexicon (`src/lexicon.js`). The owner's reason (2026-10-06): the
  site will later test an offer against other profiles, do matchmaking
  (5.x) and help write a profile; ESCO is the common language for all
  three, so the mapping is written profile-agnostic. First
  measure (prompt tokens per section on the 26 runs, from the QA log),
  then replay (`rules-replay.mjs`, `guard-replay.mjs`): the subset ships
  only if no run loses a matched requirement it had.
  - **Measured 2026-10-13** (`~/.itsaresume/migrations/prompt-sections.mjs`,
    the 7 runs that kept offer.txt; tokens ~ chars/4): the analysis
    prompt is 4.9-5.1k tokens, not 14.5k: skills 2.2k, experiences 1.1k,
    system 0.8k, facts 0.4k, offer 0.1-0.4k. The ceiling of the saving is
    ~3k tokens per analysis call.
  - **ESCO, measured 2026-10-13** (search API, French; private
    `~/.itsaresume/esco/skills-candidates.json`): 9 of the 84 profile
    skills have an exact ESCO title (PostgreSQL, Ansible, C++, C#, DevOps,
    Cisco, HTML/JS, two languages); 18 have nothing (Prometheus, Grafana,
    Terraform, Vault, ELK, PagerDuty, ServiceNow...); the 57 others get
    hints, mostly wrong ("GitLab CI" -> "inspirer de l'enthousiasme pour
    la nature"). **Waiting on the owner**: ESCO as the common vocabulary
    covers occupations and soft skills, not this profile's tools. Options:
    (a) ESCO for occupations and generic skills + the home lexicon
    (`src/lexicon.js`) for tools; (b) the home lexicon alone for the
    prompt subset, ESCO deferred to 5.x.
  - **Option (b) chosen (owner, 2026-10-13), replayed offline the same
    day** (`~/.itsaresume/migrations/subset-replay.mjs`, no model call: the
    skills each past run's requirements pick through `relate()` and names,
    against the skills the model matched and put in the CV's groups).
    Per skill: subset median 6 of 84, **23 of 26 runs lose a matched
    skill** (gitlab-ci, architecture, prod-ops, puppet...: the model links
    "CI/CD" to GitLab CI, the lexicon does not), 26 of 26 lose CV-group
    skills. Per group (keep every group touched): median 32, still **16 of
    26** and 25 of 26. The gate fails; nothing shipped. The skills
    section also feeds the CV's skill groups, so a requirement-driven
    subset cannot hold that role. **Waiting on the owner**: drop 2.25 (the
    prompt is ~5k tokens, ceiling ~3k saved), or a format-only shrink
    (same skills, fewer tokens: measure first).
  - **The owner's decision (2026-10-13)**: links + compact format; no
    prompt filtering until the leave-one-out replay loses 0 runs. Measured
    first (`~/.itsaresume/migrations/links-loo.mjs`): links mined from the
    model's past matches (requirement words -> skills), learnt on 25 runs
    and tested on the 26th: kept median 41 of 84, 10 of 26 runs lose a
    matched skill, 53 of 277 matches missed (lexicon alone: 23 of 26).
  - **Batch of 2026-10-13** (the owner asked for several steps in one PR):
    2.25a, 2.25b, 2.3b-ii (opt-in), 2.22d, 5.1 below.
  - [x] **2.25a** Mined links in the lexicon. A link seen in >= 3 distinct
    offers is accepted by code; below that it waits in a small private
    index the owner fills now and then (`~/.itsaresume/links.json`:
    `{words, skill, verdict: same|near|no}`), never in the repository
    (his skills). `relate()` reads both. Also the owner's ruling: AD CS and
    ADFS are near Active Directory (adjacent, never yes, never no). Test on
    the synthetic profile; replay `links-loo.mjs` and the score replays.
    **Done 2026-10-13**: `src/links.js` (mine, merge, read, `linkedSkills`,
    `shortlist`); `loadProfile` reads `links.json` beside the profile.
    Mined links only shortlist (the model's past readings never ground a
    match); the owner's verdicts act in `normalize()`: same grounds, near
    holds a yes at adjacent and lifts a no to adjacent, no drops the pick.
    Private file written by `~/.itsaresume/migrations/mine-links.mjs`
    (runs grouped by offer.txt): **only 8 distinct offers** behind the 26
    runs, so 5 links reach 3 offers and 929 wait; AD CS / ADFS ruled near
    the answered Active Directory skill. Reviewing 929 by hand is not
    realistic: see §10.
  - [x] **2.25b** A compact prompt format, same skills: measure tokens
    first (aliases, terms, level words, ids), then `rules-replay.mjs`;
    ships only if no run loses a matched requirement.
    **Done as an opt-in 2026-10-13**: `buildPrompt(..., {compact: true})`,
    skills under their group, one letter per level, alike terms once;
    -2.1k chars (~525 tokens, 13 %) on the real profile. Every id, name,
    alias and term kept (tested). Not on by default: the gate needs the
    model (rules-replay cannot see a prompt change) -> 2.25c.
  - [x] **2.25c** The real A/B: `ITSACV_PROMPT=compact,shortlist` vs off on
    the 6 runs that kept offer.txt and raw.json (~24 calls on the Pro
    quota, the owner's go first); compare matched requirements row by row
    (2.3b-ii's rule: no yes -> no without a named reason); switch the
    default on only if none is lost.
    **Done 2026-10-29 (the owner's go): not switched on.** Six real
    offers, Claude, `--no-layout`, each arm in its own out dir sharing the
    same cached listings (`~/.itsaresume/out/ab-2.25c/{off,on}`, compared
    by `~/.itsaresume/migrations/ab-2.25c.py`): 4 offers identical
    (100, 100, 59, 80 both arms); the infrastructure architect gains
    (64 -> 71, not-qualified -> partial: Industrialisation yes, POC
    adjacent); the AI tech lead loses (60 -> 47): with the compact prompt
    the model answered 30 rows for a 14-row listing, the English names
    and their French translations, and 5 of the English rows went down
    (4 adjacent -> no, 1 yes -> adjacent). The gate (none lost) fails;
    `ITSACV_PROMPT` stays off. Mechanism: the cached listing named that
    offer's rows in English; with the compact prompt the model answered
    them translated into French, and `mergeListed` (src/listing.js), which
    matches names by words, saw the 14 English rows as left out and added
    them back as "no" (then coverage raised some): every requirement
    counted twice. If 2.25 is retried: a red test first that a translated
    row is not added twice (or that the analysis must keep the listing's
    names, checked by code), then one more A/B of that offer only.

- [ ] **2.26** (the owner, 2026-10-13) **Run-to-run variance, framed.**
  Temperature: `claude -p` takes none (router `claude_code.rs`), Bionic's
  API would (not sent today). **Measured 2026-10-13 on Sonnet**
  (`~/.itsaresume/migrations/variance.mjs`, 5 listings + 5 analyses on a
  frozen listing, same prompt; Bionic was off): SRE offer, listing 13 of 14
  rows in 5/5, scores 75 x4 / 69 (one row, "Go", adjacent 4x, no 1x).
  CLM offer: listing 24 rows stable, the rest varies by **grouping** ("AWS,
  Azure or GCP" one row 4/5, three rows 1/5), optional rows (web servers
  2/5, load balancers 3/5) and French must/nice; analysis scores 58 x3 /
  55, one attempt cut (no JSON, the retry covers it); the skills picked
  per row vary (CV, not score); AD CS adjacent 4/4 (2.25a live).
  **Reading**: the past swings (one offer 5 to 100) came from code and
  profile changes between runs, not the model; the model's own spread is
  ~6 points, mostly from the listing.
  - [x] **2.26a** (2026-10-13) Cache the listing per offer (sha256 of the
    offer text, `<out>/.listings/`, `fileListingCache` in
    `src/listing.js`): one offer is listed once. A cache that cannot be
    read or written is skipped, never fatal. To re-list an offer: delete
    its file there. Sabotaged (content.json).
  - [x] **2.27** (the owner, 2026-10-14) **Gemini and OpenAI in the menu,
    only what can answer shown.** `MODELS` gains `gemini` (`gemini-cli`)
    and `openai`; `modelMenu` judges them like Claude from the router's
    `/status`, which the router's 15-min checks keep fresh (router 8.49);
    unavailable options are hidden, not just greyed. Default: Claude while
    light, then Gemini, then OpenAI, then the slow local model. Sabotaged
    (billing.json, http.json).
  - [x] **2.28a** (the owner, 2026-10-24: "OPS work comes out 'proche'
    instead of OK; 3/h too tight; a comparative run over all models").
    `--per-hour` default 3 → 10 (bin, VM compose, laptop `public.sh`).
    `data/tech.json` gains `tech:operations` (exploitation, MCO, run,
    astreinte, gestion des incidents, support N2/N3, ITIL, on-call…): a
    "yes" through a profile skill of that concept is no longer demoted by
    `grounded()` to "adjacent, to verify". `scripts/compare.mjs` (logic in
    `src/compare.js`): one offer through every backend `/status` says is
    not down (or `--backends a,b`), one table of verdicts, `DIFF` rows
    first, each demotion's reason under its row. Sabotaged (content.json).
    Not verified on a real run: the cloud session had neither the laptop,
    its `qa-log.jsonl` nor the private profile.
  - [x] **2.28c** (2026-10-25) A well-held skill the requirement's own
    concept holds meets it, by code: the model's "adjacent" becomes "yes"
    when the requirement's whole name is a concept label (ESCO or
    `tech.json`) that holds a picked skill at expert, proficient or
    working level, not ruled `near` (`normalize.js`, `STRONG_LEVELS`).
    "SQL" through an expert PostgreSQL: yes (router §9, 8.51 drop);
    "Oracle tuning" through Oracle stays adjacent (an extra word is
    depth); a lab skill stays adjacent. Synthetic tests only; replay on
    the real runs (`rules-replay.mjs`) in 2.28b. Sabotaged (content.json).
  - [x] **2.28b-i** (2026-10-25, cloud) `scripts/replay.mjs --profile
    <profile.json> --out <runs dir>` (logic `src/replay.js`): each stored
    run's own model answers (`raw.json`) fed again to `analyse` with the
    current code, no model call; prints each verdict that changes and the
    score before -> after. Public replacement for the private
    `rules-replay.mjs`. Sabotaged (content.json).
  - [x] **2.28b-ii** (2026-10-25, laptop) The local breakage, found:
    (1) Windows reserves TCP 8773-8872 on the laptop (`netsh interface
    ipv4 show excludedportrange protocol=tcp`, Hyper-V/WSL), so the router
    on 8789 and the page on 8790 fail with os error 10013; use 18789 and
    18790 there. (2) every claude-code run of an offer with a personal
    quality ("Travail avec les DBA") failed: normalize settles a quality
    yes with no skill, `validateAnalysis` refused it. Fixed (analysis.js,
    test in equivalent.test.js, sabotaged in guard.json); the real offer
    now passes on Claude through the local router. Replay: 6 runs, 2
    changed (SRE Paris 69 -> 78, Python / Go merged; deeptech AI 70 -> 67,
    "AI" now adjacent); the two CLM runs are not replayable (the current
    code asks more calls).
  - [x] **2.28b-iii** (2026-10-25..27, laptop) The profile decides each
    requirement (the owner: "no" only when the job's need is really absent
    from the whole profile, not because exact words are). `src/coverage.js`,
    called by normalize after the kinds (never, quality, condition, language,
    certification) are settled; it only raises (rank no < adjacent to
    verify < adjacent < yes through lab/notions only < yes):
    concepts named by the requirement (`spans`, curated `tech:` concepts
    hiding ESCO synonyms) held by a skill placed by its name or alias → yes
    at working+ when the other words are generic, practice words
    (administration, requêtage, avancé...) only with expert/proficient,
    else adjacent; the skills' own vocabulary (name/alias saying it all →
    yes, part → adjacent, terms only → adjacent to verify; two-character
    terms say nothing); a practised sibling tool (tech.json `Tool` sharing a
    non-umbrella parent) → adjacent to verify; a bullet stating every
    content word → adjacent to verify through its skills. A term never
    meets a requirement (2026-10-06) and no longer joins a met one as
    "another name" (alike/held use names and aliases); a technology is never
    a personal quality ("Bases de données relationnelles"). Lexicon:
    SQL, DevOps and Automation (umbrellas), AI and generative AI, Linux/Unix
    (AIX, Solaris), scheduling (Control-M, Autosys), L3 support, disaster
    recovery, firewall (Fortinet), directory (LDAP, AD), security (SecOps),
    plain cloud, infra as code, query optimisation; skills placed word by
    word when no whole label places them ("PostgreSQL 16", "LLM locaux").
    The owner's `same` rulings place their skill on the concept their words
    name (links.js `sameConcepts`) instead of meeting every requirement that
    contains the words. Decision of the owner (2026-10-27): his alerting
    skill, through AI, makes him proficient in AI (private links.json).
    Measured with the private profile: 229 distinct stored rows, 26 raised,
    none lowered (the first version lowered honest yes rows by leaving terms
    out of `grounded`; reverted); 267 phrasings
    (`~/.itsaresume/migrations/phrasings-replay.mjs`), 84 "no" → 16, each
    remaining absent from the v4. 590 tests; sabotage 207 + 187 defences.
    Note: commit d4b8a19's message says "all remaining checked"; at that
    commit they were not (ten were still false no, fixed in 2233178).
  - [x] **2.28b-iv** (done 2026-10-29 with `--backends claude-code` only:
    Bionic was off; the lm-studio half is 2.28b-v). Compare: every row
    honest ("collaboration avec les DBA" a personal quality, to verify).
    Real runs (CLI, same pipeline as the page): the AI SRE offer's "Déploiement des
    applications" adjacent although GitLab CI/Jenkins are held → red test
    `deploying applications is CI/CD: a pipeline skill meets it`, three
    phrasings added to `tech:cicd`, defence in `content.json`;
    `runs-replay.mjs` before/after: 4 lines, the two AI SRE runs only.
    "Scalabilité des applications" and "Stockage" stay adjacent, to verify
    (HA/load balancing, no container orchestration: honest).
  - [x] **2.28b-v** Wake Bionic first: `bash deploy/laptop/bionic-up.sh`
    (2.29; exit 0 once it answers on 127.0.0.1:54321). Then the same
    compare with `--backends claude-code,lm-studio` and read where the
    local model's rows differ. (Its second half is done, 2026-10-29: the
    Ansible run's 0.87 is the Word PDF of the CLI, which has had no
    full-page promise since 2.24, the owner's decision of 2026-10-06; the
    A4 page in the browser, `a4-fill-bench.mjs`, fills 0.954 at spacing
    1.2 for that run and 0.992 for the AI SRE offer's. No code.)
    **Done 2026-10-31** (Bionic woken by `bionic-up.sh`, router from
    `target/release` on 18789, Ansible offer): claude-code 16 s, lm-studio
    196 s, one attempt each. The six technical rows both listed end with
    the same verdicts (Ansible, IaC, Python, shell, SQL: yes); Bionic said
    SQL `no`, the code made it `yes` through PostgreSQL (expert), as for
    Claude's `adjacent`. Claude listed three more, none technical
    (reliable automation, working with DBAs, "profil expérimenté"); the
    code put the last off the page. No bug: no code.
  - [x] **2.28b-iv (the original brief, kept for its commands)** On the laptop, router on 127.0.0.1:18789 (not 8789,
    reserved by Windows): `node scripts/compare.mjs --url
    http://127.0.0.1:18789 --profile ~/.itsaresume/profile.json --offer
    ~/.itsaresume/offers/2026-10-14-ansible-dba-sqy.txt --backends
    claude-code,lm-studio --save <out>/compare.json` (Gemini needs
    `GEMINI_API_KEY` in the router's environment, router 8.50); then one real
    run each of the two newest offers through the page (port 18790) and read
    the report's adjacent / to verify rows. For a row that is wrong, a red
    test in `test/coverage.test.js` first; knowledge goes to
    `data/tech.json`, an owner's ruling to his private links.json.
  - [x] **2.28b** (closed 2026-10-31 with 2.28b-v; the replay and the router
    journal were done on 2026-10-25, 2.28b-ii/iii) Needs a session running ON the laptop (Claude Desktop
    on `D:\GitHub\itsaresume`, or `claude remote-control` there): a cloud
    session sees neither the router, Bionic, the runs nor the profile.
    First `node scripts/replay.mjs --profile <profile.json> --out <runs
    dir>` (2.26b, 2.27b, 2.28a, 2.28c on the real runs), then
    `node scripts/compare.mjs` on a recent OPS offer, then the router
    journal's last `failed` lines. On the laptop: `node scripts/compare.mjs --url
    http://127.0.0.1:18789 --profile <profile.json> --offer <a recent OPS
    offer.txt> --save compare.json`. For each row still "adjacent" with
    "no profile skill names it, the model's reading only", either add the
    word to the right `tech.json` concept (a red test in
    `test/redteam.test.js` naming it, then green) or rule it `same` in
    `links.json` (owner-only). Also: the owner's "doesn't work locally"
    was not reproduced (537 cv tests and the router build green in the
    cloud); first suspects, newest first: #119 `MAX_THINKING_TOKENS=0` on
    the Windows CLI, #117 the schema in the prompt (`extract_json` refusing
    a fenced or prose answer: "claude was asked for JSON and answered").
    Read the router journal's last `failed` lines before guessing.
  - [x] **2.26b** (2026-10-24) Alternatives as one row by code:
    `alternatives()` in `src/text.js` finds, per clause, short items joined
    by commas and at least one "ou"/"or" ("AWS, Azure ou GCP"); "et"/"and"
    and a comma after the "ou" end a run. `mergeExamples` (normalize.js)
    merges them like parenthesised examples, met by the best. Synthetic
    test only (scoring.test.js); the CLM offer itself is private, so its
    rows were not replayed. Sabotaged (content.json, 3 defences).
  - [x] **2.26c** (2026-10-24, router) `temperature` on an `lm-studio`
    backend (`config.rs`, `LmStudioBackend::with_temperature`): sent as
    set, none sent when absent. Sabotaged (router-billing.json). Left for
    the owner: `temperature = 0` in `bionic.local.toml` /
    `sonnet-qwen.local.toml`, then the variance measure (2.26) on Bionic.
    Same PR: the gemini classifier read "429"/"503" inside any number (a
    report file `t4297.json`) as quota/outage; now whole numbers only
    (`has_status`, router-gemini.json). It flaked CI and could have put a
    working Gemini or Claude-relayed error in the wrong bucket.

- [ ] **5.x** (the owner, 2026-10-04: "further still") **Matchmaking, N
  offers × M profiles.** Needs 4.1 and the ESCO mapping of 2.25 (offers
  and profiles compared on ESCO concepts). The cost is the model calls: the
  listing is per offer (N calls, cacheable), the analysis per pair (N×M).
  So: **5.1** code first, no model: for every pair, the share of the
  offer's listed requirements the profile's skills name (`relate()` in
  `src/lexicon.js`, ESCO), a matrix written as CSV/Markdown; red tests on
  two synthetic profiles and three corpus offers with a hand-made expected
  ranking. **5.2** the model only on the top K pairs per offer (K set by
  the owner), through the existing pipeline; each pair's tokens from 2.13
  summed, so the bill of a matchmaking run is known before it is run
  (estimate) and after (measure). Measure first: does 5.1's ranking agree
  with the full pipeline's qualification on the corpus? If not, 5.2 is
  not worth its tokens.
  - [x] **5.1** (code, 2026-10-13) `src/matrix.js`: `coverage` (name or
    same concept or same link whole, near half, theme nothing), `matrix`,
    `toCsv`, `toMarkdown`; tested on two synthetic profiles, hand ranking.
    No CLI yet. **Measured** (`matrix-agree.mjs`): Spearman 0.62 between
    coverage and the pipeline's score on the 26 runs; the pipeline itself
    scored one offer 5 to 100 across runs. A pre-filter, not a verdict.
  - [x] **5.1b** (2026-10-29) `itsacv matrix [<run-dir>...] [--out DIR]
    [--profile FILE] [--profiles DIR] [--csv]`: the matrix from the runs
    already made, no model call. One offer per distinct offer text (the
    latest run of it; the same offer run twice is one row, as `questions`
    counts them), its requirements the run's table; the profiles are the
    page's (`listProfiles`: `default` then `DIR/<id>.json`). Markdown by
    default, CSV with `--csv`; no run found is exit 2. Red test: two runs
    of one offer and one of another, two profiles, the expected shares.
    Done: test `5.1b: itsacv matrix reads the runs made…`, 2 defences
    (guard.json); on the owner's 26 runs, 9 distinct offers, one column
    (no --profiles there). Next for 5.x: 5.2 (the model on the top K).
  - [x] **5.2a** (2026-11-12) `itsacv rank <offer.txt>... [--top K]
    [--run] [--profile FILE] [--out DIR] [--url URL]`: N offers pasted, the
    best K tailored, the rest never analysed. Per offer, its listing (one
    call, cached in `<out>/.listings` as the pipeline caches it, so a later
    analysis reuses it), `coverage` of the profile on the listed names, and
    the analysis prompt's estimated input tokens (`buildPrompt`, 4
    characters a token). Markdown on stdout, best share first, the top K
    marked and their estimate summed; with `--run` the top K go through
    `tailor`, without it no analysis call. Pure `rankOffers`/`rankMarkdown`
    in `src/rank.js`; red tests on the synthetic profile, a CLI test with
    the listings cached (no router), defences on the order and the cut.
    Done: `src/rank.js`, `test/rank.test.js` (5 tests), 3 defences
    (content.json: the order, the cut, no analysis without `--run`). An
    offer the profile covers not at all is never chosen. Checked on three
    of the owner's real offers whose listings were cached (no model call):
    82 %, 66 %, 57 %, about 6k input tokens each; the first and last agree
    with their pipeline scores (100 and 70-80). Next for 5.x: 5.2b, the
    same ranking on the page (paste N offers, "les K meilleures"), then
    measure on the corpus whether the top K by coverage holds the top K by
    the pipeline's score.
  - [x] **5.2b** (2026-11-12) **The ranking on the page.** `rankListed`
    in `src/rank.js` (listing through the cache, then `rankOffers`), used by
    the CLI and by `POST /api/rank` `{offers: [{title, text}], top}` (2 to
    20 offers, `top` 1 to their count; the owner's page only: public mode
    answers 403, the listing calls are on his quota). The page: "Classer
    (garder les 3 meilleures)" beside "Générer les CV" once two offers wait;
    the list keeps the chosen, in order, and a line shows each offer's
    share and the tokens estimated. Red tests: the endpoint (owner, bad
    body, public), `rankListed` reusing the cache; a defence on the public
    refusal.
    Done: 3 tests (red first), 2 defences (http.json: the public 403,
    the 2-offer floor); the 5.2a defences follow `index`. The button shows
    once more than 3 offers wait; checked in the built-in browser against a
    stub server (5 offers -> the 3 best kept in order, the line shown, the
    button hidden after). Not checked with the real router (off that day).
    Next for 5.x: 5.2c, measure on the corpus whether the top 3 by coverage
    holds the top 3 by the pipeline's score (runs already made: `matrix`
    against their `fit.score`, no new call).
  - [x] **5.2c** (2026-11-12, measure, no call) `~/.itsaresume/migrations/
    rank-agree.mjs`: the owner's 7 distinct offers (latest run each), every
    batch of 5 (21): the best-scored offer is in the top 3 by coverage in
    21 of 21 (60 % by chance); the top 3 share 2.29 offers of 3 with the
    top 3 by score (1.80 by chance). Small sample, correlated batches, and
    coverage read on the analysis rows, not the listing: enough to keep
    "the best 3" as a filter, not to drop an offer the owner wants. Next
    for 5.x: nothing until more offers are run (redo the measure at 15).

Open from the 2026-09-27 audit, by value (split dropping lines silently:

fixed 2026-09-30, every non-empty line in no range is named in a repair,

shown by the CLI and the page; the page's message no longer claims "kept as

one offer" for it, untested: the browser script has no harness; the report

listing the model's bullet picks instead of the rendered ones: fixed the

same day, "Experiences on the CV" counts what `buildModel` rendered; the

6-letter stem: fixed in 2.9; 413 as a cut socket: fixed, a declared

oversize is refused unread, a streamed one drained up to 4 × MAX_BODY then

answered 413, `Connection: close`; no elapsed time on the page: fixed, the

job view carries `elapsed_ms` from the server's clock, the page shows it in

the status chip). The audit list is closed. One rare flake seen once in

three full runs on 2026-09-30, none in six more: name it when it shows.

- [ ] **2.57** (the owner, 2026-11-19) **Encryption in production at
  a past employer**: he chose to add it to the v4; waiting for what it was (TLS,
  keys, HSM, card data at rest) — in the private notes. Then the v4, the
  compile script, `check.mjs`.

- [ ] **6.4g** (2026-11-19, the owner) Sync $DATA/premium/snapshots (never
  the live premium.db) with ITSaNAS, under an ITSaNAS account of its own on
  the VM, so the billing data has an off-machine copy. Then a restore test.
  Done 2026-11-20 (code): `deploy/vm-generator/itsanas-premium.sh` (account
  `itsaresume`, port 9800, the snapshots folder as its ITSaNAS folder; the
  owner types the passphrase and keeps the 24 words, the script never writes
  them), `premium/restore-check.js` (a copy opened, integrity, counts against
  the live base; tested). 2026-11-24: the node runs on the VM (registered,
  48 snapshots, one complete copy elsewhere within minutes); the script now
  pledges 2G (like every account of the fleet; the snapshots weigh a few
  MB) and registers again a node the coordinator lost; `restore-check.js`
  on the VM (latest snapshot against the live base): integrity ok, same
  counts. 2026-11-25: replaced by the encrypted journal (above). **Left**
  (recette §7): his age key on the VM, the script run again, the restore
  on his PC; tick when it says ok. 2026-11-25, the alert:
  `premium/backup-watch.js` reads the first line of the node's
  `status.snapshot` (`copies HAVE of WANT`, `snapshot T`; format owned by
  ITSaNAS `safety.rs`) every minute from its home mounted read-only at
  `/data/itsanas` (`PREMIUM_ITSANAS_HOME`; compose `ITSANAS_HOME`, default
  `~/itsanas-data/itsaresume/home`). States ok / short / behind (< 2 copies
  for 10 min) / stale (line older than 5 min) / missing; the last three mail
  `PREMIUM_ADMINS` once per incident and once at its end, and show on the
  admin page. `readCopies` is the one parser: swap it for `itsanas copies
  --newest` when ITSaNAS ships it.

- [ ] **6.6** (2026-11-19, the owner) Paid CV coaching: a separate product,
  paid apart (not credits), on a stronger model (Sonnet or Opus 5.5): a guided
  session on the profile and a target offer, with a written plan. Price it
  from the measured tokens of a session; keep the honesty rules (the coach
  suggests, the profile is changed by the owner of the profile only).

- [ ] **6.5** (2026-11-19, the owner) Haiku-first, code-first: a CV in
  seconds on Haiku 5.5, most of it decided by code. (a) [x] the `haiku`
  model: the router backend named `claude-haiku` (Claude Code on Haiku, the
  subscription; a trivial call answers in 5.8 s, mostly the CLI's start).
  (b) Measure on the real offers with "Comparer": time, attempts, validity,
  requirement agreement against Sonnet (compare.js), then rules-replay.
  (c) Move to code what the model still does: requirements listed from the
  lexicon (ESCO + tech.json), the model only for phrases it leaves
  (**refused 2026-11-24**: floor + capitalised names + lexicon spans find
  227/246 corpus labels but list 849 names, 3.5x noise that would be scored); bullets
  already ranked by code (rankBullets); headline and summary assembled from
  the profile's own sentences, the model picking among them. (d) Target: one
  Haiku call of 5k tokens at most, under 10 s.
  Measured 2026-11-23 (no model call): the analysis prompt is 6.0-6.6k
  tokens (compact: 5.3-5.9k) on the 10 real offers; the skills list is
  3.2k of it (108 lines), the offer under 1k. Headline and summary are
  already picked by id (titles, profile facts). A "slim" catalogue of the
  lexicon's shortlist only is **refused**: on the 31 real runs it holds 45 %
  of the skills the analyses kept (29 % of the CV's skills section; misses:
  architecture, aws, prod-ops, prometheus, grafana, puppet...). Shrinking
  the prompt needs another cut (the terms in `[covers: …]`, or a lexicon
  that knows those skills), measured the same way.
  Haiku vs Sonnet on the 10 real offers (2026-11-23, "Comparer"): 95.2 %
  requirement agreement, same qualification on all, mean score gap 1.5,
  one retry on Haiku (AI SRE). `ITSACV_PROMPT=compact,shortlist,noterms`
  now leaves the terms out (-1.45k tokens). **Replayed 2026-11-24, refused
  as the default**: on the 8 dated real offers, Haiku both ways, same
  listing (`~/.itsaresume/migrations/noterms-replay.mjs`): 159/165
  requirements agree, same qualification on all 8, but 4 honest "yes"
  become adjacent without the terms (training workshops, industrialisation,
  architecture, RCA/post-mortems; score -9 at worst) and none is gained;
  25 % faster (10-53 s against 30-78 s). The terms carry those readings:
  the 5k target needs another cut that keeps them, measured the same way.
  **Then `offerterms`** (only the terms the offer names, word for word:
  -1.4k tokens; `ITSACV_PROMPT=compact,shortlist,offerterms`): also 4
  honest "yes" lost (DBA task automation twice, training workshops,
  architecture), none gained; **refused as the default**. **Haiku's own
  variance**, the same prompt twice: 154/155 agree, 0 yes lost, mean score
  gap 0.4: both losses are the cut's, not noise. The terms stay whole; the
  remaining room is elsewhere (experiences 1.4k, facts 0.36k).
  **Haiku is now the default** (`src/models.js`) while its use is light
  (not limited, usage allowed); else Sonnet, then the free tiers as before.

- [ ] **6.x** (the owner, 2026-11-18, after a career coach's remark) **A
  "service" mode beside his own page**: a job seeker brings their own
  profile, gets one CV for one offer, nothing is kept on the server (no
  GDPR store). His rules: the Pro plan serves until its rate limit; tests
  never cost money. **2026-11-24 (the owner):** no paid API for now; the
  free CVs he gives people met on LinkedIn, for their opinion, run on his
  subscription; when he is ready to sell, he replaces the subscription by
  the API himself.
  - [x] **6.1** (2026-11-18) Server: `--service` (with `--public-host`;
    on the VM) lets a public run carry the visitor's profile files
    (`sources`, never `links`: the server fetches nothing for a visitor);
    the CV goes to a temporary folder (`serve.js`), is never reused, never
    in the public state, and its folder goes after `serviceTtlMs`
    (30 min); the job view says `service: true`. 3 tests, 7 defences.
  - [x] **6.2** (2026-11-19) The add-on in service mode (`cv/addon/`,
    0.3.0): options take the candidate's profile (LinkedIn export `.zip`,
    JSON Resume, old CV `.pdf .docx .txt .md`; `addon/service.js`
    `packProfile`, as the server takes it), kept in `chrome.storage.local`
    only; the popup reads the tab's offer, takes a fresh visitor token from
    the public page's meta, posts offer + profile (`credentials: 'omit'`),
    polls, offers the PDF. Server: in service mode a `chrome-extension://`
    origin may create a job that brings a profile, nothing else. Not tried
    in a real Chrome yet (6.3). 5 tests, 10 defences.
  - [ ] **6.3** Publish: the add-on zipped by CI as an artifact, a README
    section with screenshots, then the Chrome Web Store if the owner
    wants it (his account, his decision).
    - [x] (2026-11-23) `tools/pack-addon.mjs`: the manifest and only what it
      reaches (pages, their scripts, the imports), one fixed date per entry
      (same files, same bytes), a missing file stops it; CI's cv-test
      (ubuntu) uploads `itsaresume-addon`; README "Browser add-on". 3 tests,
      3 defences. Left: screenshots, the store (the owner).

## 9. Fixed items of "Open on purpose"

- **From the 2026-10-05 redteam, fixed then** (`cv/redteam-fixes`): the
  auto-deploy built unpushed local commits (a fast-forward to an older
  origin/main succeeds as a no-op); it rebuilt while a CV was being made
  (now waits for `busy: 0` in `/api/status`); a flood of free page loads
  evicted the visitors who owned CVs (empty ones go first now); an
  unreadable `invites.json` was a 500 (fails closed now); two live
  invitations could share a label; a backend named `constructor` reached
  a prototype in the token sums. **Left open:** (the backoff, the prune
  and the caps, bans, visitors and their finished jobs across a deploy:
  fixed by 2.44; `createInvite`/`revokeInvite` at the same time: a lock
  file since 2026-11-23, a stale one taken over after a minute, test and 3
  defences in `public.json`) calls that fail before an answer count no
  tokens.
  Fixed 2026-10-31: finished jobs were never dropped from memory (`jobs`
  grew with reused offers); past `MAX_JOBS` (1000, `publicMode.maxJobs`)
  the oldest finished job goes, from `jobs` and its visitor's list.
  Test `past the job cap the oldest finished job is dropped…`, 2 defences
  (`public.json`).

## 6.5 as written before 2026-12-03

- [ ] **6.5** (2026-11-19, the owner) **Haiku-first, code-first**: a CV in
  seconds, most of it decided by code. Done: (a) the `claude-haiku`
  backend, Haiku the default while its use is light; (b) Haiku against
  Sonnet on the 10 real offers: 95.2 % requirement agreement, the same
  qualification on all. Refused, each losing honest "yes" rows or adding
  noise: a code-only listing (3.5x noise), a slim catalogue, `noterms`,
  `offerterms` (`ITSACV_PROMPT`, `src/prompt.js`). Left: (d) one Haiku
  call of at most 5k tokens, under 10 s. The analysis prompt is 6.0-6.6k
  tokens (compact 5.3-5.9k) and the skills' terms stay whole, so the cut
  comes from the experiences (1.4k) or the facts (0.36k). Gate: replay the
  dated real offers, Haiku both ways, same listing
  (`~/.itsaresume/migrations/noterms-replay.mjs` as the model): no honest
  "yes" lost. **Measured 2026-12-02, refused**: system and skills alone are
  ~4.2k tokens, so 5k leaves no room for the bullets; `ITSACV_PROMPT=…,nobullets`
  (opt-in, off: headers only, `defaultBullets` picks the bullets) is ~5.5k
  tokens, 12-38 s, and lost 4 honest "yes" on 11 real offers (gained 2;
  the same arm replayed loses 0 on 7): the bullets' texts ground them.
  Neither 5k nor 10 s is reachable without losing rows. **The owner, 2026-12-02: aim at the
  duration**, no honest "yes" lost. Seen that day (CLI 2.1.322, Haiku 5.5,
  one small classification): 458 of 912 output tokens are thinking although
  the router sets `MAX_THINKING_TOKENS=0` (8.52); `--effort low` 358 of 832,
  `CLAUDE_CODE_DISABLE_THINKING=1` 410 of 927, `alwaysThinkingEnabled:false`
  448 of 923: one call each, none turns it off. On real CVs: 5.2-7.3k output
  tokens for an analysis of about 3.2k characters. Next: (1) read
  `usage.output_tokens_details.thinking_tokens` of one real analysis;
  (2) replay `--effort low` against today on the dated offers, same listing
  (`noterms-replay.mjs` as the model); (3) ship it in the router for Haiku
  only if no honest "yes" is lost and the time drops.
