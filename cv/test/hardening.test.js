// 2026-12-22, a red team of the whole code: one request, one file or one full
// disk must not take a server down, lose a credit or keep a visitor's data.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import PizZip from 'pizzip';
import { createStore } from '../premium/accounts.js';
import { createPremiumApp, everyHour } from '../premium/server.js';
import { fromJsonResume } from '../src/import.js';
import { offerApart, readApart } from '../src/reader.js';
import { sweepServiceFolders } from '../src/retention.js';
import { ensureLocalFor } from '../src/wake.js';
import { fakeResult, finished, INVITES, MENU, PUBLIC_OFFER, startPublic, statusWith } from './server-harness.js';

const [CODE] = Object.keys(INVITES);
const SOURCES = [{ name: 'cv.txt', data: Buffer.from('Camille Durand, PostgreSQL').toString('base64') }];
const temporary = (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'itsacv-hard-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
};

/** One request exactly as written, which no HTTP client would send. */
const raw = (port, target) => new Promise((resolve, reject) => {
  let said = '';
  const socket = connect(port, '127.0.0.1', () => socket.write(`GET ${target} HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n`));
  socket.on('data', (chunk) => { said += chunk; });
  socket.on('close', () => resolve(said));
  socket.on('error', reject);
});

async function premium(t, extra = {}) {
  const store = extra.store ?? createStore(null);
  const app = createPremiumApp({ store, analyse: async () => ({}), pageOf: () => ({}), profileOf: () => ({}), mailer: { send: async () => {} }, ...extra });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  return { store, port: server.address().port };
}

test('premium: an address no URL can be made of is a 400, and the server goes on', async (t) => {
  const { port } = await premium(t);
  for (const target of ['//x:99999/', '//[/', '/%']) assert.match(await raw(port, target), /^HTTP\/1\.1 4\d\d /, target);
  assert.match(await raw(port, '/api/pricing'), /^HTTP\/1\.1 (200|404) /, 'still answering');
});

test('premium: a generation cut by a restart fails and gives its credit back, once', (t) => {
  const file = join(temporary(t), 'premium.db');
  const first = createStore(file);
  first.register('a@example.org', 'long enough');
  const { token } = first.login('a@example.org', 'long enough');
  const user = first.user(token);
  first.refund(user);
  const before = user.credits;
  first.debit(user);
  first.addJob(user, { id: 'aaaaaaaaaaaaaaaa', status: 'running', title: 'SRE', created: new Date().toISOString() });
  first.close();
  const second = createStore(file);
  assert.equal(second.recover(), 1);
  assert.equal(second.recover(), 0, 'once');
  const back = second.user(token);
  assert.equal(back.credits, before);
  assert.equal(back.jobs[0].status, 'failed');
  second.close();
});

test('premium: the status says how many generations run, so that no deploy cuts one', async (t) => {
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  const store = createStore(null);
  store.register('a@example.org', 'long enough');
  const owner = store.user(store.login('a@example.org', 'long enough').token);
  store.refund(owner);
  store.setProfile(owner, { name: 'A' });
  const { port } = await premium(t, { store, analyse: () => held });
  const base = `http://127.0.0.1:${port}`;
  const login = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'a@example.org', password: 'long enough' }) });
  const cookie = login.headers.get('set-cookie')?.split(';')[0];
  const busy = async () => (await (await fetch(`${base}/api/busy`)).json()).busy;
  assert.equal(await busy(), 0);
  const made = await fetch(`${base}/api/generate`, { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ offer: PUBLIC_OFFER('SRE') }) });
  assert.equal(made.status, 202, await made.text());
  assert.equal(await busy(), 1);
  release({});
  for (let i = 0; i < 100 && (await busy()); i += 1) await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(await busy(), 0);
});

test('premium: a job of the hour that throws is said and never stops the server', () => {
  const said = [];
  const timers = [];
  everyHour('snapshot', () => { throw new Error('disk full'); }, { log: (line) => said.push(line), every: (fn) => timers.push(fn) });
  assert.match(said[0], /snapshot failed: disk full/);
  timers[0]();
  assert.equal(said.length, 2);
});

test('premium: a preview by an account not confirmed reads no profile', async (t) => {
  let read = 0;
  const store = createStore(null);
  store.register('a@example.org', 'long enough');
  const { port } = await premium(t, { store, requireVerified: true, profileOf: () => { read += 1; return {}; } });
  const base = `http://127.0.0.1:${port}`;
  const login = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'a@example.org', password: 'long enough' }) });
  const answer = await fetch(`${base}/api/preview`, { method: 'POST', headers: { 'content-type': 'application/json', cookie: login.headers.get('set-cookie')?.split(';')[0] }, body: JSON.stringify({ offer: PUBLIC_OFFER('SRE'), resume: { work: [] } }) });
  assert.equal(answer.status, 403);
  assert.equal(read, 0);
});

