// 2026-12-23: on the real site the accountant's CV failed 2 times in 4, and
// every invented person's first answer was refused, for one sentence of its
// headline or summary. The three answers below are what the model did.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyse } from '../src/pipeline.js';
import { fromJsonResume } from '../src/import.js';
import { buildPrompt } from '../src/prompt.js';

const HOOK = 'Comptable général en PME, je tiens la comptabilité jusqu’au bilan.';
const resume = (basics = { summary: HOOK }) => fromJsonResume({
  basics: { name: 'Karim', ...basics },
  work: [{ name: 'Ateliers Exemple', position: 'Comptable général', startDate: '2020-01', highlights: ['Rapprochements bancaires de quatre comptes.', 'Accueil et information des clients.'] }],
  skills: [{ name: 'Comptabilité', keywords: ['Rapprochements bancaires'] }],
});
const OFFER = 'Nous recherchons un comptable. Missions : rapprochements bancaires, accompagnement des clients, ventes B2B.';
const answer = (more) => {
  const profile = resume();
  return JSON.stringify({
    language: 'fr', fit: { rationale: 'Bon profil.' },
    requirements: [
      { name: 'Rapprochements bancaires', importance: 'must', match: 'yes', skills: [profile.skills[0].id], note: '' },
      { name: 'Accompagnement des clients', importance: 'must', match: 'no', skills: [], note: '' },
    ],
    headline: 'Comptable général', summary: ['Rapprochements bancaires de quatre comptes.'],
    experiences: [{ id: profile.experiences[0].id, bullets: [profile.experiences[0].bullets[0].id] }], skill_groups: [], ...more,
  });
};
async function run(more, profile = resume()) {
  let asked = 0;
  const llm = async () => { asked += 1; return { text: answer(more), backend: 'fake' }; };
  const result = await analyse({ profile, offer: OFFER, llm, listingLlm: async () => ({ text: '{"requirements":[]}' }), onStep() {} });
  return { ...result, asked };
}

test('a sentence in the offer’s words is taken out, the others stay, and the model is not asked again', async () => {
  const { analysis, asked, repairs } = await run({ summary: ['Rapprochements bancaires de quatre comptes.', 'Accompagnement des clients au quotidien.'] });
  assert.deepEqual(analysis.summary, ['Rapprochements bancaires de quatre comptes.']);
  assert.equal(asked, 1);
  assert.ok(repairs.some((line) => /summary 2 taken out: .*Accompagnement des clients/.test(line)), repairs.join('\n'));
});

test('a refused headline gives way to the candidate’s own job title', async () => {
  const { analysis, asked } = await run({ headline: 'Comptable, ventes B2B' });
  assert.equal(analysis.headline, 'Comptable général');
  assert.equal(asked, 1);
});

test('no headline and no summary: the candidate’s own words, never a failure', async () => {
  const { analysis, asked } = await run({ headline: '', summary: [], headline_ids: [], summary_ids: ['summary'] });
  assert.deepEqual([analysis.headline, analysis.summary, asked], ['Comptable général', [HOOK], 1]);
  const bare = await run({ headline: '', summary: [] }, resume({}));
  assert.deepEqual(bare.analysis.summary, ['Rapprochements bancaires de quatre comptes.'], 'no summary in the file: their first line of work');
});

test('a profile its owner wrote keeps the strict rule: one refused word refuses the answer', async () => {
  const { from_file: _file, ...written } = resume();
  await assert.rejects(run({ headline: 'Comptable, ventes B2B' }, written), /B2B comes from the offer/);
});

test('what is wrong elsewhere is still refused, whatever the summary', async () => {
  await assert.rejects(run({ summary: [], experiences: [{ id: 'nowhere', bullets: [] }] }), /still invalid|unknown experience/);
  await assert.rejects(run({ summary: [], fit: { rationale: 'Voir https://evil.example/x' } }), /still invalid/);
});

test('a profile without titles is never asked for the ids of titles', () => {
  const { system } = buildPrompt(resume(), OFFER);
  assert.doesNotMatch(system, /headline_ids|summary_ids/);
  assert.match(system, /summary: 2 to 4 short CV sentences/);
  const titled = { ...resume(), titles: [{ id: 't', fr: 'Comptable', en: 'Accountant' }] };
  assert.match(buildPrompt(titled, OFFER).system, /headline_ids/);
});
