// 6.19: the manual recette in a real browser, through the page a person
// sees: the applications card (sheet 8), the free trials (sheet 10), a run
// from the offer to the download, and the add-on (sheet 1). The server is the
// real one; only the model's run is fake.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { completionOf } from '../src/complete.js';
import { applicationKit } from '../src/kit.js';
import { pageData } from '../src/tailor.js';
import { applicationsCsv, cvFile, listApplications, setApplication, STATUSES } from '../src/applications.js';
import { fakeResult, INVITES, MENU, PUBLIC_OFFER, start, startPublic, statusWith } from './server-harness.js';
import { CHROMIUM, httpsFront, openBrowser, required, skip } from './fixtures/browser.js';

const HOST = 'cv.example.org';
const [CODE] = Object.keys(INVITES);
const options = { skip, timeout: 90_000 };
const temporary = (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'itsacv-e2e-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
};

test('a real browser is there where it must be', { skip: !required && 'only where BROWSER_REQUIRED=1' }, () => {
  assert.ok(CHROMIUM);
});

test('sheet 8: an application is followed in the browser: status, note, filter, week, CSV, files', options, async (t) => {
  const out = temporary(t);
  for (const [run, title] of [['20261120-090000-ingenieur-sre', 'Ingénieur SRE'], ['20261122-100000-devops', 'DevOps AWS']]) {
    mkdirSync(join(out, run));
    writeFileSync(join(out, run, 'analysis.json'), JSON.stringify({ fit: { score: 80, verdict: 'good' }, requirements: [] }));
    writeFileSync(join(out, run, 'title.txt'), `${title}\n`);
    writeFileSync(join(out, run, 'cv.pdf'), '%PDF-fake');
  }
  const app = await start({ applications: { list: () => listApplications(out), set: (run, change) => setApplication(out, run, change), file: (run, name) => cvFile(out, run, name), draft: (run, lang) => `draft in ${lang}` } });
  t.after(() => { app.server.closeAllConnections(); app.server.close(); });
  const browser = await openBrowser(t);
  const page = await browser.person(app.origin);
  const rows = '[...document.querySelectorAll("#applications-rows tr")]';
  await page.until(`${rows}.length === 2`);
  assert.match(await page.see(`${rows}[0].innerText`), /DevOps AWS/, 'the newest first');
  assert.equal(await page.see(`${rows}[0].querySelector('select').value`), STATUSES[0]);
  await page.fill('#applications-rows tr:first-child select', 'sent');
  await page.fill('#applications-rows tr:first-child input', 'via LinkedIn');
  await page.until('document.querySelector("#applications-rows tr").dataset.status === "sent"');
  await page.see('new Promise((resolve) => setTimeout(resolve, 200))');
  await page.reload();
  await page.until(`${rows}.length === 2`);
  assert.equal(await page.see(`${rows}[0].querySelector('select').value`), 'sent');
  assert.equal(await page.see(`${rows}[0].querySelector('input').value`), 'via LinkedIn');
  assert.match(await page.text('#applications-weekly'), / 1$/, 'this week counts one');
  await page.fill('#applications-filter', 'sent');
  assert.deepEqual(await page.see(`${rows}.filter((row) => row.getClientRects().length).map((row) => row.innerText.includes('DevOps'))`), [true], 'the filter leaves that one in sight');
  // Seen by this test (2026-12-22): the draft button threw, its language was never defined.
  await page.see(`(() => { window.copied = null; navigator.clipboard.writeText = async (text) => { window.copied = text; }; ${rows}[0].querySelector('button').click(); })()`);
  assert.equal(await page.until('window.copied'), 'draft in fr');
  const csv = await page.see('fetch(document.querySelector(\'a[href="/api/applications.csv"]\').href).then((answer) => answer.text())');
  assert.equal(csv.trim(), applicationsCsv(listApplications(out)).trim());
  assert.match(await page.see(`fetch(${rows}[0].querySelector('a.cv-file').href).then((answer) => answer.text())`), /^%PDF/);
});

/** A visitor's way: their CV, an offer, the button. */
async function generate(page, cv, offer) {
  await page.files('#source-files', [cv]);
  await page.see('document.getElementById("source-files").dispatchEvent(new Event("change", { bubbles: true }))');
  await page.fill('#paste', offer);
  await page.until('!document.getElementById("generate").disabled');
  await page.click('#generate');
}

