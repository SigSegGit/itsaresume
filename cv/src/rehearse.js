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

/**
 * Plays it. `say(line)` hears each step. Resolves to the seconds the CV took;
 * rejects with what a stranger would have met.
 */
export async function rehearse(link, { say = () => {}, get = fetch, read = readPdf, every = 1500, limitMs = 45 * 60_000, now = Date.now } = {}) {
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
  const cv = rehearsalCv();
  const started = now();
  const [{ id }] = await (await ask('/api/jobs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ offers: [{ title: 'Répétition', text: SAMPLE_OFFER }], sources: [{ name: 'cv-camille.docx', data: cv.toString('base64') }] }) })).json();
  say(`a CV of ${Math.round(cv.length / 1000)} kB and an offer are taken`);
  let last = '';
  for (;;) {
    const job = await (await ask(`/api/jobs/${id}`)).json();
    const step = job.waits_limit ? 'waiting for the models’ limit' : (job.steps ?? []).at(-1)?.step ?? job.status;
    if (step !== last) say(`${Math.round((now() - started) / 1000)} s: ${step}`);
    last = step;
    if (job.status === 'done') break;
    if (job.status === 'failed') throw new Error(`the generation failed: ${job.failure?.kind ?? job.error}`);
    if (now() - started > limitMs) throw new Error('the generation never ended');
    await new Promise((resolve) => setTimeout(resolve, every));
  }
  const seconds = Math.round((now() - started) / 1000);
  const { pages, text } = await read(Buffer.from(await (await ask(`/api/jobs/${id}/files/cv.pdf`)).arrayBuffer()));
  if (pages !== 1) throw new Error(`the CV has ${pages} pages`);
  if (!text.toLowerCase().includes(NAME.toLowerCase())) throw new Error('the CV does not carry the person’s name');
  for (const lie of ['Kubernetes', 'Kafka']) if (text.includes(lie)) throw new Error(`the CV claims ${lie}, which the file never says`);
  say(`the PDF: one page, ${NAME}, nothing the file does not say`);
  return seconds;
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
