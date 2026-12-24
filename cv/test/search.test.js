// 6.29: "Ma recherche": which offers to apply to, a profile and CVs kept on
// the visitor's own device, their follow-ups. The server keeps nothing more.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { explore, fitOf, memoryListings } from '../src/explore.js';
import { fromJsonResume, toJsonResume } from '../src/import.js';
import { completedProfile } from '../src/complete.js';
import { validateProfile } from '../src/profile.js';
import { loadPage } from './fixtures/page.js';
import { PUBLIC_OFFER, startPublic, finished, fakeResult, MENU, statusWith } from './server-harness.js';

const RESUME = {
  basics: { name: 'Karim Exemple', email: 'karim@example.org', summary: 'Comptable en PME.' },
  work: [
    { name: 'Ateliers Exemple', position: 'Comptable général', startDate: '2020-01', highlights: ['Rapprochements bancaires de quatre comptes.', 'Liasse fiscale.'] },
    { name: 'Cabinet Modèle', position: 'Assistant', startDate: '2016-09', endDate: '2019-12', highlights: ['Saisie des factures.'] },
  ],
  skills: [{ name: 'Comptabilité', keywords: ['Rapprochements bancaires', 'Liasse fiscale'] }, { name: 'Outils', level: 'expert', keywords: ['Sage 100'] }],
  education: [{ studyType: 'Diplôme de comptabilité et de gestion', institution: 'Université Exemple' }],
  certificates: [{ name: 'Certification Sage' }], languages: [{ language: 'Anglais', fluency: 'Professional Working' }],
};
const listing = (...names) => names.map((name) => ({ name, importance: 'must' }));
const OWN = ['Rapprochements bancaires', 'Liasse fiscale', 'Sage 100', 'DCG ou équivalent', 'SAP'];

test('a profile kept as a JSON Resume reads back the same, a completed one too', () => {
  const profile = fromJsonResume(RESUME);
  const again = fromJsonResume(JSON.parse(JSON.stringify(toJsonResume(profile))));
  const { to_confirm: _a, ...first } = profile;
  const { to_confirm: _b, ...second } = again;
  const levels = (p) => p.skills.map(({ name, level }) => `${name} ${level}`);
  assert.deepEqual({ ...second, skill_groups: 0, skills: levels(second) }, { ...first, skill_groups: 0, skills: levels(first) });
  const completed = completedProfile(profile, { questions: [{ id: 'q1', asked: 'Trésorerie' }], experiences: [{ id: profile.experiences[0].id }] }, [{ id: 'q1', level: 'proficient', where: profile.experiences[0].id, said: 'Suivi de la trésorerie chaque matin.' }]);
  const kept = fromJsonResume(JSON.parse(JSON.stringify(toJsonResume(completed))));
  assert.deepEqual(validateProfile(kept).errors, []);
  assert.ok(levels(kept).includes('Trésorerie proficient'));
  assert.ok(kept.experiences[0].bullets.some(({ fr }) => fr === 'Suivi de la trésorerie chaque matin.'), 'the answer is kept with it');
});

test('an offer of one’s own trade is covered, another trade’s is not, by code alone', () => {
  const profile = fromJsonResume(RESUME);
  const own = fitOf({ listed: listing(...OWN), profile, offer: `Nous recherchons un comptable.\n${OWN.map((name) => `${name} exigé.`).join('\n')}` });
  assert.deepEqual([own.covered, own.missing, own.total], [OWN.slice(0, 4), ['SAP'], 5]);
  const other = fitOf({ listed: listing('Hémodialyse', 'Soins intensifs', 'Diplôme d’infirmier'), profile, offer: 'Nous recherchons une infirmière : hémodialyse, soins intensifs, diplôme d’infirmier.' });
  assert.deepEqual(other.covered, []);
  assert.ok(own.score > other.score + 30);
});

test('an offer is listed once: the CV made next reads the same list; an unreadable one is not kept', async () => {
  let calls = 0;
  let now = 0;
  const cache = memoryListings({ most: 2, ttlMs: 1000, now: () => now });
  const llm = async () => { calls += 1; return { text: JSON.stringify({ requirements: [{ name: 'Liasse fiscale', importance: 'must' }] }) }; };
  const offer = 'Comptable : liasse fiscale.';
  await explore({ resume: RESUME, offer, llm, cache });
  await explore({ resume: RESUME, offer, llm, cache });
  assert.equal(calls, 1);
  assert.equal(cache.read(offer)[0].name, 'Liasse fiscale');
  now = 2000;
  assert.equal(cache.read(offer), null, 'forgotten in time');
  await assert.rejects(explore({ resume: RESUME, offer: 'Xyz', llm: async () => ({ text: '{"requirements":[]}' }), cache }), /nothing listed/);
  await assert.rejects(explore({ resume: { basics: {} }, offer, llm, cache }), /resume/);
});

