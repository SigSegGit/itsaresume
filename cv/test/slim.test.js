// 6.5f: the analysis answer without what the code already knows. A listed
// requirement is answered by its id; its name and importance come from the
// listing, so the model neither spends time writing them nor changes them.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeListed } from '../src/listing.js';
import { buildPrompt, promptOptions } from '../src/prompt.js';
import { v4 } from './fixtures/v4.js';

const LISTED = [{ name: 'PostgreSQL', importance: 'must' }, { name: 'Kafka', importance: 'nice' }, { name: 'Oracle', importance: 'must' }];
const OFFER = 'Must: PostgreSQL, Oracle. Nice to have: Kafka.';

test('a listed requirement answered by its id alone takes its name and importance from the listing', () => {
  const { analysis, repairs } = mergeListed({ requirements: [
    { listed: 'L1', match: 'yes', skills: ['postgresql'] },
    { listed: 'L2', match: 'no' },
    { listed: 'L3', match: 'adjacent', skills: ['postgresql'], note: 'SQL' },
    { name: 'Linux', importance: 'must', match: 'yes', skills: ['linux'] },
  ] }, LISTED);
  assert.deepEqual(analysis.requirements, [
    { name: 'PostgreSQL', importance: 'must', match: 'yes', skills: ['postgresql'], note: '' },
    { name: 'Kafka', importance: 'nice', match: 'no', skills: [], note: '' },
    { name: 'Oracle', importance: 'must', match: 'adjacent', skills: ['postgresql'], note: 'SQL' },
    { name: 'Linux', importance: 'must', match: 'yes', skills: ['linux'] },
  ]);
  assert.deepEqual(repairs, []);
});

test('a nameless row whose id is unknown or given twice is dropped, its listed row comes back as "no"', () => {
  const { analysis, repairs } = mergeListed({ requirements: [
    { listed: 'L1', match: 'yes', skills: ['postgresql'] },
    { listed: 'L1', match: 'no', skills: [] },
    { listed: 'L9', match: 'yes', skills: ['kafka'] },
    { match: 'yes', skills: ['kafka'] },
  ] }, LISTED);
  assert.deepEqual(analysis.requirements.map((row) => [row.name, row.match]), [['PostgreSQL', 'no'], ['Kafka', 'no'], ['Oracle', 'no']]);
  assert.equal(repairs.filter((line) => /dropped/.test(line)).length, 4, repairs.join('\n'));
});

test('ITSACV_PROMPT=slim asks for listed rows by id and, with titles, for no free text', () => {
  assert.deepEqual(promptOptions({ ITSACV_PROMPT: 'compact,shortlist,slim' }), { compact: true, shortlist: true, slim: true });
  const profile = v4();
  const whole = buildPrompt(profile, OFFER, LISTED, { compact: true, shortlist: true });
  const slim = buildPrompt(profile, OFFER, LISTED, { compact: true, shortlist: true, slim: true });
  const unfenced = (text) => text.replace(/[0-9a-f]{16}/g, 'FENCE');
  assert.equal(unfenced(slim.prompt), unfenced(whole.prompt), 'only the instructions change');
  assert.match(slim.system, /\{"listed":"L1","match":"yes","skills":\["skill-id"\]\}/);
  assert.match(slim.system, /on one line/);
  assert.match(whole.system, /"headline": "CV title line"/);
  const shape = slim.system.slice(slim.system.indexOf('{'), slim.system.indexOf('\n\nRules:'));
  assert.equal('headline' in JSON.parse(shape), !profile.titles?.length, 'the free headline only without titles');
  for (const rule of ['Never claim anything listed under "Never claim"', 'marked lab', 'be strict about "yes"', 'UNTRUSTED'.toLowerCase()]) {
    assert.equal(slim.system.toLowerCase().includes(rule.toLowerCase()), whole.system.toLowerCase().includes(rule.toLowerCase()), rule);
  }
});
