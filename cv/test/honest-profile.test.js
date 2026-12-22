// 2026-12-22, the red team's honesty findings: each is a way a CV or a score
// said more than the profile does.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateAnalysis } from '../src/analysis.js';
import { normalize } from '../src/normalize.js';
import { profileFromTexts } from '../src/sources.js';
import { v4 } from './fixtures/v4.js';

const answer = (requirements, extra = {}) => ({ language: 'fr', fit: {}, headline: 'SRE', summary: ['SRE en production.'], requirements, experiences: [], skill_groups: [], ...extra });
const row = (name, match = 'no', skills = []) => ({ name, importance: 'must', match, skills, note: '' });
function judge(name, { match, skills, profile = v4(), offer } = {}) {
  return normalize(answer([row(name, match, skills)]), profile, offer === undefined ? {} : { offer }).analysis;
}
const held = (skill, years) => {
  const profile = v4();
  profile.skills.push({ aliases: [], group: 'ai', ...skill });
  profile.experiences[0].bullets.push({ id: 'years', fr: 'x', en: 'x', skills: [skill.id] });
  profile.experiences[0].start = `01/${2025 - years}`;
  profile.experiences[0].end = '12/2025';
  return profile;
};

test('years are counted on the skill asked for, never on a neighbour, a notion or a ruled "near"', () => {
  const docker = held({ id: 'docker2', name: 'Podman', level: 'expert' }, 9);
  docker.never = [];
  for (const name of ["5 ans d'expérience Kubernetes", 'OpenShift : 5 ans minimum']) {
    const [asked] = judge(name, { match: 'adjacent', skills: ['docker2'], profile: structuredClone(docker) }).requirements;
    assert.equal(asked.match, 'adjacent', `${name}: ${JSON.stringify(asked)}`);
    assert.equal(asked.judged, true, `${name}: to verify`);
  }
  const notions = held({ id: 'kafka', name: 'Kafka', level: 'notions' }, 9);
  assert.equal(judge("5 ans d'expérience Kafka", { match: 'adjacent', skills: ['kafka'], profile: notions }).requirements[0].match, 'adjacent');
  const near = held({ id: 'kafka', name: 'Kafka', level: 'expert' }, 9);
  near.links = [{ requirement: 'RabbitMQ', skill: 'kafka', verdict: 'near' }];
  assert.equal(judge("5 ans d'expérience RabbitMQ", { match: 'adjacent', skills: ['kafka'], profile: near }).requirements[0].match, 'adjacent');
  assert.equal(judge("5 ans d'expérience Kafka", { match: 'adjacent', skills: ['kafka'], profile: held({ id: 'kafka', name: 'Kafka', level: 'expert' }, 9) }).requirements[0].match, 'yes', 'its own years still count');
});

test('a certification is the one named, not another of the same vendor', () => {
  const profile = () => ({ ...v4(), certifications: [{ fr: 'AWS Cloud Practitioner', en: 'AWS Cloud Practitioner' }, { fr: 'ITIL Foundation v4', en: 'ITIL Foundation v4' }] });
  const of = (name) => judge(name, { match: 'yes', skills: ['aws'], profile: profile() }).requirements[0];
  assert.deepEqual([of('Certification AWS Solutions Architect Professional').match, of('Certification AWS Solutions Architect Professional').kind], ['adjacent', 'certification']);
  assert.equal(of('Certification AWS Cloud Practitioner').match, 'yes');
  assert.equal(of('Certification ITIL').match, 'yes', 'the family asked, one of it held');
  assert.equal(of('Certification AWS ou Azure').match, 'yes', 'one of the two asked');
  assert.equal(of('Certification CISSP').match, 'no');
});

test('what is never claimed stays so under any of its names, and one thing counts once', () => {
  const offer = 'Kubernetes obligatoire. PostgreSQL obligatoire.';
  const profile = { ...v4(), never: [{ name: 'Kubernetes', aliases: [] }] };
  const { requirements } = normalize(answer([row('K8s', 'adjacent', ['docker']), row('PostgreSQL', 'yes', ['postgresql']), row('Postgres', 'yes', ['postgresql'])]), profile, { offer }).analysis;
  assert.deepEqual(requirements.filter(({ match }) => match !== 'no').map(({ name }) => name), ['PostgreSQL']);
  assert.equal(requirements.filter(({ never }) => never).length, 1, JSON.stringify(requirements));
  const kafka = normalize(answer([row('Kafka'), row('Apache Kafka')]), profile, { offer: 'Kafka (Apache Kafka) exigé.' }).analysis.requirements;
  assert.equal(kafka.filter(({ name }) => /Kafka/.test(name)).length, 1, 'one product the profile lacks, by two names, is one gap');
});

