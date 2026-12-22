// 2026-12-22: the browser tests locked the owner out of his Windows session.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { assertMayOpen, MOST_WRONG, refusal } from './fixtures/local-browser.js';

const windows = (env, account) => refusal({ platform: 'win32', env, account: () => account });

test('on Windows a test opens no browser unless asked to, and never when the session is near its lock', () => {
  const asked = { ITSACV_LOCAL_BROWSER: '1' };
  let read = 0;
  assert.match(refusal({ platform: 'win32', env: {}, account: () => { read += 1; return { locked: false, wrong: 0 }; } }), /opens no browser on Windows/);
  assert.equal(read, 0);
  assert.equal(windows(asked, { locked: false, wrong: MOST_WRONG }), null);
  assert.match(windows(asked, { locked: false, wrong: MOST_WRONG + 1 }), /could lock it/);
  assert.match(windows(asked, { locked: true, wrong: 0 }), /could lock it/);
  assert.match(windows(asked, null), /cannot be read/);
  assert.equal(refusal({ platform: 'linux', env: {}, account: () => assert.fail('not read') }), null);
  assert.throws(() => assertMayOpen({ platform: 'win32', env: {} }), /opens no browser/);
});

test('no test names a Windows browser but through that guard', () => {
  const root = new URL('./', import.meta.url);
  const files = [...readdirSync(root).filter((name) => name.endsWith('.js')).map((name) => name), 'fixtures/browser.js', 'fixtures/page.js'];
  const naming = files.filter((name) => name !== 'local-browser.test.js' && /msedge\.exe|chrome\.exe/i.test(readFileSync(new URL(name, root), 'utf8')));
  assert.deepEqual(naming.sort(), ['fixtures/browser.js', 'print.test.js']);
  for (const name of naming) {
    const text = readFileSync(new URL(name, root), 'utf8');
    assert.match(text, /onWindows\(\[/, name);
    assert.match(text, /assertMayOpen\(\);\n[^\n]*(?:spawn\(CHROMIUM|execFile\)\(local)/, `${name}: read again right before the launch`);
  }
});
