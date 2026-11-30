// 2026-11-30 (a walk-through as a stranger arriving from a LinkedIn message):
// the public page speaks to the visitor, not to the owner. No backend name,
// billing note or router state; an unavailable model is not offered; what they
// get, how long it takes and what happens to their data is said where they
// give their profile; every error says what to do next.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadPage } from './fixtures/page.js';

const web = (name) => readFileSync(new URL(`../web/${name}`, import.meta.url), 'utf8');
const BASE = { profile: { name: 'Alex Martin', skills: 12 }, router: { up: true }, layout: { word: true }, public: true };
const INVITED = { ...BASE, service: true, invited: true };
const OFFER = 'Ingénieur SRE\nContexte\nPlateforme de paiement.\nMissions principales\nExploiter Kubernetes.';

const walk = (node) => [node, ...(node.childNodes ?? []).flatMap(walk)];
// The minimal DOM knows elements by id, not the page's static text: that is read from the HTML.
const staticOf = (id) => web('index.html').match(new RegExp(`<(\\w+)[^>]*id="${id}"[^>]*>([\\s\\S]*?)</\\1>`))?.[2] ?? '';
const links = (root) => walk(root).filter((node) => node.tagName === 'A').map((node) => node.attributes.href ?? node.href);

/** A finished job as GET /api/jobs/:id returns it. */
const detail = (extra = {}) => ({
  id: 'j1', title: 'Senior SRE', status: 'done', steps: [], error: null,
  fit: { score: 72, verdict: 'good', qualification: { level: 'partial', gaps: [] }, rationale: '' },
  headline: 'Senior SRE', summary: ['SRE.'], requirements: [], verification: [], flags: [], older: [],
  repairs: [], backend: 'claude-haiku', attempts: 1, via: 'vm', model: 'auto', elapsed_ms: 54000, layout: null, ats: null, skipped: null, files: ['cv.pdf', 'cv.docx'], ...extra,
});

/** The page over a server with this status; `jobs` may be a function of the call count. */
function pageWith(status, { jobs = [], details = {}, post } = {}) {
  let calls = 0;
  return loadPage(async (path, init) => {
    if (path === '/api/status') return { body: status };
    if (path === '/api/jobs' && init?.method === 'POST') return post ? post(JSON.parse(init.body)) : { status: 202, body: [] };
    if (path === '/api/jobs') {
      calls += 1;
      return { body: typeof jobs === 'function' ? jobs(calls) : jobs };
    }
    const id = path.match(/^\/api\/jobs\/([^/]+)$/)?.[1];
    if (id && details[id]) return { body: details[id] };
    return { status: 404, body: { error: 'not found' } };
  });
}

test('invitee: the sample button shows the demo on the stored profile, never a refusal for a missing file', async () => {
  const page = pageWith(INVITED);
  await page.settle();
  assert.equal(page.$('sources-panel').hidden, false, 'an invitee starts on their own profile');
  page.$('sample').click();
  await page.settle();
  assert.equal(page.$('sources-panel').hidden, true, 'the sample runs on the stored profile');
  assert.equal(page.$('tab-stored').attributes['aria-selected'], 'true');
  assert.equal(page.$('sample-note').hidden, false);
  assert.match(page.$('sample-note').textContent, /Exemple sur le profil de Alex Martin/);
  assert.doesNotMatch(page.$('offers-error').textContent, /Génération refusée/);
  page.close();
});

test('public: the model menu is never shown; nothing can answer, one plain sentence', async () => {
  const shown = pageWith(BASE);
  await shown.settle();
  assert.equal(shown.$('model-row').hidden, true);
  assert.equal(shown.$('service-note').hidden, true);
  shown.close();
  for (const status of [{ ...BASE, can_generate: false }, { ...BASE, models: { default: null, options: { auto: { available: false, note: 'routeur injoignable' } } } }]) {
    const page = pageWith(status);
    await page.settle();
    assert.equal(page.$('model-row').hidden, true);
    assert.equal(page.$('service-note').hidden, false);
    assert.match(page.$('service-note').textContent, /Service momentanément saturé, réessaie dans quelques minutes/);
    assert.equal(page.$('generate').disabled, true);
    page.close();
  }
  const owner = pageWith({ ...BASE, public: false });
  await owner.settle();
  assert.equal(owner.$('model-row').hidden, false, 'the owner keeps the menu');
  owner.close();
});

