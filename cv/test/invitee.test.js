// The invitee's experience on the public host (service mode): a stranger
// invited from LinkedIn brings their own profile. What the owner keeps of
// it, what the visitor is told (credits left, a dead link, the wait, why a
// run failed, when the CV goes), and in which language.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fakeResult, call, PUBLIC_OFFER, startPublic, finished, logged, MENU, statusWith } from './server-harness.js';
import { modelMenu } from '../src/models.js';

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
