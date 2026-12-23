// 2026-12-23, three invented people outside IT on the real site: a nurse with
// six years in intensive care scored 30 for that very job. LinkedIn exports
// three skills; what the work itself shows was not one, so it met nothing.
// And the diploma of a nurse anaesthetist was granted to a nurse.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalize } from '../src/normalize.js';
import { anyExperience, yearsAsked } from '../src/kinds.js';
import { fromJsonResume } from '../src/import.js';
import { profileFromTexts, TEXT_SYSTEM } from '../src/sources.js';

const NURSE = {
  basics: { name: 'Inès' },
  work: [{ name: 'CH Exemple', position: 'Infirmière', startDate: '2015-03', highlights: ['Surveillance de l’hémodialyse continue.', 'Information des familles.'] }],
  skills: [{ name: 'Soins', keywords: ['Hémodialyse continue', 'Information des familles'] }],
  education: [{ institution: 'IFSI Exemple', studyType: 'Diplôme d’État d’infirmier' }],
  certificates: [{ name: 'Attestation de formation aux gestes et soins d’urgence niveau 2' }],
};
const judge = (name, { match = 'no', skills = [], resume = NURSE } = {}) => normalize({ language: 'fr', fit: {}, headline: 'x', summary: ['x'], requirements: [{ name, importance: 'must', match, skills, note: '' }], experiences: [], skill_groups: [] }, fromJsonResume(resume)).analysis.requirements[0];
const verdict = (...args) => { const { match, kind } = judge(...args); return [match, kind]; };

test('a degree is the one asked: another subject is to verify, never met', () => {
  assert.deepEqual(verdict('Diplôme d’État d’infirmier exigé'), ['yes', 'degree']);
  for (const other of ['Diplôme d’infirmier anesthésiste (IADE)', 'Diplôme de puériculture']) {
    assert.deepEqual(verdict(other, { match: 'yes' }), ['adjacent', 'degree'], other);
    assert.equal(judge(other).judged, true, `${other}: to verify`);
  }
  assert.deepEqual(verdict('Diplôme de puériculture ou d’infirmier'), ['yes', 'degree'], 'one of the two');
  assert.deepEqual(verdict('Diplôme exigé'), ['yes', 'degree'], 'no subject asked');
});

test('what a CV writes in full is met under its letters: a diploma, a certificate and its level', () => {
  const accountant = { ...NURSE, education: [{ institution: 'Université Exemple', studyType: 'Diplôme de comptabilité et de gestion' }] };
  assert.deepEqual(verdict('DCG ou équivalent', { resume: accountant }), ['yes', 'degree']);
  assert.deepEqual(verdict('DSCG', { resume: accountant }), ['adjacent', 'degree']);
  assert.deepEqual(verdict('AFGSU niveau 2'), ['yes', 'certification']);
  assert.deepEqual(verdict('AFGSU niveau 1'), ['adjacent', 'certification']);
  assert.equal(judge('SQL').kind, undefined, 'three letters are not chance');
});

test('years are read in words too, and asked of nothing in particular, the whole career answers', () => {
  assert.deepEqual(['Cinq ans d’expérience', 'three years of sales', '3 ans', 'dixième année', 'SAP'].map(yearsAsked), [5, 3, 3, null, null]);
  assert.deepEqual(['Cinq ans d’expérience', '5 years of professional experience', 'Cinq ans d’expérience en pédiatrie', 'dix ans'].map(anyExperience), [true, true, false, false]);
  assert.equal(judge('Cinq ans d’expérience').match, 'yes');
  assert.equal(judge('Quinze ans d’expérience').match, 'no');
  assert.equal(judge('Cinq ans d’expérience en pédiatrie').match, 'no');
});

test('the reading is asked what the work shows, and keeps only what the text says', async () => {
  assert.match(TEXT_SYSTEM, /what the work itself shows, whatever the trade/);
  const text = 'Inès\nInfirmière, CH Exemple, 2019\nSurveillance de l’hémodialyse continue, sous npm, et suivi de la\ntrésorerie.';
  const answer = { basics: { name: 'Inès' }, work: [{ position: 'Infirmière', highlights: [] }], skills: [{ name: 'Soins', keywords: ['hémodialyse continue', 'npm', 'suivi de la trésorerie', 'pédiatrie'] }] };
  const { resume, dropped } = await profileFromTexts([text], { llm: async () => ({ text: JSON.stringify(answer) }) });
  assert.deepEqual(resume.skills[0].keywords, ['Hémodialyse continue', 'npm', 'Suivi de la trésorerie']);
  assert.deepEqual(dropped, ['pédiatrie']);
});