/** A docx whose document is `xml`. */
function docx(xml) {
  const zip = new PizZip();
  zip.file('word/document.xml', xml);
  return zip.generate({ type: 'nodebuffer', compression: 'DEFLATE' });
}

test('a document made to be slow is read apart and given up on: the server never waits for it', async () => {
  // Its own limit (15 s) refuses a parser that would take minutes: no clock here.
  const text = await offerApart('offre.docx', docx(`<w:p>${'<w:t '.repeat(100_000)}</w:p><w:p><w:t>Ingénieur SRE</w:t></w:p>`));
  assert.match(text, /Ingénieur SRE/, 'linear now: read, not refused');
  let beats = 0;
  const clock = setInterval(() => { beats += 1; }, 20).unref();
  await assert.rejects(offerApart('offre.txt', Buffer.from('x'), { limitMs: 1500, stall: true }), /too long to read/);
  clearInterval(clock);
  // Killed, not asked to stop: nothing of it is left running.
  assert.equal(await offerApart('offre.txt', Buffer.from('Offre')), 'Offre', 'the next document is read');
  assert.ok(beats > 5, `the event loop went on meanwhile (${beats} beats)`);
});

test('documents are read one at a time, and a crowd is turned away', async () => {
  const waiting = Array.from({ length: 12 }, () => offerApart('offre.txt', Buffer.from('Offre')));
  const ends = await Promise.allSettled(waiting);
  assert.ok(ends.some(({ status }) => status === 'fulfilled'));
  assert.ok(ends.some(({ status, reason }) => status === 'rejected' && /too many/.test(reason.message)));
  assert.equal(await offerApart('offre.txt', Buffer.from('Offre')), 'Offre', 'free again');
});

test('a source is read apart as in the process: text, JSON, and a clear refusal', async (t) => {
  const dir = temporary(t);
  writeFileSync(join(dir, 'cv.txt'), 'Camille\r\nDurand');
  writeFileSync(join(dir, 'cv.json'), '{"basics":{"name":"Camille"}}');
  writeFileSync(join(dir, 'cv.docx'), 'not a zip');
  assert.equal((await readApart(join(dir, 'cv.txt'))).text, 'Camille\nDurand');
  assert.deepEqual((await readApart(join(dir, 'cv.json'))).resume, { basics: { name: 'Camille' } });
  await assert.rejects(readApart(join(dir, 'cv.docx')), /zip|central directory/i);
});

test('a resume of thousands of like lines is imported at once, cut to what a CV can hold', () => {
  const started = Date.now();
  const profile = fromJsonResume({ basics: { name: 'A' }, work: [{ name: 'Acme', position: 'SRE', startDate: '2020', highlights: Array.from({ length: 20_000 }, () => 'x') }], skills: [{ name: 'Tools', keywords: Array.from({ length: 5000 }, (_, n) => `tool ${n}`) }] });
  assert.ok(Date.now() - started < 60_000, `${Date.now() - started} ms (it took minutes)`);
  assert.ok(profile.experiences[0].bullets.length <= 60 && profile.skills.length <= 400);
  assert.ok(profile.to_confirm.some((line) => /left out/.test(line)), 'and says so');
  assert.equal(new Set(profile.experiences[0].bullets.map(({ id }) => id)).size, profile.experiences[0].bullets.length);
});

test('reading an offer’s file has an hourly limit of its own for a visitor', async (t) => {
  const app = await startPublic(t, { offerText: async () => 'Offre' });
  const visitor = await app.visit();
  const send = () => visitor.post('/api/offer-text', { name: 'offre.docx', data: 'eA==' });
  const statuses = [];
  for (let i = 0; i < 25; i += 1) statuses.push((await send()).status);
  assert.deepEqual([statuses[0], statuses.at(-1)], [200, 429]);
  app.clock.now += 3600_000 + 1;
  assert.equal((await send()).status, 200);
});

test('a run that made no CV leaves nothing printable', async (t) => {
  const page = { name: 'Camille' };
  const app = await startPublic(t, {
    service: true, perInvite: 1, invites: INVITES, perVisitorPerHour: 9,
    tailor: async ({ threshold }) => { const result = fakeResult('x'); return { ...result, page, ...(threshold > 72 ? { view: { ...result.view, files: ['report.md'] } } : {}) }; },
  });
  const visitor = await app.visit('203.0.113.7', `/?i=${CODE}`);
  const [{ id }] = JSON.parse((await visitor.post('/api/jobs', { offers: [{ text: PUBLIC_OFFER('SRE') }], sources: SOURCES, threshold: 100 })).text);
  await finished(visitor, id, 'done');
  assert.equal((await visitor.get(`/api/jobs/${id}/page`)).status, 404);
});