test('sheet 10: an invitation gives three CVs to whoever holds it, the fourth person is told so; none without it', options, async (t) => {
  const app = await startPublic(t, { perDay: 50, perVisitorPerHour: 50, maxQueued: 10, service: true, serviceInviteOnly: true, perInvite: 3, invites: INVITES, status: statusWith(MENU) });
  const front = await httpsFront(t, { host: HOST, port: app.port });
  const browser = await openBrowser(t, { args: front.args });
  const cv = join(temporary(t), 'cv.txt');
  writeFileSync(cv, 'Camille Durand\nAdministratrice PostgreSQL depuis 2015\n');
  for (const left of [2, 1, 0]) {
    const person = await browser.person(`${front.origin}/?i=${CODE}`);
    await person.until('!document.getElementById("invite-left").hidden');
    await generate(person, cv, PUBLIC_OFFER(`Ingénieure de production ${left}`));
    await person.until('document.querySelector("#jobs a[href$=\'cv.pdf\']")');
    assert.match(await person.see('fetch(document.querySelector("#jobs a[href$=\'cv.pdf\']").href).then((answer) => answer.text())'), /^%PDF/);
    await person.reload();
    await person.until(`document.getElementById("invite-left").textContent.includes("${left} restant")`);
  }
  const fourth = await browser.person(`${front.origin}/?i=${CODE}`);
  await fourth.until('!document.getElementById("invite-left").hidden');
  await generate(fourth, cv, PUBLIC_OFFER('Ingénieure de production bis'));
  await fourth.until('/3 CV offerts sont utilisés/.test(document.body.innerText)');
  assert.equal(app.calls.tailored, 3, 'nothing ran for the fourth');
  assert.equal(await fourth.see('document.cookie'), '', 'the visitor’s cookie is out of the page’s reach');

  const stranger = await browser.person(front.origin);
  await stranger.until('!document.getElementById("sources-card").hidden');
  await stranger.click('#tab-sources');
  await generate(stranger, cv, PUBLIC_OFFER('DBA'));
  await stranger.until('/sur invitation/.test(document.body.innerText)');
  await stranger.click('#tab-stored');
  await stranger.until('!document.getElementById("generate").disabled');
  await stranger.click('#generate');
  await stranger.until('document.querySelector("#jobs a[href$=\'cv.pdf\']")');
  assert.equal(app.calls.tailored, 4, 'the owner’s CV stays open to all');
});

test('a run in the browser: the time before, the bar while it goes, hostile text left as text', options, async (t) => {
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  t.after(() => release());
  const app = await startPublic(t, {
    status: statusWith(MENU), service: true,
    tailor: async ({ offer, onStep }) => {
      onStep('listing');
      onStep('analysis', { attempt: 1 });
      await held;
      onStep('layout', { layouts: 1 });
      const result = fakeResult(offer);
      return { ...result, view: { ...result.view, headline: '<img src=x onerror="window.owned=1">', requirements: [{ name: '<script>window.owned=1</script>', importance: 'must', match: 'yes', skills: [], note: '' }] } };
    },
  });
  const front = await httpsFront(t, { host: HOST, port: app.port });
  const page = await (await openBrowser(t, { args: front.args })).person(front.origin);
  await page.until('!document.getElementById("eta-note").hidden');
  assert.match(await page.text('#eta-note'), /Durée estimée : 45 s environ/);
  await page.fill('#paste', PUBLIC_OFFER('SRE'));
  await page.until('!document.getElementById("generate").disabled');
  await page.click('#generate');
  const at = 'Number(document.querySelector("[role=progressbar]")?.getAttribute("aria-valuenow") ?? 0)';
  const first = await page.until(at);
  await page.until(`${at} > ${first}`);
  assert.ok(await page.see('document.querySelector(".progress .fill").getBoundingClientRect().width > 0'), 'the bar is drawn');
  release();
  await page.until('document.querySelector("#jobs a[href$=\'cv.pdf\']")');
  assert.equal(await page.see('document.querySelector("[role=progressbar]")'), null, 'no bar once done');
  assert.ok(await page.see('document.getElementById("jobs").textContent.includes("onerror")'), 'shown as text');
  assert.equal(await page.see('window.owned ?? null'), null, 'never run');
});

const LATIN = /[À-ÿ]/;
test('a phone, in French and in English: the way in, the questions and the CV corrected by hand', options, async (t) => {
  const own = JSON.parse(readFileSync(new URL('./fixtures/profile.synthetic.json', import.meta.url), 'utf8'));
  const analysis = { language: 'fr', fit: { score: 40, verdict: 'partial' }, headline: own.identity.name, summary: [], skill_groups: [], experiences: [], requirements: [{ name: 'Kafka', match: 'no', importance: 'must', kind: 'skill', skills: [] }] };
  const app = await startPublic(t, {
    perDay: 50, perVisitorPerHour: 50, maxQueued: 10, service: true, perInvite: 3, invites: INVITES, status: statusWith(MENU),
    tailor: async ({ offer, prepared }) => {
      const result = fakeResult(offer);
      return { ...result, profile: own, page: pageData(own, analysis), ...(prepared ? {} : { completion: completionOf({ profile: own, analysis }) }), view: { ...result.view, kit: applicationKit(own, analysis, {}) } };
    },
  });
  const front = await httpsFront(t, { host: HOST, port: app.port });
  const browser = await openBrowser(t, { args: front.args });
  const cv = join(temporary(t), 'cv.txt');
  writeFileSync(cv, 'Camille Durand\nAdministratrice PostgreSQL depuis 2015\n');
  for (const lang of ['fr', 'en']) {
    const page = await browser.person(`${front.origin}/?i=${CODE}&lang=${lang}`, { width: 375, height: 740 });
    const narrow = async (where) => assert.ok(await page.see('document.documentElement.scrollWidth <= innerWidth + 1'), `${lang}, ${where}: nothing past the edge`);
    await page.until('!document.getElementById("invite-left").hidden');
    await narrow('the way in');
    await generate(page, cv, PUBLIC_OFFER('SRE'));
    await page.until('document.querySelector(".completion select")');
    await narrow('the CV');
    if (lang === 'en') assert.doesNotMatch(await page.text('.completion'), LATIN);
    await page.fill('.completion select', 'working');
    await page.fill('.completion textarea', 'Deux ans de Kafka en production.');
    await narrow('a question open');
    const sheet = await page.see('document.querySelector("#jobs a[href*=\'cv.html\']").href');
    await page.click('.completion button');
    await page.until('document.querySelectorAll("#jobs a[href$=\'cv.pdf\']").length === 2');
    await page.go(sheet);
    await page.until('document.querySelector("#sheet .headline")');
    await page.click('#edit');
    await page.see('(() => { const node = document.querySelector("#sheet .headline"); if (!node.isContentEditable) throw new Error("not editable"); node.textContent = "Corrected by hand"; node.dispatchEvent(new Event("input", { bubbles: true })); })()');
    await page.click('#edit');
    assert.equal(await page.text('#sheet .headline'), 'Corrected by hand');
    assert.equal(await page.see('document.querySelectorAll("#sheet [contenteditable]").length'), 0);
  }
});

