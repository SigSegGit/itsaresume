// The premium site's attack surface, 2026-11-29 audit: what a stale user
// object, a forged Host header, a plain cookie over HTTPS, a framing page or
// an unconfirmed address bearing an admin's name could buy before it.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { request as httpRequest } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStore, CHAT, PREVIEWS_PER_DAY } from '../premium/accounts.js';
import { createPremiumApp } from '../premium/server.js';

/** Two copies of one account, as two requests in flight each loaded it. */
const twice = (store, email) => {
  const { token } = store.register(email, 'long enough');
  return [store.user(token), store.user(token)];
};
/** Two fresh copies of an existing account. */
const again = (store, email) => [0, 1].map(() => store.user(store.login(email, 'long enough').token));

test('security: a credit is spent once, whatever stale copy of the account spends it', () => {
  const store = createStore(null);
  const [first] = twice(store, 'race@example.org');
  store.buy(first, 'pack5');
  store.adjustCredits('boss@example.org', 'race@example.org', -4, 'down to one');
  const [a, b] = again(store, 'race@example.org');
  store.debit(a);
  assert.throws(() => store.debit(b), /credit/, 'the second copy still read 1 credit');
  assert.equal(store.adminUsers('race@')[0].credits, 0, 'never below zero');
});

test('security: a chat refill and the chat messages cannot go below zero from stale copies', () => {
  const store = createStore(null);
  const [first] = twice(store, 'chat@example.org');
  store.buy(first, 'pack5');
  store.adjustCredits('boss@example.org', 'chat@example.org', -4, 'down to one');
  const [a, b] = again(store, 'chat@example.org');
  store.refillChat(a);
  assert.throws(() => store.refillChat(b), /credit/);
  assert.equal(store.adminUsers('chat@')[0].credits, 0);
  // Every message left spent by one copy; the other, stale, gets none.
  const [c, d] = again(store, 'chat@example.org');
  for (let i = 0; i < CHAT.free + CHAT.perCredit; i += 1) assert.equal(store.chatSpend(c), true);
  assert.equal(store.chatSpend(d), false, 'the stale copy still read messages left');
  assert.equal(store.adminUsers('chat@')[0].chat_left, 0);
  store.chatRefund(d);
  assert.equal(store.adminUsers('chat@')[0].chat_left, 1, 'a failed message gives its turn back');
});

test('security: the daily free previews hold across stale copies of the account', () => {
  const store = createStore(null);
  const copies = Array.from({ length: PREVIEWS_PER_DAY + 2 }, () => null);
  const { token } = store.register('preview@example.org', 'long enough');
  for (let i = 0; i < copies.length; i += 1) copies[i] = store.user(token);
  const allowed = copies.map((user) => store.previewAllowed(user)).filter(Boolean).length;
  assert.equal(allowed, PREVIEWS_PER_DAY);
});

async function serve(options = {}) {
  const store = createStore(null);
  const mails = [];
  const app = createPremiumApp({
    store, analyse: async () => ({}), pageOf: () => ({}), profileOf: () => ({}),
    mailer: { send: async (mail) => { mails.push(mail); } }, ...options,
  });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const port = server.address().port;
  /** node:http, not fetch: fetch never lets a caller choose the Host header. */
  const call = (path, { body, headers = {} } = {}) => new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : undefined;
    const req = httpRequest({ host: '127.0.0.1', port, path, method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...headers } }, (response) => {
      let text = '';
      response.on('data', (chunk) => { text += chunk; });
      response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, text }));
    });
    req.on('error', reject);
    req.end(payload);
  });
  return { server, call, store, mails };
}

test('security: a mailed link names the configured public host, never the Host header a client sent', async () => {
  const { server, call, store, mails } = await serve({ publicHost: 'cv.example.org' });
  try {
    store.register('host@example.org', 'long enough');
    const answer = await call('/api/password/forgot', { body: { email: 'host@example.org' }, headers: { host: 'attacker.example.net', 'x-forwarded-proto': 'https', 'x-forwarded-prefix': '/premium' } });
    assert.equal(answer.status, 200);
    assert.match(mails[0].text, /https:\/\/cv\.example\.org\/premium\/#reset=[0-9a-f]+/);
    assert.ok(!mails[0].text.includes('attacker'), 'the forged host never reaches the mail');
  } finally {
    server.close();
  }
});

test('security: the session cookie is Secure behind HTTPS, and stays usable on the local http demo', async () => {
  const { server, call } = await serve();
  try {
    const body = { email: 'cookie@example.org', password: 'long enough', accept: true };
    const https = await call('/api/register', { body, headers: { 'x-forwarded-proto': 'https' } });
    assert.match(String(https.headers['set-cookie']), /; Secure/);
    assert.match(String(https.headers['set-cookie']), /HttpOnly; SameSite=Strict/);
    const local = await call('/api/login', { body });
    assert.equal(local.status, 200);
    assert.doesNotMatch(String(local.headers['set-cookie']), /Secure/);
  } finally {
    server.close();
  }
});

test('security: no page can be framed, no answer is sniffed', async () => {
  const { server, call } = await serve();
  try {
    const page = await call('/');
    assert.match(page.headers['content-security-policy'], /frame-ancestors 'none'/);
    assert.match(page.headers['content-security-policy'], /base-uri 'none'/);
    for (const path of ['/api/packs', '/api/me', '/nowhere']) {
      assert.equal((await call(path)).headers['x-content-type-options'], 'nosniff', path);
    }
  } finally {
    server.close();
  }
});

test('security: an unconfirmed account bearing a listed admin address is no admin', async () => {
  const { server, call, store } = await serve({ admins: ['boss@example.org'] });
  try {
    const { token } = store.register('boss@example.org', 'long enough');
    const auth = { authorization: `Bearer ${token}` };
    assert.equal((await call('/api/admin/stats', { headers: auth })).status, 403, 'registered first by anyone, never confirmed');
    assert.equal(JSON.parse((await call('/api/me', { headers: auth })).text).admin, false);
    store.confirmEmail(store.verifyToken('boss@example.org'));
    assert.equal((await call('/api/admin/stats', { headers: auth })).status, 200, 'confirmed: the admin');
  } finally {
    server.close();
  }
});

test('security: the data folder is the service user\'s alone (database, snapshots, outbox)', { skip: process.platform === 'win32' && 'POSIX modes only' }, async () => {
  const data = mkdtempSync(join(tmpdir(), 'premium-mode-'));
  const server = fileURLToPath(new URL('../premium/server.js', import.meta.url));
  const child = spawn(process.execPath, [server, '--port', '0', '--data', data, '--router', 'http://127.0.0.1:9'], { env: { ...process.env, PREMIUM_BACKUP_RECIPIENTS: '', PREMIUM_SMTP_URL: '', STRIPE_SECRET_KEY: '' }, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('the server did not start')), 15000);
      child.stdout.on('data', (chunk) => { if (/premium demo on/.test(String(chunk))) { clearTimeout(timer); resolve(); } });
      child.once('exit', (code) => reject(new Error(`exited ${code}`)));
    });
    assert.equal(statSync(join(data, 'premium.db')).mode & 0o077, 0, 'premium.db');
    assert.equal(statSync(join(data, 'snapshots')).mode & 0o077, 0, 'snapshots/');
  } finally {
    child.kill();
    rmSync(data, { recursive: true, force: true });
  }
});
