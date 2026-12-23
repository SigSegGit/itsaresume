// The local web server, attacked the ways a page in the same browser could:
// another host name (DNS rebinding), another origin, no or a wrong CSRF token,
// a form instead of JSON, a huge body, a path out of the run directory. The
// model, Word and the disk are faked; what is tested is the server itself.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp, MAX_BODY, MAX_OFFERS } from '../src/server.js';
import { jobView } from '../src/view.js';
import { TOKEN, fakeResult, start, call, post, until, finished, MENU, statusWith, groupDone, banned, logged } from './server-harness.js';

test('the page carries its CSRF token, and every response forbids framing, sniffing and foreign scripts', async () => {
  const app = await start();
  try {
    for (const path of ['/', '/app.js', '/style.css', '/api/status', '/nowhere']) {
      const { headers } = await call(app.port, { path });
      assert.match(headers['content-security-policy'], /default-src 'none'; script-src 'self'/, path);
      assert.match(headers['content-security-policy'], /frame-ancestors 'none'/, path);
      assert.equal(headers['x-content-type-options'], 'nosniff', path);
      assert.equal(headers['x-frame-options'], 'DENY', path);
    }
    const page = await call(app.port, { path: '/' });
    assert.equal(page.status, 200);
    assert.ok(page.text.includes(`<meta name="csrf-token" content="${TOKEN}">`));
    assert.match((await call(app.port, { path: '/app.js' })).headers['content-type'], /text\/javascript/);
  } finally {
    app.server.close();
  }
});
/** A page on evil.example resolving its name to 127.0.0.1 still sends its own Host. */
test('a request naming another host is refused', async () => {
  const app = await start();
  try {
    assert.equal((await call(app.port, { headers: { Host: `evil.example:${app.port}` } })).status, 421);
    assert.equal((await call(app.port, { headers: { Host: `localhost:${app.port}` } })).status, 200);
  } finally {
    app.server.close();
  }
});

test('a POST from another origin, without the token, or not in JSON is refused', async () => {
  const app = await start();
  try {
    assert.equal((await post(app, '/api/split', { text: 'x' }, { Origin: 'http://evil.example' })).status, 403);
    assert.equal((await post(app, '/api/split', { text: 'x' }, { Origin: '' })).status, 403);
    assert.equal((await post(app, '/api/split', { text: 'x' }, { 'X-CSRF-Token': '' })).status, 403);
    assert.equal((await post(app, '/api/split', { text: 'x' }, { 'X-CSRF-Token': 'b'.repeat(48) })).status, 403);
    assert.equal((await post(app, '/api/split', 'text=x', { 'Content-Type': 'application/x-www-form-urlencoded' })).status, 415);
    assert.equal((await post(app, '/api/split', '{not json')).status, 400);
    // Audit 2026-09-27: the socket was cut before the 413 was sent. Streamed
    // (chunked) or declared, a body over the limit gets its 413.
    const huge = await post(app, '/api/split', JSON.stringify({ text: 'x'.repeat(MAX_BODY) }));
    assert.equal(huge.status, 413, 'streamed');
    const body = JSON.stringify({ text: 'x'.repeat(MAX_BODY) });
    const declared = await post(app, '/api/split', body, { 'Content-Length': String(Buffer.byteLength(body)) });
    assert.equal(declared.status, 413, 'declared');
    assert.equal((await call(app.port, { method: 'PUT', path: '/api/jobs' })).status, 405);
    assert.equal(app.calls.offers.length, 0, 'nothing reached the model');
  } finally {
    app.server.close();
  }
});

test('offers are split, then tailored one after the other, with their progress', async () => {
  const app = await start();
  try {
    const split = await post(app, '/api/split', { text: 'Email' });
    assert.equal(split.status, 200);
    const offers = JSON.parse(split.text).offers;
    const created = await post(app, '/api/jobs', { offers });
    assert.equal(created.status, 202);
    assert.equal((await post(app, '/api/jobs', { offers: [{ title: 'C', text: 'Email C' }] })).status, 202, 'a second batch while the first runs');
    const jobs = await until(app, (list) => list.length === 3 && list.every((job) => job.status === 'done'));
    assert.equal(app.calls.most, 1, 'one model call at a time, whatever the number of requests');
    assert.deepEqual(app.calls.offers, ['Email A', 'Email B', 'Email C']);
    assert.equal(jobs[0].fit.qualification, 'partial');
    const detail = JSON.parse((await call(app.port, { path: `/api/jobs/${jobs[0].id}` })).text);
    assert.deepEqual(detail.steps.map((step) => step.step), ['listing', 'done']);
    assert.equal(detail.headline, 'Email A');
  } finally {
    app.server.close();
  }
});