test('an expired CV is made again for free once, not for ever; a free one that fails stays due', async (t) => {
  let fail = false;
  const app = await startPublic(t, { service: true, perInvite: 1, invites: INVITES, perVisitorPerHour: 20, serviceTtlMs: 5, tailor: async () => { if (fail) throw new Error('the analysis is still invalid'); return fakeResult('x'); } });
  const visitor = await app.visit('203.0.113.7', `/?i=${CODE}`);
  const ask = () => visitor.post('/api/jobs', { offers: [{ text: PUBLIC_OFFER('SRE') }], sources: SOURCES });
  const run = async (want) => {
    const answer = await ask();
    assert.equal(answer.status, 202, answer.text);
    const [{ id }] = JSON.parse(answer.text);
    await finished(visitor, id, want);
    await new Promise((resolve) => setTimeout(resolve, 30));
  };
  await run('expired');
  fail = true;
  await run('failed');
  fail = false;
  await run('expired');
  assert.equal((await ask()).status, 429, 'the free one is spent');
});

test('nothing of a visitor’s run outlives its CV, even after a crash', async (t) => {
  const parent = mkdtempSync(join(tmpdir(), 'itsacv-service-'));
  const dir = join(parent, '20261222-sre');
  mkdirSync(join(parent, '.listings'));
  writeFileSync(join(parent, '.listings', 'x.json'), '{}');
  mkdirSync(dir);
  writeFileSync(join(dir, 'cv.pdf'), '%PDF');
  const app = await startPublic(t, { service: true, serviceTtlMs: 5, invites: INVITES, tailor: async () => ({ ...fakeResult('x'), dir, folder: parent }) });
  const visitor = await app.visit('203.0.113.7', `/?i=${CODE}`);
  const [{ id }] = JSON.parse((await visitor.post('/api/jobs', { offers: [{ text: PUBLIC_OFFER('SRE') }], sources: SOURCES })).text);
  await finished(visitor, id, 'expired');
  assert.equal(existsSync(parent), false, 'its folder whole, the listing too');
  const root = temporary(t);
  for (const name of ['itsacv-service-old', 'itsacv-sources-old', 'other']) mkdirSync(join(root, name));
  assert.equal(sweepServiceFolders(root), 2);
  assert.deepEqual(readdirSync(root), ['other']);
});

test('a few opinions per CV at most; a run of page loads writes the state once', async (t) => {
  let saves = 0;
  const kept = [];
  const app = await startPublic(t, { state: { load: () => null, save: () => { saves += 1; } }, feedback: (entry) => kept.push(entry) });
  const visitor = await app.visit();
  const [{ id }] = JSON.parse((await visitor.post('/api/jobs', { offers: [{ text: PUBLIC_OFFER('SRE') }] })).text);
  await finished(visitor, id, 'done');
  const answers = [];
  for (let n = 0; n < 9; n += 1) answers.push((await visitor.post(`/api/jobs/${id}/feedback`, { rating: 5 })).status);
  assert.deepEqual([answers[0], answers.at(-1), kept.length], [200, 409, 5]);
  await new Promise((resolve) => setTimeout(resolve, 60));
  const before = saves;
  const started = Date.now();
  for (let i = 0; i < 40; i += 1) await app.visit(`203.0.113.${i}`);
  await new Promise((resolve) => setTimeout(resolve, 300));
  // One write per 200 ms: a busy machine takes longer, never one write per load.
  const most = Math.min(20, 3 + Math.floor((Date.now() - started) / 200));
  assert.ok(saves - before <= most, `${saves - before} writes for 40 page loads, ${most} at most`);
});

test('a visitor’s own run never wakes the laptop, whatever model it names', async () => {
  const woken = [];
  const ensure = async () => woken.push('woken');
  await ensureLocalFor({ model: 'local', visitorsOwn: true }, ensure);
  assert.deepEqual(woken, []);
  await ensureLocalFor({ model: 'local', visitorsOwn: false }, ensure);
  await ensureLocalFor({ model: 'haiku', visitorsOwn: false }, ensure);
  assert.deepEqual(woken, ['woken']);
});

test('the front lets through the files the page promises, and only where they go', async () => {
  const { MAX_IMAGE_BODY } = await import('../src/server.js');
  const caddy = readFileSync(new URL('../deploy/vm/Caddyfile', import.meta.url), 'utf8');
  const bytes = (text) => Number(/(\d+)/.exec(text)[1]) * (/MB/.test(text) ? 1e6 : 1e3);
  const limits = [...caddy.matchAll(/request_body\s*(@\w+)?\s*\{\s*max_size (\S+)/g)].map(([, matcher, size]) => ({ matcher, bytes: bytes(size) }));
  const uploads = limits.find(({ matcher }) => matcher === '@uploads');
  assert.ok(uploads.bytes >= MAX_IMAGE_BODY, `${uploads.bytes} under the server's ${MAX_IMAGE_BODY}`);
  assert.match(caddy, /@uploads\s*\{[^}]*path \/api\/jobs \/api\/offer-text/);
  assert.ok(limits.some(({ matcher, bytes: size }) => matcher === '@others' && size <= 400_000), 'everything else stays small');
  assert.equal(statusWith(MENU).length, 0);
});
