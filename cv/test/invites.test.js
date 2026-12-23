// 2.16: invitation links, one per ESN, made and revoked by the owner. The
// file lives in the owner's output directory, readable by the owner alone.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createInvite, invitationOf, loadInvites, revokeInvite, usageByInvite } from '../src/invites.js';

const CLI = new URL('../bin/itsacv.js', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');
const fresh = () => mkdtempSync(join(tmpdir(), 'itsacv-invites-'));

test('an invitation is a fresh 24-hex code naming its label, kept in invites.json for the owner alone', () => {
  const out = fresh();
  const alten = createInvite(out, '  Alten  ');
  const sopra = createInvite(out, 'Sopra Steria');
  assert.match(alten, /^[0-9a-f]{24}$/);
  assert.notEqual(alten, sopra);
  assert.deepEqual(loadInvites(out), { [alten]: { label: 'Alten' }, [sopra]: { label: 'Sopra Steria' } });
  if (process.platform !== 'win32') assert.equal(statSync(join(out, 'invites.json')).mode & 0o777, 0o600);
});

test('a label is a short line of text: empty, too long or with control characters is refused', () => {
  const out = fresh();
  for (const label of ['', '   ', 'x'.repeat(61), 'Alten\nAdmin']) assert.throws(() => createInvite(out, label), /label/);
  assert.deepEqual(loadInvites(out), {});
});

test('an invitation is revoked by its label or its code; a revoked or unknown code names nobody', () => {
  const out = fresh();
  const alten = createInvite(out, 'Alten');
  const sopra = createInvite(out, 'Sopra');
  assert.equal(revokeInvite(out, 'Alten'), 1);
  assert.equal(revokeInvite(out, sopra), 1);
  assert.equal(revokeInvite(out, 'Nobody'), 0);
  const invites = loadInvites(out);
  assert.equal(invitationOf(invites, alten), null);
  assert.equal(invitationOf(invites, sopra), null);
  assert.equal(invitationOf(invites, 'ffffffffffffffffffffffff'), null);
  const capgemini = createInvite(out, 'Capgemini');
  assert.equal(invitationOf(loadInvites(out), capgemini), 'Capgemini');
  assert.equal(invitationOf(loadInvites(out), undefined), null);
  assert.equal(invitationOf(loadInvites(out), '__proto__'), null, 'no inherited key is a code');
});

test('no invites.json is no invitation', () => {
  assert.deepEqual(loadInvites(fresh()), {});
});

test('itsacv invite prints the link, --list shows each one, --revoke ends it', () => {
  const out = fresh();
  const made = spawnSync(process.execPath, [CLI, 'invite', 'Alten', '--out', out, '--public-host', 'cv.example.org'], { encoding: 'utf8' });
  assert.equal(made.status, 0, made.stderr);
  const code = Object.keys(loadInvites(out))[0];
  assert.equal(made.stdout.trim(), `https://cv.example.org/?i=${code}`);
  assert.equal(spawnSync(process.execPath, [CLI, 'invite', '--revoke', 'Alten', '--out', out], { encoding: 'utf8' }).status, 0);
  const listed = spawnSync(process.execPath, [CLI, 'invite', '--list', '--out', out], { encoding: 'utf8' });
  assert.equal(listed.stdout.trim(), `Alten\t${code}\trevoked`);
  const none = spawnSync(process.execPath, [CLI, 'invite', '--revoke', 'Nobody', '--out', out], { encoding: 'utf8' });
  assert.equal(none.status, 2);
  assert.match(none.stderr, /no invitation/);
});

// Rodin: the label is worth something only if the owner can read, per ESN,
// how many jobs and how many tokens it took, without writing jq by hand.
test('usage per invitation: jobs and tokens per backend, from the QA log; anonymous jobs apart', () => {
  const lines = [
    { invite: 'Alten', status: 'done', tokens: { 'claude-code': { calls: 2, input: 10, output: 200, cache_read: 7000, cache_creation: 7109 } } },
    { invite: 'Alten', status: 'failed', tokens: { 'lm-studio': { calls: 1, input: 24, output: 5, cache_read: 0, cache_creation: 0 } } },
    { invite: 'Alten', status: 'done', reused: true, tokens: null },
    { invite: null, status: 'done', tokens: { 'claude-code': { calls: 1, input: 1, output: 2, cache_read: 0, cache_creation: 0 } } },
  ].map((line) => JSON.stringify(line));
  assert.equal(
    usageByInvite([...lines, 'not json', ''].join('\n')),
    'Alten\t3 jobs (1 reused, 1 failed)\tclaude-code 14119 read 200 written; lm-studio 24 read 5 written\n'
      + '(no invitation)\t1 job\tclaude-code 1 read 2 written\n',
  );
  assert.equal(usageByInvite(''), '');
});

test('itsacv invite --usage reads the QA log of --out', () => {
  const out = fresh();
  writeFileSync(join(out, 'qa-log.jsonl'), `${JSON.stringify({ invite: 'Alten', status: 'done', tokens: null })}\n`);
  const shown = spawnSync(process.execPath, [CLI, 'invite', '--usage', '--out', out], { encoding: 'utf8' });
  assert.equal(shown.status, 0, shown.stderr);
  assert.equal(shown.stdout, 'Alten\t1 job\tno tokens\n');
});

// redteam: two ESNs with one label merged in --usage, and --revoke of the
// label ended both. A live label is unique; a revoked one may be reused.
test('a live label is unique: a second invitation with it is refused until the first is revoked', () => {
  const out = fresh();
  createInvite(out, 'Alten');
  assert.throws(() => createInvite(out, 'Alten'), /already/);
  revokeInvite(out, 'Alten');
  assert.match(createInvite(out, 'Alten'), /^[0-9a-f]{24}$/);
});

// redteam: a fixed .tmp name kept a stale file's mode through the rename.
test('invites.json is 0600 even over a stale world-readable temporary file', { skip: process.platform === 'win32' }, () => {
  const out = fresh();
  writeFileSync(join(out, 'invites.json.tmp'), 'stale', { mode: 0o644 });
  createInvite(out, 'Alten');
  assert.equal(statSync(join(out, 'invites.json')).mode & 0o777, 0o600);
});

test('§9: two owners writing invites.json at once lose nothing (a lock file), a stale lock is taken over', async () => {
  const out = fresh();
  const { spawn } = await import('node:child_process');
  const labels = ['A', 'B', 'C', 'D', 'E', 'F'];
  await Promise.all(labels.map((label) => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [CLI, 'invite', label, '--out', out, '--public-host', 'cv.example.org']);
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`invite ${label}: ${code}`))));
  })));
  assert.deepEqual(Object.values(loadInvites(out)).map((invite) => invite.label).sort(), labels);
  const lock = join(out, 'invites.json.lock');
  writeFileSync(lock, 'held');
  assert.throws(() => createInvite(out, 'G', { waitMs: 50 }), /busy/);
  const { utimesSync } = await import('node:fs');
  const old = new Date(Date.now() - 120_000);
  utimesSync(lock, old, old);
  assert.match(createInvite(out, 'G', { waitMs: 50 }), /^[0-9a-f]{24}$/, 'a lock left by a crashed run is taken over');
  assert.equal(revokeInvite(out, 'G'), 1);
  assert.throws(() => readFileSync(lock), /ENOENT/, 'the lock is released');
});

