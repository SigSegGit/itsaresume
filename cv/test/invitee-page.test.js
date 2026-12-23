// 2026-11-30 (a walk-through as a stranger arriving from a LinkedIn message):
// the public page speaks to the visitor, not to the owner. No backend name,
// billing note or router state; an unavailable model is not offered; what they
// get, how long it takes and what happens to their data is said where they
// give their profile; every error says what to do next.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadPage } from './fixtures/page.js';
import { PUBLIC_TEXT } from '../src/invitee.js';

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
function pageWith(status, { jobs = [], details = {}, post, lang } = {}) {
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
  }, { lang });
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

test('public: the model menu never shown; nothing can answer, one plain sentence', async () => {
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
  assert.match(line, /le CV généré est supprimé peu après/);
  assert.doesNotMatch(line, /30 min/);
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
  assert.doesNotMatch(staticOf('pitch-candidate'), /\d+ CV offerts/, 'the count is the invitation’s, not written in the page');
  assert.match(page.$('tab-stored').textContent, /Un exemple.*Alex Martin/);
  page.close();
  const recruiter = pageWith(BASE);
  await recruiter.settle();
  assert.equal(recruiter.$('pitch-recruiter').hidden, false);
  assert.equal(recruiter.$('pitch-candidate').hidden, true);
  recruiter.close();
});

test('invitee: the runs left, and a dead invitation link said at once', async () => {
  const page = pageWith({ ...INVITED, invite_left: 4, invite_quota: 5 });
  await page.settle();
  assert.equal(page.$('invite-left').hidden, false);
  assert.match(page.$('invite-left').textContent, /5 CV offerts · 4 restants/);
  assert.match(page.$('pitch-quota').textContent, /^5 CV offerts, environ 2 minutes chacun/, 'the pitch counts what the invitation gives (--per-invite)');
  page.close();
  // No first name to fall back on (an unreadable profile): the channel the link came by.
  for (const profile of [BASE.profile, { error: 'unreadable' }]) {
    const dead = pageWith({ ...BASE, profile, service: true, invited: false, invite: 'invalid' });
    await dead.settle();
    assert.equal(dead.$('invite-note').hidden, false);
    assert.match(dead.$('invite-note').textContent, /Ce lien d’invitation n’est plus valable : pour en avoir un nouveau, réponds au message LinkedIn qui t’a envoyé le lien/);
    assert.doesNotMatch(dead.$('invite-note').textContent, /ce candidat/);
    dead.close();
  }
});

test('public: reading the profile, a step of its own, and the wait said', async () => {
  const page = pageWith(INVITED, { jobs: [{ id: 'j1', title: 'SRE', status: 'running', steps: [{ step: 'sources' }], service: true }] });
  await page.settle();
  const text = page.$('jobs').textContent;
  assert.match(text, /Lecture de ton profil/);
  assert.match(text, /Compte 1 à 3 minutes ; tu peux laisser l’onglet ouvert/, 'no estimate yet: the usual range');
  page.close();
  // The server's estimate (eta_s, or wait_s while the local model wakes), in minutes.
  for (const [extra, expected] of [[{ eta_s: 400 }, /Compte environ 7 min ; tu peux laisser l’onglet ouvert/], [{ eta_s: null, wait_s: 360 }, /Compte environ 6 min/]]) {
    const slow = pageWith({ ...INVITED, ...extra }, { jobs: [{ id: 'j1', title: 'SRE', status: 'queued', steps: [], service: true }] });
    await slow.settle();
    assert.match(slow.$('jobs').textContent, expected);
    assert.doesNotMatch(slow.$('jobs').textContent, /1 à 3 minutes/);
    slow.close();
  }
});