test('2.24a: a done job gives its page as data; a job without one is 404', async () => {
  const page = { name: 'Alex', experiences: [{ title: 'SRE', items: [{ id: 'b1', text: 'x', rank: 1, must: true }] }] };
  const app = await start({ tailor: async ({ offer }) => (offer.includes('old') ? fakeResult(offer) : { ...fakeResult(offer), page }) });
  try {
    await post(app, '/api/jobs', { offers: [{ title: 'A', text: 'offer' }, { title: 'B', text: 'old offer' }] });
    const list = await until(app, (jobs) => jobs.length === 2 && jobs.every((job) => job.status === 'done'));
    const fresh = list.find((job) => job.title === 'A');
    const old = list.find((job) => job.title === 'B');
    const got = await call(app.port, { path: `/api/jobs/${fresh.id}/page` });
    assert.equal(got.status, 200);
    assert.deepEqual(JSON.parse(got.text), { ...page, palette: 'marine' }, 'the run palette rides along (4.x)');
    assert.equal((await call(app.port, { path: `/api/jobs/${old.id}/page` })).status, 404);
  } finally {
    app.server.close();
  }
});

test('a CV downloads as an attachment, and nothing outside the run\'s listed files does', async () => {
  const app = await start();
  try {
    await post(app, '/api/jobs', { offers: [{ title: 'A', text: 'offer' }] });
    const [job] = await until(app, (list) => list[0]?.status === 'done');
    const pdf = await call(app.port, { path: `/api/jobs/${job.id}/files/cv.pdf` });
    assert.equal(pdf.status, 200);
    assert.equal(pdf.headers['content-type'], 'application/pdf');
    assert.match(pdf.headers['content-disposition'], /^attachment; filename="run-1-cv\.pdf"$/);
    assert.equal(pdf.text, '%PDF fake');
    for (const path of [
      `/api/jobs/${job.id}/files/cv.docx`,
      `/api/jobs/${job.id}/files/analysis.json`,
      `/api/jobs/${job.id}/files/..%2F..%2Fprofile.json`,
      `/api/jobs/${job.id}/files/../../profile.json`,
      '/api/jobs/00000000-0000-0000-0000-000000000000',
      '/api/jobs/not-an-id',
    ]) {
      assert.equal((await call(app.port, { path })).status, 404, path);
    }
  } finally {
    app.server.close();
  }
});

test('a failed run shows its error, and the next one still runs', async () => {
  const app = await start();
  try {
    await post(app, '/api/jobs', { offers: [{ title: 'A', text: 'boom' }, { title: 'B', text: 'fine' }] });
    const jobs = await until(app, (list) => list.length === 2 && list.every((job) => job.status === 'done' || job.status === 'failed'));
    const failed = jobs.find((job) => job.title === 'A');
    assert.equal(failed.status, 'failed');
    assert.match(failed.error, /still invalid/);
    assert.equal(jobs.find((job) => job.title === 'B').status, 'done');
  } finally {
    app.server.close();
  }
});

test('what a job may carry is bounded, and its title is a plain name', async () => {
  const app = await start();
  try {
    const many = Array.from({ length: MAX_OFFERS + 1 }, () => ({ title: 't', text: 'x' }));
    assert.equal((await post(app, '/api/jobs', { offers: many })).status, 400);
    assert.equal((await post(app, '/api/jobs', { offers: [] })).status, 400);
    assert.equal((await post(app, '/api/jobs', { offers: [{ title: 't', text: ' ' }] })).status, 400);
    assert.equal((await post(app, '/api/split', { text: 'x'.repeat(60_001) })).status, 400);
    const created = JSON.parse((await post(app, '/api/jobs', { offers: [{ title: '<img src=x onerror=alert(1)>', text: 'offer' }] })).text);
    assert.equal(created[0].title, 'Offre');
  } finally {
    app.server.close();
  }
});

