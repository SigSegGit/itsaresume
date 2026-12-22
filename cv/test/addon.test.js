// 4.6 (ADR-12): the add-on reads only what the user shows it, on a click.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { offerText } from '../addon/extract.js';

const manifest = JSON.parse(readFileSync(new URL('../addon/manifest.json', import.meta.url), 'utf8'));

test('4.6: the add-on asks for the active tab on a click, nothing in the background', () => {
  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual([...manifest.permissions].sort(), ['activeTab', 'scripting', 'storage']);
  assert.equal(manifest.host_permissions, undefined, 'no site read without a click');
  assert.equal(manifest.background, undefined);
  assert.equal(manifest.content_scripts, undefined);
});

const page = ({ selection = '', blocks = {}, body = '' }) => ({
  getSelection: () => ({ toString: () => selection }),
  querySelector: (selector) => (blocks[selector] ? { innerText: blocks[selector] } : null),
  body: { innerText: body },
});

test('4.6: the selection first, else the job description block, else the page', () => {
  assert.equal(offerText(page({ selection: '  Senior SRE  ', blocks: { '#job-details': 'x' } })), 'Senior SRE');
  assert.equal(offerText(page({ blocks: { '#job-details': 'Platform engineer, Kubernetes.' }, body: 'menu' })), 'Platform engineer, Kubernetes.');
  assert.equal(offerText(page({ body: 'An offer.' })), 'An offer.');
  assert.equal(offerText(page({ body: 'x'.repeat(70000) })).length, 60000, 'cut to what the generator takes');
});

test('4.7: the add-on may reach the generator only through hosts the user grants (optional)', () => {
  assert.deepEqual(manifest.optional_host_permissions, ['http://127.0.0.1/*', 'https://*/*']);
});

// 6.2: service mode. The candidate's profile stays in the browser
// (chrome.storage.local, never sync, never a server but the one run); the
// popup takes the public page's visitor token, posts offer + profile, polls,
// and offers the PDF.
import { progressLine, tokenFromPage, packProfile, serviceJob, jobUrl, pdfUrl, PROFILE_KINDS } from '../addon/service.js';

test('6.2: the visitor token is read from the public page, nothing else', () => {
  const token = 'a'.repeat(48);
  assert.equal(tokenFromPage(`<meta name="csrf-token" content="${token}">`), token);
  assert.equal(tokenFromPage('<meta name="csrf-token" content="__CSRF_TOKEN__">'), null);
  assert.equal(tokenFromPage('<p>maintenance</p>'), null);
});

test('6.2: a profile is packed as the server takes it, and refused otherwise', () => {
  const bytes = (text) => new TextEncoder().encode(text);
  assert.deepEqual(PROFILE_KINDS, ['.zip', '.json', '.pdf', '.docx', '.txt', '.md']);
  assert.deepEqual(packProfile([{ name: 'cv.txt', bytes: bytes('Sam Doe') }]), [{ name: 'cv.txt', data: Buffer.from('Sam Doe').toString('base64') }]);
  const big = new Uint8Array(200000).fill(65);
  assert.equal(packProfile([{ name: 'Basic_LinkedInDataExport.zip', bytes: big }])[0].data, Buffer.from(big).toString('base64'), 'large files survive');
  assert.throws(() => packProfile([]), /aucun fichier/);
  assert.throws(() => packProfile([{ name: 'cv.exe', bytes: bytes('x') }]), /\.exe/);
  assert.throws(() => packProfile([{ name: '../cv.txt', bytes: bytes('x') }]), /nom/);
  assert.throws(() => packProfile([{ name: '.cv.txt', bytes: bytes('x') }]), /nom/);
  assert.throws(() => packProfile(Array.from({ length: 11 }, (_, i) => ({ name: `${i}.txt`, bytes: bytes('x') }))), /10/);
  assert.throws(() => packProfile([{ name: 'cv.pdf', bytes: new Uint8Array(400000) }]), /trop gros/);
});

