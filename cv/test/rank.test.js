// 5.2a: N offers ranked by code, the model only on the best K.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { rankOffers, rankMarkdown, estimateTokens } from '../src/rank.js';

const CLI = new URL('../bin/itsacv.js', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const synthetic = () => JSON.parse(readFileSync(new URL('./fixtures/profile.synthetic.json', import.meta.url), 'utf8'));
const item = (name) => ({ name, importance: 'must' });
const OFFERS = [
  { name: 'k8s', text: 'k8s offer', listed: ['Kubernetes', 'AWS', 'Terraform', 'Docker'].map(item) },
  { name: 'none', text: 'none offer', listed: ['Rust', 'Kafka'].map(item) },
  { name: 'dba', text: 'dba offer', listed: ['PostgreSQL', 'Oracle', 'Python', 'Astreintes'].map(item) },
];

test('rankOffers: the best share first, only the top K chosen, each with its estimate', () => {
  const rows = rankOffers(OFFERS, synthetic(), { top: 2, tokensOf: (offer) => offer.text.length });
  assert.deepEqual(rows.map((row) => [row.name, row.covered, row.total, row.chosen]), [['k8s', 4, 4, true], ['dba', 3, 4, true], ['none', 0, 2, false]]);
  assert.equal(rows[0].tokens, 'k8s offer'.length);
});

test('rankOffers: an offer covered by nothing is never chosen, whatever K', () => {
  const rows = rankOffers(OFFERS, synthetic(), { top: 5, tokensOf: () => 1 });
  assert.equal(rows.find((row) => row.name === 'none').chosen, false);
});

test('rankMarkdown: one line per offer, the chosen marked, their estimate summed', () => {
  const text = rankMarkdown(rankOffers(OFFERS, synthetic(), { top: 1, tokensOf: () => 1000 }));
  assert.match(text, /\| 1 \| k8s \| 4\/4 \| 88 % \| 1000 \| oui \|/);
  assert.match(text, /\| 3 \| none \| 0\/2 \| 0 % \| 1000 \| non \|/);
  assert.match(text, /1 offre\(s\) retenue\(s\), environ 1000 tokens d'entrée pour l'analyse/);
});

test('rankMarkdown: a name with a pipe or a line break stays in its cell', () => {
  const text = rankMarkdown([{ name: 'SRE | Paris\nCDI', covered: 1, total: 2, share: 0.5, tokens: 10, chosen: true }]);
  assert.match(text, /\| 1 \| SRE \\\| Paris CDI \| 1\/2 \|/);
});

test('estimateTokens: the analysis prompt, four characters a token', () => {
  const estimate = estimateTokens(synthetic(), 'an offer', OFFERS[0].listed);
  assert.ok(estimate > 100 && estimate < 20000, String(estimate));
});

test('5.2a: itsacv rank reads the cached listings, calls no model without --run', () => {
  const home = mkdtempSync(join(tmpdir(), 'itsacv-rank-'));
  try {
    const out = join(home, 'out');
    mkdirSync(join(out, '.listings'), { recursive: true });
    writeFileSync(join(home, 'profile.json'), JSON.stringify(synthetic()));
    const files = OFFERS.map((offer) => {
      const file = join(home, `${offer.name}.txt`);
      writeFileSync(file, offer.text);
      writeFileSync(join(out, '.listings', `${createHash('sha256').update(offer.text).digest('hex')}.json`), JSON.stringify(offer.listed));
      return file;
    });
    // No router listens there: any model call would fail the run.
    const run = spawnSync(process.execPath, [CLI, 'rank', ...files, '--top', '1', '--out', out, '--profile', join(home, 'profile.json'), '--url', 'http://127.0.0.1:9'], { encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr);
    assert.match(run.stdout, /\| 1 \| k8s \| 4\/4 \| 88 % \| \d+ \| oui \|/);
    assert.match(run.stdout, /\| 2 \| dba \| 3\/4 \| 75 % \| \d+ \| non \|/);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test('5.2b: rankListed lists each offer once, through the cache, then ranks', async () => {
  const { rankListed } = await import('../src/rank.js');
  const kept = new Map();
  const cache = { read: (offer) => kept.get(offer) ?? null, write: (offer, listed) => kept.set(offer, listed) };
  let asked = 0;
  const llm = async ({ prompt }) => {
    asked += 1;
    const names = prompt.includes('k8s') ? ['Kubernetes', 'AWS', 'Terraform', 'Docker'] : ['Rust', 'Kafka'];
    return { text: JSON.stringify({ requirements: names.map((name) => ({ name, importance: 'must' })) }) };
  };
  const offers = [{ title: 'none', text: 'none offer' }, { title: 'k8s', text: 'k8s offer' }];
  const first = await rankListed({ offers, profile: synthetic(), top: 1, llm, cache });
  assert.deepEqual(first.map((row) => [row.name, row.index, row.chosen]), [['k8s', 1, true], ['none', 0, false]]);
  await rankListed({ offers, profile: synthetic(), top: 1, llm, cache });
  assert.equal(asked, 2, 'the second ranking reads the cache');
});

// 4.4: the employer's side, the same ranking with the roles swapped.
test('4.4: rankProfiles orders the profiles for one offer, the top K chosen', async () => {
  const { rankProfiles } = await import('../src/rank.js');
  const dba = synthetic();
  const none = { ...synthetic(), skills: synthetic().skills.filter((skill) => skill.id === 'gcp') };
  const rows = rankProfiles(OFFERS[2].listed, [{ id: 'none', profile: none }, { id: 'dba', profile: dba }], { top: 1 });
  assert.deepEqual(rows.map((row) => [row.name, row.chosen]), [['dba', true], ['none', false]]);
});

test('4.4: itsacv match ranks the profiles of --profiles for one offer, no model call without --run', () => {
  const home = mkdtempSync(join(tmpdir(), 'itsacv-match-'));
  try {
    const out = join(home, 'out');
    mkdirSync(join(out, '.listings'), { recursive: true });
    mkdirSync(join(home, 'profiles'));
    writeFileSync(join(home, 'profile.json'), JSON.stringify(synthetic()));
    writeFileSync(join(home, 'profiles', 'twin.json'), JSON.stringify(synthetic()));
    writeFileSync(join(home, 'dba.txt'), OFFERS[2].text);
    writeFileSync(join(out, '.listings', `${createHash('sha256').update(OFFERS[2].text).digest('hex')}.json`), JSON.stringify(OFFERS[2].listed));
    const run = spawnSync(process.execPath, [CLI, 'match', join(home, 'dba.txt'), '--top', '1', '--out', out, '--profile', join(home, 'profile.json'), '--profiles', join(home, 'profiles'), '--url', 'http://127.0.0.1:9'], { encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr);
    assert.match(run.stdout, /\| 1 \| default \| 3\/4 \| 75 % \| \d+ \| oui \|/);
    assert.match(run.stdout, /\| 2 \| twin \| 3\/4 \| 75 % \| \d+ \| non \|/);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
