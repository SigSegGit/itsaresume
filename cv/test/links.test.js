// 2.25a: links between an offer's words and the owner's skills, mined from
// the model's past matches (accepted by code from 3 distinct offers) or ruled
// by the owner (same / near / no, in a private file beside the profile).
// 2.3b-ii: the shortlist those links and the lexicon give each listed
// requirement, offered to the model first, never a lock.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MIN_OFFERS, linkedSkills, mergeLinks, mineLinks, readLinks, shortlist } from '../src/links.js';
import { normalize } from '../src/normalize.js';
import { buildPrompt } from '../src/prompt.js';

function profile(links = []) {
  const p = JSON.parse(readFileSync(new URL('./fixtures/profile.synthetic.json', import.meta.url), 'utf8'));
  p.skills.push({ id: 'ad', name: 'Active Directory', group: 'iac', level: 'proficient', aliases: ['AD'] });
  p.links = links;
  return p;
}

const run = (requirements) => ({ requirements });
const analysis = (requirements) => ({
  language: 'fr',
  fit: { score: 50, verdict: 'partial', rationale: '' },
  headline: 'SRE',
  summary: ['SRE.'],
  requirements,
  experiences: [],
  skill_groups: [],
});

test('mining pairs each content word of a matched requirement with its skills, counted once per offer', () => {
  const p = profile();
  const mined = mineLinks([
    run([{ name: 'Chaîne CI/CD', match: 'yes', skills: ['docker'] }, { name: 'CI/CD encore', match: 'yes', skills: ['docker'] }]),
    run([{ name: 'Pipelines CI/CD', match: 'adjacent', skills: ['docker', 'unknown'] }]),
    run([{ name: 'CI/CD', match: 'no', skills: [] }]),
  ], p);
  const ci = mined.find((link) => link.words === 'ci' && link.skill === 'docker');
  assert.equal(ci.offers, 2, 'two offers, the repeat inside one offer counts once, a "no" never');
  assert.ok(!mined.some((link) => link.skill === 'unknown'), 'a skill the profile lacks is not mined');
  assert.ok(!mined.some((link) => link.words === 'de' || link.words === 'encore' && link.offers > 1));
});

test('a mined link joins the shortlist from 3 offers; below that it waits for a verdict', () => {
  assert.equal(MIN_OFFERS, 3);
  const p = profile([
    { words: 'ci', skill: 'docker', offers: 3, verdict: null },
    { words: 'pipeline', skill: 'terraform', offers: 2, verdict: null },
  ]);
  assert.deepEqual(linkedSkills(p.links, 'Chaîne CI/CD').mined, ['docker']);
  assert.deepEqual(linkedSkills(p.links, 'Pipelines de livraison').mined, [], '2 offers: waiting');
  assert.ok(shortlist(p, 'Chaîne CI/CD').includes('docker'));
  assert.ok(!shortlist(p, 'Pipelines de livraison').includes('terraform'));
});

test('the owner’s verdicts rule: same and near join the shortlist whatever the count, no removes a skill from it', () => {
  const p = profile([
    { words: 'pipeline', skill: 'terraform', offers: 1, verdict: 'same' },
    { words: 'base', skill: 'oracle', offers: 9, verdict: 'no' },
  ]);
  assert.ok(shortlist(p, 'Pipelines de livraison').includes('terraform'));
  assert.ok(shortlist(p, 'Bases PostgreSQL').includes('postgresql'), 'the lexicon’s names stay');
  assert.ok(!shortlist(p, 'Bases de données').includes('oracle'), 'a "no" ruling is never offered');
});

test('words match whole words of the requirement, not inside another word', () => {
  const p = profile([{ words: 'ad cs', skill: 'ad', offers: 0, verdict: 'near' }]);
  assert.deepEqual(linkedSkills(p.links, 'PKI / AD CS').near, ['ad']);
  assert.deepEqual(linkedSkills(p.links, 'Cadcs').near, []);
});

test('merging keeps the owner’s verdicts and refreshes the counts', () => {
  const merged = mergeLinks(
    [{ words: 'ci', skill: 'docker', offers: 1, verdict: 'no' }],
    [{ words: 'ci', skill: 'docker', offers: 4 }, { words: 'sql', skill: 'oracle', offers: 1 }],
  );
  assert.deepEqual(merged, [
    { words: 'ci', skill: 'docker', offers: 4, verdict: 'no' },
    { words: 'sql', skill: 'oracle', offers: 1, verdict: null },
  ]);
});

