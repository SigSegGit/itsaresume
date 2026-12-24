// Shared by the server tests: a faked app on a free port, raw HTTP calls
// (fetch would not let a test set Host), and the public-mode visitor.
import { test } from 'node:test';
import { request } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp, MAX_BODY, MAX_OFFERS, SOURCE_URL } from '../src/server.js';

export const TOKEN = 'a'.repeat(48);
/** A fake run: a run directory holding a PDF, and the view the page reads. */

export function fakeResult(offer) {
  const dir = mkdtempSync(join(tmpdir(), 'itsacv-server-'));
  writeFileSync(join(dir, 'cv.pdf'), '%PDF fake');
  writeFileSync(join(dir, 'cv.docx'), 'on disk, but not listed');
  writeFileSync(join(dir, 'analysis.json'), '{}');
  return {
    dir,
    name: 'run-1',
    report: '# Fit',
    view: {
      fit: { score: 72, verdict: 'good', qualification: { level: 'partial', gaps: ['Kafka'] }, rationale: '' },
      headline: offer.slice(0, 20),
      summary: ['x'],
      requirements: [],
      verification: [],
      flags: [],
      older: [],
      files: ['cv.pdf'],
    },
  };
}

export async function start(deps = {}, options = {}) {
  const calls = { running: 0, most: 0, offers: [] };
  const app = createApp({
    ...options,
    token: TOKEN,
    deps: {
      status: async () => ({ profile: { name: 'Alex' }, router: { up: true }, layout: { word: false } }),
      split: async (text) => ({ offers: [{ title: 'A', text: `${text} A` }, { title: 'B', text: `${text} B` }], repairs: [] }),
      tailor: async ({ offer, onStep }) => {
        calls.running += 1;
        calls.most = Math.max(calls.most, calls.running);
        calls.offers.push(offer);
        onStep('listing');
        await new Promise((resolve) => setTimeout(resolve, 20));
        onStep('done');
        calls.running -= 1;
        if (offer.includes('boom')) throw new Error('the model\'s analysis is still invalid');
        return fakeResult(offer);
      },
      ...deps,
    },
  });
  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  const port = app.server.address().port;
  return { ...app, port, calls, origin: `http://127.0.0.1:${port}` };
}
/** A raw HTTP call: fetch would not let a test set Host. */

export function call(port, { method = 'GET', path = '/', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, method, path, headers: { Host: `127.0.0.1:${port}`, ...headers } }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', (error) => (error.code === 'ECONNRESET' ? resolve({ status: 'reset' }) : reject(error)));
    if (body !== undefined) req.write(body);
    req.end();
  });
}

export const post = (app, path, value, headers = {}) =>
  call(app.port, {
    method: 'POST',
    path,
    headers: { Origin: app.origin, 'X-CSRF-Token': TOKEN, 'Content-Type': 'application/json', ...headers },
    body: typeof value === 'string' ? value : JSON.stringify(value),
  });

