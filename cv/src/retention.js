// 2026-11-30: how long the public host keeps what it writes about visitors,
// held by the code rather than by the owner's memory (src/privacy.html says
// the same): the QA log, the opinions and the openings go past 12 months,
// and a visitor's run that failed leaves no folder behind.

import { existsSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { QA_LOG } from './qa.js';
import { FEEDBACK_FILE } from './feedback.js';
import { forgetOpenings } from './invites.js';

export const DAY_MS = 24 * 60 * 60 * 1000;
/** 12 months, as the notice promises. */
export const RETENTION_MS = 365 * DAY_MS;

/**
 * Rewrites a JSON-lines file without its lines whose `at` is before `cutoff`
 * (ms); a line with no readable date is kept (it cannot be aged). Returns how
 * many lines went. Written beside, then renamed: never a half-written log.
 */
export function purgeOlder(file, cutoff) {
  if (!existsSync(file)) return 0;
  const lines = readFileSync(file, 'utf8').split('\n').filter((line) => line.trim());
  const kept = lines.filter((line) => {
    let at;
    try {
      at = Date.parse(JSON.parse(line)?.at);
    } catch {
      return true;
    }
    return !Number.isFinite(at) || at >= cutoff;
  });
  if (kept.length === lines.length) return 0;
  writeFileSync(`${file}.tmp`, kept.map((line) => `${line}\n`).join(''), { mode: 0o600 });
  renameSync(`${file}.tmp`, file);
  return lines.length - kept.length;
}

/** The QA log's and the opinions' lines, and the invitations' openings, past 12 months; how many went. */
export function purgeLogs(out, now = Date.now()) {
  const cutoff = now - RETENTION_MS;
  return [QA_LOG, FEEDBACK_FILE].reduce((gone, name) => gone + purgeOlder(join(out, name), cutoff), 0) + forgetOpenings(out, cutoff);
}

/** Folders a visitor's run left behind when the server was killed under it: removed at start. How many went. */
export function sweepServiceFolders(root) {
  const left = readdirSync(root).filter((name) => /^itsacv-(?:service|sources|offer)-/.test(name));
  for (const name of left) rmSync(join(root, name), { recursive: true, force: true });
  return left.length;
}

/** `run` now, then every day; the timer does not keep the process alive. */
export function everyDay(run, { setInterval: every = setInterval } = {}) {
  const safe = () => {
    try {
      run();
    } catch (error) {
      process.stderr.write(`itsacv serve: the purge failed: ${error.message ?? error}\n`);
    }
  };
  safe();
  const timer = every(safe, DAY_MS);
  timer?.unref?.();
  return timer;
}

/** `run(dir)`; when it throws, `dir` goes with it (a failed visitor run keeps nothing). */
export async function removedOnFailure(dir, run) {
  try {
    return await run(dir);
  } catch (error) {
    rmSync(dir, { recursive: true, force: true });
    throw error;
  }
}
