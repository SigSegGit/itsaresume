// 6.17 (the owner, 2026-12-17): 15 s is accepted, if the person sees how far
// the generation is and how long it takes with the model they chose.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createEstimates, TYPICAL_MS } from '../src/eta.js';
import { call, start, TOKEN } from './server-harness.js';
import { loadPage } from './fixtures/page.js';

const DAY = 24 * 3600_000;
const NOW = Date.parse('2026-12-17T12:00:00Z');
const run = (model, seconds, extra = {}) => ({ at: new Date(NOW - DAY).toISOString(), model, status: 'done', reused: false, elapsed_ms: seconds * 1000, ...extra });

test('a model’s time is the median of its last five runs, its typical time before any', () => {
  const none = createEstimates([], NOW);
  assert.equal(none.of('haiku'), TYPICAL_MS.haiku);
  assert.equal(none.of('unheard-of'), null, 'no figure is made up');
  const seen = createEstimates([run('haiku', 200), run('haiku', 20), run('haiku', 22), run('haiku', 300), run('haiku', 24), run('haiku', 26), run('local', 500)], NOW);
  assert.equal(seen.of('haiku'), 24_000, 'the oldest of six is forgotten, an outlier does not weigh');
  assert.equal(seen.of('local'), 500_000, 'each model has its own');
  seen.add('haiku', 10_000);
  seen.add('haiku', 10_000);
  seen.add('haiku', 10_000);
  assert.equal(seen.of('haiku'), 10_000, 'it follows the runs');
});

test('a failed, reused, old or unreadable run says nothing of the time', () => {
  const seen = createEstimates([run('haiku', 1, { status: 'failed' }), run('haiku', 1, { reused: true }), run('haiku', 900, { at: new Date(NOW - 40 * DAY).toISOString() }), run('haiku', 1, { elapsed_ms: null }), null], NOW);
  assert.equal(seen.of('haiku'), TYPICAL_MS.haiku);
});

test('"auto" is estimated as the model it would use', () => {
  const seen = createEstimates([run('haiku', 21)], NOW);
  assert.equal(seen.of('auto', 'haiku'), 21_000);
  assert.equal(seen.of('auto', 'auto'), TYPICAL_MS.claude, 'the router decides: Claude first');
});

const headers = { 'X-CSRF-Token': TOKEN, 'Content-Type': 'application/json' };
const get = async (port, path) => JSON.parse((await call(port, { path, headers })).text);

test('the server gives each job its model’s time, and the menu each model’s', async (t) => {
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  const models = { default: 'haiku', options: { auto: { available: true, note: '' }, haiku: { available: true, note: '' }, local: { available: true, note: '', wait_s: 120 }, compare: { available: true, note: '' } } };
  const app = await start({
    recentRuns: () => [run('haiku', 18, { at: new Date().toISOString() }), run('local', 400, { at: new Date().toISOString() })],
    status: async () => ({ profile: { name: 'Alex' }, router: { up: true }, layout: {}, models }),
    tailor: async ({ onStep }) => { onStep('listing'); await held; throw new Error('over'); },
  });
  t.after(() => { release(); app.server.close(); });
  const { typical_ms: typical } = await get(app.port, '/api/status');
  assert.equal(typical.haiku, 18_000);
  assert.equal(typical.auto, 18_000);
  assert.equal(typical.local, 520_000, 'a model to load first says so in its time');
  assert.equal('compare' in typical, false);
  const body = JSON.stringify({ offers: [{ text: 'Senior SRE, PostgreSQL required, production on call, Terraform, Linux. '.repeat(5) }, { text: 'DBA Oracle, production, astreintes, scripting Python, sauvegardes. '.repeat(5) }], model: 'haiku' });
  const posted = await call(app.port, { method: 'POST', path: '/api/jobs', headers: { ...headers, Origin: app.origin }, body });
  assert.equal(posted.status, 202, posted.text);
  const jobs = await get(app.port, '/api/jobs');
  const [running, queued] = ['running', 'queued'].map((status) => jobs.find((job) => job.status === status));
  assert.equal(running.eta_ms, 18_000);
  assert.equal(running.starts_in_ms, undefined);
  assert.equal(queued.eta_ms, 18_000);
  assert.ok(queued.starts_in_ms > 15_000 && queued.starts_in_ms <= 18_000, `waits for the running one: ${queued.starts_in_ms}`);
});