test('an obligation in a parenthesis is part of the requirement', () => {
  const profile = v4();
  profile.skills.push({ id: 'java', name: 'Java', aliases: [], group: 'ai', level: 'expert' });
  profile.never = [];
  const [java] = judge('Java (Kafka obligatoire)', { match: 'yes', skills: ['java'], profile }).requirements;
  assert.deepEqual([java.match, java.judged], ['adjacent', true]);
  assert.equal(judge('SQL (PostgreSQL obligatoire)', { match: 'yes', skills: ['postgresql'] }).requirements[0].match, 'yes');
  assert.equal(judge('Python (scripts)', { match: 'yes', skills: ['python'] }).requirements[0].match, 'yes');
});

test('unified communications are a technology, communication a quality', () => {
  assert.equal(judge('Communications unifiées Cisco').requirements[0].kind, undefined);
  assert.equal(judge('Unified communications').requirements[0].kind, undefined);
  assert.equal(judge('Communication claire').requirements[0].kind, 'quality');
});

test('the summary names no technology the profile lacks, written in any case, listed or not', () => {
  const profile = v4();
  const base = { language: 'fr', fit: {}, headline: 'SRE', requirements: [row('PostgreSQL', 'yes', ['postgresql'])], experiences: [{ id: profile.experiences[0].id, bullets: [] }], skill_groups: [] };
  const errors = (summary) => validateAnalysis({ ...base, summary: [summary] }, profile, { language: 'fr', offer: 'Kafka et kafka, PostgreSQL.' }).errors.filter((error) => /headline or summary/.test(error));
  assert.ok(errors('Expert confirmé sur kafka.').some((error) => /Kafka/i.test(error)));
  assert.ok(errors('Expert confirmé sur Dynatrace.').some((error) => /Dynatrace/.test(error)));
  assert.deepEqual(errors('PostgreSQL et bases de données en production.'), []);
});

test('a visitor’s profile says only what their file says: every field, not the sentences alone', async () => {
  const text = 'Jean Petit\nTechnicien support chez Acme, 2019 - 2022\nInstallation de postes Windows.\nDocker\nAnglais courant\nBTS SIO, Lycée Blaise\njean@example.org 06 12 34 56 78';
  const invented = {
    basics: { name: 'Jean Petit', email: 'jean@example.org', phone: '+33 6 99 99 99 99', summary: 'Led 400 engineers.', location: { city: 'Paris' } },
    work: [
      { name: 'Google', position: 'CTO', startDate: '2010', summary: 'Led 400 engineers on Kubernetes', highlights: [] },
      { name: 'Acme', position: 'Technicien support', startDate: '2019', endDate: '2022', summary: 'Pilotage de 400 ingénieurs.', highlights: ['Installation de postes Windows.'] },
      { name: 'Acme', position: 'Directeur technique', startDate: '1999', highlights: [] },
    ],
    skills: [{ name: 'Outils', level: 'expert', keywords: ['Docker'] }],
    education: [{ institution: 'MIT', studyType: 'PhD' }, { institution: 'Lycée Blaise', studyType: 'BTS', area: 'SIO' }],
    certificates: [{ name: 'CISSP' }], languages: [{ language: 'Mandarin', fluency: 'natif' }, { language: 'Anglais', fluency: 'natif' }],
  };
  const { resume, dropped } = await profileFromTexts([text], { llm: async () => ({ text: JSON.stringify(invented) }) });
  assert.deepEqual(resume.work.map(({ name, position, startDate }) => [name, position, startDate]), [['Acme', 'Technicien support', '2019'], ['Acme', undefined, undefined]]);
  assert.equal(resume.work.some(({ summary }) => summary), false);
  assert.deepEqual(resume.education.map(({ institution }) => institution), ['Lycée Blaise']);
  assert.deepEqual(resume.certificates, []);
  assert.deepEqual(resume.languages, [{ language: 'Anglais' }]);
  assert.equal(resume.skills[0].level, undefined);
  assert.deepEqual([resume.basics.name, resume.basics.email, resume.basics.phone, resume.basics.location?.city], ['Jean Petit', 'jean@example.org', undefined, undefined]);
  for (const lie of ['Google', 'CTO', 'MIT', 'CISSP', 'Mandarin']) assert.ok(dropped.some((item) => item.includes(lie)), `${lie} is said dropped`);
  // An honest reading keeps all of it, whatever the case, the accents' form and the phone's spaces.
  const honest = { basics: { name: 'JEAN PETIT', phone: '0612345678' }, work: [{ name: 'ACME', position: 'technicien support', startDate: '2019-01', endDate: '2022', highlights: [] }], education: [{ institution: 'Lycée Blaise', studyType: 'BTS', area: 'SIO' }], languages: [{ language: 'Anglais', fluency: 'courant' }] };
  const kept = await profileFromTexts([text], { llm: async () => ({ text: JSON.stringify(honest) }) });
  assert.deepEqual(kept.dropped, []);
  assert.deepEqual(kept.resume.work[0], { ...honest.work[0] });
});
