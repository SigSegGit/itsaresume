// 2.1d: the corpus labels say what the synthetic profile (fixtures/v4.js)
// honestly answers to each technical requirement: "match", judged by a
// reader, not copied from the code. The code is held to them whatever the
// model says. A label it misses today says `match_known` (a ratchet, both
// ways). Rows a reader would argue about carry no label.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { loadCorpus } from '../src/measure.js';
import { normalize } from '../src/normalize.js';
import { v4 } from './fixtures/v4.js';

const corpus = loadCorpus(fileURLToPath(new URL('../corpus', import.meta.url)));

function verdicts(entry, rows, answered) {
  const requirements = rows.map(({ name, importance }) => ({ name, importance, note: '', ...answered }));
  const { analysis } = normalize({ language: entry.language, fit: {}, headline: 'SRE', summary: ['SRE.'], requirements, experiences: [], skill_groups: [] }, v4(), { offer: entry.offer });
  return new Map(analysis.requirements.flatMap((row) => [row.name, ...(row.members ?? [])].map((name) => [name, row])));
}

const labelled = corpus.flatMap((entry) => entry.requirements.filter((row) => row.match).map((row) => ({ entry, row })));

test('the corpus labels at least 150 technical requirements with the match the profile deserves', () => {
  assert.ok(labelled.length >= 150, `${labelled.length} labels`);
  assert.deepEqual(labelled.filter(({ row }) => !['yes', 'adjacent', 'no'].includes(row.match)).map(({ row }) => row.name), []);
});

test('a model that says "no" to everything takes nothing the profile holds: the code restores each labelled match', () => {
  const wrong = [];
  for (const { entry, row } of labelled) {
    const found = verdicts(entry, [row], { match: 'no', skills: [] }).get(row.name);
    if (found?.match !== row.match) wrong.push(`${entry.id}: ${row.name}`);
  }
  assert.deepEqual(wrong, labelled.filter(({ row }) => row.match_known).map(({ entry, row }) => `${entry.id}: ${row.name}`));
});

test('a model that says "yes" through an unrelated skill gains no yes the label refuses', () => {
  const wrong = [];
  for (const { entry, row } of labelled) {
    if (row.match === 'yes') continue;
    const found = verdicts(entry, [row], { match: 'yes', skills: ['terraform'] }).get(row.name);
    if (found?.match === 'yes') wrong.push(`${entry.id}: ${row.name}`);
  }
  assert.deepEqual(wrong, []);
});

test('an offer of another trade finds nothing technical in the profile', () => {
  const found = [];
  for (const entry of corpus.filter(({ id }) => id.includes('offtrack'))) {
    for (const row of verdicts(entry, entry.requirements, { match: 'no', skills: [] }).values()) if (row.match !== 'no' && !row.kind) found.push(`${entry.id}: ${row.name}`);
  }
  assert.deepEqual(found, []);
});
