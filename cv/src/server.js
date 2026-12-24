// The local web page: paste an email, get one tailored, checked CV per offer.
//
// It serves one person on one machine, so it listens on 127.0.0.1 only, and
// treats every request as possibly forged by another page in the same browser:
//   - Host must be this server (a DNS-rebinding page sends its own name);
//   - a POST must come from this origin, carry the page's CSRF token in a
//     header (a form or a cross-origin page cannot set one), be JSON, and
//     stay under MAX_BODY (MAX_IMAGE_BODY when it carries files);
//   - every response forbids framing, sniffing and any script not ours (CSP);
//   - files are served from a fixed list, never from a path in the URL.
// The page itself only ever sets textContent (test/web.test.js checks it).

import { createServer } from 'node:http';
import { readFileSync, existsSync, createReadStream, rmSync, writeFileSync } from 'node:fs';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanName } from './guard.js';
import { LINKEDIN_FILES } from './import.js';
import { DEFAULT_PROFILE, ID } from './profiles.js';
import { resolveStyle } from './style.js';
import { COMMENT_MAX, PRICES } from './feedback.js';
import { applicationsCsv, followUp, STATUSES, summary, weekly, followUpDraft } from './applications.js';
import { offerQuality, OFFER_CHARS } from './intake.js';
import { OFFER_FILES } from './sources.js';
import { isImageFile } from './image.js';
import { MODELS } from './qa.js';
import { compareRuns, compareMarkdown, publicComparison } from './compare.js';
import { addTokens } from './llm.js';
import { invitationOf } from './invites.js';
import { completedProfile } from './complete.js';
import { toJsonResume } from './import.js';
import { decoded, escapeHtml, HEADERS, HttpError, MAX_BODY, readBody, sameToken, send } from './http.js';
import { PUBLIC_FILES, publicStatus, view } from './view.js';
import { createEstimates, typicalTimes } from './eta.js';
import { resumeAt } from './models.js';
import { etaSeconds, failureKind, inviteStatus, privacyPage, PUBLIC_TEXT, serviceEntry } from './invitee.js';

export { HEADERS, MAX_BODY };

/**
 * A request carrying files, base64: an image offer (a phone screenshot) on
 * the owner's page, or a run's own profile files (the owner's, or a
 * visitor's in service mode).
 */
export const MAX_IMAGE_BODY = 8 * 1024 * 1024;
/** One profile file of a run (a designed CV, a LinkedIn export zip), raw bytes. */
export const MAX_SOURCE_BYTES = 3 * 1024 * 1024;
const MAX_SOURCE_BASE64 = 4 * Math.ceil(MAX_SOURCE_BYTES / 3);
export const MAX_OFFERS = 6;
export const MAX_TEXT = 60_000;
// 5.2b: offers ranked at once (no analysis, one cached listing each).
export const MAX_RANKED = 20;

const WEB = fileURLToPath(new URL('../web/', import.meta.url));
/** 2.47: where the tool's code is, linked from the public page (index.html, never the status: no link there). */
export const SOURCE_URL = 'https://github.com/SigSegGit/itsaresume';

