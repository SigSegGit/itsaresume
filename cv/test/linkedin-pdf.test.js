// 6.25: the file the page recommends, LinkedIn's "Save to PDF", was never
// tried: its side column, its "Page 1 of 3" in the middle of a sentence. And
// a scan, which has no text at all, says so. PyMuPDF reads them, as on the
// server; without it the cases are skipped, except where PRINT_REQUIRED=1.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { linkedInPdf, scannedPdf } from '../src/linkedin-pdf.js';
import { PEOPLE } from '../src/rehearsal-people.js';
import { cvText, readSource } from '../src/sources.js';
import { NO_TEXT } from '../src/text.js';
import { failureKind } from '../src/invitee.js';
import { offerQuality } from '../src/intake.js';

process.env.ITSACV_PDF_LIMIT_MS ??= '60000';
const has = ['python3', 'python'].some((name) => spawnSync(name, ['-c', 'import pymupdf']).status === 0);
const skip = !has && process.env.PRINT_REQUIRED !== '1' && 'needs PyMuPDF';

async function read(t, bytes) {
  const dir = mkdtempSync(join(tmpdir(), 'itsacv-linkedin-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'Profile.pdf'), bytes);
  return (await readSource(join(dir, 'Profile.pdf'))).text;
}

const flat = (text) => text.replace(/\s+/g, ' ');

test('a LinkedIn PDF is read whole: every sentence word for word, even across a page, and no page number', { skip }, async (t) => {
  for (const [who, person] of Object.entries(PEOPLE)) {
    // Long enough for a sentence to cross the page wherever the first one starts.
    const long = { ...person, jobs: person.jobs.map((job) => ({ ...job, lines: Array.from({ length: 4 }, (_, turn) => job.lines.map((line) => `${line} (${turn + 1})`)).flat() })) };
    const bytes = linkedInPdf(long);
    assert.match(bytes.toString('latin1'), /Page 2 of/, 'more than one page');
    const text = flat(await read(t, bytes));
    for (const said of [person.name, person.headline, person.summary, ...person.contact, ...person.skills, ...long.jobs.flatMap((job) => [job.org, job.title, ...job.lines])]) assert.ok(text.includes(flat(said)), `${who}: ${said}`);
    assert.doesNotMatch(text, /Page \d+ of \d+/);
  }
});

test('a page number leaves the text it interrupts, in either language; a sentence about pages stays', () => {
  const words = 'Prise en charge de patients intubés et';
  for (const foot of ['Page 1 of 3', '  Page\u00a01\u00a0of\u00a03 ', 'Page 2 sur 4']) assert.equal(cvText(`${words}\n${foot}\n\fventilés`).replace(/\s+/g, ' '), `${words} ventilés`);
  assert.match(cvText('Rédaction de la page 1 of 3 du manuel qualité'), /page 1 of 3/);
  assert.throws(() => cvText('\f \n 12 \f'), new RegExp(NO_TEXT));
});

test('a PDF without a text layer says it is a scan', { skip }, async (t) => {
  await assert.rejects(read(t, scannedPdf()), new RegExp(NO_TEXT));
  assert.equal(failureKind(`Profile.pdf: ${NO_TEXT}`), 'scan');
});

test('the rehearsal’s people are not in IT, their offers are ones the site takes, and ask what they never say', () => {
  for (const [who, person] of Object.entries(PEOPLE)) {
    assert.ok(!['no', 'thin'].includes(offerQuality(person.offer)), who);
    const said = JSON.stringify({ ...person, offer: '', lies: [] }).toLowerCase();
    for (const lie of person.lies) {
      assert.ok(person.offer.toLowerCase().includes(lie.toLowerCase()), `${who} is asked ${lie}`);
      assert.ok(!said.includes(lie.toLowerCase()), `${who} never says ${lie}`);
    }
  }
});
