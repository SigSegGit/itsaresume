// 2.24: the A4 page, printed by real browsers: one page, text that can be
// selected, the chosen colours, no toolbar. This was sheet 2 of the manual
// recette. Firefox and Chrome through their WebDriver (both are on the CI's
// Linux image), else a local Chrome or Edge's own --print-to-pdf. Without a
// browser or PyMuPDF the cases are skipped, except where PRINT_REQUIRED says
// they must run (the CI).

import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { assertMayOpen, onWindows } from './fixtures/local-browser.js';

process.env.ITSACV_PDF_LIMIT_MS ??= '60000';
const required = process.env.PRINT_REQUIRED === '1';
const python = ['python3', 'python'].find((name) => spawnSync(name, ['-c', 'import pymupdf']).status === 0);
const has = (command) => spawnSync(command, ['--version']).status === 0;
const CHROMES = onWindows(['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe']);

const sentence = (n) => `Ran ${n} PostgreSQL clusters in production, with on-call duty, backups restored every month and written procedures.`;
const experience = (id, count, reference = false) => ({
  title: `Engineer ${id}`, org: `Company ${id}`, dates: '2020 - 2024', env: 'PostgreSQL, Linux, Terraform', reference, when_empty: null,
  items: Array.from({ length: count }, (_, at) => ({ id: `${id}${at}`, text: sentence(at + 1), must: at < 2, rank: at + 1 })),
});
const PAGE = {
  name: 'Alex MARTIN', headline: 'Senior SRE', contact: 'Paris - alex@example.org', keywords: ['PostgreSQL', 'Terraform'], palette: 'marine',
  labels: { profile: 'PROFILE', skills: 'SKILLS', experience: 'EXPERIENCE', education: 'EDUCATION', certifications: 'CERTIFICATIONS', languages: 'LANGUAGES', env: 'Environment: ', keywords: 'Keywords: ' },
  profile: ['Ten years of production.'], skill_groups: [{ title: 'Databases', items: ['PostgreSQL', 'Oracle'] }, { title: 'Cloud', items: ['AWS', 'Terraform'] }],
  experiences: [experience('a', 14, true), experience('b', 14), experience('c', 14)],
  education: [{ title: 'Master', details: ['Example School'] }], certifications: [], languages: ['French', 'English'], made_by: 'Made with itsaresume',
};

// The same CV with enough more to say to be worth a second page.
const LONG = { ...PAGE, experiences: [experience('a', 24, true), experience('b', 24), experience('c', 24)] };