test('6.2: the request carries the offer, the profile and the token, to the site’s own paths', () => {
  const sources = [{ name: 'cv.txt', data: 'U2Ft' }];
  const { url, init } = serviceJob({ site: 'https://cv.example.org/', token: 't0k', title: 'x'.repeat(100), text: 'Senior SRE', sources });
  assert.equal(url, 'https://cv.example.org/api/jobs');
  assert.equal(init.method, 'POST');
  assert.equal(init.credentials, 'omit', 'the token rides in the header, no cookie');
  assert.deepEqual(init.headers, { 'Content-Type': 'application/json', 'X-CSRF-Token': 't0k' });
  assert.deepEqual(JSON.parse(init.body), { offers: [{ title: 'x'.repeat(80), text: 'Senior SRE' }], sources });
  assert.throws(() => serviceJob({ site: 'http://cv.example.org/', token: 't', title: '', text: 'x', sources }), /https/);
  assert.equal(jobUrl('https://cv.example.org/', 'abc'), 'https://cv.example.org/api/jobs/abc');
  assert.equal(pdfUrl('https://cv.example.org/', 'abc'), 'https://cv.example.org/api/jobs/abc/files/cv.pdf');
});

test('6.2: the profile is kept in chrome.storage.local only, never synced', () => {
  const options = readFileSync(new URL('../addon/options.js', import.meta.url), 'utf8');
  const popup = readFileSync(new URL('../addon/popup.js', import.meta.url), 'utf8');
  assert.match(options, /chrome\.storage\.local\.set\(\{ profile/);
  assert.match(popup, /chrome\.storage\.local\.get\(\['profile'/);
  for (const code of [options, popup]) assert.doesNotMatch(code, /storage\.sync\.\w+\([^)]*profile/);
});

test('the add-on takes the invitation link or its code, and sends the code with the job', async () => {
  const { inviteCode } = await import('../addon/service.js');
  const code = 'a'.repeat(24);
  assert.equal(inviteCode(`https://cv.example.org/?i=${code}`), code);
  assert.equal(inviteCode(`  ${code} `), code);
  assert.equal(inviteCode('https://cv.example.org/'), null);
  assert.equal(inviteCode('not a code'), null);
  const { init } = serviceJob({ site: 'https://cv.example.org/', token: 't', title: 'SRE', text: 'Senior SRE', sources: [], invite: code });
  assert.equal(JSON.parse(init.body).invite, code);
  assert.equal(JSON.parse(serviceJob({ site: 'https://cv.example.org/', token: 't', title: 'SRE', text: 'x', sources: [] }).init.body).invite, undefined);
  const { readFileSync } = await import('node:fs');
  assert.match(readFileSync(new URL('../addon/options.html', import.meta.url), 'utf8'), /<input id="invite"/);
  assert.match(readFileSync(new URL('../addon/popup.js', import.meta.url), 'utf8'), /serviceJob\(\{ site, token, title: tab\.title, text, sources: profile, invite \}\)/);
});

test('the popup says the step and how far, never the raw object (2026-12-22)', () => {
  assert.equal(progressLine({ status: 'running', steps: [{ step: 'listing' }, { step: 'analysis', attempt: 1 }], elapsed_ms: 10_000, eta_ms: 30_000 }), 'CV en préparation… Analyse de l’offre · 30 %');
  assert.equal(progressLine({ status: 'running', steps: [{ step: 'analysis' }], elapsed_ms: 900_000, eta_ms: 30_000 }), 'CV en préparation… Analyse de l’offre · 95 %', 'never done before it is');
  assert.equal(progressLine({ status: 'running', steps: [] }), 'CV en préparation… Démarrage');
  assert.equal(progressLine({ status: 'queued', position: 2 }), 'CV en préparation… (file : 2)');
  assert.equal(progressLine({ status: 'queued', waits_limit: true, starts_in_ms: 61_000 }), 'Limite d’usage de l’IA atteinte : reprise dans 2 min.');
});