test('the links file: missing is empty, a wrong verdict stops the run', () => {
  const dir = mkdtempSync(join(tmpdir(), 'links-'));
  assert.deepEqual(readLinks(join(dir, 'links.json')), []);
  writeFileSync(join(dir, 'links.json'), JSON.stringify({ links: [{ words: 'ci', skill: 'docker', offers: 1, verdict: 'maybe' }] }));
  assert.throws(() => readLinks(join(dir, 'links.json')), /verdict/);
});

test('AD CS ruled near Active Directory: a "yes" through AD is adjacent, never yes', () => {
  const p = profile([{ words: 'ad cs', skill: 'ad', offers: 0, verdict: 'near' }, { words: 'adfs', skill: 'ad', offers: 0, verdict: 'near' }]);
  const { analysis: out } = normalize(analysis([{ name: 'AD CS', importance: 'must', match: 'yes', skills: ['ad'], note: '' }]), p);
  assert.equal(out.requirements[0].match, 'adjacent');
  assert.deepEqual(out.requirements[0].skills, ['ad']);
});

test('ADFS ruled near Active Directory: a "no" is adjacent through AD, never no', () => {
  const p = profile([{ words: 'adfs', skill: 'ad', offers: 0, verdict: 'near' }]);
  const { analysis: out } = normalize(analysis([{ name: 'ADFS', importance: 'must', match: 'no', skills: [], note: '' }]), p);
  assert.equal(out.requirements[0].match, 'adjacent');
  assert.deepEqual(out.requirements[0].skills, ['ad']);
});

test('a "no" ruling drops that pick; with nothing left the requirement is no', () => {
  const p = profile([{ words: 'pki', skill: 'ad', offers: 5, verdict: 'no' }]);
  const { analysis: out } = normalize(analysis([{ name: 'PKI', importance: 'must', match: 'adjacent', skills: ['ad'], note: '' }]), p);
  assert.equal(out.requirements[0].match, 'no');
  assert.deepEqual(out.requirements[0].skills, []);
});

test('the prompt offers each listed requirement its shortlist, and says it is not a limit', () => {
  const p = profile([{ words: 'ci', skill: 'docker', offers: 3, verdict: null }]);
  const listed = [{ name: 'Chaîne CI/CD', importance: 'must' }, { name: 'Gouvernance', importance: 'nice' }];
  assert.doesNotMatch(buildPrompt(p, 'Offre.', listed).prompt, /candidates/, 'off by default until a real replay');
  const { prompt } = buildPrompt(p, 'Offre : chaîne CI/CD et PostgreSQL.', listed, { shortlist: true });
  assert.match(prompt, /- L1: Chaîne CI\/CD \(must\) — candidates: docker/);
  assert.match(prompt, /- L2: Gouvernance \(nice\)$/m, 'no candidate, nothing added');
  assert.match(prompt, /any other catalogue skill/i);
});

test('a pick outside the shortlist stays met when the grounding keeps it', () => {
  const p = profile([{ words: 'ci', skill: 'docker', offers: 3, verdict: null }]);
  const { analysis: out } = normalize(analysis([{ name: 'Python', importance: 'must', match: 'yes', skills: ['python'], note: '' }]), p);
  assert.equal(out.requirements[0].match, 'yes');
});

test('loadProfile reads links.json beside the profile', async () => {
  const { loadProfile } = await import('../src/run.js');
  const dir = mkdtempSync(join(tmpdir(), 'links-profile-'));
  const p = profile();
  delete p.links;
  writeFileSync(join(dir, 'profile.json'), JSON.stringify(p));
  writeFileSync(join(dir, 'links.json'), JSON.stringify({ links: [{ words: 'ADFS', skill: 'ad', offers: 0, verdict: 'near' }] }));
  assert.deepEqual(loadProfile(join(dir, 'profile.json')).profile.links, [{ words: 'adf', skill: 'ad', offers: 0, verdict: 'near' }]);
});

test('the compact catalogue and the shortlist are on by default (2.25d); ITSACV_PROMPT=off is the whole prompt', async () => {
  const { promptOptions } = await import('../src/prompt.js');
  assert.deepEqual(promptOptions({}), { compact: true, shortlist: true });
  assert.deepEqual(promptOptions({ ITSACV_PROMPT: '' }), { compact: true, shortlist: true });
  assert.deepEqual(promptOptions({ ITSACV_PROMPT: 'off' }), { compact: false, shortlist: false });
  assert.deepEqual(promptOptions({ ITSACV_PROMPT: 'shortlist' }), { compact: false, shortlist: true });
  assert.deepEqual(promptOptions({ ITSACV_PROMPT: 'compact' }), { compact: true, shortlist: false });
  assert.deepEqual(promptOptions({ ITSACV_PROMPT: 'compact, shortlist' }), { compact: true, shortlist: true });
  assert.throws(() => promptOptions({ ITSACV_PROMPT: 'tiny' }), /ITSACV_PROMPT/);
});

