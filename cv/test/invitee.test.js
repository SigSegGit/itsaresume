// The invitee's experience on the public host (service mode): a stranger
// invited from LinkedIn brings their own profile. What the owner keeps of
// it, what the visitor is told (credits left, a dead link, the wait, why a
// run failed, when the CV goes), and in which language.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fakeResult, call, PUBLIC_OFFER, startPublic, finished, logged, MENU, statusWith } from './server-harness.js';
import { modelMenu } from '../src/models.js';

const CLI = new URL('../bin/itsacv.js', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');

const SOURCES = [{ name: 'cv.txt', data: Buffer.from('Sam Doe, SRE confirmé').toString('base64') }];
const offer = (role) => ({ offers: [{ title: role, text: PUBLIC_OFFER(role) }], sources: SOURCES });

async function invitation(label = 'Sam D.') {
  const dir = mkdtempSync(join(tmpdir(), 'itsacv-invitee-'));
  const { createInvite, revokeInvite } = await import('../src/invites.js');
  const code = createInvite(dir, label);
  return { code, revoke: () => revokeInvite(dir, label), invites: () => JSON.parse(readFileSync(join(dir, 'invites.json'), 'utf8')) };
}

const roomy = { service: true, perVisitorPerHour: 20, perDay: 50, maxQueued: 20 };

/** A run made from the visitor's own profile: what the analysis says of them. */
const ownRun = (offerText) => {
  const result = fakeResult(offerText);
  result.analysis = { headline: 'Sam Doe, SRE confirmé', summary: ['Dix ans de production chez Exemple SA'], requirements: [{ name: 'Linux', skills: ['linux-sam'] }] };
  result.listed = { requirements: ['Linux'] };
  result.backend = 'claude-haiku';
  result.attempts = 1;
  return result;
};

test('a service run logs only operational fields: nothing from the visitor’s profile or offer reaches the QA log', async (t) => {
  const entries = [];
  const { code, invites } = await invitation();
  const app = await startPublic(t, { ...roomy, invites, status: statusWith(MENU), log: (entry) => entries.push(entry), tailor: async ({ offer: text }) => ownRun(text) });
  const guest = await app.visit('203.0.113.40', `/?i=${code}`);
  const [job] = JSON.parse((await guest.post('/api/jobs', offer('Senior SRE'))).text);
  await finished(guest, job.id, 'done');
  const [entry] = await logged(entries, 1);
  const kept = JSON.stringify(entry);
  for (const leak of ['Sam Doe', 'Exemple SA', 'linux-sam', 'Senior SRE', 'Missions', guest.token]) assert.ok(!kept.includes(leak), `${leak} must not be kept`);
  assert.equal(entry.analysis, null);
  assert.equal(entry.listed, null);
  assert.equal(entry.dir, null);
  assert.equal(entry.offer, undefined);
  assert.equal(entry.invite, 'Sam D.', 'the owner still counts the invitation’s runs');
  assert.equal(entry.status, 'done');
  assert.equal(entry.score, 72);
  assert.equal(entry.backend, 'claude-haiku');
  assert.equal(typeof entry.elapsed_ms, 'number');
  // A comparison would carry the analyses of each model: never on a visitor's profile.
  const compared = await guest.post('/api/jobs', { ...offer('DBA'), model: 'compare' });
  assert.equal(compared.status, 400);
  assert.match(JSON.parse(compared.text).error, /profil du propriétaire/);
});

test('the public host serves the privacy notice of the invite flow, with the contact the owner set', async (t) => {
  const plain = await startPublic(t, { service: true });
  const page = await call(plain.port, { path: '/privacy.html', headers: plain.host });
  assert.equal(page.status, 200);
  assert.match(page.headers['content-type'], /^text\/html/);
  assert.match(page.text, /première ouverture de ton lien/, 'the notice says the opening is kept');
  for (const said of ['30 min', '7 jours', 'Anthropic', 'Google', 'Groq', 'ngas.fr', 'CNIL', 'LinkedIn']) assert.ok(page.text.includes(said), `the notice says ${said}`);
  assert.ok(!/\{\{contact\}\}|__CONTACT__/.test(page.text), 'no placeholder left');
  const named = await startPublic(t, { service: true, contact: 'contact <at> example.org' });
  const withContact = await call(named.port, { path: '/privacy.html', headers: named.host });
  assert.ok(withContact.text.includes('contact &lt;at&gt; example.org'), 'the owner’s contact, escaped');
});

test('a failed service run gives its credit back and says what failed, never the raw error', async (t) => {
  const { code, invites } = await invitation();
  let next = 'source';
  const tailor = async ({ offer: text, onStep }) => {
    onStep('sources');
    if (next === 'source') throw new Error('the sources do not make a usable profile: cv.txt: empty');
    if (next === 'service') throw new Error('router at http://10.0.0.2:8080 refused');
    onStep('analysis');
    if (next === 'offer') throw new Error("the model's analysis is still invalid");
    return ownRun(text);
  };
  const app = await startPublic(t, { ...roomy, perInvite: 1, invites, tailor });
  const guest = await app.visit('203.0.113.41', `/?i=${code}`);
  const [first] = JSON.parse((await guest.post('/api/jobs', offer('SRE A'))).text);
  const failed = await finished(guest, first.id, 'failed');
  assert.deepEqual(failed.failure, { kind: 'source', refunded: true });
  assert.ok(!JSON.stringify(failed).includes('cv.txt'), 'the raw error stays the owner’s');
  next = 'service';
  const second = await guest.post('/api/jobs', offer('SRE B'));
  assert.equal(second.status, 202, 'the credit came back');
  const down = await finished(guest, JSON.parse(second.text)[0].id, 'failed');
  assert.deepEqual(down.failure, { kind: 'service', refunded: true });
  assert.ok(!JSON.stringify(down).includes('10.0.0.2'));
  next = 'offer';
  const odd = await guest.post('/api/jobs', offer('SRE B2'));
  assert.deepEqual((await finished(guest, JSON.parse(odd.text)[0].id, 'failed')).failure, { kind: 'offer', refunded: true });
  next = 'ok';
  const third = await guest.post('/api/jobs', offer('SRE C'));
  assert.equal(third.status, 202);
  await finished(guest, JSON.parse(third.text)[0].id, 'done');
  assert.equal((await guest.post('/api/jobs', offer('SRE D'))).status, 429, 'a CV made spends the credit');
});

test('the public status shows what can answer and the wait, never the owner’s billing or machines', async (t) => {
  const now = 1_800_000_000;
  const backends = [
    { name: 'claude-code', kind: 'claude-code', state: 'up' },
    { name: 'openai', kind: 'openai', state: 'limited', reason: 'HTTP 429: no credits remaining', since: now },
    { name: 'gemini-cli', kind: 'gemini-cli', state: 'down' },
    { name: 'lm-studio', kind: 'lm-studio', state: 'down' },
  ];
  const owner = { profile: { name: 'Alex' }, router: { up: true, reason: 'http://10.0.0.2:8080' }, layout: { word: false, libre: true, path: '/opt/soffice' } };
  const app = await startPublic(t, { status: async () => ({ ...owner, models: modelMenu(backends, now) }) });
  const status = JSON.parse((await (await app.visit()).get('/api/status')).text);
  const text = JSON.stringify(status);
  for (const leak of ['crédit', 'injoignable', 'portable', 'non configur', 'token', '10.0.0.2', 'soffice']) assert.ok(!text.includes(leak), `${leak} is the owner’s`);
  assert.equal(status.can_generate, true);
  assert.equal(status.wait, 'none');
  assert.deepEqual(status.router, { up: true });
  assert.deepEqual(status.layout, { word: false, libre: true });
  assert.equal(status.models.options.openai.available, false, 'what cannot answer is off, without its reason');
  // Only the sleeping local model can answer: minutes, and how many.
  const waking = [{ name: 'lm-studio', kind: 'lm-studio', state: 'down' }];
  const slow = await startPublic(t, { status: async () => ({ ...owner, models: modelMenu(waking, now, { awake: true }) }) });
  const later = JSON.parse((await (await slow.visit()).get('/api/status')).text);
  assert.equal(later.can_generate, true);
  assert.equal(later.wait, 'minutes');
  assert.ok(later.eta_s >= 360, `a waking model takes up to 6 min (${later.eta_s})`);
  const none = await startPublic(t, { status: async () => ({ ...owner, router: { up: false }, models: modelMenu(null, now) }) });
  const off = JSON.parse((await (await none.visit()).get('/api/status')).text);
  assert.equal(off.can_generate, false);
  assert.equal(off.wait, 'unknown');
});

test('an invited visitor sees how many own-profile CVs are left, and the last refusal says whom to ask', async (t) => {
  const { code, invites } = await invitation();
  const app = await startPublic(t, { ...roomy, perInvite: 2, invites });
  const guest = await app.visit('203.0.113.42', `/?i=${code}`);
  const before = JSON.parse((await guest.get('/api/status')).text);
  assert.equal(before.invite_quota, 2);
  assert.equal(before.invite_left, 2);
  const [job] = JSON.parse((await guest.post('/api/jobs', offer('SRE A'))).text);
  await finished(guest, job.id, 'done');
  assert.equal(JSON.parse((await guest.get('/api/status')).text).invite_left, 1);
  assert.equal((await guest.post('/api/jobs', offer('SRE B'))).status, 202);
  const refused = await guest.post('/api/jobs', offer('SRE C'));
  assert.equal(refused.status, 429);
  assert.match(JSON.parse(refused.text).error, /2 CV offerts sont utilisés.*LinkedIn/);
  assert.equal(JSON.parse((await guest.get('/api/status')).text).invite_left, 0);
  const passer = JSON.parse((await (await app.visit('203.0.113.43')).get('/api/status')).text);
  assert.equal(passer.invite_left, null, 'no invitation, no count');
});

test('the first opening of an invitation is kept once its page runs, never at the link alone (a preview robot), and a locked file loses nothing', async (t) => {
  const { code, invites } = await invitation();
  const marks = [];
  let busy = true;
  const opened = (which) => {
    marks.push(which);
    if (busy) throw new Error('invites.json is busy');
  };
  const app = await startPublic(t, { ...roomy, invites, opened });
  const guest = await app.visit('203.0.113.50', `/?i=${code}`);
  assert.deepEqual(marks, [], 'the link fetched is not the page opened');
  await (await app.visit('203.0.113.51')).get('/api/status');
  assert.deepEqual(marks, [], 'a passer-by opens no invitation');
  assert.equal((await guest.get('/api/status')).status, 200, 'the visitor never sees that the file was busy');
  busy = false;
  await guest.get('/api/status');
  await guest.get('/api/status');
  assert.deepEqual(marks, [code, code], 'tried again after a busy file, then never again');
});

test('a revoked or mistyped invitation link is flagged at once, and the refusal names the contact', async (t) => {
  const { code, invites, revoke } = await invitation();
  const app = await startPublic(t, { ...roomy, serviceInviteOnly: true, invites });
  const typo = await app.visit('203.0.113.44', '/?i=nope');
  const flagged = JSON.parse((await typo.get('/api/status')).text);
  assert.equal(flagged.invited, false);
  assert.equal(flagged.invite, 'invalid');
  const refused = await typo.post('/api/jobs', offer('SRE'));
  assert.equal(refused.status, 403);
  assert.match(JSON.parse(refused.text).error, /LinkedIn/);
  assert.equal(JSON.parse((await (await app.visit('203.0.113.45')).get('/api/status')).text).invite, 'none');
  const guest = await app.visit('203.0.113.46', `/?i=${code}`);
  assert.equal(JSON.parse((await guest.get('/api/status')).text).invite, 'valid');
  revoke();
  assert.equal(JSON.parse((await guest.get('/api/status')).text).invite, 'invalid', 'a revoked link says so too');
});

test('an own-profile run makes a CV whatever the fit unless the visitor sets a threshold; a run with no CV gives its credit back', async (t) => {
  const { code, invites } = await invitation();
  const given = [];
  const tailor = async ({ offer: text, threshold }) => {
    given.push(threshold);
    const result = ownRun(text);
    if (threshold > 72) {
      result.skipped = { reason: `no CV: the score 72 is below the threshold of ${threshold}`, failed: false };
      result.view = { ...result.view, files: ['report.md'] };
    }
    return result;
  };
  const app = await startPublic(t, { ...roomy, perInvite: 1, invites, tailor });
  const guest = await app.visit('203.0.113.47', `/?i=${code}`);
  const [far] = JSON.parse((await guest.post('/api/jobs', { ...offer('SRE A'), threshold: 75 })).text);
  await finished(guest, far.id, 'done');
  assert.equal(JSON.parse((await guest.get('/api/status')).text).invite_left, 1, 'no CV made, no credit spent');
  const [plain] = JSON.parse((await guest.post('/api/jobs', offer('SRE B'))).text);
  await finished(guest, plain.id, 'done');
  assert.deepEqual(given, [75, 0], 'no threshold given: a CV whatever the fit');
});

test('a service CV says when it is deleted; once deleted a download says why (410), and the same offer runs again for free', async (t) => {
  const { code, invites } = await invitation();
  const app = await startPublic(t, { ...roomy, perInvite: 1, invites, serviceTtlMs: 150 });
  const guest = await app.visit('203.0.113.48', `/?i=${code}`);
  const [job] = JSON.parse((await guest.post('/api/jobs', offer('SRE A'))).text);
  const done = await finished(guest, job.id, 'done');
  const deadline = Date.parse(done.expires_at);
  assert.ok(deadline > Date.now() - 1000 && deadline < Date.now() + 1000, `expires_at is the end plus the time to live (${done.expires_at})`);
  await finished(guest, job.id, 'expired');
  const gone = await guest.follow(`/api/jobs/${job.id}/files/cv.pdf`);
  assert.equal(gone.status, 410);
  assert.match(JSON.parse(gone.text).error, /supprimé.*confidentialité/);
  assert.equal((await guest.get(`/api/jobs/${job.id}/page`)).status, 410);
  assert.equal((await guest.post('/api/jobs', offer('SRE A'))).status, 202, 'the same offer again: no credit spent');
  assert.equal((await guest.post('/api/jobs', offer('SRE B'))).status, 429, 'another offer: the credit was spent');
});

test('the refusals a public visitor can trigger are written in French', async (t) => {
  const { code, invites } = await invitation();
  const app = await startPublic(t, { ...roomy, invites });
  const guest = await app.visit('203.0.113.49', `/?i=${code}`);
  const error = async (response) => JSON.parse(response.text).error;
  const stale = await call(app.port, { method: 'POST', path: '/api/jobs', headers: { ...app.host, Origin: 'https://cv.example.org', 'X-CSRF-Token': 'f'.repeat(48), 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(stale.status, 403);
  assert.equal(await error(stale), 'Session expirée : recharge la page.');
  const many = await guest.post('/api/jobs', { ...offer('SRE'), sources: Array.from({ length: 11 }, () => SOURCES[0]) });
  assert.match(await error(many), /^10 fichiers au plus, 3 Mo chacun/);
  assert.match(await error(await guest.post('/api/jobs', { ...offer('SRE'), threshold: 101 })), /^Le score minimal est un nombre entier de 0 à 100/);
  assert.match(await error(await guest.post('/api/jobs', { offers: [{ text: '' }] })), /^Colle le texte de l’offre/);
});

test('the public status estimates the wait from the last service runs', async (t) => {
  const { code, invites } = await invitation();
  const app = await startPublic(t, { ...roomy, invites });
  const guest = await app.visit('203.0.113.50', `/?i=${code}`);
  assert.equal(JSON.parse((await guest.get('/api/status')).text).eta_s, null, 'no run yet, no promise');
  const [job] = JSON.parse((await guest.post('/api/jobs', offer('SRE A'))).text);
  await finished(guest, job.id, 'done');
  const { eta_s: eta } = JSON.parse((await guest.get('/api/status')).text);
  assert.ok(Number.isInteger(eta) && eta >= 1, `seconds, from the runs measured (${eta})`);
});

// 2026-11-30, review of the notice: what it promises, the code does.
test('a run keeps none of the visitor’s files once over, and after expiry the offer only as a fingerprint that still finds the free rerun', async (t) => {
  const { code, invites } = await invitation();
  const tailor = async ({ offer: text }) => {
    if (text.includes('SRE KO')) throw new Error('the sources do not make a usable profile');
    return ownRun(text);
  };
  const app = await startPublic(t, { ...roomy, perInvite: 2, invites, serviceTtlMs: 150, tailor });
  const guest = await app.visit('203.0.113.51', `/?i=${code}`);
  const [job] = JSON.parse((await guest.post('/api/jobs', offer('SRE A'))).text);
  await finished(guest, job.id, 'done');
  assert.equal(app.jobs.get(job.id).sources, undefined, 'the files (base64) go when the run ends');
  const [bad] = JSON.parse((await guest.post('/api/jobs', offer('SRE KO'))).text);
  await finished(guest, bad.id, 'failed');
  assert.equal(app.jobs.get(bad.id).sources, undefined, 'a failed run keeps no file either');
  await finished(guest, job.id, 'expired');
  // The failed run ended after the first: its time to live runs a little later.
  for (let i = 0; i < 200 && app.jobs.get(bad.id).text !== undefined; i += 1) await new Promise((resolve) => setTimeout(resolve, 10));
  for (const id of [job.id, bad.id]) {
    const kept = app.jobs.get(id);
    assert.equal(kept.text, undefined, 'the offer goes with the CV');
    assert.ok(!JSON.stringify(kept).includes('Missions'), 'nothing of the offer’s text is left');
    assert.match(kept.textHash, /^[0-9a-f]{64}$/, 'a sha256 of the offer, for the free rerun');
  }
  assert.equal((await guest.post('/api/jobs', offer('SRE A'))).status, 202, 'the same offer again, matched on its fingerprint: no credit spent');
  assert.equal(JSON.parse((await guest.get('/api/status')).text).invite_left, 1, 'the rerun was free');
});

test('the notice names the controller and the contact the owner set, and the durations and AI providers the server really uses', async (t) => {
  const plain = await startPublic(t, { service: true });
  const page = (await call(plain.port, { path: '/privacy.html', headers: plain.host })).text;
  assert.ok(page.includes('l’éditeur de ce site'), 'no controller given: the site’s publisher, generically');
  assert.ok(!/__[A-Z_]+__/.test(page), 'no placeholder left');
  for (const said of ['OpenAI', 'Anthropic', 'Google', 'Groq', 'selon la disponibilité', 'purgé']) assert.ok(page.includes(said), `the notice says ${said}`);
  const set = await startPublic(t, { service: true, serviceTtlMs: 45 * 60_000, banHours: 12, controller: 'Jo <Doe> & Cie', contact: "écrire à x $' y $& z" });
  const own = (await call(set.port, { path: '/privacy.html', headers: set.host })).text;
  assert.ok(own.includes('Jo &lt;Doe&gt; &amp; Cie'), 'the controller, escaped');
  assert.ok(own.includes('écrire à x $&#39; y $&amp; z'), 'the contact as written, escaped: $ is no replacement pattern');
  assert.equal(own.split('</html>').length, 2, 'the page is not copied into itself');
  assert.ok(own.includes('45 min') && !own.includes('30 min'), 'the time to live the server uses');
  assert.ok(own.includes('12 h') && !own.includes('24 h de plus'), 'the ban the server uses');
  assert.match(readFileSync(new URL('../web/style.css', import.meta.url), 'utf8'), /main\.legal \{[^}]*max-width/, 'the notice’s class is styled');
});

test('the QA log and the opinions lose their lines older than 12 months, at start and every day', async () => {
  const { purgeLogs, everyDay, RETENTION_MS, DAY_MS } = await import('../src/retention.js');
  const out = mkdtempSync(join(tmpdir(), 'itsacv-purge-'));
  const now = Date.parse('2027-12-01T00:00:00Z');
  const old = new Date(now - RETENTION_MS - DAY_MS).toISOString();
  const recent = new Date(now - DAY_MS).toISOString();
  const lines = (file) => readFileSync(join(out, file), 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));
  writeFileSync(join(out, 'qa-log.jsonl'), `${JSON.stringify({ at: old, id: 'old' })}\n${JSON.stringify({ at: recent, id: 'new' })}\n`);
  writeFileSync(join(out, 'feedback.jsonl'), `${JSON.stringify({ at: old, job: 'old' })}\n${JSON.stringify({ at: recent, job: 'new' })}\n`);
  assert.equal(purgeLogs(out, now), 2);
  assert.deepEqual(lines('qa-log.jsonl').map((entry) => entry.id), ['new']);
  assert.deepEqual(lines('feedback.jsonl').map((entry) => entry.job), ['new']);
  const { createInvite, markOpened, loadInvites } = await import('../src/invites.js');
  const [past, fresh] = ['Old', 'New'].map((label) => createInvite(out, label));
  markOpened(out, past, new Date(now - RETENTION_MS - DAY_MS).toISOString());
  markOpened(out, fresh, new Date(now - DAY_MS).toISOString());
  assert.equal(purgeLogs(out, now), 1, 'an opening past 12 months goes too');
  assert.deepEqual(Object.values(loadInvites(out)), [{ label: 'Old' }, { label: 'New', opened: new Date(now - DAY_MS).toISOString() }], 'the invitation itself stays');
  assert.equal(purgeLogs(mkdtempSync(join(tmpdir(), 'itsacv-purge-')), now), 0, 'no log yet: nothing to do, no error');
  const runs = [];
  const timers = [];
  everyDay(() => runs.push('run'), { setInterval: (fn, ms) => { timers.push(ms); return { unref() {} }; } });
  assert.deepEqual(runs, ['run'], 'once at start');
  assert.deepEqual(timers, [DAY_MS], 'then every day');
});

test('a failed service run removes its temporary output folder; a finished one keeps it for its download', async () => {
  const { removedOnFailure } = await import('../src/retention.js');
  const failing = mkdtempSync(join(tmpdir(), 'itsacv-service-'));
  writeFileSync(join(failing, 'analysis.json'), '{}');
  await assert.rejects(removedOnFailure(failing, async () => { throw new Error('the model failed'); }), /the model failed/);
  assert.equal(existsSync(failing), false);
  const done = mkdtempSync(join(tmpdir(), 'itsacv-service-'));
  assert.equal(await removedOnFailure(done, async (dir) => dir), done);
  assert.equal(existsSync(done), true);
});

test('itsacv serve --controller goes with --public-host, on one line', () => {
  const run = (args) => spawnSync(process.execPath, [CLI, 'serve', ...args], { encoding: 'utf8', timeout: 60_000 });
  const alone = run(['--controller', 'Jo Doe']);
  assert.equal(alone.status, 2);
  assert.match(alone.stderr, /--controller: one line/, 'a known flag, refused for its use');
  const broken = run(['--public-host', 'cv.example.org', '--controller', 'Jo\nDoe']);
  assert.equal(broken.status, 2);
  assert.match(broken.stderr, /--controller: one line/);
});