test('the page\'s view of a run lists only the files that exist', () => {
  const dir = mkdtempSync(join(tmpdir(), 'itsacv-view-'));
  writeFileSync(join(dir, 'cv.docx'), 'docx');
  const analysis = {
    language: 'en', fit: { score: 50, verdict: 'partial', qualification: { level: 'partial', gaps: [] } }, headline: 'H', summary: ['S'],
    requirements: [{ name: 'Docker', importance: 'must', match: 'yes', skills: ['docker'] }],
    experiences: [], skill_groups: [{ id: 'iac', skills: ['docker'] }],
  };
  const full = { skills: [{ id: 'docker', name: 'Docker', level: 'lab' }], sources: [] };
  const view = jobView({ analysis, dir, older: [], repairs: [], backend: 'b', attempts: 1 }, { full, assessment: [] });
  assert.deepEqual(view.files, ['cv.docx']);
  assert.deepEqual(view.requirements[0].skills, [{ name: 'Docker', lab: true }]);
});

test('the job view says which rows are personal qualities and which matches are the model reading', () => {
  const dir = mkdtempSync(join(tmpdir(), 'itsacv-view-'));
  const analysis = {
    language: 'fr', fit: { score: 0, verdict: 'weak', qualification: { level: 'not-qualified', gaps: [] } }, headline: 'H', summary: ['S'],
    requirements: [
      { name: 'Pédagogie', importance: 'must', match: 'no', skills: [], kind: 'quality' },
      { name: 'Docker', importance: 'must', match: 'adjacent', skills: [], judged: true },
    ],
    experiences: [], skill_groups: [],
  };
  const view = jobView({ analysis, dir, older: [], repairs: [], backend: 'b', attempts: 1 }, { full: { skills: [], sources: [] }, assessment: [] });
  assert.deepEqual(view.requirements.map((r) => r.kind), ['quality', 'skill']);
  assert.deepEqual(view.requirements.map((r) => r.judged), [false, true]);
});

test('a declared oversize body is refused at once, unread', async () => {
  const app = await start();
  try {
    // Ten megabytes announced, one byte sent: a server that reads first
    // would wait for the rest; this one answers from the header.
    const status = await new Promise((resolve) => {
      const req = request({
        host: '127.0.0.1', port: app.port, method: 'POST', path: '/api/split',
        headers: { Host: `127.0.0.1:${app.port}`, Origin: app.origin, 'X-CSRF-Token': TOKEN, 'Content-Type': 'application/json', 'Content-Length': String(10 * 1024 * 1024) },
      }, (res) => resolve(res.statusCode));
      req.on('error', () => resolve('error'));
      setTimeout(() => (req.destroy(), resolve('waited')), 2000);
      req.write('{');
    });
    assert.equal(status, 413);
  } finally {
    app.server.close();
  }
});
// Audit 2026-09-27: the page showed no elapsed time. The job view carries
// it, from the server's clock: while running, and fixed once done.
test('a job says how long it ran, from start to end', async () => {
  // The run takes 3 s of this clock, however often the page reads it.
  let now = 1_000;
  const clock = () => now;
  const tailor = async () => {
    now = 4_000;
    return fakeResult('x');
  };
  const app = createApp({ token: TOKEN, clock, deps: { tailor, split: async () => ({ offers: [], repairs: [] }), status: async () => ({}) } });
  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  const port = app.server.address().port;
  const running = { port, origin: `http://127.0.0.1:${port}` };
  try {
    const created = await post(running, '/api/jobs', { offers: [{ text: 'offer text', title: 'A' }] });
    assert.equal(created.status, 202, created.text);
    const jobs = await until(running, (list) => list.every((job) => job.status === 'done'));
    assert.equal(jobs[0].elapsed_ms, 3_000);
    now = 60_000;
    const later = JSON.parse((await call(port, { path: '/api/jobs' })).text);
    assert.equal(later[0].elapsed_ms, 3_000, 'fixed once done');
  } finally {
    app.server.close();
  }
});

test('outside public mode the owner still sees the repairs and the real error', async () => {
  const app = await start();
  try {
    await post(app, '/api/jobs', { offers: [{ title: 'x', text: 'boom' }] });
    const jobs = await until(app, (list) => list.length === 1 && list[0].status === 'failed');
    assert.match(jobs[0].error, /still invalid/);
  } finally {
    app.server.close();
  }
});