// 6.5 (2026-11-23): the skills' terms are 1.45k of the prompt's ~5.5k tokens;
// "noterms" leaves them out, for measuring a smaller prompt on the real offers.
test('ITSACV_PROMPT=noterms leaves the skills\' terms out of the catalogue (6.5)', async () => {
  const { promptOptions } = await import('../src/prompt.js');
  assert.deepEqual(promptOptions({ ITSACV_PROMPT: 'compact,shortlist,noterms' }), { compact: true, shortlist: true, noTerms: true });
  const profile = JSON.parse(readFileSync(new URL('./fixtures/profile.synthetic.json', import.meta.url), 'utf8'));
  const skill = profile.skills.find((entry) => entry.id === 'postgresql');
  skill.terms = ['bases relationnelles'];
  for (const compact of [true, false]) {
    assert.match(buildPrompt(profile, 'SRE', [], { compact }).prompt, /bases relationnelles/);
    const without = buildPrompt(profile, 'SRE', [], { compact, noTerms: true }).prompt;
    assert.doesNotMatch(without, /bases relationnelles/);
    assert.match(without, /postgresql — PostgreSQL/);
  }
});

// 6.5 (2026-11-24): noterms lost 4 honest yes on 8 real offers, each carried
// by a term the offer itself names; "offerterms" keeps only those terms.
test('ITSACV_PROMPT=offerterms keeps only the terms the offer names (6.5)', async () => {
  const { promptOptions } = await import('../src/prompt.js');
  assert.deepEqual(promptOptions({ ITSACV_PROMPT: 'compact,shortlist,offerterms' }), { compact: true, shortlist: true, offerTerms: true });
  const profile = JSON.parse(readFileSync(new URL('./fixtures/profile.synthetic.json', import.meta.url), 'utf8'));
  profile.skills.find((entry) => entry.id === 'postgresql').terms = ['bases relationnelles', 'réplication'];
  const offer = 'Vous administrez nos Bases Relationnelles en production.';
  for (const compact of [true, false]) {
    const kept = buildPrompt(profile, offer, [], { compact, offerTerms: true }).prompt;
    assert.match(kept, /bases relationnelles/);
    assert.doesNotMatch(kept, /réplication/);
    assert.match(kept, /postgresql — PostgreSQL/);
  }
  // A word inside another is not the term ("RUN" is not in "runtime").
  profile.skills.find((entry) => entry.id === 'postgresql').terms = ['run'];
  assert.doesNotMatch(buildPrompt(profile, 'un runtime Java', [], { compact: true, offerTerms: true }).prompt, /\brun\b/);
});

// 6.5d (2026-12-02): skills and system alone are ~4.2k tokens, so a 5k call
// leaves no room for the bullets' texts (~1.5k). "nobullets" sends each
// experience's header only; the model names experiences, the code picks the
// bullets from the requirements they back (defaultBullets).
test('ITSACV_PROMPT=nobullets sends experience headers without bullets; the code picks them (6.5d)', async () => {
  const { promptOptions } = await import('../src/prompt.js');
  const { defaultBullets } = await import('../src/tailor.js');
  assert.deepEqual(promptOptions({ ITSACV_PROMPT: 'compact,shortlist,nobullets' }), { compact: true, shortlist: true, noBullets: true });
  const profile = JSON.parse(readFileSync(new URL('./fixtures/profile.synthetic.json', import.meta.url), 'utf8'));
  const [experience] = profile.experiences;
  const [bullet] = experience.bullets;
  for (const compact of [true, false]) {
    const full = buildPrompt(profile, 'SRE', [], { compact });
    assert.ok(full.prompt.includes(bullet.en));
    const slim = buildPrompt(profile, 'SRE', [], { compact, noBullets: true });
    assert.ok(!slim.prompt.includes(bullet.en), 'no bullet text');
    assert.ok(!slim.prompt.includes(`${bullet.id}:`), 'no bullet id');
    assert.ok(slim.prompt.includes(`- ${experience.id} — `), 'the experience header stays');
    assert.match(slim.system, /bullets \[\]/);
    assert.doesNotMatch(slim.system, /2 to 5 bullet ids/);
    assert.ok(slim.prompt.length < full.prompt.length);
  }
  // Without picks, a bullet backing a matched requirement is still selected.
  const skill = bullet.skills[0];
  const analysis = { requirements: [{ name: 'x', match: 'yes', skills: [skill] }], experiences: [{ id: experience.id, bullets: [] }] };
  assert.ok(defaultBullets(profile, analysis).has(bullet.id));
});