test('public: a visitor CV says when it goes, and once expired offers no dead download', async () => {
  const done = { id: 'j1', title: 'SRE', status: 'done', steps: [], error: null, service: true };
  const page = pageWith(INVITED, { jobs: (n) => [n === 1 ? done : { ...done, status: 'expired' }], details: { j1: detail({ service: true }) } });
  await page.settle();
  assert.match(page.$('jobs').textContent, /Télécharge-le maintenant : il sera effacé sous peu pour ta confidentialité/);
  assert.doesNotMatch(page.$('jobs').textContent, /30 min/, 'the time to live is the server’s, not the page’s');
  assert.ok(links(page.$('jobs')).includes('/api/jobs/j1/files/cv.pdf'));
  await page.tick();
  const text = page.$('jobs').textContent;
  assert.match(text, /expiré : CV supprimé pour ta confidentialité/);
  assert.match(text, /Ce CV a été supprimé pour ta confidentialité : relance la génération/);
  assert.doesNotMatch(text, /expired|30 min/);
  assert.ok(!links(page.$('jobs')).some((href) => String(href).startsWith('/api/jobs/')), 'no download left');
  page.close();
});

test('public: a failed run says whose fault and what next; the owner keeps the raw error', async () => {
  // The server's contract (src/view.js): error stays 'échec', the category and the refund ride in `failure`.
  const failed = (failure) => [{ id: 'j1', title: 'SRE', status: 'failed', steps: [], error: 'échec', service: true, ...(failure ? { failure } : {}) }];
  const FREE = /Ce CV offert n’est pas décompté/;
  const cases = [
    [{ kind: 'service', refunded: true }, /Service IA indisponible : réessaie dans 5 min/, true],
    [{ kind: 'service', refunded: false }, /Service IA indisponible : réessaie dans 5 min/, false],
    [{ kind: 'source', refunded: true }, /Ton fichier n’a pas pu être lu : essaie le PDF LinkedIn/, true],
    [{ kind: 'offer', refunded: true }, /L’offre n’a pas pu être lue/, true],
    [null, /La génération a échoué : réessaie dans quelques minutes/, false],
  ];
  for (const [failure, expected, free] of cases) {
    const page = pageWith(INVITED, { jobs: failed(failure) });
    await page.settle();
    const text = page.$('jobs').textContent;
    assert.match(text, expected, JSON.stringify(failure));
    assert.equal(FREE.test(text), free, `refunded: ${failure?.refunded}`);
    page.close();
  }
  const owner = pageWith({ ...BASE, public: false }, { jobs: [{ ...failed(null)[0], error: 'router at http://127.0.0.1:1 refused' }] });
  await owner.settle();
  assert.match(owner.$('jobs').textContent, /router at http:\/\/127\.0\.0\.1:1 refused/);
  owner.close();
});

test('public: no score threshold to understand, a CV always made (threshold 0)', async () => {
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
  // A recruiter reads the owner's CV: the candidate's profile, never "ton profil".
  const page = pageWith(BASE);
  await page.settle();
  assert.match(page.$('foot-profile').textContent, /Chaque ligne du CV vient du profil du candidat, rien n’est inventé/);
  assert.doesNotMatch(page.$('foot-profile').textContent, /v4|lab|jamais|ton profil/);
  assert.doesNotMatch(page.$('foot-owner').textContent, /token/);
  page.close();
  const invitee = pageWith(INVITED);
  await invitee.settle();
  assert.match(invitee.$('foot-profile').textContent, /Chaque ligne du CV vient de ton profil, rien n’est inventé/);
  invitee.close();
});

test('the English page shows in English every refusal the public server writes in French', async () => {
  const said = [
    PUBLIC_TEXT.session,
    PUBLIC_TEXT.sources,
    PUBLIC_TEXT.threshold,
    PUBLIC_TEXT.offer(60000),
    PUBLIC_TEXT.invite,
    PUBLIC_TEXT.used(4),
    PUBLIC_TEXT.expired(45 * 60_000),
    'Une comparaison porte sur le profil du propriétaire, pas sur le tien.',
    'Ce texte ne ressemble pas à une offre d’emploi (entre 200 et 60000 caractères) : colle le texte d’une offre.',
    'Trop de demandes : accès suspendu pour 12 h.',
    'Au plus 40 CV par heure et par visiteur : réessaie plus tard.',
    'Le plafond de 150 CV par jour est atteint aujourd’hui : réessaie demain.',
    'Trop de CV en cours de génération : réessaie dans quelques minutes.',
  ];
  for (const error of said) {
    const page = pageWith(BASE, { post: () => ({ status: 400, body: { error } }), lang: 'en' });
    await page.settle();
    page.$('paste').value = OFFER;
    page.$('generate').click();
    await page.settle();
    const shown = page.$('offers-error').textContent;
    assert.ok(shown.length > 0, error);
    assert.doesNotMatch(shown, /[éèêàùçô]|\b(?:ton|tes|le|la|les|une|pour)\b/, `${error} -> ${shown}`);
    const digits = shown.replace(/[\s, ]/g, '');
    for (const number of error.replace(/[\s ]/g, '').match(/\d+/g) ?? []) assert.ok(digits.includes(number), `${number} kept in ${shown}`);
    page.close();
  }
});

