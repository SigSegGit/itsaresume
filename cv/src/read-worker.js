// The thread of src/reader.js: one document, one answer.

import { parentPort, workerData } from 'node:worker_threads';
import { offerFromFile, readSource } from './sources.js';

try {
  // Only the tests ask for it: a parser that never ends.
  while (workerData.stall);
  const { kind, spec, name, bytes } = workerData;
  parentPort.postMessage({ value: kind === 'source' ? await readSource(spec) : await offerFromFile(name, Buffer.from(bytes)) });
} catch (error) {
  parentPort.postMessage({ error: String(error.message ?? error) });
}