test('compare: refused for several offers at once, and when fewer than two models can answer', async (t) => {
  const lone = { default: 'claude', options: { auto: { available: true }, claude: { available: true }, gemini: { available: false }, openai: { available: false }, local: { available: false } } };
  let menu = MENU;
  const app = await start({ status: async () => statusWith(menu)() });
  t.after(() => app.server.close());
  const offers = [{ title: 'a', text: 'x' }];
  assert.equal((await post(app, '/api/jobs', { model: 'compare', offers: [...offers, ...offers] })).status, 400);
  menu = lone;
  assert.equal((await post(app, '/api/jobs', { model: 'compare', offers })).status, 400);
});

test('compare: the owner gets the full comparison, kept once, a failed model included', async (t) => {
  const saved = [];
  const app = await start({
    status: statusWith(MENU),
    tailor: async ({ offer, model, title }) => {
      if (model === 'gemini') throw new Error('router http://10.0.0.5 down');
      assert.ok(title.startsWith(model), 'the model leads the folder name: the lanes run at once');
      return fakeResult(offer);
    },
    saveComparison: (name, comparison, markdown) => saved.push({ name, comparison, markdown }),
  });
  t.after(() => app.server.close());
  const jobs = JSON.parse((await post(app, '/api/jobs', { model: 'compare', offers: [{ title: 'Fintech', text: 'x' }] })).text);
  const group = await groupDone((path) => call(app.port, { path }), jobs[0].group);
  assert.match(group.comparison.models.find((m) => m.model === 'gemini').error, /10\.0\.0\.5/);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].name, 'Fintech');
  assert.match(saved[0].markdown, /gemini/);
});

test('the owner (not public mode) is never banned', async () => {
  const app = await start();
  try {
    const one = { offers: [{ title: 'A', text: 'offer' }] };
    for (let i = 0; i < 15; i += 1) assert.equal((await post(app, '/api/jobs', one)).status, 202);
  } finally {
    app.server.closeAllConnections();
    app.server.close();
  }
});

test('a job carries the chosen model to the generation; none means auto; an unknown one is refused', async () => {
  const seen = [];
  const app = await start({ tailor: async ({ offer, model }) => (seen.push(model), fakeResult(offer)) });
  try {
    assert.equal((await post(app, '/api/jobs', { offers: [{ text: 'one' }], model: 'local' })).status, 202);
    assert.equal((await post(app, '/api/jobs', { offers: [{ text: 'two' }] })).status, 202);
    assert.equal((await post(app, '/api/jobs', { offers: [{ text: 'three' }], model: 'gpt-4' })).status, 400);
    const jobs = await until(app, (all) => all.length === 2 && all.every((job) => job.status === 'done'));
    assert.deepEqual(seen, ['local', 'auto']);
    assert.deepEqual(jobs.map((job) => [job.model, job.via]), [['local', 'laptop'], ['auto', 'laptop']]);
  } finally {
    app.server.close();
  }
});

