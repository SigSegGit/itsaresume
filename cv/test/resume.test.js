// 6.20 (2026-12-22): the runs that failed on the VM did so nearly all on a
// limit or an outage of the models, not on the CV. When the limit says when it
// lifts, and that is soon, the job waits for it and runs again by itself.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resumeAt } from '../src/models.js';
import { finished, MENU, PUBLIC_OFFER, startPublic, statusWith } from './server-harness.js';
import { loadPage } from './fixtures/page.js';

const NOW = Date.parse('2026-12-22T18:00:00Z');
const LIMIT = (resets) => `itsaresume answered 503: every backend failed with a quota or an outage (claude: claude error (HTTP 429): You've hit your session limit · resets ${resets} (UTC); gemini: gemini: empty response)`;
const HOUR = 3600_000;

test('a limit that lifts within the wait gives the time to run again, a minute after; anything else none', () => {
  assert.equal(resumeAt(LIMIT('6:20pm'), NOW, HOUR), NOW + 21 * 60_000);
  assert.equal(resumeAt(LIMIT('7:40pm'), NOW, HOUR), null, 'too far for this wait');
  assert.equal(resumeAt(LIMIT('7:40pm'), NOW, 6 * HOUR), NOW + 101 * 60_000);
  assert.equal(resumeAt(LIMIT('Dec 24, 3pm'), NOW, 6 * HOUR), null, 'a weekly limit');
  assert.equal(resumeAt('every backend failed (claude: resets 7pm (UTC); other: resets 6:30pm (UTC))', NOW, 6 * HOUR), NOW + 31 * 60_000, 'the first to lift');
  for (const other of ['itsaresume answered 502: other: LM Studio HTTP 400', 'the analysis is still invalid; the offer says: resets 6:20pm (UTC)', '']) {
    assert.equal(resumeAt(other, NOW, 6 * HOUR), null, `${other}: not a limit`);
  }
});

/** A public server whose first run hits a limit lifting `minutes` later, by its own clock; its timers fire when told. */
async function limited(t, minutes, { times = 1, ...options } = {}) {
  let runs = 0;
  const timers = [];
  const seen = [];
  const at = new Date(Date.now() + minutes * 60_000);
  const resets = `${at.getUTCHours() % 12 || 12}:${String(at.getUTCMinutes()).padStart(2, '0')}${at.getUTCHours() < 12 ? 'am' : 'pm'}`;
  const app = await startPublic(t, {
    service: true, status: statusWith(MENU), later: (fn, ms) => timers.push({ fn, ms }), ...options,
    tailor: async ({ sources, onStep }) => {
      runs += 1;
      seen.push(sources?.length ?? 0);
      onStep('listing');
      if (runs <= times) throw new Error(LIMIT(resets));
      return (await import('./server-harness.js')).fakeResult('x');
    },
  });
  return { app, timers, runs: () => runs, seen };
}
const SOURCES = [{ name: 'cv.txt', data: Buffer.from('Camille Durand, PostgreSQL').toString('base64') }];

test('a visitor’s run that hits a limit about to lift waits with its files, runs again and is done', async (t) => {
  const { app, timers, runs, seen } = await limited(t, 10);
  const visitor = await app.visit();
  const [{ id }] = JSON.parse((await visitor.post('/api/jobs', { offers: [{ text: PUBLIC_OFFER('SRE') }], sources: SOURCES })).text);
  const waiting = await finished(visitor, id, 'queued').then(async () => {
    for (let i = 0; i < 100 && !timers.length; i += 1) await new Promise((resolve) => setTimeout(resolve, 10));
    return JSON.parse((await visitor.get(`/api/jobs/${id}`)).text);
  });
  assert.equal(waiting.status, 'queued');
  assert.ok(waiting.starts_in_ms > 8 * 60_000 && waiting.starts_in_ms <= 12 * 60_000, String(waiting.starts_in_ms));
  assert.equal(waiting.waits_limit, true);
  assert.equal(waiting.error, null, 'nothing failed');
  assert.deepEqual(waiting.steps, [], 'it starts over');
  assert.equal(JSON.parse((await visitor.get('/api/status')).text).busy, 1, 'no deploy restarts the server under it');
  const other = JSON.parse((await visitor.post('/api/jobs', { offers: [{ text: PUBLIC_OFFER('DBA') }] })).text);
  await finished(visitor, other[0].id, 'done');
  assert.equal(timers.filter(({ ms }) => ms > 60_000 && ms < 12 * 60_000).length, 1);
  timers.find(({ ms }) => ms > 60_000 && ms < 12 * 60_000).fn();
  await finished(visitor, id, 'done');
  assert.equal(runs(), 3);
  assert.deepEqual(seen, [1, 0, 1], 'its files were kept for the second run');
});

test('a limit too far away, or hit again and again, fails and gives the credit back', async (t) => {
  const far = await limited(t, 200);
  const one = await far.app.visit();
  const [{ id }] = JSON.parse((await one.post('/api/jobs', { offers: [{ text: PUBLIC_OFFER('SRE') }], sources: SOURCES })).text);
  const failed = await finished(one, id, 'failed');
  assert.equal(failed.failure.kind, 'limit');
  assert.ok(failed.failure.retry_at, 'the visitor is told when');

  const again = await limited(t, 10, { times: 9 });
  const two = await again.app.visit();
  const [job] = JSON.parse((await two.post('/api/jobs', { offers: [{ text: PUBLIC_OFFER('SRE') }], sources: SOURCES })).text);
  for (let turn = 0; turn < 2; turn += 1) {
    for (let i = 0; i < 100 && !again.timers.some(({ ms }) => ms < 12 * 60_000); i += 1) await new Promise((resolve) => setTimeout(resolve, 10));
    const at = again.timers.findIndex(({ ms }) => ms < 12 * 60_000);
    again.timers.splice(at, 1)[0].fn();
  }
  await finished(two, job.id, 'failed');
  assert.equal(again.runs(), 3, 'twice more at most');
});

test('the page says the limit is waited for, and until when; a far one, when to come back', async () => {
  const pageOf = async (job) => {
    const page = loadPage(async (path) => (path === '/api/status' ? { body: { profile: { name: 'A' }, router: { up: true }, layout: {}, public: true, service: true, invited: true, invite: 'valid', can_generate: true } } : path === '/api/jobs' ? { body: [job] } : { status: 404, body: {} }));
    await page.settle();
    const text = page.$('jobs').textContent;
    page.close();
    return text;
  };
  const waiting = await pageOf({ id: 'j', title: 'SRE', status: 'queued', steps: [], service: true, eta_ms: 30_000, starts_in_ms: 10 * 60_000, waits_limit: true });
  assert.match(waiting, /limite d’usage de l’IA est atteinte.*reprend d’elle-même dans 10 min environ/s);
  const far = await pageOf({ id: 'j', title: 'SRE', status: 'failed', steps: [], service: true, error: 'échec', failure: { kind: 'limit', refunded: true, retry_at: '2026-12-22T21:41:00.000Z' } });
  assert.match(far, /limite d’usage de l’IA est atteinte.*Réessaie à partir de \d\d:\d\d/s);
});