/* ---------- The page ---------- */

const STATUS = { profile: { name: 'Alex', skills: 7 }, router: { up: true }, layout: {}, typical_ms: { haiku: 18_000, local: 520_000 }, models: { default: 'haiku', options: { haiku: { available: true, note: '' }, local: { available: true, note: '' } } } };
const running = (extra = {}) => ({ id: 'j1', title: 'SRE', status: 'running', steps: [{ step: 'listing' }, { step: 'analysis', attempt: 1 }], elapsed_ms: 6_000, eta_ms: 20_000, ...extra });

function pageOf(job, { now = () => 0, lang, status = STATUS } = {}) {
  const state = { job };
  const page = loadPage(async (path) => (path === '/api/status' ? { body: status } : path === '/api/jobs' ? { body: [state.job].filter(Boolean) } : { status: 404, body: { error: 'not found' } }), { now, lang });
  return { page, state };
}
const bar = (page) => [...page.$('jobs').walk()].find((node) => node.attributes.role === 'progressbar');
const percent = (page) => Number(bar(page).attributes['aria-valuenow']);

test('a running job shows how far it is and what is left, its clock going on between two answers', async () => {
  let clock = 0;
  const { page } = pageOf(running(), { now: () => clock });
  await page.settle();
  assert.equal(percent(page), 27);
  assert.match(page.$('jobs').textContent, /27 %.*encore 15 s environ/);
  const asked = page.fetches.length;
  clock = 8_000;
  page.beat();
  assert.equal(percent(page), 63);
  assert.match(page.$('jobs').textContent, /63 %.*encore 10 s environ/);
  assert.equal(page.fetches.length, asked, 'without asking the server');
  page.close();
});

test('the bar never goes back, never says finished before the end, and says when it takes longer', async () => {
  let clock = 0;
  const { page, state } = pageOf(running({ elapsed_ms: 0 }), { now: () => clock });
  await page.settle();
  let last = percent(page);
  for (const [seconds, steps] of [[5, ['listing', 'analysis']], [19, ['listing', 'analysis']], [21, ['listing', 'analysis', 'layout']], [22, ['listing', 'analysis', 'layout', 'listing']], [60, ['listing', 'analysis', 'layout', 'pdf']], [900, ['listing', 'analysis', 'layout', 'pdf', 'ats']]]) {
    clock = seconds * 1000;
    state.job = running({ elapsed_ms: clock, steps: steps.map((step) => ({ step })) });
    await page.tick();
    page.beat();
    assert.ok(percent(page) >= last, `${seconds} s: ${percent(page)} after ${last}`);
    assert.ok(percent(page) < 100, `${seconds} s: ${percent(page)}`);
    last = percent(page);
  }
  assert.match(page.$('jobs').textContent, /Plus long que d’habitude, c’est toujours en cours/);
  assert.doesNotMatch(page.$('jobs').textContent, /encore .* environ/);
  page.close();
});

test('a real step moves the bar past the clock: a run faster than usual is shown so', async () => {
  const { page } = pageOf(running({ elapsed_ms: 2_000, steps: [{ step: 'listing' }, { step: 'analysis' }, { step: 'layout', layouts: 1 }] }));
  await page.settle();
  assert.ok(percent(page) >= 70, String(percent(page)));
  page.close();
});