test('every finished job is logged: offer, model, entry point, backend, steps with times, outcome', async () => {
  const logged = [];
  const app = await start({ log: (entry) => logged.push(entry) });
  try {
    await post(app, '/api/jobs', { offers: [{ title: 'SRE', text: 'an offer' }, { text: 'boom' }], model: 'claude' });
    await until(app, (all) => all.length === 2 && all.every((job) => job.status === 'done' || job.status === 'failed'));
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(logged.length, 2);
    const [done, failed] = logged;
    assert.equal(done.title, 'SRE');
    assert.equal(done.offer, 'an offer');
    assert.equal(done.model, 'claude');
    assert.equal(done.via, 'laptop');
    assert.equal(done.status, 'done');
    assert.equal(done.dir, logged[0].dir);
    assert.ok(done.dir);
    assert.equal(typeof done.elapsed_ms, 'number');
    assert.ok(done.steps.length >= 2 && done.steps.every((step) => step.step && typeof step.at === 'number'));
    assert.match(done.at, /^\d{4}-\d\d-\d\dT/);
    assert.equal(failed.status, 'failed');
    assert.match(failed.error, /still invalid/);
  } finally {
    app.server.close();
  }
});
// Every model answer of a job is counted, per backend, into its log line;
// a failed job spent them too. Never shown to a visitor.
test('a job\'s log line sums the tokens of its model answers per backend, failed or not', async () => {
  const logged = [];
  const app = await start({
    log: (entry) => logged.push(entry),
    tailor: async ({ offer, onStep, onAnswer }) => {
      onStep('listing');
      onAnswer({ backend: 'lm-studio', text: 'x', usage: { input: 24, output: 5 } });
      onAnswer({ backend: 'claude-code', text: 'y', usage: { input: 3, output: 179, cache_read: 6914, cache_creation: 7109 } });
      if (offer.includes('boom')) throw new Error('the model\'s analysis is still invalid');
      return fakeResult(offer);
    },
  });
  try {
    await post(app, '/api/jobs', { offers: [{ title: 'SRE', text: 'an offer' }, { text: 'boom' }], model: 'claude' });
    await until(app, (all) => all.length === 2 && all.every((job) => job.status === 'done' || job.status === 'failed'));
    await new Promise((resolve) => setTimeout(resolve, 20));
    const want = {
      'lm-studio': { calls: 1, input: 24, output: 5, cache_read: 0, cache_creation: 0 },
      'claude-code': { calls: 1, input: 3, output: 179, cache_read: 6914, cache_creation: 7109 },
    };
    assert.deepEqual(logged.map((entry) => [entry.status, entry.tokens]), [['done', want], ['failed', want]]);
    const listed = JSON.parse((await call(app.port, { path: '/api/jobs' })).text);
    const details = await Promise.all(listed.map(async (job) => (await call(app.port, { path: `/api/jobs/${job.id}` })).text));
    assert.ok(![JSON.stringify(listed), ...details].some((text) => text.includes('cache_read')), 'tokens are the owner\'s, never in the page');
  } finally {
    app.server.close();
  }
});
// 4.1: a job may be tailored to another profile than the owner's, chosen
// from a closed list the owner fills (--profiles DIR); none is the owner's.
test('a job may name a profile from the closed list; none is the default, an unknown one is 400', async () => {
  const seen = [];
  const entries = [];
  const app = await start({
    profiles: () => ['default', 'bob'],
    log: (entry) => entries.push(entry),
    tailor: async ({ offer, profile }) => {
      seen.push(profile);
      return fakeResult(offer);
    },
  });
  try {
    assert.equal((await post(app, '/api/jobs', { offers: [{ text: 'an offer' }], profile: 'bob' })).status, 202);
    assert.equal((await post(app, '/api/jobs', { offers: [{ text: 'another' }] })).status, 202);
    const refused = await post(app, '/api/jobs', { offers: [{ text: 'a third' }], profile: '../etc/passwd' });
    assert.equal(refused.status, 400);
    assert.match(JSON.parse(refused.text).error, /profile/);
    await until(app, (all) => all.length === 2 && all.every((job) => job.status === 'done'));
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.deepEqual(seen, ['bob', 'default']);
    assert.deepEqual(entries.map((entry) => entry.profile), ['bob', 'default']);
    assert.deepEqual(JSON.parse((await call(app.port, { path: '/api/status' })).text).profiles, ['default', 'bob']);
  } finally {
    app.server.close();
  }
});
// The owner, 2026-10-06: a Claude job never waits behind a slow local one.
// Two lanes, each one job at a time (the local model has one slot); a
// queued job says its place in its lane, so the page can show it.
test('Claude and the local model run in two lanes, one job each, and a queued job says its place', async () => {
  const gates = new Map();
  const running = new Set();
  let most = { claude: 0, local: 0 };
  const app = await start({
    tailor: async ({ offer, model }) => {
      const lane = model === 'local' ? 'local' : 'claude';
      running.add(offer);
      most[lane] = Math.max(most[lane], [...running].filter((o) => o.startsWith(lane)).length);
      await new Promise((resolve) => gates.set(offer, resolve));
      running.delete(offer);
      return fakeResult(offer);
    },
  });
  try {
    await post(app, '/api/jobs', { offers: [{ text: 'local 1' }, { text: 'local 2' }, { text: 'local 3' }], model: 'local' });
    await post(app, '/api/jobs', { offers: [{ text: 'claude 1' }], model: 'claude' });
    for (let i = 0; i < 100 && running.size < 2; i += 1) await new Promise((resolve) => setTimeout(resolve, 5));
    assert.deepEqual([...running].sort(), ['claude 1', 'local 1'], 'one job per lane, at once');
    const jobs = JSON.parse((await call(app.port, { path: '/api/jobs' })).text);
    const place = Object.fromEntries(jobs.map((job) => [job.title === 'Offre' ? job.status : job.title, job.position]));
    const byText = (n) => jobs.find((job) => job.status === 'queued' && job.position === n);
    assert.ok(byText(1), JSON.stringify(jobs.map((j) => [j.status, j.position])));
    assert.ok(byText(2), 'the third local job is second in its lane');
    assert.equal(jobs.filter((job) => job.status === 'running').every((job) => job.position === undefined), true, JSON.stringify(place));
    gates.get('claude 1')();
    gates.get('local 1')();
    for (let i = 0; i < 100 && !gates.has('local 2'); i += 1) await new Promise((resolve) => setTimeout(resolve, 5));
    gates.get('local 2')();
    for (let i = 0; i < 100 && !gates.has('local 3'); i += 1) await new Promise((resolve) => setTimeout(resolve, 5));
    gates.get('local 3')();
    assert.deepEqual(most, { claude: 1, local: 1 });
  } finally {
    for (const open of gates.values()) open();
    app.server.close();
  }
});

