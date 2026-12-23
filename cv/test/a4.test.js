// 2.24b: the browser's fill of the A4 page (web/cv.js), over a fake sheet
// whose height is the sum of what is shown, times the line spacing. The
// server's data decides what may show; the fill only decides how much.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';

const SOURCE = readFileSync(new URL('../web/cv.js', import.meta.url), 'utf8');

function load() {
  // const bindings stay in the script's scope: read them out at its end.
  return runInContext(`${SOURCE}
;({ fill, SPACING, marks, reused, options, twoPages: typeof twoPages === 'undefined' ? undefined : twoPages });`, createContext({ URLSearchParams }));
}

// heights: per item id; an experience costs `head` unless bare and dropped.
function sheet(page, { heights, box, base = 100, head = 20 }) {
  const shown = new Set();
  const bare = new Map();
  let spacing = 1;
  return {
    shown,
    bares: bare,
    get spacingNow() { return spacing; },
    show(id, on) { if (on) shown.add(id); else shown.delete(id); },
    bare(index, on) { bare.set(index, on); },
    spacing(value) { spacing = value; },
    box: () => box,
    height() {
      let total = base;
      page.experiences.forEach((experience, index) => {
        if (!(bare.get(index) && experience.when_empty === null)) total += head;
        for (const item of experience.items) if (shown.has(item.id)) total += heights[item.id] ?? 10;
      });
      return total * spacing;
    },
  };
}

const page = () => ({
  experiences: [
    { reference: true, items: [
      { id: 'r1', rank: 0, must: true }, { id: 'r2', rank: 2, must: false }, { id: 'r3', rank: 5, must: false },
    ] },
    { reference: false, items: [
      { id: 'o1', rank: 0, must: true }, { id: 'o2', rank: 1, must: false }, { id: 'o3', rank: 3, must: false }, { id: 'o4', rank: 4, must: false },
    ] },
    { reference: false, when_empty: null, items: [{ id: 's1', rank: 6, must: false }] },
    { reference: false, items: [{ id: 'z', rank: 0, must: false }] },
  ],
});

test('items come in by rank while the page does not overflow, musts first', () => {
  const { fill } = load();
  const data = page();
  // base 100 + 3 heads 60 (the short one bare) + musts 20 = 180; each item 10;
  // all of it times the starting spacing, 1.15. The short one's item costs its head too.
  const fake = sheet(data, { heights: {}, box: 230 * 1.15 });
  const result = fill(data, fake);
  assert.ok(fake.shown.has('r1') && fake.shown.has('o1'), 'musts');
  assert.deepEqual([...fake.shown].sort(), ['o1', 'o2', 'o3', 'r1', 'r2', 'r3'], 'o3 waits for r3; o4 would pass the reference; s1 overflows');
  assert.equal(result.overflow, false);
  assert.ok(fake.height() <= 230 * 1.15);
});

test('a rank-0 item that is not a must never shows', () => {
  const { fill } = load();
  const data = page();
  const fake = sheet(data, { heights: {}, box: 10000 });
  fill(data, fake);
  assert.ok(!fake.shown.has('z'));
  assert.ok(!fake.shown.has('o4'), 'o4 would pass the reference');
  assert.equal(fake.shown.size, 7, 'everything else fits');
});

test('no experience shows more items than the reference (the docx cap)', () => {
  const { fill } = load();
  const data = page();
  for (const box of [190, 200, 210, 220, 240, 260, 10000]) {
    const fake = sheet(data, { heights: {}, box });
    fill(data, fake);
    const count = (e) => e.items.filter((item) => fake.shown.has(item.id)).length;
    const reference = count(data.experiences[0]);
    for (const other of data.experiences.slice(1)) assert.ok(count(other) <= reference, `box ${box}`);
  }
});

test('a short mission with nothing shown is dropped; with an item, it shows', () => {
  const { fill } = load();
  const data = page();
  const tight = sheet(data, { heights: {}, box: 200 });
  fill(data, tight);
  assert.equal(tight.bares.get(2), true);
  const wide = sheet(data, { heights: {}, box: 10000 });
  fill(data, wide);
  assert.equal(wide.bares.get(2), false);
});

