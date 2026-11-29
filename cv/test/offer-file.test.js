// 2.53: an offer dropped as a document: its text, by kind.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import PizZip from 'pizzip';
import { offerFromFile, OFFER_FILES } from '../src/sources.js';

const docx = (paragraphs) => {
  const zip = new PizZip();
  const body = paragraphs.map((text) => `<w:p><w:r><w:t xml:space="preserve">${text}</w:t></w:r></w:p>`).join('');
  zip.file('word/document.xml', `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`);
  return zip.generate({ type: 'nodebuffer' });
};

test('a docx offer is its paragraphs, one per line', async () => {
  const text = await offerFromFile('Offre.docx', docx(['Data Support &amp; Reliability Engineer', 'Python, SQL, Kafka']));
  assert.equal(text, 'Data Support & Reliability Engineer\nPython, SQL, Kafka');
});

test('a text offer is read as UTF-8; other kinds are refused', async () => {
  assert.equal(await offerFromFile('offre.txt', Buffer.from('Ingénieur SRE\r\nParis')), 'Ingénieur SRE\nParis');
  await assert.rejects(() => offerFromFile('offre.exe', Buffer.from('x')), /pdf, docx, txt or md/);
  assert.deepEqual(OFFER_FILES, ['.pdf', '.docx', '.txt', '.md']);
});

// A docx is a zip: a small upload must not unpack into gigabytes (a zip bomb
// on the public page's offer-text). Past the cap it is refused.
test('a docx that unpacks past the cap is refused', async () => {
  const zip = new PizZip();
  zip.file('word/document.xml', `<w:p><w:r><w:t>${'a'.repeat(9 * 1024 * 1024)}</w:t></w:r></w:p>`);
  const bomb = zip.generate({ type: 'nodebuffer', compression: 'DEFLATE' });
  assert.ok(bomb.length < 200 * 1024, 'the upload itself is small');
  await assert.rejects(() => offerFromFile('Offre.docx', bomb), /too large/);
  // A header that lies about the size is inflated no further than the cap.
  const central = bomb.indexOf(Buffer.from('PK\x01\x02', 'latin1'));
  bomb.writeUInt32LE(100, 22);
  bomb.writeUInt32LE(100, central + 24);
  await assert.rejects(() => offerFromFile('Offre.docx', bomb), /too large/);
});
