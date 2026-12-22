// 2026-12-22 (red team): a visitor's document is read in a thread of its own,
// one at a time, stopped after a fixed time. A few hundred bytes can make a
// parser run for hours; the server must go on answering meanwhile.

import { Worker } from 'node:worker_threads';

/** A real CV or offer takes well under a second; the PDF reader starts Python. */
export const READ_LIMIT_MS = 15_000;
/** Documents waiting for their turn, past which a new one is refused. */
const MAX_WAITING = 8;

let last = Promise.resolve();
let waiting = 0;

function apart(task, { limitMs = READ_LIMIT_MS, stall = false } = {}) {
  if (waiting >= MAX_WAITING) return Promise.reject(new Error('too many documents are being read: try again in a moment'));
  waiting += 1;
  const run = () => new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./read-worker.js', import.meta.url), { workerData: { ...task, limitMs, stall }, resourceLimits: { maxOldGenerationSizeMb: 256 } });
    const timer = setTimeout(() => reject(new Error(`too long to read (over ${Math.round(limitMs / 1000)} s)`)), limitMs);
    worker.once('message', ({ value, error }) => (error === undefined ? resolve(value) : reject(new Error(error))));
    worker.once('error', reject);
    worker.once('exit', () => reject(new Error('the document could not be read')));
    // Settled one way or another: the thread goes, whatever it was doing.
    worker.unref();
    const over = () => {
      clearTimeout(timer);
      void worker.terminate();
    };
    worker.once('message', over);
    worker.once('error', over);
    setTimeout(over, limitMs + 10).unref();
  });
  const mine = last.then(run).finally(() => { waiting -= 1; });
  last = mine.catch(() => {});
  return mine;
}

/** src/sources.js readSource for a file or folder, apart. */
export const readApart = (spec, options) => apart({ kind: 'source', spec }, options);
/** src/sources.js offerFromFile, apart. */
export const offerApart = (name, buffer, options) => apart({ kind: 'offer', name, bytes: new Uint8Array(buffer) }, options);