test('the spacing widens within bounds until the page is 95 % full, never past the page', () => {
  const { fill, SPACING } = load();
  const data = page();
  const fake = sheet(data, { heights: { r2: 1, r3: 1, o2: 1, o3: 1, o4: 1, s1: 1 }, box: 260 });
  const result = fill(data, fake);
  assert.ok(fake.height() <= 260, 'no overflow');
  assert.ok(result.spacing > SPACING.start && result.spacing <= SPACING.max);
  assert.ok(result.fill >= 0.95 || result.spacing === SPACING.max, `fill ${result.fill}`);
  const empty = sheet(data, { heights: {}, box: 100000 });
  assert.equal(fill(data, empty).spacing, SPACING.max, 'bounded');
});

test('musts that overflow shrink the spacing within bounds, and say so', () => {
  const { fill, SPACING } = load();
  const data = page();
  const fake = sheet(data, { heights: { r1: 400, o1: 400 }, box: 1000 });
  const result = fill(data, fake);
  assert.ok(fake.shown.has('r1') && fake.shown.has('o1'), 'never dropped');
  assert.equal(result.shrunk, true);
  assert.ok(result.spacing >= SPACING.min);
  const worse = sheet(data, { heights: { r1: 4000, o1: 400 }, box: 1000 });
  const over = fill(data, worse);
  assert.equal(over.overflow, true);
  assert.equal(over.spacing, SPACING.min);
});