const { search } = (() => { const context = { globalThis: {} }; runInNewContext(readFileSync(new URL('../web/search.js', import.meta.url), 'utf8'), context); return context.globalThis; })();
const memory = (full = false) => { const map = new Map(); return { getItem: (key) => map.get(key) ?? null, setItem: (key, value) => { if (full) throw new Error('full'); map.set(key, value); }, removeItem: (key) => map.delete(key) }; };
const plain = (value) => JSON.parse(JSON.stringify(value));
const DAY = 24 * 3600_000;

test('what is kept: one entry per CV, a corrupt or refused storage said', () => {
  const run = (title) => ({ title, score: 80, lang: 'fr', resume: RESUME, page: { name: 'K' } });
  let kept = search.withRun(null, 'a', run('Un'), 1);
  kept = search.withRun(kept, 'b', run('Deux'), 2);
  kept = search.withRun(kept, 'a', run('Un bis'), 3);
  assert.deepEqual(plain(kept.applications.map(({ id, title, status }) => [id, title, status])), [['a', 'Un bis', 'todo'], ['b', 'Deux', 'todo']]);
  const storage = memory();
  assert.equal(search.save(storage, kept), true);
  assert.deepEqual(plain(search.load(storage)), plain(kept));
  assert.equal(search.save(memory(true), kept), false);
  storage.setItem(search.KEY, '{broken');
  assert.equal(search.load(storage), null);
});

test('a follow-up is due a week after the sending, never once answered', () => {
  const kept = search.withStatus(search.withRun(null, 'a', { title: 'Comptable', lang: 'fr', resume: RESUME, follow_up: 'Envoyée le {date}.' }, 0), 'a', 'sent', 0);
  const [entry] = kept.applications;
  assert.equal(search.due(entry, 6 * DAY), false);
  assert.equal(search.due(entry, 7 * DAY), true);
  assert.equal(search.due(search.withStatus(kept, 'a', 'interview').applications[0], 30 * DAY), false);
  const noon = { ...entry, sentAt: 12 * 3600_000 };
  assert.equal(search.followUp(noon), 'Envoyée le 01/01/1970.');
  assert.equal(search.followUp({ ...noon, lang: 'en' }), 'Envoyée le 1970-01-01.');
});

const STATUS = { profile: { name: 'Demo', skills: 3 }, router: { up: true }, models: {}, layout: {}, public: true, service: true, invited: true, invite: 'valid', invite_left: 2, invite_quota: 3, can_generate: true };
const OFFER = (name) => `${name}\n${'Nous recherchons une personne pour ce poste, avec des missions et un profil décrits ici. '.repeat(3)}`;

test('keeping a CV, comparing offers, then making one: no file sent again', async () => {
  const localStorage = memory();
  const posts = [];
  const done = { id: 'j1', title: 'Comptable', status: 'done', steps: [], service: true, fit: { score: 80, verdict: 'good', rationale: '' }, headline: 'Comptable', summary: [], requirements: [], verification: [], flags: [], older: [], files: ['cv.pdf'], elapsed_ms: 1 };
  const page = loadPage(async (path, init) => {
    if (path === '/api/status') return { body: STATUS };
    if (path === '/api/jobs/j1/keep') return { body: { title: 'Comptable', score: 80, lang: 'fr', resume: RESUME, page: { name: 'Karim' } } };
    if (path === '/api/jobs/j1') return { body: done };
    if (init?.method === 'POST') {
      const body = JSON.parse(init.body);
      posts.push([path, body]);
      if (path === '/api/explore') return body.offer.startsWith('Loin') ? { body: { score: 5, total: 4, covered: [], near: [], missing: ['Kafka'] } } : { body: { score: 60, total: 4, covered: ['a', 'b'], near: ['c'], missing: ['SAP'] } };
      return { status: 202, body: [] };
    }
    return { body: [done] };
  }, { localStorage });
  page.$('source-files').files = [];
  await page.settle();
  const walk = (node) => [node, ...(node.childNodes ?? []).flatMap(walk)];
  const press = async (root, label) => { walk(page.$(root)).find((node) => node.tagName === 'BUTTON' && node.textContent === label).click(); await page.settle(); };
  assert.equal(page.$('search-card').hidden, true, 'nothing is kept before they say so');
  assert.equal(localStorage.getItem(search.KEY), null);
  await press('jobs', 'Garder mon profil et ce CV dans ce navigateur');
  assert.equal(page.$('search-card').hidden, false);
  assert.match(page.$('search-rows').textContent, /Comptable80\/100/);
  for (const name of ['Loin', 'Proche']) {
    page.$('paste').value = OFFER(name);
    page.$('add').click();
  }
  assert.equal(page.$('compare').hidden, false);
  page.$('compare').click();
  await page.settle();
  assert.deepEqual(posts.map(([path, body]) => [path, body.resume.basics.name]), [['/api/explore', 'Karim Exemple'], ['/api/explore', 'Karim Exemple']]);
  assert.match(page.$('compare-rows').textContent, /^Proche.*À tenter d’abord.*2 des 4.*Loin.*Loin de ton CV.*Kafka/s);
  await press('compare-rows', 'Faire ce CV');
  assert.equal(page.$('offers-error').textContent, '');
  const [path, body] = posts.at(-1);
  assert.equal(path, '/api/jobs');
  assert.deepEqual([body.offers.length, body.offers[0].text.startsWith('Proche'), body.sources.map(({ name }) => name)], [1, true, ['profil.json']]);
  assert.equal(JSON.parse(Buffer.from(body.sources[0].data, 'base64')).basics.name, 'Karim Exemple');
  assert.equal(page.$('offers').childNodes.length, 1, 'the other offer waits');
  page.$('forget').click();
  assert.equal(localStorage.getItem(search.KEY), null);
  assert.equal(page.$('search-card').hidden, true);
  page.close();
});

