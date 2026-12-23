// 6.25: a PDF laid out as LinkedIn's "Save to PDF": a side column (contact,
// top skills, languages, certifications), the person and their jobs beside
// it, "Page 1 of 3" at the foot. For the tests and the rehearsal: the people
// are invented. Written by hand, a few objects of text: no library.

const PAGE = { width: 612, height: 792, bottom: 70, top: 740 };
const SIDE = { x: 24, chars: 28 };
const MAIN = { x: 224, chars: 66 };

/** WinAnsi, the encoding of a PDF's built-in fonts: Latin-1, and these. */
const WIN = new Map([['’', 0x92], ['‘', 0x91], ['“', 0x93], ['”', 0x94], ['•', 0x95], ['–', 0x96], ['—', 0x97], ['œ', 0x9c], ['€', 0x80], ['…', 0x85]]);
const encoded = (text) => [...text].map((char) => {
  const code = WIN.get(char) ?? char.codePointAt(0);
  if (code > 255) throw new Error(`no such character in a built-in font: ${char}`);
  return code > 126 || char === '(' || char === ')' || char === '\\' ? `\\${code.toString(8).padStart(3, '0')}` : char;
}).join('');

function wrapped(text, chars) {
  const lines = [''];
  for (const word of text.split(' ')) {
    if (lines.at(-1) && lines.at(-1).length + word.length + 1 > chars) lines.push(word);
    else lines[lines.length - 1] = `${lines.at(-1)} ${word}`.trim();
  }
  return lines;
}

const drawn = (text, x, y, size) => `BT /F1 ${size} Tf 1 0 0 1 ${x} ${y} Tm (${encoded(text)}) Tj ET\n`;

/**
 * `person`: { name, headline, place, contact: [], skills: [], languages: [],
 * certifications: [], summary, jobs: [{ org, title, dates, place, lines: [] }],
 * schools: [], lang }.
 */
export function linkedInPdf(person) {
  const en = person.lang === 'en';
  const column = (blocks, chars) => blocks.flatMap(({ text, size = 10.5, gap = 0 }) => wrapped(text, chars).map((line, index) => ({ line, size, gap: index ? 0 : gap })));
  const titled = (title, items, size = 13) => (items?.length ? [{ text: title, size, gap: 14 }, ...items.map((text) => ({ text }))] : []);
  const side = column([
    ...titled(en ? 'Contact' : 'Coordonnées', person.contact),
    ...titled(en ? 'Top Skills' : 'Principales compétences', person.skills),
    ...titled('Languages', person.languages),
    ...titled('Certifications', person.certifications),
  ], SIDE.chars);
  const main = column([
    { text: person.name, size: 26 }, { text: person.headline, size: 12 }, { text: person.place, size: 12 },
    ...titled(en ? 'Summary' : 'Résumé', person.summary ? [person.summary] : [], 16),
    { text: en ? 'Experience' : 'Expérience', size: 16, gap: 14 },
    ...person.jobs.flatMap((job) => [{ text: job.org, size: 12, gap: 10 }, { text: job.title, size: 11.5 }, { text: job.dates }, ...(job.place ? [{ text: job.place }] : []), ...job.lines.map((text, index) => ({ text, gap: index ? 0 : 6 }))]),
    ...titled(en ? 'Education' : 'Formation', person.schools, 16),
  ], MAIN.chars);

  const pages = [''];
  let y = PAGE.top;
  for (const { line, size, gap } of side) {
    y -= gap + size * 1.4;
    pages[0] += drawn(line, SIDE.x, Math.round(y), size);
  }
  y = PAGE.top;
  for (const { line, size, gap } of main) {
    y -= gap + size * 1.4;
    if (y < PAGE.bottom) {
      pages.push('');
      y = PAGE.top;
    }
    pages[pages.length - 1] += drawn(line, MAIN.x, Math.round(y), size);
  }
  pages.forEach((_, index) => { pages[index] += drawn(`Page ${index + 1} of ${pages.length}`, 280, 30, 9); });

  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, index) => `${4 + index * 2} 0 R`).join(' ')}] >>`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    ...pages.flatMap((content, index) => [
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE.width} ${PAGE.height}] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + index * 2} 0 R >>`,
      `<< /Length ${content.length} >>\nstream\n${content}endstream`,
    ])];
  let file = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => {
    const at = file.length;
    file += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return at;
  });
  const table = file.length;
  file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((at) => `${String(at).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF\n`;
  return Buffer.from(file, 'latin1');
}

/** A page that is only a picture: what a scanner makes. */
export function scannedPdf() {
  const person = { name: '', headline: '', place: '', jobs: [] };
  return Buffer.from(linkedInPdf(person).toString('latin1').replace(/BT [^\n]*? ET\n/g, (text) => ' '.repeat(text.length)), 'latin1');
}