test('2.22c: the owner’s questions are served, and an answer is handed to deps.answer; a refusal is a 400', async () => {
  const given = [];
  const app = await start({
    questions: () => ({ questions: [{ id: 'kafka', asked: 'Kafka', offers: 3, must: 1 }], levels: ['working'], groups: [{ id: 'db', label: 'Data' }] }),
    answer: (body) => {
      if (body.answer === 'maybe') throw new Error('answer x: answer maybe is neither yes nor no');
      given.push(body);
      return { ...body, at: 'now' };
    },
  });
  try {
    const listed = await call(app.port, { path: '/api/questions' });
    assert.equal(listed.status, 200);
    assert.equal(JSON.parse(listed.text).questions[0].asked, 'Kafka');
    const page = await call(app.port, { path: '/questions.html' });
    assert.equal(page.status, 200);
    assert.ok(page.text.includes(TOKEN), 'the questions page carries the CSRF token');
    const ok = await post(app, '/api/answers', { id: 'kafka', asked: 'Kafka', answer: 'no' });
    assert.equal(ok.status, 200);
    assert.deepEqual(given, [{ id: 'kafka', asked: 'Kafka', answer: 'no' }]);
    const bad = await post(app, '/api/answers', { id: 'x', asked: 'X', answer: 'maybe' });
    assert.equal(bad.status, 400);
    assert.match(JSON.parse(bad.text).error, /neither yes nor no/);
    assert.equal((await post(app, '/api/answers', { id: 'kafka', answer: 'no' }, { 'X-CSRF-Token': 'b'.repeat(48) })).status, 403);
  } finally {
    app.server.close();
  }
});

test('2.22c: the public host has no questions page, no questions and takes no answer, even with the deps there', async (t) => {
  let answered = 0;
  const app = createApp({
    token: TOKEN,
    deps: {
      status: async () => ({ profile: { name: 'Alex' }, router: { up: true }, layout: { word: false } }),
      tailor: async () => { throw new Error('no'); },
      questions: () => ({ questions: [{ id: 'kafka', asked: 'Kafka' }] }),
      answer: (body) => { answered += 1; return body; },
    },
    publicMode: { host: 'cv.example.org', perDay: 5, perVisitorPerHour: 2, maxQueued: 3, now: () => Date.now() },
  });
  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  t.after(() => { app.server.closeAllConnections(); app.server.close(); });
  const port = app.server.address().port;
  const host = { Host: 'cv.example.org', 'X-Forwarded-For': '203.0.113.7' };
  const page = await call(port, { headers: host });
  const token = page.text.match(/name="csrf-token" content="([0-9a-f]+)"/)[1];
  const cookie = String(page.headers['set-cookie'] ?? '').split(';')[0];
  for (const path of ['/api/questions', '/questions.html', '/questions.js']) {
    assert.equal((await call(port, { path, headers: { ...host, Cookie: cookie } })).status, 404, path);
  }
  const posted = await call(port, {
    method: 'POST', path: '/api/answers',
    headers: { ...host, Cookie: cookie, Origin: 'https://cv.example.org', 'X-CSRF-Token': token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: 'kafka', asked: 'Kafka', answer: 'no' }),
  });
  assert.equal(posted.status, 404);
  assert.equal(answered, 0);
});