test('public: where the visitor gives their profile, a short factual data line links the privacy notice', async () => {
  const page = pageWith(INVITED);
  await page.settle();
  assert.equal(page.$('sources-privacy').hidden, false);
  const line = staticOf('sources-privacy');
  assert.match(line, /Ton fichier est lu puis effacé/);
  assert.match(line, /supprimé au bout de 30 min/);
  assert.match(line, /fournisseur d’IA/);
  assert.match(line, /<a href="\/privacy\.html"/);
  assert.ok(links(page.$('foot-profile')).includes('/privacy.html'), 'the footer links it too');
  for (const id of ['sources-help', 'foot-owner']) assert.doesNotMatch(page.$(id).textContent, /rien n’est conservé|rien de conservé|facturation au token/, id);
  page.close();
  assert.equal(web('index.html').match(/id="sources-privacy"[^>]*>/)?.[0].includes('hidden'), true, 'the owner page shows no visitor notice');
});

test('invitee: a candidate pitch, the recruiter one and the owner pill out of sight', async () => {
  const page = pageWith(INVITED);
  await page.settle();
  assert.equal(page.$('pitch-candidate').hidden, false);
  assert.equal(page.$('pitch-recruiter').hidden, true);
  assert.equal(page.$('status-profile').hidden, true);
  assert.match(staticOf('pitch-candidate'), /3 CV offerts, environ 2 minutes chacun/);
  assert.match(page.$('tab-stored').textContent, /Voir un exemple \(profil de Alex Martin\)/);
  page.close();
  const recruiter = pageWith(BASE);
  await recruiter.settle();
  assert.equal(recruiter.$('pitch-recruiter').hidden, false);
  assert.equal(recruiter.$('pitch-candidate').hidden, true);
  recruiter.close();
});

test('invitee: the runs left, and a dead invitation link said at once', async () => {
  const page = pageWith({ ...INVITED, invite_left: 2, invite_quota: 3 });
  await page.settle();
  assert.equal(page.$('invite-left').hidden, false);
  assert.match(page.$('invite-left').textContent, /3 CV offerts · 2 restants/);
  page.close();
  const dead = pageWith({ ...BASE, service: true, invited: false, invite: 'invalid' });
  await dead.settle();
  assert.equal(dead.$('invite-note').hidden, false);
  assert.match(dead.$('invite-note').textContent, /Ce lien d’invitation n’est plus valable : demande-en un nouveau à Alex sur LinkedIn/);
  dead.close();
});

test('public: reading the profile is a step of its own, and the wait is said', async () => {
  const page = pageWith(INVITED, { jobs: [{ id: 'j1', title: 'SRE', status: 'running', steps: [{ step: 'sources' }], service: true }] });
  await page.settle();
  const text = page.$('jobs').textContent;
  assert.match(text, /Lecture de ton profil/);
  assert.match(text, /Compte 1 à 3 minutes ; tu peux laisser l’onglet ouvert/);
  page.close();
});

test('public: a visitor CV says it is deleted in 30 min, and once expired offers no dead download', async () => {
  const done = { id: 'j1', title: 'SRE', status: 'done', steps: [], error: null, service: true };
  const page = pageWith(INVITED, { jobs: (n) => [n === 1 ? done : { ...done, status: 'expired' }], details: { j1: detail({ service: true }) } });
  await page.settle();
  assert.match(page.$('jobs').textContent, /Télécharge-le maintenant : il est effacé dans 30 min/);
  assert.ok(links(page.$('jobs')).includes('/api/jobs/j1/files/cv.pdf'));
  await page.tick();
  const text = page.$('jobs').textContent;
  assert.match(text, /expiré : CV supprimé pour ta confidentialité/);
  assert.doesNotMatch(text, /expired/);
  assert.ok(!links(page.$('jobs')).some((href) => String(href).startsWith('/api/jobs/')), 'no download left');
  page.close();
});