test('itsacv invite --many: one link per label of a file, a refused label named, the others made', () => {
  const out = fresh();
  createInvite(out, 'Ana');
  const list = join(out, 'people.txt');
  writeFileSync(list, 'Ana\nSam D.\n\n  Lou B.  \n');
  const made = spawnSync(process.execPath, [CLI, 'invite', '--many', list, '--out', out, '--public-host', 'cv.example.org'], { encoding: 'utf8' });
  assert.equal(made.status, 2, 'one label was refused');
  const lines = made.stdout.trim().split('\n');
  assert.equal(lines.length, 2);
  assert.match(lines[0], /^Sam D\.\thttps:\/\/cv\.example\.org\/\?i=[0-9a-f]{24}$/);
  assert.match(lines[1], /^Lou B\.\thttps:\/\/cv\.example\.org\/\?i=[0-9a-f]{24}$/);
  assert.match(made.stderr, /Ana.*already live/);
  assert.deepEqual(Object.values(loadInvites(out)).map((invite) => invite.label).sort(), ['Ana', 'Lou B.', 'Sam D.']);
});

test('itsacv invite --funnel: per invitation, CVs asked, made, opinions, last activity', async () => {
  const { outreachFunnel } = await import('../src/invites.js');
  const invites = { a1: { label: 'Sam D.' }, b2: { label: 'Lou B.', revoked: true }, c3: { label: 'Ana' }, d4: { label: 'Zoé', opened: '2026-11-26T10:00:00Z' } };
  const log = [
    { invite: 'Sam D.', status: 'done', at: '2026-11-24T10:00:00Z' },
    { invite: 'Sam D.', status: 'failed', at: '2026-11-24T11:00:00Z' },
    { invite: 'Lou B.', status: 'done', at: '2026-11-20T10:00:00Z' },
    { invite: null, status: 'done', at: '2026-11-25T10:00:00Z' },
  ].map((entry) => JSON.stringify(entry)).join('\n');
  const feedback = [{ invite: 'Sam D.', rating: 4, at: '2026-11-24T12:00:00Z' }].map((entry) => JSON.stringify(entry)).join('\n');
  assert.equal(outreachFunnel(invites, log, feedback), [
    'Ana\tlive\tnot opened\t0 asked\t0 made\t0 opinions\tnever used',
    'Lou B.\trevoked\topened\t1 asked\t1 made\t0 opinions\tlast 2026-11-20',
    'Sam D.\tlive\topened\t2 asked\t1 made\tfailed: other 1\t1 opinion (4.0/5)\tlast 2026-11-24',
    'Zoé\tlive\topened 2026-11-26\t0 asked\t0 made\t0 opinions\tlast 2026-11-26',
    '',
  ].join('\n'));
});

test('markOpened: the first opening of a live invitation, once; a revoked or unknown code marks nothing', async () => {
  const { markOpened } = await import('../src/invites.js');
  const out = mkdtempSync(join(tmpdir(), 'itsacv-opened-'));
  const [sam, lou] = ['Sam D.', 'Lou B.'].map((label) => createInvite(out, label));
  markOpened(out, sam, '2026-12-23T10:00:00Z');
  markOpened(out, sam, '2026-12-24T10:00:00Z');
  revokeInvite(out, lou);
  markOpened(out, lou, '2026-12-23T10:00:00Z');
  markOpened(out, '__proto__', '2026-12-23T10:00:00Z');
  assert.deepEqual(loadInvites(out), { [sam]: { label: 'Sam D.', opened: '2026-12-23T10:00:00Z' }, [lou]: { label: 'Lou B.', revoked: true } });
});