test('2.22c-link: /api/questions?job=<id> keeps the questions that job\'s run asked; an unknown job is 404', async () => {
  const app = await start({
    questions: () => ({ questions: [{ id: 'a', asked: 'Kafka', runs: ['run-1', 'run-2'] }, { id: 'b', asked: 'COBOL', runs: ['run-2'] }], levels: [], groups: [] }),
    answer: (body) => body,
  });
  try {
    await post(app, '/api/jobs', { offers: [{ title: 'A', text: 'offer' }] });
    const [job] = await until(app, (jobs) => jobs.length === 1 && jobs[0].status === 'done');
    const one = await call(app.port, { path: `/api/questions?job=${job.id}` });
    assert.deepEqual(JSON.parse(one.text).questions.map((q) => q.asked), ['Kafka']);
    assert.equal(JSON.parse((await call(app.port, { path: '/api/questions' })).text).questions.length, 2);
    assert.equal((await call(app.port, { path: '/api/questions?job=00000000-0000-0000-0000-000000000000' })).status, 404);
  } finally {
    app.server.close();
  }
});

test('5.2b: the owner ranks the waiting offers; a bad body is refused before any call', async () => {
  const asked = [];
  const app = await start({ rank: async ({ offers, top }) => { asked.push({ offers, top }); return offers.map((offer, index) => ({ index, name: offer.title, covered: 1, total: 2, share: 0.5, tokens: 10, chosen: index < top })); } });
  try {
    const offers = [{ title: 'A', text: 'a' }, { title: 'B', text: 'b' }, { title: 'C', text: 'c' }];
    const ranked = await post(app, '/api/rank', { offers, top: 2 });
    assert.equal(ranked.status, 200, ranked.text);
    assert.deepEqual(JSON.parse(ranked.text).rows.map((row) => row.chosen), [true, true, false]);
    assert.deepEqual(asked, [{ offers, top: 2 }]);
    assert.equal((await post(app, '/api/rank', { offers: offers.slice(0, 1), top: 1 })).status, 400, 'one offer is nothing to rank');
    assert.equal((await post(app, '/api/rank', { offers, top: 0 })).status, 400);
    assert.equal((await post(app, '/api/rank', { offers, top: 4 })).status, 400);
    assert.equal((await post(app, '/api/rank', { offers: Array(21).fill({ title: 'x', text: 'x' }), top: 1 })).status, 400);
    assert.equal((await post(app, '/api/rank', { offers: [{ title: 'x', text: ' ' }, ...offers], top: 1 })).status, 400);
    assert.equal(asked.length, 1);
  } finally {
    app.server.close();
  }
});