const CODE = 'c'.repeat(24);
const roomy = { service: true, perVisitorPerHour: 20, perDay: 50, maxQueued: 20, invites: () => ({ [CODE]: { label: 'Sam D.' } }), status: statusWith(MENU) };

test('comparing an offer: invited visitors only, bounded, uncounted when it fails, and no CV used', async (t) => {
  let broken = null;
  const asked = [];
  const app = await startPublic(t, { ...roomy, explorePerInvite: 2, explore: async (given) => {
    asked.push(given);
    if (broken) throw new Error(broken);
    return { score: 50, total: 2, covered: ['a'], near: [], missing: ['b'] };
  } });
  const body = { resume: RESUME, offer: PUBLIC_OFFER('Comptable') };
  const stranger = await app.visit('203.0.113.9', '/');
  assert.equal((await stranger.post('/api/explore', body)).status, 403);
  const guest = await app.visit('203.0.113.10', `/?i=${CODE}`);
  for (const wrong of [{ ...body, offer: 'bonjour' }, { ...body, offer: 7 }, { offer: body.offer }, { ...body, resume: { x: 'y'.repeat(200_001) } }]) assert.equal((await guest.post('/api/explore', wrong)).status, 400);
  assert.equal(asked.length, 0, 'nothing refused reaches the model');
  broken = 'quota of Karim Exemple';
  const failed = await guest.post('/api/explore', body);
  assert.equal(failed.status, 502);
  assert.ok(!failed.text.includes('Karim'), 'the reason is not sent');
  broken = null;
  assert.deepEqual([(await guest.post('/api/explore', body)).status, (await guest.post('/api/explore', body)).status, (await guest.post('/api/explore', body)).status], [200, 200, 429]);
  assert.equal(JSON.parse((await guest.get('/api/status')).text).invite_left, 3, 'no CV is used');
});

test('what may be kept is the visitor’s own finished CV, to them alone', async (t) => {
  const profile = fromJsonResume(RESUME);
  const app = await startPublic(t, { ...roomy, tailor: async ({ offer }) => ({ ...fakeResult(offer), profile, analysis: { language: 'fr', fit: { score: 72 } }, page: { name: 'Karim' } }) });
  const guest = await app.visit('203.0.113.11', `/?i=${CODE}`);
  const [job] = JSON.parse((await guest.post('/api/jobs', { offers: [{ title: 'Comptable', text: PUBLIC_OFFER('Comptable') }], sources: [{ name: 'cv.txt', data: 'QUJD' }] })).text);
  await finished(guest, job.id, 'done');
  const kept = JSON.parse((await guest.get(`/api/jobs/${job.id}/keep`)).text);
  assert.deepEqual([kept.title, kept.score, kept.lang, kept.resume.basics.name, kept.page.name], ['Comptable', 72, 'fr', 'Karim Exemple', 'Karim']);
  assert.match(kept.follow_up, /« Comptable », envoyée le \{date\}[\s\S]*Karim Exemple$/);
  const other = await app.visit('203.0.113.12', `/?i=${CODE}`);
  assert.equal((await other.get(`/api/jobs/${job.id}/keep`)).status, 404);
});
