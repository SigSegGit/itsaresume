// The one place that lets a test open a browser on a person's machine.
//
// 2026-12-22: the owner was locked out of his own Windows session while the
// browser tests ran in a loop, about eleven browsers with a new profile each
// time. Measured with his agreement that evening: Edge or Chrome opened on a
// new profile adds exactly one wrong password to the session's count (six
// launches, four new profiles, four counted); the same profile opened again
// adds none. Ten lock the session. So on Windows no test opens a browser unless asked to
// (ITSACV_LOCAL_BROWSER=1), and then never when the count is not low. The CI
// runs them all on Linux.

import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';

/** Wrong passwords counted against the session, past which nothing is opened (it locks at 10 on the owner's). */
export const MOST_WRONG = 3;

/** The reason not to open a browser here, or null. `account()` gives { locked, wrong }, or null when unreadable. */
export function refusal({ platform = process.platform, env = process.env, account = readAccount } = {}) {
  if (platform !== 'win32') return null;
  if (env.ITSACV_LOCAL_BROWSER !== '1') return 'opens no browser on Windows (it may lock the session): the CI runs it on Linux; ITSACV_LOCAL_BROWSER=1 to force it';
  const seen = account();
  if (!seen) return 'the count of wrong passwords cannot be read';
  if (seen.locked || seen.wrong > MOST_WRONG) return `the Windows session counts ${seen.wrong} wrong passwords: opening a browser could lock it`;
  return null;
}

/** Read again before each launch: a suite opens several. */
export function assertMayOpen(options) {
  const why = refusal(options);
  if (why) throw new Error(why);
}

function readAccount() {
  const script = "$u=[ADSI]('WinNT://./'+$env:USERNAME+',user'); ConvertTo-Json @{ locked=[bool]$u.IsAccountLocked; wrong=[int]$u.BadPasswordAttempts.Value }";
  const { status, stdout } = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8', windowsHide: true, timeout: 20_000 });
  try {
    const seen = JSON.parse(stdout);
    return status === 0 && typeof seen.locked === 'boolean' && Number.isInteger(seen.wrong) ? seen : null;
  } catch {
    return null;
  }
}

/** The first of these browsers installed on a person's Windows, when one may be opened. */
export const onWindows = (paths) => (process.platform === 'win32' && refusal() === null ? paths.find((path) => existsSync(path)) : undefined);