test('no known time: a bar without a figure, never an invented one', async () => {
  const { page } = pageOf(running({ eta_ms: null }));
  await page.settle();
  assert.equal(bar(page).attributes['aria-valuenow'], undefined);
  assert.doesNotMatch(page.$('jobs').textContent, /%|environ/);
  page.close();
});

test('a queued job says when it starts and how long it takes; a finished one has no bar', async () => {
  const { page, state } = pageOf(running({ status: 'queued', steps: [], elapsed_ms: null, position: 1, starts_in_ms: 12_000 }));
  await page.settle();
  assert.match(page.$('jobs').textContent, /Départ dans 15 s environ, puis 20 s de génération/);
  state.job = { id: 'j1', title: 'SRE', status: 'failed', steps: [], error: 'x' };
  await page.tick();
  assert.equal(bar(page), undefined);
  page.close();
});

test('a short run is asked about every 1.5 s, a long one every 5 s', async () => {
  for (const [eta, delay] of [[20_000, 1500], [600_000, 5000], [null, 5000]]) {
    const { page } = pageOf(running({ eta_ms: eta }));
    await page.settle();
    assert.deepEqual([eta, page.delays.at(-1)], [eta, delay]);
    page.close();
  }
});

test('the card of a running job is not rebuilt while its step is the same: the animation goes on', async () => {
  const { page, state } = pageOf(running());
  await page.settle();
  const before = bar(page);
  state.job = running({ elapsed_ms: 9_000 });
  await page.tick();
  assert.equal(bar(page), before);
  assert.ok(percent(page) > 27);
  page.close();
});

test('before sending: the time of the chosen model, in the menu and under it, in both languages', async () => {
  const { page } = pageOf(null);
  // The fixture's options are not parsed from the page: two are enough.
  await page.settle();
  page.$('model').value = 'haiku';
  page.$('model').dispatch('change');
  assert.match(page.$('eta-note').textContent, /^Durée estimée : 20 s environ par CV/);
  page.$('model').value = 'local';
  page.$('model').dispatch('change');
  assert.match(page.$('eta-note').textContent, /9 min environ/);
  page.close();
  const { page: english } = pageOf(running(), { lang: 'en' });
  await english.settle();
  assert.match(english.$('jobs').textContent, /about 15 s left/);
  english.close();
});

test('the animation is light, and stops for who asked for less motion', () => {
  const css = readFileSync(new URL('../web/style.css', import.meta.url), 'utf8');
  assert.match(css, /\.progress \.fill::after\s*\{[^}]*animation:/);
  const reduced = [...css.matchAll(/@media \(prefers-reduced-motion: reduce\) \{([\s\S]*?)\n\}/g)].map((found) => found[1]).join('\n');
  assert.match(reduced, /\.progress \.fill::after[^}]*animation: none/);
  assert.match(reduced, /\.progress\.unknown \.fill[^}]*animation: none/);
});

test('a call that fails before an answer is counted, its tokens unknown, never written as zero', async (t) => {
  const { counted } = await import('../src/llm.js');
  const heard = [];
  const failing = counted(async () => { throw new Error('timeout'); }, (answer) => heard.push(answer));
  await assert.rejects(failing({}), /timeout/);
  assert.deepEqual(heard, [{ failed: true }]);
  const logged = [];
  const app = await start({ log: (entry) => logged.push(entry), tailor: async ({ onAnswer }) => { onAnswer({ failed: true }); onAnswer({ backend: 'claude', usage: { input_tokens: 5 } }); throw new Error('over'); } });
  t.after(() => app.server.close());
  await call(app.port, { method: 'POST', path: '/api/jobs', headers: { ...headers, Origin: app.origin }, body: JSON.stringify({ offers: [{ text: 'Senior SRE, PostgreSQL required, production on call, Terraform, Linux. '.repeat(5) }] }) });
  while (!logged.length) await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(logged[0].failed_calls, 1);
  assert.deepEqual(Object.keys(logged[0].tokens), ['claude'], 'no backend is made up for it');
});