test('4.5: the owner ranks the profiles for one offer and imports a profile; bad bodies refused first', async () => {
  const asked = [];
  const app = await start({
    match: async ({ offer, top }) => { asked.push(['match', offer.text, top]); return [{ index: 0, name: 'default', covered: 1, total: 2, share: 0.5, tokens: 10, chosen: true }]; },
    importProfile: async ({ id, resume, linkedin }) => { asked.push(['import', id, Boolean(resume), Object.keys(linkedin ?? {})]); return { id, to_confirm: ['x'] }; },
  });
  try {
    const matched = await post(app, '/api/match', { offer: { title: 'SRE', text: 'an offer' }, top: 1 });
    assert.equal(matched.status, 200, matched.text);
    assert.equal(JSON.parse(matched.text).rows[0].name, 'default');
    assert.equal((await post(app, '/api/match', { offer: { text: ' ' }, top: 1 })).status, 400);
    assert.equal((await post(app, '/api/match', { offer: { text: 'x' }, top: 0 })).status, 400);
    const imported = await post(app, '/api/profiles', { id: 'sam', linkedin: { 'Profile.csv': 'First Name\nSam\n', 'evil.sh': 'x' } });
    assert.equal(imported.status, 200, imported.text);
    assert.equal((await post(app, '/api/profiles', { id: '../x', resume: {} })).status, 400);
    assert.equal((await post(app, '/api/profiles', { id: 'sam' })).status, 400, 'a resume or a LinkedIn export');
    assert.deepEqual(asked, [['match', 'an offer', 1], ['import', 'sam', false, ['Profile.csv']]], 'only LinkedIn\'s own CSV names pass');
  } finally {
    app.server.close();
  }
});
// 4.7: the add-on posts the offer itself, from its own origin, with the owner's key.
test('4.7: the add-on origin and key may create jobs, and nothing else', async () => {
  const addon = { origin: 'chrome-extension://abcdefghijklmnop', key: 'k'.repeat(48) };
  const app = await start({}, { addon });
  try {
    const headers = { Origin: addon.origin, 'X-CSRF-Token': addon.key };
    assert.equal((await post(app, '/api/jobs', { offers: [{ title: 'A', text: 'an offer' }] }, headers)).status, 202);
    assert.equal((await post(app, '/api/split', { text: 'x' }, headers)).status, 403, 'jobs only');
    assert.equal((await post(app, '/api/jobs', { offers: [{ text: 'x' }] }, { ...headers, 'X-CSRF-Token': 'w'.repeat(48) })).status, 403);
    assert.equal((await post(app, '/api/jobs', { offers: [{ text: 'x' }] }, { ...headers, Origin: 'chrome-extension://other' })).status, 403);
  } finally {
    app.server.close();
  }
});
// 4.11: the "Sources du run" tab: the run's own sources go with its offer, the owner's page only.
test('4.11: a job carries its sources, links and threshold to tailor; bad ones refused first', async () => {
  const seen = [];
  const app = await start({ tailor: async ({ offer, sources, links, threshold }) => { seen.push({ offer, sources, links, threshold }); return fakeResult(offer); } });
  try {
    const sources = [{ name: 'old-cv.docx', data: Buffer.from('x').toString('base64') }];
    const created = await post(app, '/api/jobs', { offers: [{ text: 'an offer' }], sources, links: ['https://example.org/me'], threshold: 80 });
    assert.equal(created.status, 202, created.text);
    await until(app, (list) => list.every((job) => job.status === 'done'));
    assert.deepEqual(seen, [{ offer: 'an offer', sources, links: ['https://example.org/me'], threshold: 80 }]);
    assert.equal((await post(app, '/api/jobs', { offers: [{ text: 'x' }], links: ['file:///etc/passwd'] })).status, 400);
    assert.equal((await post(app, '/api/jobs', { offers: [{ text: 'x' }], sources: [{ name: '../x', data: 'eA==' }] })).status, 400);
    assert.equal((await post(app, '/api/jobs', { offers: [{ text: 'x' }], sources, threshold: 101 })).status, 400);
  } finally {
    app.server.close();
  }
});
// 4.12: a job may name its template and palette; unknown ones refused first.
test('4.12: a job carries its style to tailor; an unknown palette is refused', async () => {
  const seen = [];
  const app = await start({ tailor: async ({ offer, style }) => { seen.push(style); return fakeResult(offer); } });
  try {
    assert.equal((await post(app, '/api/jobs', { offers: [{ text: 'an offer' }], style: { palette: 'bordeaux' } })).status, 202);
    await until(app, (list) => list.every((job) => job.status === 'done'));
    assert.deepEqual(seen, [{ template: 'two-column', palette: 'bordeaux' }]);
    assert.equal((await post(app, '/api/jobs', { offers: [{ text: 'x' }], style: { palette: 'fluo' } })).status, 400);
  } finally {
    app.server.close();
  }
});

test('the public page offers the own-profile tab in service mode, files only', () => {
  const app = readFileSync(new URL('../web/app.js', import.meta.url), 'utf8');
  assert.match(app, /\$\('sources-card'\)\.hidden = !service;/);
  assert.match(app, /\$\('links-row'\)\.hidden = true;/);
  assert.match(app, /return \{ sources: files, \.\.\.\(local \? \{ links \} : \{\}\), threshold/);
  assert.match(readFileSync(new URL('../web/index.html', import.meta.url), 'utf8'), /id="links-row"/);
});

test('a run on a visitor\'s own profile reaches the router as a customer\'s', () => {
  const source = readFileSync(new URL('../src/serve.js', import.meta.url), 'utf8');
  assert.match(source, /const visitorsOwn = Boolean\(\(sources \|\| prepared\) && publicMode\);\s+const billed = visitorsOwn \? asCustomer\(llm\) : llm;/);
  assert.match(source, /llm: counted\(withModel\(billed, visitorsOwn \? 'auto' : model\), onAnswer\)/);
});