test('public: a failed run says whose fault and what next; the owner keeps the raw error', async () => {
  const failed = (error) => [{ id: 'j1', title: 'SRE', status: 'failed', steps: [], error, service: true }];
  const cases = [
    ['service', /Service IA indisponible, ton CV offert n’est pas décompté : réessaie dans 5 min/],
    ['source', /Ton fichier n’a pas pu être lu : essaie le PDF LinkedIn/],
    ['offer', /L’offre n’a pas pu être lue/],
    ['échec', /La génération a échoué : réessaie dans quelques minutes/],
  ];
  for (const [error, expected] of cases) {
    const page = pageWith(INVITED, { jobs: failed(error) });
    await page.settle();
    assert.match(page.$('jobs').textContent, expected, error);
    page.close();
  }
  const owner = pageWith({ ...BASE, public: false }, { jobs: failed('router at http://127.0.0.1:1 refused') });
  await owner.settle();
  assert.match(owner.$('jobs').textContent, /router at http:\/\/127\.0\.0\.1:1 refused/);
  owner.close();
});

test('public: no score threshold to understand, a CV is always made (threshold 0)', async () => {
  const posted = [];
  const page = pageWith(INVITED, { post: (body) => { posted.push(body); return { status: 202, body: [] }; } });
  await page.settle();
  assert.equal(page.$('threshold-row').hidden, true);
  assert.doesNotMatch(page.$('sources-help').textContent, /score/);
  page.$('threshold').value = '75';
  page.$('source-files').files = [{ name: 'cv.pdf', size: 3, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer }];
  page.$('paste').value = OFFER;
  page.$('generate').click();
  await page.settle();
  assert.equal(posted[0]?.threshold, 0);
  assert.equal(posted[0]?.sources.length, 1);
  page.close();
});

test('public: generating with no file says what to add, in plain words', async () => {
  const page = pageWith(INVITED);
  await page.settle();
  page.$('source-files').files = [];
  page.$('paste').value = OFFER;
  page.$('generate').click();
  await page.settle();
  assert.match(page.$('offers-error').textContent, /Ajoute ton CV ou le PDF de ton profil LinkedIn, puis Générer/);
  page.close();
});

test('the server’s messages are shown in the page’s language, never a bare HTTP code', async () => {
  for (const [answer, expected] of [
    [{ status: 403, body: { error: 'a missing or wrong CSRF token' } }, /Session expirée : recharge la page/],
    [{ status: 400, body: { error: 'sources: at most 10 files { name, data (base64) }' } }, /10 fichiers au plus, 3 Mo chacun/],
    [{ status: 413, body: {} }, /trop volumineux/],
  ]) {
    const page = pageWith(BASE, { post: () => answer });
    await page.settle();
    page.$('paste').value = OFFER;
    page.$('generate').click();
    await page.settle();
    assert.match(page.$('offers-error').textContent, expected);
    assert.doesNotMatch(page.$('offers-error').textContent, /HTTP \d|CSRF/);
    page.close();
  }
});

test('every French text of the page script goes through t()', () => {
  const app = web('app.js');
  for (const bare of ['`Statut indisponible', '`Suivi interrompu', '`Non fait', "'Qualification inconnue'", ' page(s)`', "prompt('Nouveau nom", "'Classement…'", "'Import…'"]) {
    assert.ok(!app.split(`t(${bare}`).join('').includes(bare), bare);
  }
});

test('public: a result says how long it took, never the backend, the VM or the attempts; the owner keeps all', async () => {
  const jobs = [{ id: 'j1', title: 'SRE', status: 'done', steps: [], error: null }];
  const page = pageWith(BASE, { jobs, details: { j1: detail() } });
  await page.settle();
  const text = page.$('jobs').textContent;
  assert.match(text, /Généré en 54 s/);
  assert.doesNotMatch(text, /claude-haiku|VM|essai\(s\)|Modèle demandé/);
  page.close();
  const owner = pageWith({ ...BASE, public: false }, { jobs, details: { j1: detail() } });
  await owner.settle();
  assert.match(owner.$('jobs').textContent, /Modèle demandé : auto, via la VM · répondu par claude-haiku en 1 essai\(s\), 54 s/);
  owner.close();
});

test('public: the footer speaks to the visitor, with no owner vocabulary', async () => {
  const page = pageWith(BASE);
  await page.settle();
  assert.match(page.$('foot-profile').textContent, /Chaque ligne du CV vient de ton profil, rien n’est inventé/);
  assert.doesNotMatch(page.$('foot-profile').textContent, /v4|lab|jamais/);
  assert.doesNotMatch(page.$('foot-owner').textContent, /token/);
  page.close();
});