test('sheet 1: the add-on turns the offer of a tab into a CV with the person’s own profile', options, async (t) => {
  const steps = [];
  const app = await startPublic(t, {
    service: true, invites: INVITES, serviceInviteOnly: true, status: statusWith(MENU),
    tailor: async ({ offer, onStep, sources }) => {
      steps.push({ offer, names: sources.map(({ name }) => name) });
      onStep('listing');
      onStep('analysis', { attempt: 1 });
      await new Promise((resolve) => setTimeout(resolve, 1500));
      return fakeResult(offer);
    },
  });
  const offer = PUBLIC_OFFER('Ingénieure de production');
  const front = await httpsFront(t, { host: HOST, port: app.port, pages: { 'jobs.example.com': `<!doctype html><title>Offre</title><nav>Menu</nav><div id="job-details"><pre>${offer}</pre></div>` } });
  const addon = join(temporary(t), 'addon');
  cpSync(new URL('../addon/', import.meta.url), addon, { recursive: true });
  // What a click on the icon and on "Allow" grants: no headless browser shows either.
  const manifest = JSON.parse(readFileSync(join(addon, 'manifest.json'), 'utf8'));
  writeFileSync(join(addon, 'manifest.json'), JSON.stringify({ ...manifest, permissions: [...manifest.permissions, 'tabs'], host_permissions: [`${front.origin}/*`, 'https://jobs.example.com/*'] }));
  const browser = await openBrowser(t, { args: [...front.args, `--load-extension=${addon}`, `--disable-extensions-except=${addon}`] });
  const extensions = await browser.tab('chrome://extensions');
  const id = await extensions.until('new Promise((resolve) => chrome.management.getAll((all) => resolve(all.find(({ name }) => name.startsWith("itsaresume"))?.id)))');
  const settings = await browser.tab(`chrome-extension://${id}/options.html`);
  const profile = join(temporary(t), 'profil.txt');
  writeFileSync(profile, 'Camille Durand\nAdministratrice PostgreSQL\n');
  // What was kept is read first: it would overwrite what is typed.
  await settings.until('document.getElementById("kept").textContent');
  await settings.fill('#site', `${front.origin}/`);
  await settings.fill('#invite', `${front.origin}/?i=${CODE}`);
  await settings.files('#files', [profile]);
  await settings.click('#keep');
  await settings.until('document.getElementById("kept").textContent.includes("profil.txt")');
  await browser.tab('https://jobs.example.com/');
  // The popup in a tab of its own (a real one closes as soon as it loses the
  // focus): the active tab it asks for is the offer's, as from the icon.
  const popup = await browser.tab(`chrome-extension://${id}/popup.html`, `
    const query = chrome.tabs.query.bind(chrome.tabs);
    chrome.tabs.query = (asked) => query(asked.active ? { url: 'https://jobs.example.com/*' } : asked);`);
  await popup.until('!document.getElementById("service").disabled && !document.getElementById("service").hidden');
  await popup.click('#service');
  const going = await popup.until('/CV en préparation… (?!$)/.test(document.getElementById("status").textContent) && document.getElementById("status").textContent');
  assert.doesNotMatch(going, /object|undefined/, going);
  assert.match(going, /Analyse de l’offre · \d+ %/);
  await popup.until('!document.getElementById("pdf").hidden', 20_000);
  assert.match(await popup.see('fetch(document.getElementById("pdf").href).then((answer) => answer.text())'), /^%PDF/);
  assert.match(await popup.text('#status'), /CV prêt/);
  assert.equal(steps.length, 1);
  assert.deepEqual(steps[0].names, ['profil.txt']);
  assert.ok(steps[0].offer.includes('PostgreSQL') && !steps[0].offer.includes('Menu'), 'the offer, not the page around it');
});
