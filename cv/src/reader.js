// 2026-12-22 (red team): a visitor's document is read in a process of its
// own, one at a time, killed after a fixed time. A few hundred bytes can make
// a parser run for hours; the server must go on answering meanwhile. A thread
// was tried first: its terminate() left one spinning for ever, now and then.

import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/** A real CV or offer takes well under a second; the PDF reader starts Python. */
export const READ_LIMIT_MS = 15_000;
/** Documents waiting for their turn, past which a new one is refused. */
const MAX_WAITING = 8;
/** What one document may say, once read: far over any CV, under what would weigh. */
const MAX_SAID = 16 * 1024 * 1024;
const WORKER = fileURLToPath(new URL('./read-worker.js', import.meta.url));

let last = Promise.resolve();
let waiting = 0;

function apart(task, { limitMs = READ_LIMIT_MS, stall = false } = {}) {
  if (waiting >= MAX_WAITING) return Promise.reject(new Error('too many documents are being read: try again in a moment'));
  waiting += 1;
  const run = () => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--max-old-space-size=256', WORKER], { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
    const said = [];
    let size = 0;
    const stop = (error) => {
      child.kill('SIGKILL');
      reject(error);
    };
    const timer = setTimeout(() => stop(new Error(`too long to read (over ${Math.round(limitMs / 1000)} s)`)), limitMs);
    child.stdout.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_SAID) stop(new Error('too much text to read'));
      else said.push(chunk);
    });
    child.once('error', stop);
    // It may be gone before it has read its task: the end says so.
    child.stdin.on('error', () => {});
    child.once('close', () => {
      clearTimeout(timer);
      try {
        const { value, error } = JSON.parse(Buffer.concat(said).toString('utf8'));
        if (error === undefined) resolve(value);
        else reject(new Error(error));
      } catch {
        reject(new Error('the document could not be read'));
      }
    });
    child.stdin.end(JSON.stringify({ ...task, stall }));
  });
  const mine = last.then(run).finally(() => { waiting -= 1; });
  last = mine.catch(() => {});
  return mine;
}

/** src/sources.js readSource for a file or folder, apart. */
export const readApart = (spec, options) => apart({ kind: 'source', spec }, options);
/** src/sources.js offerFromFile, apart. */
export const offerApart = (name, buffer, options) => apart({ kind: 'offer', name, data: Buffer.from(buffer).toString('base64') }, options);
