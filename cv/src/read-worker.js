// The process of src/reader.js: one document on stdin, one answer on stdout.

import { offerFromFile, readSource } from './sources.js';

let answer;
try {
  let asked = '';
  for await (const chunk of process.stdin.setEncoding('utf8')) asked += chunk;
  const { kind, spec, name, data, stall } = JSON.parse(asked);
  // Only the tests ask for it: a parser that never ends.
  while (stall);
  answer = { value: kind === 'source' ? await readSource(spec) : await offerFromFile(name, Buffer.from(data, 'base64')) };
} catch (error) {
  answer = { error: String(error.message ?? error) };
}
process.stdout.write(JSON.stringify(answer));
