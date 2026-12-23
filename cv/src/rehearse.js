// 6.21: the invited stranger's whole way, played against the real public
// site before a link is sent to anyone: the link opened, a CV file of an
// ordinary size sent with an offer, the wait, the PDF read back. The person
// and the offer are invented; the run is real and spends one CV of the link.

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import PizZip from 'pizzip';
import { pdfText } from './run.js';
import { inviteCode, tokenFromPage } from '../addon/service.js';
import { SAMPLE_OFFER } from '../web/sample-offer.js';
import { linkedInPdf } from './linkedin-pdf.js';
import { PEOPLE } from './rehearsal-people.js';

const NAME = 'Camille Durand';
const LINES = [NAME, 'Ingénieure de production', 'camille.durand@example.org', 'Ingénieure de production chez Exemple Banque, 2019 - 2025',
  'Exploitation de clusters PostgreSQL en production, sauvegardes et restaurations testées.', 'Automatisation des déploiements avec Ansible et Terraform.', 'Supervision avec Prometheus et Grafana, astreinte une semaine sur quatre.',
  'Administratrice systèmes chez Exemple Services, 2015 - 2019', 'Administration de serveurs Linux et support de niveau 2.', 'Compétences : PostgreSQL, Linux, Ansible, Terraform, Prometheus, Grafana, Python, Bash.', 'Anglais courant', 'Master informatique, Université Exemple'];
/** A CV with a photograph: what a person really sends, over what a small limit lets through. */
const PHOTO_BYTES = 900_000;

/** The invented CV, as Word would save it; `photo`: the bytes of its picture, which do not compress. */
export function rehearsalCv(photo = PHOTO_BYTES) {
  const zip = new PizZip();
  zip.file('word/document.xml', `<w:document><w:body>${LINES.map((line) => `<w:p><w:r><w:t>${line}</w:t></w:r></w:p>`).join('')}</w:body></w:document>`);
  let seed = 7;
  zip.file('word/media/image1.jpeg', Buffer.from(Array.from({ length: photo }, () => (seed = (seed * 48271) % 2147483647) & 255)));
  return zip.generate({ type: 'nodebuffer', compression: 'DEFLATE' });
}

/** Who plays it: Camille with a Word file, or one of PEOPLE with their LinkedIn PDF (6.25). */
export function player(as = null) {
  if (as === null) return { name: NAME, offer: SAMPLE_OFFER, lies: ['Kubernetes', 'Kafka'], file: 'cv-camille.docx', cv: rehearsalCv() };
  const person = Object.hasOwn(PEOPLE, as) && PEOPLE[as];
  if (!person) throw new Error(`nobody is called ${as}: ${Object.keys(PEOPLE).join(', ')}`);
  return { name: person.name, offer: person.offer, lies: person.lies, file: 'Profile.pdf', cv: linkedInPdf(person) };
}
const says = (text, word) => new RegExp(`(?<![\\p{L}\\p{N}])${word}(?![\\p{L}\\p{N}])`, 'iu').test(text);

/**
 * Plays it. `say(line)` hears each step. Resolves to the seconds the CV took;
 * rejects with what a stranger would have met.
 */
export async function rehearse(link, { as = null, complete = false, say = () => {}, get = fetch, read = readPdf, every = 1500, limitMs = 45 * 60_000, now = Date.now } = {}) {
  const { name, offer, lies, file, cv } = player(as);
  const site = new URL(link);
  const code = inviteCode(link);
  if (!code) throw new Error('an invitation link is needed (https://<site>/?i=<code>)');
  const page = await get(site);
  const token = tokenFromPage(await page.text());
  if (!page.ok || !token) throw new Error(`the page does not open: HTTP ${page.status}`);
  const headers = { 'X-CSRF-Token': token, Origin: site.origin };
  const ask = async (path, init) => {
    const answer = await get(new URL(path, site), { ...init, headers: { ...headers, ...init?.headers } });
    if (!answer.ok) throw new Error(`${path}: HTTP ${answer.status} ${(await answer.json().catch(() => ({}))).error ?? ''}`.trim());
    return answer;
  };
  const status = await (await ask('/api/status')).json();
  if (status.invite !== 'valid') throw new Error(`the link is not taken as an invitation (${status.invite})`);
  if (!status.invite_left) throw new Error('the link has no CV left');
  if (!status.can_generate) throw new Error('nothing can generate now');
  say(`the link opens: ${status.invite_left} CV left`);
  const started = now();
  const [{ id }] = await (await ask('/api/jobs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ offers: [{ title: 'Répétition', text: offer }], sources: [{ name: file, data: cv.toString('base64') }] }) })).json();
  say(`a CV of ${Math.round(cv.length / 1000)} kB and an offer are taken`);
  const first = await finished(id);
  const seconds = Math.round((now() - started) / 1000);
  await check(id);
  say(`score ${first.fit.score}; ${first.completion?.questions.length ?? 0} question(s), ${first.kit?.interview.length ?? 0} interview topic(s)`);
  if (complete && first.completion) {
    // 6.23: one gap answered as a person would; an invented one, for an invented person.
    const [{ id: question, asked }] = first.completion.questions;
    const again = await (await ask(`/api/jobs/${id}/complete`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ answers: [{ id: question, level: 'working', where: first.completion.experiences[0].id, said: `J’ai pratiqué ${asked} pendant deux ans, chaque semaine.` }] }) })).json();
    const better = await finished(again.id);
    await check(again.id, asked);
    say(`completed with "${asked}": score ${first.fit.score}, then ${better.fit.score}`);
  }
  return seconds;

  async function finished(job) {
    for (let last = ''; ;) {
      const state = await (await ask(`/api/jobs/${job}`)).json();
      const step = state.waits_limit ? 'waiting for the models’ limit' : (state.steps ?? []).at(-1)?.step ?? state.status;
      if (step !== last) say(`${Math.round((now() - started) / 1000)} s: ${step}`);
      last = step;
      if (state.status === 'done') return state;
      if (state.status === 'failed') throw new Error(`the generation failed: ${state.failure?.kind ?? state.error}`);
      if (now() - started > limitMs) throw new Error('the generation never ended');
      await new Promise((resolve) => setTimeout(resolve, every));
    }
  }
  async function check(job, claimed = '') {
    const { pages, text } = await read(Buffer.from(await (await ask(`/api/jobs/${job}/files/cv.pdf`)).arrayBuffer()));
    if (pages !== 1) throw new Error(`the CV has ${pages} pages`);
    if (!text.toLowerCase().includes(name.toLowerCase())) throw new Error('the CV does not carry the person’s name');
    for (const lie of lies) if (says(text, lie) && !says(claimed, lie)) throw new Error(`the CV claims ${lie}, which the file never says`);
    say(`the PDF: one page, ${name}, nothing the file does not say`);
  }
}

function readPdf(bytes) {
  const dir = mkdtempSync(join(tmpdir(), 'itsacv-rehearse-'));
  try {
    writeFileSync(join(dir, 'cv.pdf'), bytes);
    const text = pdfText(join(dir, 'cv.pdf'));
    return { pages: text.split('\f').length - 1, text };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