test('a thin offer is said with its result, as a warning, never a refusal (2026-12-01)', async () => {
  const thin = { id: 'j1', title: 'SRE', status: 'done', steps: [], error: null, thin: true };
  const page = pageWith(BASE, { jobs: [thin], details: { j1: detail({ thin: true }) } });
  await page.settle();
  assert.match(page.$('jobs').textContent, /Offre succincte : le CV et le score s’appuient sur peu d’éléments/);
  page.close();
  const full = pageWith(BASE, { jobs: [{ ...thin, thin: undefined }], details: { j1: detail() } });
  await full.settle();
  assert.doesNotMatch(full.$('jobs').textContent, /Offre succincte/);
  full.close();
});

test('the profile is step 1, a plain choice between my CV and a sample, then the offer and the CVs (2026-12-01)', async () => {
  const html = web('index.html');
  assert.match(staticOf('profile-title'), /class="step">1</);
  assert.match(staticOf('offers-title'), /class="step">2</);
  assert.match(staticOf('jobs-title'), /class="step">3</);
  assert.ok(html.indexOf('id="tab-sources"') < html.indexOf('id="tab-stored"'), 'my own CV comes first');
  const css = web('style.css');
  assert.match(css, /#sources-card\s*\{[^}]*grid-column:\s*1\s*\/\s*-1/, 'the profile card spans the page, the steps below it');
  assert.match(css, /\.grid\s*\{[^}]*align-items:\s*start/, 'a card is as tall as its content');
  const page = pageWith(INVITED);
  await page.settle();
  assert.match(page.$('tab-sources').textContent, /Mon CV/);
  assert.match(page.$('tab-stored').textContent, /Un exemple/);
  assert.match(page.$('tab-stored').textContent, /Alex Martin/);
  assert.doesNotMatch(page.$('tab-stored').textContent + page.$('tab-sources').textContent, /ce candidat|Mon propre profil/);
  page.close();
  const nameless = pageWith({ ...INVITED, profile: { skills: 3 } });
  await nameless.settle();
  assert.doesNotMatch(nameless.$('tab-stored').textContent, /ce candidat|undefined/);
  assert.match(nameless.$('tab-stored').textContent, /Un exemple/);
  nameless.close();
});

/* ---------- 6.23 to 6.25: a better CV, what goes with it, a second try ---------- */

const OWN = { ...INVITED, invite: 'valid', invite_left: 2, invite_quota: 3, can_generate: true };
const COMPLETION = { questions: [{ id: 'q1', asked: 'Kafka', must: true }, { id: 'q2', asked: 'Snowflake', must: false }], experiences: [{ id: 'job-1', label: 'SRE — Exemple' }] };
const find = (page, tag, text) => walk(page.$('jobs')).find((node) => node.tagName === tag && node.textContent.includes(text));

test('the page asks what the CV misses and sends only what the person claims', async () => {
  const posts = [];
  const jobs = [{ id: 'j1', title: 'SRE', status: 'done', steps: [], service: true }];
  const page = loadPage(async (path, init) => {
    if (path === '/api/status') return { body: OWN };
    if (init?.method === 'POST') { posts.push([path, JSON.parse(init.body)]); jobs.push({ id: 'j2', title: 'SRE', status: 'failed', steps: [], service: true, failure: { kind: 'service' } }); return { status: 202, body: { id: 'j2' } }; }
    if (path === '/api/jobs') return { body: jobs };
    return { body: detail({ service: true, completion: COMPLETION, before: 40 }) };
  });
  await page.settle();
  const send = find(page, 'BUTTON', 'Refaire mon CV');
  send.click();
  await page.settle();
  assert.match(page.$('jobs').textContent, /Réponds « oui » à une question au moins/);
  assert.equal(posts.length, 0);
  assert.match(page.$('jobs').textContent, /Score avant tes réponses : 40 ; maintenant : 72/);
  const [level, where] = walk(page.$('jobs')).filter((node) => node.tagName === 'SELECT' && !node.id);
  const said = walk(page.$('jobs')).find((node) => node.tagName === 'TEXTAREA');
  level.value = 'working';
  level.dispatch('change');
  where.value = 'job-1';
  said.value = 'Deux ans de Kafka en production.';
  send.click();
  await page.settle();
  assert.deepEqual(posts, [['/api/jobs/j1/complete', { answers: [{ id: 'q1', level: 'working', where: 'job-1', said: 'Deux ans de Kafka en production.' }] }]]);
  // Seen by hand, 2026-12-23: asleep for a minute once a CV was ready, the page showed the next one that late.
  assert.match(page.$('jobs').textContent, /L’IA n’a pas répondu|réessaie/i, 'the new run is seen at once, no timer needed');
  assert.ok(find(page, 'BUTTON', 'Refaire mon CV'), 'it failed: the question is due again');
  page.close();
});

test('the page shows the message to the recruiter and the interview sheet', async () => {
  const kit = { message: 'Bonjour,\nVotre offre', interview: [{ name: 'Linux', must: true, match: 'yes', proof: 'Dix ans de Linux.', skills: ['Linux'] }, { name: 'Kafka', must: false, match: 'no', proof: null, skills: [] }] };
  const page = pageWith(OWN, { jobs: [{ id: 'j1', title: 'SRE', status: 'done', steps: [], service: true }], details: { j1: detail({ service: true, kit }) } });
  await page.settle();
  assert.equal(walk(page.$('jobs')).find((node) => node.tagName === 'TEXTAREA' && node.className === 'message').value, kit.message);
  assert.match(page.$('jobs').textContent, /Linux \(requis\) : Raconte : « Dix ans de Linux\. »/);
  assert.match(page.$('jobs').textContent, /Kafka : Ton CV n’en dit rien/);
  page.close();
});

test('a failed run starts again from its button; a file to change gives the offer back and waits', async () => {
  for (const [kind, label, said, reposted] of [['service', 'Réessayer maintenant', /./, true], ['scan', 'Reprendre cette offre', /Ton PDF est une image/, false]]) {
    let jobs = [];
    const posts = [];
    const page = pageWith(OWN, { jobs: () => jobs, post: (body) => {
      posts.push(body);
      jobs = [{ id: `f${posts.length}`, title: 'SRE', status: posts.length === 1 ? 'failed' : 'queued', steps: [], service: true, failure: { kind } }];
      return { status: 202, body: jobs };
    } });
    await page.settle();
    page.$('source-files').files = [{ name: 'cv.txt', size: 3, arrayBuffer: async () => new Uint8Array([65, 66, 67]).buffer }];
    page.$('source-files').dispatch('change');
    page.$('paste').value = OFFER;
    page.$('paste').dispatch('input');
    await page.settle();
    page.$('generate').click();
    await page.settle();
    await page.tick();
    assert.equal(posts.length, 1, kind);
    assert.match(page.$('jobs').textContent, said);
    find(page, 'BUTTON', label).click();
    await page.settle();
    assert.equal(posts.length, reposted ? 2 : 1, kind);
    if (reposted) assert.equal(posts[1].offers[0].text, posts[0].offers[0].text, 'the same offer');
    else assert.equal(page.$('offers').childNodes.length, 1, 'the offer is back');
    page.close();
  }
});

test('CVs made on another device are explained, not missing', async () => {
  const page = pageWith({ ...OWN, invite_elsewhere: true });
  await page.settle();
  assert.equal(page.$('invite-note').hidden, false);
  assert.match(page.$('invite-note').textContent, /sur un autre appareil/);
  page.close();
});