const STATIC = {
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  // 6.7: both languages, loaded first by every page.
  '/i18n.js': ['i18n.js', 'text/javascript; charset=utf-8'],
  '/search.js': ['search.js', 'text/javascript; charset=utf-8'],
  // 2.47: the sample offer of the public page's demo button.
  '/sample-offer.js': ['sample-offer.js', 'text/javascript; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
  // 2.24b: the A4 page, filled in the browser (/cv.html?job=<id>).
  '/cv.html': ['cv.html', 'text/html; charset=utf-8'],
  '/cv.js': ['cv.js', 'text/javascript; charset=utf-8'],
  '/cv.css': ['cv.css', 'text/css; charset=utf-8'],
  // 2.22c: the questions page's script (local only, LOCAL_ONLY).
  '/questions.js': ['questions.js', 'text/javascript; charset=utf-8'],
  // The tab's icon and the link preview (Open Graph); a browser asks for
  // /favicon.ico on its own, and takes a PNG there.
  '/favicon.svg': ['favicon.svg', 'image/svg+xml'],
  '/favicon.ico': ['icon-180.png', 'image/png'],
  '/icon-180.png': ['icon-180.png', 'image/png'],
  '/banner.png': ['banner.png', 'image/png'],
};
/** 2026-11-30: the privacy notice of the invite flow (the server's own: web/ is the page's). */
const PRIVACY = fileURLToPath(new URL('./privacy.html', import.meta.url));
/** Service runs whose durations make the wait a visitor is promised. */
const MEASURED = 20;
/** Opinions one CV may be given: the last one counts. */
const MAX_OPINIONS = 5;
/** Offer files a visitor may have read in an hour. */
const READS_PER_HOUR = 20;
/** 6.20: how long the owner's run waits for a limit to lift (a session's is 5 h), and how many times any run does. */
const OWNER_WAIT_MS = 6 * 3600_000;
const MAX_WAITS = 2;
const LOCAL_ONLY = new Set(['/questions.html', '/questions.js', '/api/questions', '/api/answers']);
/** 2026-11-24: own-profile CVs an invitation gives (publicMode.perInvite overrides). */
const DEFAULT_PER_INVITE = 3;

const DOWNLOADS = {
  'cv.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'cv.pdf': 'application/pdf',
  'report.md': 'text/markdown; charset=utf-8',
};
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
/** Page loads remembered in public mode (each is a visitor with its own jobs). */
const MAX_VISITORS = 10_000;
/** Attempts an hour past which an address is banned (the owner, 2026-12-23: 10 shut out a whole office). */
export const BAN_AFTER = 30;
/** 6.29: offers one invitation may compare, comparisons at once, and the largest profile they are compared to. */
const EXPLORE_PER_INVITE = 30;
const MAX_EXPLORING = 3;
const MAX_RESUME = 200_000;
// Finished jobs kept in memory (each holds its offer text and its result).
const MAX_JOBS = 1_000;
/** How long a public visitor keeps their jobs across reloads. */
const VISITOR_DAYS = 7;

/**
 * The server, not yet listening. Everything that touches a model, Word or the
 * disk comes in through `deps`, so the tests run it with fakes.
 */
const COMPARE = 'compare';

export function createApp({ deps, token = randomBytes(24).toString('hex'), publicMode = null, clock = Date.now, addon = null, later = (fn, ms) => setTimeout(fn, ms).unref?.() }) {
  const jobs = new Map();
  // Two lanes, each one job at a time (2026-10-06): a Claude job never
  // waits behind a slow local one, and the local model keeps its one slot.
  const laneOf = (job) => (job.model === 'local' ? 'local' : 'claude');
  const queues = { claude: [], local: [] };
  const running = { claude: false, local: false };
  // 6.20: jobs waiting for a model's limit to lift, out of their lane's way.
  const waiting = new Set();
  const inFlight = () => queues.claude.length + queues.local.length + Number(running.claude) + Number(running.local) + waiting.size;
  /** A queued job's place in its lane: 1 is next. */
  const positionOf = (job) => {
    if (job.status !== 'queued') return undefined;
    const index = queues[laneOf(job)].indexOf(job);
    return index < 0 ? undefined : index + 1;
  };

  // Public mode (behind a reverse proxy, open to anyone): each page load is a
  // visitor with its own token and sees only its own jobs; generations are
  // capped per visitor per hour, per day for everyone, and in the queue, so
  // nobody can spend the owner's model quota beyond a known bound.
  const visitors = new Map();
  // 2.31b: one offer through every model: group id -> its jobs, then its comparison.
  const groups = new Map();
  // 2.31a: a renamed run's name, beside its files, once it has a folder.
  const keepTitle = (job) => {
    if (job.result?.dir && existsSync(job.result.dir)) writeFileSync(join(job.result.dir, 'title.txt'), `${job.title}\n`);
  };
  // 2.16: the invitation code a visitor's page was opened with, so each of
  // its jobs names the ESN; read again at each job, so a revocation holds.
  const invited = new Map();
  // An unreadable or corrupt invites.json names nobody (fails closed), never a 500.
  const invites = () => {
    try {
      return deps.invites?.() ?? {};
    } catch (error) {
      process.stderr.write(`itsacv serve: the invitations cannot be read: ${error.message ?? error}\n`);
      return {};
    }
  };
  // 2026-11-24: own-profile CVs given per invitation label (kept across a deploy).
  const inviteRuns = new Map();
  // 6.29: offers compared per invitation: a short model call each, no CV.
  const explored = new Map();
  let exploring = 0;
  // 2026-11-30: visitors whose page came with a code that names no live
  // invitation (revoked, mistyped, cut): told at once, not after their upload.
  // Memory only, on purpose: after a restart (a deploy) a dead link reads
  // 'none' until the page is opened again with it, or the visitor uploads.
  const deadLinks = new Set();
  // 6.22: the invitations whose opening is written. Told by the page's own
  // status call, never by the link alone: LinkedIn's preview robot fetches it.
  const openings = new Set();
  const noteOpening = (visitor) => {
    const code = invited.get(visitor);
    if (openings.has(code)) return;
    try {
      deps.opened?.(code);
      openings.add(code);
    } catch (error) {
      process.stderr.write(`itsacv serve: an opening is not written, the next status tries again: ${error.message ?? error}\n`);
    }
  };
  // The last service runs' durations (ms), for the wait promised in the status.
  const durations = [];
  // 6.17: each model's usual time, from the runs the log holds; what "auto"
  // would use is the menu's default, as last read.
  const estimates = createEstimates(deps.recentRuns?.() ?? [], clock());
  let autoModel = null;
  /** A job's own time, and for a queued one when its turn comes (unknown if one ahead is). */
  const timesOf = (job) => {
    if (job.status !== 'queued') return { eta_ms: job.eta ?? null };
    if (waiting.has(job)) return { eta_ms: job.eta ?? null, starts_in_ms: Math.max(0, job.resumesAt - clock()), waits_limit: true };
    const lane = laneOf(job);
    const ahead = queues[lane].slice(0, queues[lane].indexOf(job)).map((other) => other.eta);
    const active = [...jobs.values()].find((other) => other.status === 'running' && laneOf(other) === lane);
    if (active) ahead.push(active.eta && Math.max(0, active.eta - active.elapsed()));
    const known = ahead.every((ms) => Number.isFinite(ms));
    return { eta_ms: job.eta ?? null, ...(known ? { starts_in_ms: ahead.reduce((sum, ms) => sum + ms, 0) } : {}) };
  };
  const inviteOf = (visitor) => {
    const code = invited.get(visitor);
    return code ? invitationOf(invites(), code) : null;
  };
  const accepted = [];
  // A reload is the same visitor (seen 2026-10-01: reopening the page during
  // a several-minute run lost the CV): the visitor's token rides in a cookie
  // the page cannot read (HttpOnly). Lax, not Strict (6.23, measured): a click
  // on the link from LinkedIn must bring it, or the visitor loses their CV;
  // another site's POST still never does, and a POST needs the header anyway.
  const rawCookieOf = (request) => /(?:^|;\s*)itsacv_visitor=([0-9a-f]{48})(?:;|$)/.exec(String(request.headers.cookie ?? ''))?.[1] ?? null;
  const cookieOf = (request) => {
    const kept = rawCookieOf(request);
    return kept && visitors.has(kept) ? kept : null;
  };
  // Page loads are free, so a flood of them must not evict the visitors
  // who own CVs: the oldest without a job goes first (redteam, 2026-10-05).
  const remember = (visitor) => {
    visitors.set(visitor, new Set());
    if (visitors.size > (publicMode.maxVisitors ?? MAX_VISITORS)) {
      let gone = null;
      for (const [known, owned] of visitors) {
        if (owned.size === 0 && known !== visitor) {
          gone = known;
          break;
        }
      }
      gone ??= visitors.keys().next().value;
      visitors.delete(gone);
      invited.delete(gone);
      deadLinks.delete(gone);
    }
  };
  /** A code presented with the page: live, it names the visitor's invitation; dead, it is flagged (unless one already does). */
  const presented = (visitor, code, live) => {
    if (live) {
      invited.set(visitor, live);
      deadLinks.delete(visitor);
    } else if (code && !inviteOf(visitor)) {
      deadLinks.add(visitor);
    }
  };
  const pageToken = (request, code) => {
    if (!publicMode) return { value: token };
    const live = code && invitationOf(invites(), code) ? code : null;
    const kept = cookieOf(request);
    if (kept) {
      presented(kept, code, live);
      if (live) persist();
      return { value: kept };
    }
    const fresh = randomBytes(24).toString('hex');
    remember(fresh);
    presented(fresh, code, live);
    persistSoon();
    return { value: fresh, cookie: `itsacv_visitor=${fresh}; Path=/; Max-Age=${VISITOR_DAYS * 24 * 3600}; HttpOnly; Secure; SameSite=Lax` };
  };
  const visitorOf = (request) => {
    const given = request.headers['x-csrf-token'];
    if (typeof given !== 'string') return null;
    if (visitors.has(given)) return given;
    // Visitors live in memory: a page opened before a restart (a deploy) is
    // adopted again when its header is its own cookie, which only this site
    // can read (HttpOnly); the header alone never is (seen
    // 2026-11-06, "a missing or wrong CSRF token").
    if (rawCookieOf(request) !== given) return null;
    remember(given);
    persist();
    return given;
  };
  // A read: the page's header, or the cookie alone for a link it renders (a
  // download). Never enough to write: a POST needs the header (CSRF).
  const readerOf = (request) => visitorOf(request) ?? cookieOf(request);
  // The proxy sets X-Forwarded-For to the client's address; the last entry is its own.
  const clientOf = (request) => String(request.headers['x-forwarded-for'] ?? '').split(',').pop().trim() || request.socket.remoteAddress;
  /** `count` places in the queue; `counted` CVs in the quotas (2.49: a comparison is one). */
  function admit(request, count, counted = count) {
    const now = publicMode.now();
    while (accepted.length && accepted[0].at <= now - DAY) accepted.shift();
    const client = clientOf(request);
    if (inFlight() + count > publicMode.maxQueued) {
      throw new HttpError(429, 'Trop de CV en cours de génération : réessaie dans quelques minutes.');
    }
    if (accepted.filter((entry) => entry.client === client && entry.at > now - HOUR).length + counted > publicMode.perVisitorPerHour) {
      throw new HttpError(429, `Au plus ${publicMode.perVisitorPerHour} CV par heure et par visiteur : réessaie plus tard.`);
    }
    if (accepted.length + counted > publicMode.perDay) {
      throw new HttpError(429, `Le plafond de ${publicMode.perDay} CV par jour est atteint aujourd’hui : réessaie demain.`);
    }
    for (let i = 0; i < counted; i += 1) accepted.push({ at: now, client });
    persist();
  }

  // Reading a file costs no model call but a thread: so many an hour each.
  const readings = new Map();
  function readingAllowed(request) {
    const now = publicMode.now();
    const client = clientOf(request);
    for (const [key, times] of readings) if (times.at(-1) <= now - HOUR) readings.delete(key);
    const recent = (readings.get(client) ?? []).filter((read) => read > now - HOUR);
    if (recent.length >= READS_PER_HOUR) throw new HttpError(429, 'Trop de fichiers lus : colle le texte de l’offre, ou réessaie dans une heure.');
    recent.push(now);
    readings.delete(client);
    readings.set(client, recent);
    if (readings.size > MAX_VISITORS) readings.delete(readings.keys().next().value);
  }

  // Hammering is banned (public mode, memory only): more than banAfter attempts
  // at POST /api/jobs within an hour from one IP or one visitor bans both for
  // banHours. Every attempt counts, including those the caps refuse.
  const hits = new Map();
  const bans = new Map();
  const BAN_MESSAGE = `Trop de demandes : accès suspendu pour ${publicMode?.banHours ?? 24} h.`;
  function checkBan(request) {
    const now = publicMode.now();
    const banAfter = publicMode.banAfter ?? BAN_AFTER;
    const keys = [`ip:${clientOf(request)}`, `visitor:${visitorOf(request)}`];
    for (const [key, until] of bans) if (until <= now) bans.delete(key);
    if (keys.some((key) => bans.has(key))) throw new HttpError(429, BAN_MESSAGE);
    let over = false;
    for (const key of keys) {
      const recent = (hits.get(key) ?? []).filter((at) => at > now - HOUR);
      recent.push(now);
      hits.delete(key);
      hits.set(key, recent);
      if (recent.length > banAfter) over = true;
    }
    for (const [key, list] of hits) {
      if (list[list.length - 1] <= now - HOUR) hits.delete(key);
    }
    while (hits.size > MAX_VISITORS) hits.delete(hits.keys().next().value);
    if (over) {
      for (const key of keys) bans.set(key, now + (publicMode.banHours ?? 24) * HOUR);
      while (bans.size > MAX_VISITORS) bans.delete(bans.keys().next().value);
      persist();
      throw new HttpError(429, BAN_MESSAGE);
    }
  }

  // 2.44: the caps, bans and visitors outlive a restart (every deploy is one):
  // written down at each change (deps.state), read back here. Unreadable or
  // unwritable: memory only, as before, never a crash.
  // A page load changes little and costs its sender nothing: many, one write.
  let soon = null;
  let written = 0;
  function persistSoon() {
    if (!publicMode || !deps.state) return;
    if (Date.now() - written > 200) persist();
    else soon ??= setTimeout(persist, 200);
  }

  function persist() {
    clearTimeout(soon);
    soon = null;
    written = Date.now();
    if (!publicMode || !deps.state) return;
    try {
      // 2.45: a visitor's finished CVs, by their run folder, read back at start.
      const done = [...jobs.values()]
        .filter((job) => job.status === 'done' && job.visitor && job.result?.dir && !job.service)
        .slice(-(publicMode.maxJobs ?? MAX_JOBS))
        .map((job) => ({ id: job.id, visitor: job.visitor, title: job.title, model: job.model, via: job.via, dir: job.result.dir }));
      deps.state.save({ accepted, bans: [...bans], visitors: [...visitors.keys()].map((visitor) => [visitor, invited.get(visitor) ?? null]), jobs: done, inviteRuns: [...inviteRuns], explored: [...explored] });
    } catch (error) {
      process.stderr.write(`itsacv serve: the public state cannot be written: ${error.message ?? error}\n`);
    }
  }
  if (publicMode && deps.state) {
    try {
      const saved = deps.state.load();
      const now = publicMode.now();
      for (const entry of saved?.accepted ?? []) accepted.push({ at: entry.at, client: entry.client });
      for (const [key, until] of saved?.bans ?? []) if (until > now) bans.set(key, until);
      for (const [label, count] of saved?.inviteRuns ?? []) if (typeof label === 'string' && Number.isSafeInteger(count)) inviteRuns.set(label, count);
      for (const [label, count] of saved?.explored ?? []) if (typeof label === 'string' && Number.isSafeInteger(count)) explored.set(label, count);
      for (const [visitor, code] of (saved?.visitors ?? []).slice(-(publicMode.maxVisitors ?? MAX_VISITORS))) {
        if (!/^[0-9a-f]{48}$/.test(visitor)) continue;
        visitors.set(visitor, new Set());
        if (code) invited.set(visitor, code);
      }
      for (const saved_ of saved?.jobs ?? []) {
        if (!deps.restore || !visitors.has(saved_.visitor) || jobs.has(saved_.id)) continue;
        let result = null;
        try {
          result = deps.restore(saved_.dir);
        } catch {
          result = null;
        }
        if (!result) continue;
        const { id, visitor, title, model, via } = saved_;
        jobs.set(id, { id, visitor, title, model, via, status: 'done', steps: [], times: [], result, restored: true });
        visitors.get(visitor).add(id);
      }
    } catch (error) {
      process.stderr.write(`itsacv serve: the public state cannot be read: ${error.message ?? error}\n`);
    }
  }

  // 6.1: a service CV is the visitor's: its folder goes after serviceTtlMs.
  const SERVICE_TTL_MS = 30 * 60 * 1000;
  const serviceTtl = publicMode?.serviceTtlMs ?? SERVICE_TTL_MS;
  // 2026-11-30: what an offer was, without its text: the free rerun matches on it.
  const fingerprint = (text) => createHash('sha256').update(String(text)).digest('hex');
  function expire(job) {
    // 2026-11-30: the deadline rides in the view, so the page warns in time.
    // A failed run has no CV to remove, but its offer goes at the same time.
    if (job.status === 'done') job.expiresAt = job.endedAt + serviceTtl;
    setTimeout(() => {
      job.textHash = fingerprint(job.text);
      job.text = undefined;
      if (job.status !== 'done') return;
      // The run's folder whole: the offer's listing sits beside the CV's.
      for (const folder of [job.result?.dir, job.result?.folder]) if (folder) rmSync(folder, { recursive: true, force: true });
      job.result = null;
      job.status = 'expired';
    }, serviceTtl).unref?.();
  }
  /** 2026-11-30: a visitor's run that made no CV (it failed, or the fit was under their threshold) gives its credit back. */
  function refund(job) {
    // A free rerun that failed stays due, a completed CV too.
    if (job.rerunOf) job.rerunOf.rerun = false;
    if (job.completes) job.completes.completed = false;
    if (!job.counted) return;
    job.counted = false;
    job.refunded = true;
    inviteRuns.set(job.invite, Math.max(0, (inviteRuns.get(job.invite) ?? 0) - 1));
    persist();
  }

  /** Manual QA: one line per run, kept by the owner (deps.log), never shown to visitors. */
  function entryOf(job) {
    const result = job.result ?? {};
    return {
        at: new Date(clock()).toISOString(),
        id: job.id,
        title: job.title,
        offer: job.text,
        model: job.model,
        via: job.via,
        visitor: job.visitor,
        invite: job.invite ?? null,
        profile: job.profile ?? DEFAULT_PROFILE,
        status: job.status,
        reused: job.reused ?? false,
        error: job.error ?? null,
        elapsed_ms: job.endedAt != null ? job.endedAt - job.startedAt : null,
        steps: job.times,
        backend: result.backend ?? null,
        ...(job.completes ? { completes: true } : {}),
        tokens: job.tokens ?? null,
        failed_calls: job.failedCalls ?? 0,
        attempts: result.attempts ?? null,
        repairs: result.repairs ?? null,
        dir: result.dir ?? null,
        fit: result.view?.fit ?? null,
        analysis: result.analysis ?? null,
        listed: result.listed ?? null,
        pages: result.view?.layout?.pages ?? null,
    };
  }

  function log(job) {
    if (!deps.log) return;
    try {
      // 2026-11-30: a visitor's own profile is personal data: how the run
      // went is kept, never what it says of them (src/invitee.js).
      deps.log(job.service ? serviceEntry({ ...entryOf(job), failure: job.failure ?? null }) : entryOf(job));
    } catch (error) {
      process.stderr.write(`itsacv serve: the QA log failed: ${error.message ?? error}\n`);
    }
  }

  /** 2.31b: the group's last job over, its comparison, built and kept once. */
  function finishGroup(job) {
    const group = groups.get(job.group);
    if (!group || group.jobs.some(({ status }) => status !== 'done' && status !== 'failed')) return;
    group.comparison = compareRuns(group.jobs.map(entryOf));
    try {
      deps.saveComparison?.(group.title, group.comparison, compareMarkdown(group.title, group.comparison));
    } catch (error) {
      process.stderr.write(`itsacv serve: the comparison was not saved: ${error.message ?? error}\n`);
    }
  }

  /**
   * 6.20: a run refused because every model is at its limit waits for the
   * first to lift, if that is soon, and starts over: twice at most. A visitor
   * waits no longer than their CV would be kept (their files wait with it);
   * the owner, a session limit. A comparison measures: it never waits.
   */
  function waitsForLimit(job, message) {
    const at = job.group ? null : resumeAt(message, clock(), publicMode ? serviceTtl : OWNER_WAIT_MS);
    if (at === null || (job.waits ?? 0) >= MAX_WAITS) return false;
    job.waits = (job.waits ?? 0) + 1;
    Object.assign(job, { status: 'queued', steps: [], times: [], elapsed: undefined, resumesAt: at });
    waiting.add(job);
    later(() => {
      waiting.delete(job);
      queues[laneOf(job)].unshift(job);
      void work(laneOf(job));
    }, at - clock());
    return true;
  }

  async function work(lane) {
    if (running[lane]) return;
    running[lane] = true;
    while (queues[lane].length) {
      const job = queues[lane].shift();
      job.status = 'running';
      job.startedAt = clock();
      // Read by the view: running, it grows; done or failed, it stays.
      job.elapsed = () => (job.endedAt ?? clock()) - job.startedAt;
      try {
        const onStep = (step, detail = {}) => {
          job.steps.push({ step, ...detail });
          job.times.push({ step, at: clock() - job.startedAt });
        };
        // Every model answer's tokens, kept on the job: a failed run spent them too.
        const onAnswer = (answer) => {
          if (answer.failed) job.failedCalls = (job.failedCalls ?? 0) + 1;
          else addTokens((job.tokens ??= {}), answer);
        };
        job.result = await deps.tailor({ offer: job.text, title: job.named, model: job.model, onStep, onAnswer, profile: job.profile, style: job.style, ...(job.prepared ? { prepared: job.prepared } : {}), ...(job.sources ? { sources: job.sources, links: job.links, threshold: job.threshold } : {}) });
        // Renamed while it ran: the name joins the run once it has a folder.
        if (job.renamed) keepTitle(job);
        job.status = 'done';
        job.endedAt = clock();
        persist();
        estimates.add(job.model, job.endedAt - job.startedAt);
        if (job.service) {
          expire(job);
          durations.push(job.endedAt - job.startedAt);
          if (durations.length > MEASURED) durations.shift();
          // No CV: its credit comes back, and nothing printable stays (a high
          // threshold gave the printable page for free, 2026-12-22).
          if (!job.result.view?.files?.some((name) => name.startsWith('cv.'))) {
            job.result.page = undefined;
            refund(job);
          }
        }
      } catch (error) {
        const message = String(error.message ?? error).slice(0, 2000);
        if (waitsForLimit(job, message)) continue;
        job.status = 'failed';
        job.endedAt = clock();
        job.error = message;
        if (job.service) {
          job.retryAt = resumeAt(message, clock(), Infinity);
          job.failure = job.retryAt === null ? failureKind(job.error, job.steps) : 'limit';
          refund(job);
          expire(job);
        }
      }
      // 2026-11-30: the visitor's files (base64) are read; the run over, they go.
      job.sources = undefined;
      job.prepared = undefined;
      log(job);
      finishGroup(job);
    }
    running[lane] = false;
  }

  const server = createServer(async (request, response) => {
    try {
      const { port } = server.address();
      const hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
      const origins = hosts.map((host) => `http://${host}`);
      // 4.7: the add-on's own origin, on the owner's page only.
      if (addon && !publicMode) origins.push(addon.origin);
      if (publicMode) {
        hosts.push(publicMode.host);
        origins.push(`https://${publicMode.host}`);
      }
      if (!hosts.includes(request.headers.host)) throw new HttpError(421, 'this server only answers to its own address');
      const url = new URL(request.url, `http://${request.headers.host}`);
      const path = url.pathname;

      // 2.22c: the owner's questions and answers are his alone: on the public
      // host they do not exist, whatever the deps hold.
      if (LOCAL_ONLY.has(path) && (publicMode || !deps.questions)) throw new HttpError(404, 'not found');

      if (request.method === 'GET') {
        if (path === '/questions.html') {
          const html = readFileSync(join(WEB, 'questions.html'), 'utf8').replace('__CSRF_TOKEN__', token);
          return send(response, 200, html, 'text/html; charset=utf-8');
        }
        if (path === '/api/questions') {
          const all = await deps.questions();
          const wanted = url.searchParams.get('job');
          if (!wanted) return send(response, 200, all);
          // 2.22c-link: the questions one run asked, from its card.
          const run = jobs.get(wanted)?.result?.name;
          if (!run) throw new HttpError(404, 'not found');
          return send(response, 200, { ...all, questions: all.questions.filter((question) => question.runs?.includes(run)) });
        }
        if (path === '/') {
          const issued = pageToken(request, url.searchParams.get('i'));
          // A link preview's image must be an absolute URL: the public name, or none locally.
          const html = readFileSync(join(WEB, 'index.html'), 'utf8')
            .replace('__CSRF_TOKEN__', issued.value)
            .replace('__ORIGIN__', publicMode ? `https://${publicMode.host}` : '');
          return send(response, 200, html, 'text/html; charset=utf-8', issued.cookie ? { 'Set-Cookie': issued.cookie } : {});
        }
        if (path === '/privacy.html') {
          return send(response, 200, privacyPage(readFileSync(PRIVACY, 'utf8'), publicMode, serviceTtl), 'text/html; charset=utf-8');
        }
        if (STATIC[path]) return send(response, 200, readFileSync(join(WEB, STATIC[path][0])), STATIC[path][1]);
        // 2026-11-24: an application's follow-up draft (no model), the owner's page only.
        const draftOf = path.match(/^\/api\/applications\/([^/]+)\/follow-up$/);
        if (draftOf) {
          const text = !publicMode && deps.applications?.draft?.(decoded(draftOf[1]), url.searchParams.get('lang') === 'en' ? 'en' : 'fr');
          if (!text) throw new HttpError(404, 'not found');
          return send(response, 200, { text });
        }
        // 2026-11-24: an application's CV (cv.pdf, cv.docx), the owner's page only.
        const cvOf = path.match(/^\/api\/applications\/([^/]+)\/(cv\.(?:pdf|docx))$/);
        if (cvOf) {
          const file = !publicMode && deps.applications?.file?.(decoded(cvOf[1]), cvOf[2]);
          if (!file) throw new HttpError(404, 'not found');
          return send(response, 200, readFileSync(file), DOWNLOADS[cvOf[2]], { 'Content-Disposition': 'attachment; filename="' + cvOf[2] + '"' });
        }
        // 2026-11-24: the owner's applications (src/applications.js), never in public.
        if (path === '/api/applications' || path === '/api/applications.csv') {
          if (publicMode || !deps.applications) throw new HttpError(404, 'not found');
          const rows = deps.applications.list();
          if (path === '/api/applications') return send(response, 200, { rows: rows.map((row) => ({ ...row, follow_up: followUp(row) })), weekly: weekly(rows), summary: summary(rows), statuses: STATUSES });
          return send(response, 200, applicationsCsv(rows), 'text/csv; charset=utf-8', { 'Content-Disposition': 'attachment; filename="candidatures.csv"' });
        }
        // 2026-11-24: the opinions received, the owner's page only.
        if (path === '/api/feedback') {
          if (publicMode || !deps.feedbackList) throw new HttpError(404, 'not found');
          return send(response, 200, [...deps.feedbackList()].sort((a, b) => String(b.at).localeCompare(String(a.at))));
        }
        if (path === '/api/status') {
          const status = await deps.status();
          autoModel = status.models?.default ?? null;
          const typical = typicalTimes(estimates, status.models);
          // busy: jobs running or queued, so the VM's auto-deploy waits for none.
          const busy = inFlight();
          if (!publicMode) return send(response, 200, { ...status, ...(deps.profiles ? { profiles: deps.profiles() } : {}), typical_ms: typical, busy });
          // 2026-11-24: an invited visitor (LinkedIn outreach) is told so, never
          // the label; 2026-11-30: a dead link, the CVs left, and the wait.
          const reader = visitorOf(request);
          const label = inviteOf(reader);
          if (label) noteOpening(reader);
          const quota = publicMode.perInvite ?? DEFAULT_PER_INVITE;
          const shown = publicStatus(status, publicMode.service);
          const measured = etaSeconds(durations, queues.claude.length + Number(running.claude));
          const eta = shown.wait === 'minutes' ? Math.max(measured ?? 0, shown.wait_s) : measured;
          return send(response, 200, { ...shown, ...inviteStatus({ label, presented: deadLinks.has(reader) || invited.has(reader), quota, used: label ? inviteRuns.get(label) ?? 0 : 0, own: visitors.get(reader)?.size ?? 0 }), eta_s: eta, typical_ms: typical, busy });
        }
        if (path === '/api/jobs') {
          const mine = publicMode ? visitors.get(visitorOf(request)) ?? new Set() : null;
          return send(response, 200, [...jobs.values()].filter((job) => !mine || mine.has(job.id)).map((job) => ({ ...view(job, { publicMode, position: positionOf(job) }), ...timesOf(job) })));
        }
        const grouped = path.match(/^\/api\/groups\/([0-9a-f-]{36})(\/compare\.md)?$/);
        if (grouped) {
          // Public: a comparison is its visitor's alone, and without the owner's notes.
          const group = groups.get(grouped[1]);
          if (!group || (publicMode && group.visitor !== readerOf(request))) throw new HttpError(404, 'not found');
          const comparison = group.comparison && publicMode ? publicComparison(group.comparison) : group.comparison;
          if (!grouped[2]) return send(response, 200, { id: group.id, title: group.title, status: comparison ? 'done' : 'running', comparison });
          if (!comparison) throw new HttpError(404, 'not found');
          return send(response, 200, compareMarkdown(group.title, comparison), 'text/markdown; charset=utf-8', { 'Content-Disposition': 'attachment; filename="comparaison.md"' });
        }
        const match = path.match(/^\/api\/jobs\/([0-9a-f-]{36})(?:\/files\/([a-z]+\.[a-z]+)|\/(page|keep))?$/);
        // Public: a job is its visitor's alone; to anyone else it does not exist.
        const job = match && (!publicMode || visitors.get(readerOf(request))?.has(match[1])) && jobs.get(match[1]);
        if (!job) throw new HttpError(404, 'not found');
        // 2026-11-30: a visitor's CV removed after its time says so, and how to get it again.
        if ((match[2] || match[3]) && job.status === 'expired') throw new HttpError(410, PUBLIC_TEXT.expired(serviceTtl));
        // 2.24a: the CV as ranked data, for the browser's A4 page.
        if (match[3]) {
          if (!job.result?.page) throw new HttpError(404, 'not found');
          // 4.x: the page follows the palette the run was made with.
          const page = { ...job.result.page, palette: job.style?.palette ?? null };
          if (match[3] === 'page') return send(response, 200, page);
          // 6.29: what the visitor may keep on their own device; the server forgets it as before.
          if (!job.service || !job.result.profile) throw new HttpError(404, 'not found');
          const { profile, analysis } = job.result;
          return send(response, 200, { title: job.title, score: analysis.fit.score, lang: analysis.language, resume: toJsonResume(profile), page, follow_up: followUpDraft({ title: job.title, sent: '{date}' }, profile, analysis.language) });
        }
        if (!match[2]) return send(response, 200, { ...view(job, { detail: true, publicMode }), ...timesOf(job) });
        const type = DOWNLOADS[match[2]];
        const listed = type && job.result?.view.files.includes(match[2]) && (!publicMode || PUBLIC_FILES.has(match[2]));
        const file = listed && join(job.result.dir, match[2]);
        if (!file || !existsSync(file)) throw new HttpError(404, 'not found');
        response.writeHead(200, { ...HEADERS, 'Content-Type': type, 'Content-Disposition': `attachment; filename="${job.result.name}-${match[2]}"` });
        return createReadStream(file).pipe(response);
      }

      if (request.method !== 'POST') throw new HttpError(405, 'GET or POST only');
      // 6.2: in service mode, the add-on (its own chrome-extension origin,
      // with the visitor token the page issued) may create a job that brings
      // its own profile, and nothing else.
      const serviceAddon = Boolean(publicMode?.service) && /^chrome-extension:\/\/[a-p]{32}$/.test(String(request.headers.origin ?? ''));
      if (!origins.includes(request.headers.origin) && !serviceAddon) throw new HttpError(403, 'a request from another origin');
      if (serviceAddon && path !== '/api/jobs') throw new HttpError(403, 'the add-on may only create jobs');
      const visitor = publicMode ? visitorOf(request) : null;
      // 4.7: from the add-on, its key and job creation alone.
      const fromAddon = Boolean(addon) && !publicMode && request.headers.origin === addon.origin;
      if (fromAddon && (path !== '/api/jobs' || !sameToken(request.headers['x-csrf-token'], addon.key))) throw new HttpError(403, 'the add-on may only create jobs, with its key');
      if (!fromAddon && (publicMode ? !visitor : !sameToken(request.headers['x-csrf-token'], token))) throw new HttpError(403, publicMode ? PUBLIC_TEXT.session : 'a missing or wrong CSRF token');
      if (!/^application\/json\b/.test(request.headers['content-type'] ?? '')) throw new HttpError(415, 'JSON only');
      // A job may bring its own profile files: the owner's, or a visitor's in service mode.
      const files = (path === '/api/jobs' || path === '/api/explore') && (!publicMode || publicMode.service);
      let body;
      try {
        body = JSON.parse(await readBody(request, files || path === '/api/offer-text' ? MAX_IMAGE_BODY : MAX_BODY));
      } catch (error) {
        if (error instanceof HttpError) throw error;
        throw new HttpError(400, 'the body is not JSON');
      }

      if (path === '/api/answers') {
        try {
          return send(response, 200, await deps.answer(body));
        } catch (error) {
          throw new HttpError(400, String(error.message ?? error));
        }
      }
      // 2.53: an offer dropped as a pdf or docx, read by the server (no model call).
      if (path === '/api/offer-text') {
        if (publicMode) readingAllowed(request);
        const name = body?.name;
        const kind = typeof name === 'string' ? (/\.[a-z0-9]+$/i.exec(name)?.[0] ?? '').toLowerCase() : '';
        // 2026-11-24: an image is a model call on the owner's quota: his page alone.
        if (publicMode && isImageFile(String(name))) throw new HttpError(403, 'une image d’offre n’est pas lue en accès public : colle le texte de l’offre');
        if (typeof name !== 'string' || !/^[^\\/:*?"<>|]{1,160}$/.test(name) || !(OFFER_FILES.includes(kind) || isImageFile(name))) {
          throw new HttpError(400, `name: a file name ending in ${OFFER_FILES.join(', ')}${publicMode ? '' : ', .png, .jpg, .jpeg, .webp'}`);
        }
        if (typeof body?.data !== 'string' || !body.data) throw new HttpError(400, 'data: the file, base64');
        let text;
        try {
          text = await deps.offerText(name, Buffer.from(body.data, 'base64'));
        } catch (error) {
          throw new HttpError(422, publicMode ? 'ce fichier ne se lit pas : colle le texte de l’offre' : `the file cannot be read: ${error.message}`);
        }
        return send(response, 200, { text: String(text ?? '').slice(0, MAX_TEXT) });
      }
      if (path === '/api/split') {
        // A free text sent to the model on the owner's quota: the owner's alone.
        if (publicMode) throw new HttpError(403, 'le découpage de mails n’est pas disponible en accès public : colle une offre à la fois');
        if (typeof body?.text !== 'string' || !body.text.trim() || body.text.length > MAX_TEXT) {
          throw new HttpError(400, `text: a non-empty string of at most ${MAX_TEXT} characters`);
        }
        return send(response, 200, await deps.split(body.text));
      }
      // 5.2b: the waiting offers ranked; the listing calls are the owner's quota.
      if (path === '/api/rank') {
        if (publicMode) throw new HttpError(403, 'le classement des offres n’est pas disponible en accès public');
        const offers = body?.offers;
        if (!Array.isArray(offers) || offers.length < 2 || offers.length > MAX_RANKED) throw new HttpError(400, `offers: from 2 to ${MAX_RANKED}`);
        if (offers.some((offer) => typeof offer?.text !== 'string' || !offer.text.trim() || offer.text.length > MAX_TEXT)) {
          throw new HttpError(400, `offer text: a non-empty string of at most ${MAX_TEXT} characters`);
        }
        const top = body?.top;
        if (!Number.isInteger(top) || top < 1 || top > offers.length) throw new HttpError(400, 'top: a whole number from 1 to the number of offers');
        const named = offers.map((offer, index) => ({ title: cleanName(String(offer.title ?? '')) || `offre ${index + 1}`, text: offer.text }));
        try {
          return send(response, 200, { rows: await deps.rank({ offers: named, top }) });
        } catch (error) {
          throw new HttpError(502, String(error.message ?? error));
        }
      }
      // 6.29: one offer against the profile the visitor keeps: no credit, a bounded number.
      if (path === '/api/explore') {
        if (!publicMode?.service || !deps.explore) throw new HttpError(404, 'not found');
        const invite = inviteOf(visitor);
        if (!invite) throw new HttpError(403, PUBLIC_TEXT.invite);
        const { resume, offer } = body ?? {};
        if (typeof offer !== 'string' || !offer.trim() || offer.length > MAX_TEXT) throw new HttpError(400, PUBLIC_TEXT.offer(MAX_TEXT));
        if (offerQuality(offer) === 'no') throw new HttpError(400, `Ce texte ne ressemble pas à une offre d’emploi (entre ${OFFER_CHARS.min} et ${OFFER_CHARS.max} caractères) : colle le texte d’une offre.`);
        if (!resume || typeof resume !== 'object' || JSON.stringify(resume).length > MAX_RESUME) throw new HttpError(400, PUBLIC_TEXT.kept);
        const most = publicMode.explorePerInvite ?? EXPLORE_PER_INVITE;
        if ((explored.get(invite) ?? 0) >= most) throw new HttpError(429, PUBLIC_TEXT.explored(most));
        if (exploring >= MAX_EXPLORING) throw new HttpError(429, PUBLIC_TEXT.busy);
        exploring += 1;
        explored.set(invite, (explored.get(invite) ?? 0) + 1);
        try {
          return send(response, 200, await deps.explore({ resume, offer }));
        } catch (error) {
          // Not compared: not counted. The reason may quote their file: never sent.
          explored.set(invite, Math.max(0, explored.get(invite) - 1));
          throw /resume/.test(String(error.message)) ? new HttpError(400, PUBLIC_TEXT.kept) : new HttpError(502, PUBLIC_TEXT.busy);
        } finally {
          exploring -= 1;
          persist();
        }
      }
      // 4.5: the owner's own: profiles ranked for one offer, a profile imported.
      if (path === '/api/match' || path === '/api/profiles') {
        if (publicMode) throw new HttpError(403, 'réservé à la page du propriétaire');
        try {
          if (path === '/api/match') {
            const offer = body?.offer;
            if (typeof offer?.text !== 'string' || !offer.text.trim() || offer.text.length > MAX_TEXT) throw new HttpError(400, `offer text: a non-empty string of at most ${MAX_TEXT} characters`);
            if (!Number.isInteger(body?.top) || body.top < 1 || body.top > MAX_RANKED) throw new HttpError(400, `top: a whole number from 1 to ${MAX_RANKED}`);
            return send(response, 200, { rows: await deps.match({ offer: { title: cleanName(String(offer.title ?? '')) || 'offre', text: offer.text }, top: body.top }) });
          }
          if (typeof body?.id !== 'string' || !ID.test(body.id)) throw new HttpError(400, 'id: lower-case letters, digits and dashes');
          const linkedin = body.linkedin && typeof body.linkedin === 'object' ? Object.fromEntries(LINKEDIN_FILES.filter((name) => typeof body.linkedin[name] === 'string').map((name) => [name, body.linkedin[name]])) : null;
          const resume = body.resume && typeof body.resume === 'object' ? body.resume : null;
          if (!resume && !linkedin) throw new HttpError(400, 'a JSON Resume (resume) or a LinkedIn export (linkedin: its CSV files by name)');
          return send(response, 200, await deps.importProfile({ id: body.id, resume, linkedin }));
        } catch (error) {
          if (error instanceof HttpError) throw error;
          throw new HttpError(400, error.message ?? String(error));
        }
      }
      // 2026-11-24: an opinion on a CV (a rating 1-5, a short comment), kept
      // for the owner with the run's name and invitation; the run's visitor only.
      const opinion = path.match(/^\/api\/jobs\/([0-9a-f-]{36})\/feedback$/);
      if (opinion) {
        const job = deps.feedback && (!publicMode || visitors.get(visitor)?.has(opinion[1])) && jobs.get(opinion[1]);
        if (!job) throw new HttpError(404, 'not found');
        const rating = body?.rating;
        const comment = String(body?.comment ?? '').trim();
        if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new HttpError(400, 'rating: a whole number from 1 to 5');
        if (comment.length > COMMENT_MAX) throw new HttpError(400, `comment: at most ${COMMENT_MAX} characters`);
        const price = body?.price ?? null;
        if (price !== null && !PRICES.includes(price)) throw new HttpError(400, `price: one of ${PRICES.join(', ')} (euros), or nothing`);
        // A mind may change, a disk must not fill.
        if ((job.opinions ?? 0) >= MAX_OPINIONS) throw new HttpError(409, 'Ton avis est déjà enregistré : merci.');
        job.opinions = (job.opinions ?? 0) + 1;
        await deps.feedback({ at: new Date().toISOString(), job: job.id, title: job.title ?? null, invite: job.invite ?? null, model: job.model ?? null, rating, comment, price });
        return send(response, 200, { ok: true });
      }
      // 2026-11-24: an application's status and note, the owner's page only.
      const application = path.match(/^\/api\/applications\/([^/]+)$/);
      if (application) {
        if (publicMode || !deps.applications) throw new HttpError(404, 'not found');
        try {
          return send(response, 200, deps.applications.set(decoded(application[1]), { status: body?.status, note: body?.note, contact: body?.contact, channel: body?.channel }));
        } catch (error) {
          throw new HttpError(400, error.message ?? String(error));
        }
      }
      // 2.31a: a run renamed by its owner; the name is kept beside the run.
      const renaming = path.match(/^\/api\/jobs\/([0-9a-f-]{36})\/title$/);
      if (renaming) {
        const job = (!publicMode || visitors.get(visitor)?.has(renaming[1])) && jobs.get(renaming[1]);
        if (!job) throw new HttpError(404, 'not found');
        const title = cleanName(body?.title ?? '');
        if (!title) throw new HttpError(400, 'title: a plain name on one line');
        job.title = title;
        job.renamed = true;
        keepTitle(job);
        return send(response, 200, { id: job.id, title });
      }
      // 6.23: the candidate's answers to what their files never said: the same
      // offer again on their completed profile, free, once per CV.
      const completing = path.match(/^\/api\/jobs\/([0-9a-f-]{36})\/complete$/);
      if (completing) {
        if (!publicMode) throw new HttpError(404, 'not found');
        checkBan(request);
        const first = visitors.get(visitor)?.has(completing[1]) && jobs.get(completing[1]);
        if (!first) throw new HttpError(404, 'not found');
        if (first.status === 'expired') throw new HttpError(410, PUBLIC_TEXT.expired(serviceTtl));
        if (first.status !== 'done' || !first.result?.completion || first.completed) throw new HttpError(409, PUBLIC_TEXT.completed);
        let profile;
        try {
          profile = completedProfile(first.result.profile, first.result.completion, body?.answers);
        } catch (error) {
          throw new HttpError(400, error.message);
        }
        admit(request, 1);
        first.completed = true;
        const { text, title, named, via, invite, style, model, thin } = first;
        const job = { id: randomUUID(), text, title, named, via, visitor, invite, style, model, ...(thin ? { thin } : {}), profile: first.profile, service: true, threshold: 0, status: 'queued', steps: [], times: [], completes: first, before: first.result.view.fit.score, prepared: { profile, from: first.result.folder } };
        jobs.set(job.id, job);
        visitors.get(visitor).add(job.id);
        job.eta = estimates.of(job.model, autoModel);
        queues[laneOf(job)].push(job);
        work(laneOf(job));
        return send(response, 202, view(job, { publicMode }));
      }
      if (path === '/api/jobs') {
        if (publicMode) checkBan(request);
        // 2026-11-24: the add-on (no cookie) brings its invitation's code in the body.
        const invite = publicMode ? inviteOf(visitor) ?? (typeof body?.invite === 'string' ? invitationOf(invites(), body.invite) : null) : null;
        if (publicMode?.inviteOnly && !invite) {
          throw new HttpError(403, 'Accès sur invitation : ouvre le lien que tu as reçu, ou demande-en un.');
        }
        const offers = body?.offers;
        const model = body?.model ?? 'auto';
        if (model !== COMPARE && !MODELS.includes(model)) throw new HttpError(400, `model: one of ${MODELS.join(', ')}`);
        // 4.1: a profile from the owner's closed list; in public, the owner's alone.
        const profile = body?.profile ?? DEFAULT_PROFILE;
        const known = publicMode ? [DEFAULT_PROFILE] : deps.profiles?.() ?? [DEFAULT_PROFILE];
        if (typeof profile !== 'string' || !known.includes(profile)) throw new HttpError(400, `profile: one of ${known.join(', ')}`);
        // The VM forwards the public name; the laptop page is reached on 127.0.0.1.
        const via = publicMode && request.headers.host === publicMode.host ? 'vm' : 'laptop';
        if (!Array.isArray(offers) || offers.length === 0 || offers.length > MAX_OFFERS) {
          throw new HttpError(400, `offers: from 1 to ${MAX_OFFERS}`);
        }
        let compared = null;
        if (model === COMPARE) {
          if (offers.length !== 1) throw new HttpError(400, 'Une comparaison porte sur une seule offre à la fois.');
          const { models: menu } = await deps.status();
          compared = MODELS.filter((name) => name !== 'auto' && menu?.options?.[name]?.available);
          if (compared.length < 2) throw new HttpError(400, 'Il faut au moins deux modèles disponibles pour comparer.');
        }
        const group = compared ? randomUUID() : undefined;
        // 4.11: the run's own sources (files as base64, links) and its threshold; the owner's page only.
        const { sources, links, threshold } = body;
        if (serviceAddon && !(Array.isArray(sources) && sources.length)) throw new HttpError(403, 'the add-on brings its own profile');
        // 6.1: in public, the candidate's own files in service mode only, never links (no fetch for a visitor).
        if (links !== undefined && publicMode) throw new HttpError(403, 'les liens ne sont pas lus en accès public : joins des fichiers');
        if (sources !== undefined && publicMode && !publicMode.service) throw new HttpError(403, 'les sources du run sont réservées à la page du propriétaire');
        // 2026-11-24, red team of the free trials: an own-profile CV is for
        // invited visitors when the owner says so, and an invitation gives a
        // fixed number of them, whoever opens the link.
        // 2026-11-30: the same offer again after its CV was removed (30 min) costs no credit, once.
        const reruns = new Map();
        if (sources !== undefined && publicMode) {
          if (publicMode.serviceInviteOnly && !invite) throw new HttpError(403, PUBLIC_TEXT.invite);
          // A comparison would keep each model's analysis of a stranger's profile.
          if (compared) throw new HttpError(400, 'Une comparaison porte sur le profil du propriétaire, pas sur le tien.');
          const quota = publicMode.perInvite ?? DEFAULT_PER_INVITE;
          for (const [index, offer] of offers.entries()) {
            const asked = fingerprint(offer?.text);
            const gone = [...(visitors.get(visitor) ?? [])].map((id) => jobs.get(id)).find((old) => old?.service && old.status === 'expired' && !old.rerun && !old.rerunOf && old.textHash === asked && ![...reruns.values()].includes(old));
            if (gone) reruns.set(index, gone);
          }
          if (invite && (inviteRuns.get(invite) ?? 0) + offers.length - reruns.size > quota) throw new HttpError(429, PUBLIC_TEXT.used(quota));
        }
        if (sources !== undefined && (!Array.isArray(sources) || sources.length > 10 || !sources.every((file) => typeof file?.name === 'string' && /^[^\\/:*?"<>|]{1,120}$/.test(file.name) && !file.name.startsWith('.') && typeof file.data === 'string' && file.data.length <= MAX_SOURCE_BASE64))) {
          throw new HttpError(400, publicMode ? PUBLIC_TEXT.sources : 'sources: at most 10 files { name, data (base64) }');
        }
        if (links !== undefined && (!Array.isArray(links) || links.length > 5 || !links.every((link) => typeof link === 'string' && /^https?:\/\/\S+$/.test(link)))) throw new HttpError(400, 'links: at most 5 http(s) links');
        if (threshold !== undefined && (!Number.isInteger(threshold) || threshold < 0 || threshold > 100)) throw new HttpError(400, publicMode ? PUBLIC_TEXT.threshold : 'threshold: a whole number from 0 to 100');
        // 4.12: the CV's template and palette, the defaults when none.
        let style;
        try {
          style = resolveStyle(body.style ?? {});
        } catch (error) {
          throw new HttpError(400, error.message);
        }
        // 2026-11-30: a visitor's own CV whatever the fit (an honest score and
        // its gaps) unless they set a threshold; the owner keeps his 75.
        const own = sources?.length || links?.length ? { sources: sources ?? [], links: links ?? [], threshold: threshold ?? (publicMode ? 0 : 75), ...(publicMode ? { service: true } : {}) } : {};
        const created = offers.flatMap((offer) => {
          if (typeof offer?.text !== 'string' || !offer.text.trim() || offer.text.length > MAX_TEXT) {
            throw new HttpError(400, publicMode ? PUBLIC_TEXT.offer(MAX_TEXT) : `offer text: a non-empty string of at most ${MAX_TEXT} characters`);
          }
          // 2026-12-01: a thin offer runs, its result warned about; only what
          // reads as no offer is refused (in public mode).
          const quality = offerQuality(offer.text);
          if (publicMode && quality === 'no') {
            throw new HttpError(400, `Ce texte ne ressemble pas à une offre d’emploi (entre ${OFFER_CHARS.min} et ${OFFER_CHARS.max} caractères) : colle le texte d’une offre.`);
          }
          // 2.31a: the name typed for the offer, if any, also names its run.
          const named = cleanName(offer.title ?? '') ?? undefined;
          const job = { text: offer.text, status: 'queued', steps: [], times: [], via, visitor, invite, profile, style, ...(quality === 'thin' ? { thin: true } : {}), ...own };
          if (!compared) return [{ ...job, id: randomUUID(), title: named ?? 'Offre', named, model }];
          // The model leads the folder's name: two lanes may start in the same second.
          return compared.map((name) => ({ ...job, id: randomUUID(), title: `${named ?? 'Offre'} — ${name}`, named: `${name} ${named ?? 'offre'}`, model: name, group }));
        });
        // An offer already answered is answered from its run: no model call, not counted.
        // A model chosen by hand is a measure: it always runs.
        // 6.1: a service run is the visitor's own profile: never answered from another run.
        const reused = created.map((job) => (publicMode && deps.reuse && job.model === 'auto' && !job.service ? deps.reuse(job.text) : null));
        const fresh = reused.filter((result) => !result).length;
        if (publicMode) admit(request, fresh, group ? Math.min(fresh, 1) : fresh);
        if (publicMode && sources !== undefined && invite) {
          created.forEach((job, index) => {
            const gone = reruns.get(index);
            if (gone) {
              gone.rerun = true;
              job.rerunOf = gone;
            } else job.counted = true;
          });
          inviteRuns.set(invite, (inviteRuns.get(invite) ?? 0) + created.length - reruns.size);
          persist();
        }
        if (group) groups.set(group, { id: group, title: cleanName(offers[0].title ?? '') ?? 'Offre', visitor, jobs: created, comparison: null });
        created.forEach((job, index) => {
          jobs.set(job.id, job);
          visitors.get(visitor)?.add(job.id);
          if (reused[index]) {
            job.result = reused[index];
            job.status = 'done';
            job.reused = true;
            log(job);
          } else {
            job.eta = estimates.of(job.model, autoModel);
            queues[laneOf(job)].push(job);
          }
        });
        // Past the cap the oldest finished job goes (redteam 2026-10-05:
        // `jobs` grew with every reused offer); queued and running ones stay.
        const maxJobs = publicMode?.maxJobs ?? MAX_JOBS;
        for (const [id, old] of jobs) {
          if (jobs.size <= maxJobs) break;
          if (old.status !== 'done' && old.status !== 'failed') continue;
          jobs.delete(id);
          visitors.get(old.visitor)?.delete(id);
        }
        for (const old of groups.keys()) {
          if (groups.size <= maxJobs) break;
          groups.delete(old);
        }
        work('claude');
        work('local');
        return send(response, 202, created.map((job) => view(job)));
      }
      throw new HttpError(404, 'not found');
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 500;
      const extra = error.close ? { Connection: 'close' } : {};
      if (!response.headersSent) send(response, status, { error: status === 500 ? 'internal error' : error.message }, undefined, extra);
      if (status === 500) process.stderr.write(`itsacv serve: ${error.stack ?? error}\n`);
    }
  });
  return { server, token, jobs, visitors };
}
