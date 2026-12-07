// The VM stack (deploy/vm-generator/compose.yaml) checks the router on the
// port it listens on: the image's own HEALTHCHECK asks 8787, the VM's
// router listens on 8789, and Docker called a working router unhealthy
// (seen 2026-10-05).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MODELS } from '../src/qa.js';

const compose = readFileSync(new URL('../deploy/vm-generator/compose.yaml', import.meta.url), 'utf8');

// 2026-11-30: the notice's controller and contact reach serve from the VM's
// data .env (CV_CONTROLLER, CV_CONTACT), each one argument even with spaces;
// no value is written in the repository.
test('the VM generator passes the notice’s controller and contact from its .env, as single arguments', () => {
  const generator = compose.slice(compose.indexOf('  generator:'), compose.indexOf('  premium:'));
  assert.ok(generator.includes('$${CV_CONTROLLER:+--controller \\"$$CV_CONTROLLER\\"}'), 'the controller, quoted');
  assert.ok(generator.includes('$${CV_CONTACT:+--contact \\"$$CV_CONTACT\\"}'), 'the contact, quoted');
  assert.doesNotMatch(generator, /--(?:controller|contact) [^\\$]/, 'no value written here');
});

test('the VM router is health-checked on the port it listens on', () => {
  const router = compose.slice(compose.indexOf('  router:'), compose.indexOf('  generator:'));
  const listen = router.match(/"--listen", "127\.0\.0\.1:(\d+)"/)?.[1];
  assert.ok(listen, 'the router names its listen port');
  const health = router.match(/healthcheck:[\s\S]*?127\.0\.0\.1:(\d+)\/healthz/)?.[1];
  assert.equal(health, listen, 'the healthcheck asks the listen port');
});

// The owner, 2026-12-07: the VM also runs his ITSaNAS instances, his home
// automation and cameras, and his SSH; until itsaresume earns money it
// yields to them. Each of its services is capped (CPU, memory, processes),
// weighs a quarter of a default container, and is killed first on OOM.
test('every itsaresume service on the VM is capped and yields to the rest', () => {
  const services = ['router', 'generator', 'premium'];
  for (const [index, name] of services.entries()) {
    const start = compose.indexOf(`  ${name}:`);
    const end = index + 1 < services.length ? compose.indexOf(`  ${services[index + 1]}:`) : compose.length;
    const block = compose.slice(start, end);
    const value = (key) => Number(block.match(new RegExp(`^    ${key}: "?([\\d.]+)`, 'm'))?.[1]);
    assert.ok(value('cpus') > 0 && value('cpus') <= 1, `${name}: at most one of the two cores`);
    assert.ok(value('cpu_shares') > 0 && value('cpu_shares') < 1024, `${name}: below a default container's weight`);
    assert.match(block, /^    mem_limit: \d+[mg]$/m, `${name}: a memory cap`);
    assert.ok(value('oom_score_adj') > 0, `${name}: killed before the rest`);
    assert.ok(value('pids_limit') > 0, `${name}: a process cap`);
  }
});

// 2.31b: a comparison is one job per model: a queue of three refused it always.
test('the VM queue holds a whole comparison', () => {
  // 2.49 (seen 2026-11-18): five models answered, the queue held four, the
  // comparison was refused. It holds every model of the menu, and one more.
  const models = MODELS.filter((model) => model !== 'auto').length;
  assert.ok(Number(compose.match(/--max-queued (\d+)/)?.[1]) > models, `${models} models and one visitor more`);
});

// A file mounted alone keeps the inode it was mounted with: when the owner
// replaced profile.json on the VM, the generator kept reading the old one
// against the new sources/, and every run failed its quote check (seen
// 2026-11-06). Only directories are mounted.
test('the VM generator mounts directories only, never a file alone', () => {
  const generator = compose.slice(compose.indexOf('  generator:'));
  const mounts = [...generator.matchAll(/^\s+- \$\{DATA[^}]*\}\/([^:]+):(\/data\/[^:\s]+)/gm)];
  assert.ok(mounts.length >= 2, 'the generator mounts its data');
  for (const [, source, target] of mounts) assert.ok(!/\.\w+$/.test(source), `${source} -> ${target} is a file`);
  const profile = generator.match(/ITSACV_PROFILE: (\S+)/)?.[1];
  assert.ok(mounts.some(([, , target]) => profile.startsWith(`${target}/`)), 'the profile is read inside a mounted directory');
});

// 2.49 (the owner, 2026-11-18: "very insufficient, even for my own tests"):
// the public caps leave room for a day of demos and of the owner's tests.
test('the VM caps leave room for a day of demos', () => {
  assert.ok(Number(compose.match(/--per-day (\d+)/)?.[1]) >= 100, 'per day');
  assert.ok(Number(compose.match(/--per-hour (\d+)/)?.[1]) >= 30, 'per visitor per hour');
  assert.ok(Number(compose.match(/--max-queued (\d+)/)?.[1]) >= 12, 'two comparisons at once');
});

// 6.1: the public instance runs the service mode (a visitor's own profile, nothing kept).
test('the VM runs the service mode', () => {
  assert.match(compose, /--max-queued \d+ --service /);
});

// 2026-11-29 audit: every container drops its capabilities and can never
// gain one back; the premium service, which writes only its data folder,
// runs on a read-only root.
const service = (text, name) => {
  const start = text.indexOf(`  ${name}:\n`);
  const next = text.slice(start + 1).search(/\n {2}[a-z][\w-]*:\n|\nvolumes:/);
  return text.slice(start, next < 0 ? undefined : start + 1 + next);
};

test('every VM container runs without capabilities or a way to gain them', () => {
  for (const name of ['router', 'generator', 'premium']) {
    const block = service(compose, name);
    assert.match(block, /security_opt:\s*\[\s*"?no-new-privileges:true"?\s*\]/, name);
    assert.match(block, /cap_drop:\s*\[\s*ALL\s*\]/, name);
  }
  const premium = service(compose, 'premium');
  assert.match(premium, /read_only: true/);
  assert.match(premium, /tmpfs:\s*\[\s*\/tmp\s*\]/, 'SQLite and Node keep their scratch files in /tmp');
});

const front = readFileSync(new URL('../deploy/vm/compose.yaml', import.meta.url), 'utf8');
const caddyfile = readFileSync(new URL('../deploy/vm/Caddyfile', import.meta.url), 'utf8');

test('the public front runs a pinned Caddy, only allowed to bind its ports', () => {
  assert.match(front, /image: caddy:\d+\.\d+\.\d+/, 'a release, never the moving caddy:2');
  const caddy = service(front, 'caddy');
  assert.match(caddy, /security_opt:\s*\[\s*"?no-new-privileges:true"?\s*\]/);
  assert.match(caddy, /cap_drop:\s*\[\s*ALL\s*\]/);
  assert.match(caddy, /cap_add:\s*\[\s*NET_BIND_SERVICE\s*\]/);
});

test('the public front sends the security headers on every answer', () => {
  for (const header of [
    /Strict-Transport-Security "max-age=31536000; includeSubDomains"/,
    /X-Content-Type-Options "nosniff"/,
    /X-Frame-Options "DENY"/,
    /Referrer-Policy "no-referrer"/,
    /Permissions-Policy "[^"]*camera=\(\)[^"]*"/,
    /-Server\b/,
  ]) assert.match(caddyfile, header);
});