export async function until(app, done) {
  for (let i = 0; i < 200; i += 1) {
    const jobs = JSON.parse((await call(app.port, { path: '/api/jobs' })).text);
    if (done(jobs)) return jobs;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error('the jobs never finished');
}
/* ---------- Public mode (cv.ngas.fr behind a reverse proxy) ---------- */

/** An offer as a recruiter pastes it (public mode admits offers only). */

export const PUBLIC_OFFER = (role) => `${role}
Contexte : modernisation des plateformes techniques.
Missions : exploitation, automatisation, astreinte, amélioration continue.
Compétences requises : Linux, PostgreSQL, Terraform, supervision.
Profil recherché : expérience de la production critique, esprit d'équipe.
Contrat : CDI, télétravail partiel.`;
/** A public app: its own host name, a clock the test moves, small caps. */

export async function startPublic(t, { explore, explorePerInvite, perDay = 5, perVisitorPerHour = 2, maxQueued = 3, status, invites, inviteOnly, log, profiles, maxVisitors, maxJobs, state, restore, offerText, service, serviceTtlMs, feedbackList, feedback, perInvite, serviceInviteOnly, tailor: ownTailor, later, opened, ...ban } = {}) {
  const clock = { now: Date.parse('2026-09-28T10:00:00Z') };
  const calls = { tailored: 0 };
  const dirs = new Map();
  const app = createApp({
    ...(later ? { later } : {}),
    deps: {
      status: status ?? (async () => ({ profile: { name: 'Alex' }, router: { up: true }, layout: { word: false } })),
      split: async () => { throw new Error('split must not run publicly'); },
      ...(opened ? { opened } : {}),
      ...(explore ? { explore } : {}),
      ...(invites ? { invites: typeof invites === 'function' ? invites : () => invites } : {}),
      ...(log ? { log } : {}),
      ...(profiles ? { profiles } : {}),
      ...(state ? { state } : {}),
      ...(restore ? { restore } : {}),
      ...(offerText ? { offerText } : {}),
      ...(feedbackList ? { feedbackList } : {}),
      ...(feedback ? { feedback } : {}),
      // A run as the owner sees it: notes on his past applications, the report.
      reuse: (offer) => (offer.includes('Déjà vue') ? { ...fakeResult(offer), reused: true } : null),
      tailor: async ({ offer, onStep }) => {
        calls.tailored += 1;
        if (offer.includes('boom')) throw new Error('router http://10.0.0.5:54321 refused: model qwen3 not loaded');
        const result = fakeResult(offer);
        dirs.set('last', result.dir);
        writeFileSync(join(result.dir, 'report.md'), '# private notes');
        result.view = {
          ...result.view,
          fit: { ...result.view.fit, rationale: 'the model says' },
          older: [{ requirement: 'Kafka', sources: ['CV for another company'] }],
          flags: ['confirm the phone number'],
          verification: [{ name: 'Docker', verdict: 'verified', sources: [{ title: 'CV for another company', grade: 'C', quote: 'Docker' }] }],
          repairs: ['skill Kafka: contradicted by the evidence'],
          files: ['cv.pdf', 'report.md'],
        };
        return result;
      },
      // A test's own run (a failure, a skipped CV, the threshold it was given).
      ...(ownTailor ? { tailor: async (args) => { calls.tailored += 1; return ownTailor(args, dirs); } } : {}),
    },
    publicMode: { ...(explorePerInvite ? { explorePerInvite } : {}), host: 'cv.example.org', perDay, perVisitorPerHour, maxQueued, ...ban, ...(inviteOnly ? { inviteOnly } : {}), ...(maxVisitors ? { maxVisitors } : {}), ...(maxJobs ? { maxJobs } : {}), ...(service ? { service, serviceTtlMs } : {}), ...(perInvite ? { perInvite } : {}), ...(serviceInviteOnly ? { serviceInviteOnly } : {}), now: () => clock.now },
  });
  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  t.after(() => { app.server.closeAllConnections(); app.server.close(); });
  const port = app.server.address().port;
  const host = { Host: 'cv.example.org', 'X-Forwarded-For': '203.0.113.7' };
  /** A visitor: a page load gives its own token. */
  const visit = async (ip = '203.0.113.7', path = '/', cookie) => {
    const page = await call(port, { path, headers: { ...host, 'X-Forwarded-For': ip, ...(cookie ? { Cookie: cookie } : {}) } });
    const token = page.text.match(/name="csrf-token" content="([0-9a-f]+)"/)[1];
    const headers = { ...host, 'X-Forwarded-For': ip, Origin: 'https://cv.example.org', 'X-CSRF-Token': token, 'Content-Type': 'application/json' };
    return {
      token,
      post: (path, value, from) => call(port, { method: 'POST', path, headers: from ? { ...headers, 'X-Forwarded-For': from } : headers, body: JSON.stringify(value) }),
      get: (path) => call(port, { path, headers }),
      cookie: cookie ?? String(page.headers['set-cookie'] ?? '').split(';')[0],
      // A link the page renders (a download): the browser sends the cookie, no header.
      follow: (path) => call(port, { path, headers: { ...host, 'X-Forwarded-For': ip, Cookie: cookie ?? String(page.headers['set-cookie'] ?? '').split(';')[0] } }),
    };
  };
  return { ...app, port, clock, calls, host, visit, dirs };
}
// Red team: in public mode the header and a job's detail leaked the owner's
// assessment of his own profile, a raw router error, and the repair lines.

export const finished = async (visitor, id, want) => {
  let detail;
  for (let i = 0; i < 100; i += 1) {
    detail = JSON.parse((await visitor.get(`/api/jobs/${id}`)).text);
    if (detail.status === want) return detail;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error(`the job never became ${want}`);
};
// 2.31b: one offer through every model the menu offers, one comparison.

export const MENU = { default: 'claude', options: { auto: { available: true }, claude: { available: true }, gemini: { available: true }, openai: { available: false }, local: { available: true } } };

export const statusWith = (models) => async () => ({ profile: { name: 'Alex' }, router: { up: true }, layout: { word: false }, models });

export const groupDone = async (read, id) => {
  for (let i = 0; i < 200; i += 1) {
    const group = JSON.parse((await read(`/api/groups/${id}`)).text);
    if (group.status === 'done') return group;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error('the comparison never finished');
};

export const BAN = 'Trop de demandes : accès suspendu pour 24 h.';
// The message names the configured duration ("24 h" by default).

export const banned = (response, hours = 24) => response.status === 429 && JSON.parse(response.text).error === BAN.replace('24', String(hours));
// 2.16: the owner reads who spent what. An invitation link names its ESN;
// the label rides with the visitor (a reload keeps it) into each log line.

export const INVITES = {
  a1b2c3d4e5f6a1b2c3d4e5f6: { label: 'Alten' },
  b1b2c3d4e5f6a1b2c3d4e5f6: { label: 'Sopra', revoked: true },
};

export const logged = async (entries, count) => {
  for (let i = 0; i < 200 && entries.length < count; i += 1) await new Promise((resolve) => setTimeout(resolve, 10));
  return entries;
};