test('the A4 page prints alone, from a button wired in cv.js', () => {
  const read = (name) => readFileSync(new URL(`../web/${name}`, import.meta.url), 'utf8');
  assert.match(read('cv.html'), /<button id="print"[^>]*>/);
  const css = read('cv.css');
  assert.match(css, /@page\s*\{[^}]*size:\s*A4[^}]*margin:\s*0/);
  assert.match(css, /@media print\s*\{[^@]*#notice[^@]*#print[^@]*display:\s*none/);
  assert.match(read('cv.js'), /getElementById\('print'\)\.addEventListener\('click', \(\) => \{\s+finish\(\);\s+window\.print\(\);/);
});

test('the fill is measured on the content, not on the fixed A4 box', () => {
  // A fixed-height box's scrollHeight never drops below its clientHeight: the
  // fill read 1.00 on every real run and the spacing never widened (2.24d).
  const script = readFileSync(new URL('../web/cv.js', import.meta.url), 'utf8');
  assert.match(script, /height: \(\) => root\.offsetHeight \+ padding\(\)/);
  assert.match(script, /const root = element\('div', 'content'\);\n  sheet\.replaceChildren\(root\);/);
});

test('an experience reads title, organisation, then dates (no float before the title)', () => {
  // Chrome's printed PDF gave every float:right date before any title (2.24d).
  const script = readFileSync(new URL('../web/cv.js', import.meta.url), 'utf8');
  assert.match(script, /element\('div', 'head'\);\n\s*[\s\S]*?head\.append\(title, org, keyed\(element\('span', 'dates', experience\.dates\)/);
  assert.doesNotMatch(readFileSync(new URL('../web/cv.css', import.meta.url), 'utf8'), /float:/);
});

// 2.61 (the owner, 2026-11-19): the page's options, chosen in the browser
// with no new model call: layout, highlight density, detail, one or two pages.

test('options: defaults, and anything unknown falls back to them', () => {
  const { options } = load();
  assert.deepEqual({ ...options('') }, { layout: 'linear', highlight: 1, detail: 2, pages: 1, palette: 'marine' });
  assert.deepEqual({ ...options('?layout=columns&highlight=3&detail=1&pages=2&palette=bordeaux') }, { layout: 'columns', highlight: 3, detail: 1, pages: 2, palette: 'bordeaux' });
  assert.deepEqual({ ...options('?layout=x&highlight=9&detail=-1&pages=3&palette=rose') }, { layout: 'linear', highlight: 1, detail: 2, pages: 1, palette: 'marine' });
  assert.equal(options('', 'foret').palette, 'foret', 'the palette of the run when the address names none');
  assert.equal(options('?palette=graphite', 'foret').palette, 'graphite', 'the address wins');
});

test('highlight: off, first on the page, first per block, every one; whole words only', () => {
  const { marks } = load();
  const keywords = ['SQL', 'PostgreSQL', 'Terraform (lab)', 'C'];
  const text = 'PostgreSQL and SQL, then sql again; Terraform in CI.';
  const strong = (segments) => [...segments.filter((s) => s.mark).map((s) => s.text)];
  assert.deepEqual(strong(marks(text, keywords, 0, new Set())), []);
  assert.equal(marks(text, keywords, 0, new Set()).map((s) => s.text).join(''), text);
  assert.deepEqual(strong(marks(text, keywords, 3, new Set())), ['PostgreSQL', 'SQL', 'sql', 'Terraform']);
  const seen = new Set();
  assert.deepEqual(strong(marks(text, keywords, 1, seen)), ['PostgreSQL', 'SQL', 'Terraform']);
  assert.deepEqual(strong(marks(text, keywords, 1, seen)), [], 'level 1: once on the whole page');
  assert.equal(marks(text, keywords, 3, new Set()).map((s) => s.text).join(''), text, 'the text is never changed');
});

test('reused: the offer keywords an experience already says, none it does not', () => {
  const { reused } = load();
  assert.deepEqual([...reused(['Ran PostgreSQL on-call', 'Env: Terraform'], ['Terraform (lab)', 'Kafka', 'PostgreSQL'])], ['Terraform (lab)', 'PostgreSQL']);
});

test('detail 1 keeps two items per experience; detail 3 lifts the reference cap', () => {
  const { fill } = load();
  const data = page();
  const concise = sheet(data, { heights: {}, box: 10000 });
  fill(data, concise, { detail: 1 });
  for (const experience of data.experiences) assert.ok(experience.items.filter((i) => concise.shown.has(i.id)).length <= 2);
  const developed = sheet(data, { heights: {}, box: 10000 });
  const result = fill(data, developed, { detail: 3 });
  assert.ok(developed.shown.has('o4'), 'no reference cap');
  assert.ok(!developed.shown.has('z'), 'rank 0 still never shows');
  assert.equal(result.left, 0);
});

test('fill says how many ranked items were left out: two pages only when some were', () => {
  const { fill, SPACING } = load();
  const data = page();
  assert.ok(fill(data, sheet(data, { heights: {}, box: 200 })).left > 0);
  const two = sheet(data, { heights: {}, box: 10000 });
  const result = fill(data, two, { pages: 2 });
  assert.equal(result.spacing, SPACING.start, 'two pages: the spacing is not stretched to fill');
});

// 2.24, seen printed: a few lines past one page gave a blank second one.
test('two pages only when the second one holds something', () => {
  const { twoPages } = load();
  const one = { left: 3, overflow: false };
  assert.equal(twoPages(one, { fill: 0.8 }), true);
  assert.equal(twoPages(one, { fill: 0.51 }), false, 'a second page nearly blank');
  assert.equal(twoPages({ left: 0, overflow: false }, { fill: 0.9 }), false, 'one page says everything');
  assert.equal(twoPages({ left: 0, overflow: true }, { fill: 0.51 }), true, 'what must be said never gets cut');
});

test('the page offers the four options and lays out columns, two pages and highlights', () => {
  const read = (name) => readFileSync(new URL(`../web/${name}`, import.meta.url), 'utf8');
  const html = read('cv.html');
  for (const id of ['layout', 'highlight', 'detail', 'pages']) assert.match(html, new RegExp(`id="${id}"`));
  assert.match(html, /id="highlight"[^>]*type="range"|type="range"[^>]*id="highlight"/);
  const css = read('cv.css');
  assert.match(css, /\.a4\.columns \.content\s*\{[^}]*grid-template-columns/);
  assert.match(css, /\.a4\.pages-2\s*\{[^}]*height:\s*594mm/);
  assert.match(css, /\.a4 strong\.kw/);
  assert.doesNotMatch(read('cv.js'), /innerHTML/, 'text only, never HTML');
});

test('4.x: the A4 page knows the docx palettes and draws with them', async () => {
  const { PALETTES } = await import('../src/style.js');
  const { PALETTES: page } = runInContext(`${SOURCE}
;({ PALETTES });`, createContext({ URLSearchParams }));
  assert.deepEqual(JSON.parse(JSON.stringify(page)), PALETTES, 'one list, the same colours');
  const css = readFileSync(new URL('../web/cv.css', import.meta.url), 'utf8');
  assert.match(css, /\.a4 h2 \{[^}]*border-bottom: 1px solid var\(--accent/);
  assert.match(css, /\.a4 h1 \{[^}]*color: var\(--primary/);
  assert.match(readFileSync(new URL('../web/cv.html', import.meta.url), 'utf8'), /<select id="palette">/);
});

// 2026-11-24: what the CV says of the offer's keywords, and the CV as plain
// text for the online forms that want it pasted.
test('the keywords the visible CV covers, and the ones it leaves out', () => {
  const { keywordCoverage } = runInContext(`${SOURCE}\n;({ keywordCoverage });`, createContext({ URLSearchParams }));
  const result = keywordCoverage(['Kubernetes', 'Terraform (lab)', 'Go', 'PostgreSQL'], 'SRE — Kubernetes et terraform en prod ; Google Cloud.');
  assert.deepEqual([...result.covered], ['Kubernetes', 'Terraform (lab)']);
  assert.deepEqual([...result.missing], ['Go', 'PostgreSQL'], '"Go" is not inside "Google"');
  assert.deepEqual(JSON.parse(JSON.stringify(keywordCoverage([], 'x'))), { covered: [], missing: [] });
});

test('the A4 page shows the coverage and copies the CV as text', () => {
  const script = readFileSync(new URL('../web/cv.js', import.meta.url), 'utf8');
  const html = readFileSync(new URL('../web/cv.html', import.meta.url), 'utf8');
  assert.match(html, /<button id="copy-text" type="button"/);
  assert.match(html, /<p id="coverage"/);
  assert.match(script, /navigator\.clipboard\.writeText\(sheet\.innerText\)/);
  assert.match(script, /keywordCoverage\(page\.keywords \?\? \[\], sheet\.innerText\)/);
});

// 6.23: the person corrects the text on the page; the layout follows.
test('a correction lands in the page data; an emptied line goes at the end, never the order while editing', () => {
  const { correct, withoutEmpty } = runInContext(`${SOURCE}\n;({ correct, withoutEmpty });`, createContext({ URLSearchParams }));
  const page = {
    name: 'Sam', headline: 'SRE', contact: 'x', profile: ['Un', 'Deux'], labels: { env: 'Env : ' }, certifications: ['CKA', 'RHCE'], languages: ['Anglais'],
    skill_groups: [{ title: 'Ops', items: ['Linux'] }, { title: 'Dev', items: ['Go'] }], education: [{ title: 'Master', details: ['2010'] }],
    experiences: [{ title: 'SRE', org: 'Exemple', dates: '2019', env: 'Linux', items: [{ id: 'a.b-1', text: 'Un' }, { id: 'c', text: 'Deux' }] }],
  };
  for (const [key, text] of [['headline', ' SRE\n senior '], ['name', '  '], ['profile.0', ''], ['profile.1', 'Second'], ['skill_groups.0', 'Linux, , Ansible'], ['skill_groups.1', ''], ['education.0', 'Master, 2011'], ['certifications.0', ''],
    ['experiences.0.org', 'Exemple SA'], ['experiences.0.title', ''], ['experiences.0.env', 'Env : Debian'], ['experiences.0.items.a.b-1', 'Mieux'], ['experiences.0.items.c', '']]) correct(page, key, text);
  assert.equal(page.profile.length, 2, 'the order holds while the person edits');
  withoutEmpty(page);
  assert.deepEqual(JSON.parse(JSON.stringify(page)), {
    name: 'Sam', headline: 'SRE senior', contact: 'x', profile: ['Second'], labels: { env: 'Env : ' }, certifications: ['RHCE'], languages: ['Anglais'],
    skill_groups: [{ title: 'Ops', items: ['Linux', 'Ansible'] }], education: [{ title: 'Master, 2011', details: [] }],
    experiences: [{ title: 'SRE', org: 'Exemple SA', dates: '2019', env: 'Debian', items: [{ id: 'a.b-1', text: 'Mieux' }] }],
  });
});