const TYPES = { html: 'text/html; charset=utf-8', css: 'text/css', js: 'text/javascript' };
const server = createServer((request, response) => {
  const { pathname } = new URL(request.url, 'http://x');
  if (pathname === '/api/jobs/j1/page') return response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(PAGE));
  if (pathname === '/api/jobs/j2/page') return response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(LONG));
  const name = pathname.slice(1);
  if (!['cv.html', 'cv.css', 'cv.js', 'i18n.js'].includes(name)) return response.writeHead(404).end();
  // The server's own rule: no inline style or script.
  return response.writeHead(200, { 'Content-Type': TYPES[name.split('.')[1]], 'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'" }).end(readFileSync(new URL(`../web/${name}`, import.meta.url)));
});
let origin;
let dir;
before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'itsacv-print-'));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
});
after(() => {
  server.closeAllConnections();
  server.close();
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

/** Print through a WebDriver (W3C): the margins a person is told to choose, none; backgrounds off, a browser's default. */
function webdriver(command, port, capabilities) {
  return async (url) => {
    const driver = spawn(command, [`--port=${port}`], { stdio: 'ignore' });
    const ask = async (method, path, body) => {
      const response = await fetch(`http://127.0.0.1:${port}${path}`, { method, ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) });
      const { value } = await response.json();
      if (!response.ok) throw new Error(`${command} ${path}: ${value?.message}`);
      return value;
    };
    try {
      for (let tries = 0; ; tries += 1) {
        try {
          await ask('GET', '/status');
          break;
        } catch (error) {
          if (tries > 100) throw error;
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
      }
      const { sessionId } = await ask('POST', '/session', { capabilities: { alwaysMatch: capabilities } });
      try {
        await ask('POST', `/session/${sessionId}/url`, { url });
        for (let tries = 0; tries < 100; tries += 1) {
          if (await ask('POST', `/session/${sessionId}/execute/sync`, { script: "return document.querySelectorAll('#sheet li:not([hidden])').length > 0", args: [] })) break;
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
        return Buffer.from(await ask('POST', `/session/${sessionId}/print`, { page: { width: 21, height: 29.7 }, margin: { top: 0, bottom: 0, left: 0, right: 0 } }), 'base64');
      } finally {
        await ask('DELETE', `/session/${sessionId}`);
      }
    } finally {
      driver.kill();
    }
  };
}

const browsers = {};
if (process.platform === 'linux' && has('geckodriver')) browsers.firefox = webdriver('geckodriver', 14444, { browserName: 'firefox', 'moz:firefoxOptions': { args: ['-headless'] } });
if (process.platform === 'linux' && has('chromedriver')) browsers.chrome = webdriver('chromedriver', 19515, { browserName: 'chrome', 'goog:chromeOptions': { args: ['--headless=new', '--no-sandbox'] } });
const local = CHROMES;
if (local) {
  browsers['local chrome'] = async (url) => {
    const file = join(dir, 'out.pdf');
    assertMayOpen();
    await promisify(execFile)(local, ['--headless=new', '--disable-gpu', `--user-data-dir=${join(dir, 'profile')}`, '--virtual-time-budget=5000', '--no-pdf-header-footer', `--print-to-pdf=${file}`, url], { timeout: 60_000 });
    return readFileSync(file);
  };
}

const READ = `
import json, sys, pymupdf
d = pymupdf.open(sys.argv[1])
spans = [s for p in d for b in p.get_text('dict')['blocks'] for l in b.get('lines', []) for s in l['spans']]
print(json.dumps({'pages': len(d), 'size': [round(d[0].rect.width), round(d[0].rect.height)], 'text': chr(12).join(p.get_text() for p in d),
  'colours': sorted({format(s['color'], '06x') for s in spans if s['text'].strip()}), 'bottom': max(s['bbox'][3] for s in spans)}))
`;
async function printed(print, query = '', job = 'j1') {
  const file = join(dir, 'read.pdf');
  writeFileSync(file, await print(`${origin}/cv.html?job=${job}${query}`));
  const read = spawnSync(python, ['-c', READ, file], { encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
  assert.equal(read.status, 0, read.stderr);
  return JSON.parse(read.stdout);
}

test('the browsers the recette names are there where they must be', { skip: !required && 'only where PRINT_REQUIRED=1' }, () => {
  assert.ok(python, 'PyMuPDF');
  assert.deepEqual(Object.keys(browsers).filter((name) => name !== 'local chrome'), ['firefox', 'chrome']);
});

for (const [name, print] of Object.entries(browsers)) {
  const skip = !python && 'needs PyMuPDF';
  test(`printed by ${name}: one full A4 page, its text selectable, no toolbar`, { skip, timeout: 120_000 }, async () => {
    for (const query of ['', '&layout=columns', '&detail=3&highlight=3']) {
      const pdf = await printed(print, query);
      assert.equal(pdf.pages, 1, `${query}: ${pdf.pages} pages`);
      assert.ok(Math.abs(pdf.size[0] - 595) <= 1 && Math.abs(pdf.size[1] - 842) <= 1, `A4: ${pdf.size}`);
      for (const said of ['Alex MARTIN', 'Engineer a', 'Made with itsaresume']) assert.ok(pdf.text.includes(said), `${query}: ${said}`);
      for (const tool of ['Imprimer', 'Print', 'Copier', 'Couleurs', 'Colours', 'Mots-clés de l', 'Deux colonnes']) assert.ok(!pdf.text.includes(tool), `${query}: the toolbar's "${tool}" is printed`);
      assert.ok(pdf.bottom > 842 * 0.8, `${query}: the page is full (${pdf.bottom})`);
    }
  });

  test(`printed by ${name}: the chosen colours, and two pages when asked`, { skip, timeout: 120_000 }, async () => {
    assert.ok((await printed(print)).colours.includes('1b2a4a'), 'marine');
    const red = await printed(print, '&palette=bordeaux');
    assert.ok(red.colours.includes('5b1a2a') && !red.colours.includes('1b2a4a'), String(red.colours));
    assert.equal((await printed(print, '&pages=2&detail=3')).pages, 1, 'a few lines too many never print a blank second page');
    const two = await printed(print, '&pages=2&detail=3', 'j2');
    assert.equal(two.pages, 2);
    assert.ok(two.text.split('\f')[1].trim().length > 100, 'the second page is no blank one');
  });
}
