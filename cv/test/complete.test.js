// 6.23: the candidate answers what the offer asks and their files never say,
// and gets a better CV: their own words, one more run, no credit spent.
// 6.24: the message and the interview sheet that go with a CV, by code alone.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CLAIMS, completedProfile, completionOf, MOST_QUESTIONS } from '../src/complete.js';
import { applicationKit } from '../src/kit.js';
import { validateProfile } from '../src/profile.js';
import { view } from '../src/view.js';
import { BAN_AFTER } from '../src/server.js';
import { fakeResult, finished, INVITES, PUBLIC_OFFER, startPublic } from './server-harness.js';

const profile = () => JSON.parse(readFileSync(new URL('./fixtures/profile.synthetic.json', import.meta.url), 'utf8'));
const requirement = (name, match = 'no', more = {}) => ({ name, match, importance: 'nice', kind: 'skill', skills: [], ...more });
const analysisWith = (...requirements) => ({ language: 'fr', fit: { score: 40, verdict: 'partial' }, headline: 'x', summary: [], skill_groups: [], experiences: [], requirements });
const SAID = 'J’ai exploité des topics Kafka pour la paie, deux ans.';

test('completion: the gaps of the run are asked, musts first, a few at most; nothing missing, nothing asked', () => {
  const gaps = ['Kafka', 'Snowflake', 'Salesforce', 'Cobol', 'Tableau', 'Figma', 'SAP'].map((name) => requirement(name));
  const { questions, experiences } = completionOf({ profile: profile(), analysis: analysisWith(...gaps, requirement('Dynatrace', 'no', { importance: 'must' })) });
  assert.equal(questions.length, MOST_QUESTIONS);
  assert.deepEqual(questions[0], { id: 'q1', asked: 'Dynatrace', must: true });
  assert.deepEqual(experiences.map(({ id }) => id), profile().experiences.map(({ id }) => id));
  assert.equal(completionOf({ profile: profile(), analysis: analysisWith(requirement('Esprit d’équipe', 'no', { kind: 'quality' })) }), null);
});

test('completion: an answer is a skill and a line of the job it names, word for word; the first profile is left as it was', () => {
  const before = profile();
  const completion = completionOf({ profile: before, analysis: analysisWith(requirement('Kafka')) });
  const where = before.experiences[0].id;
  const after = completedProfile(before, completion, [{ id: 'q1', level: 'working', where, said: `  ${SAID.replace(', ', ',\n')} ` }]);
  assert.deepEqual(validateProfile(after).errors, []);
  const skill = after.skills.at(-1);
  assert.deepEqual([skill.name, skill.level, skill.quote], ['Kafka', 'working', SAID]);
  const line = after.experiences[0].bullets.at(-1);
  assert.deepEqual([line.fr, line.skills], [SAID, [skill.id]]);
  assert.deepEqual(before, profile());
  assert.equal(completedProfile(before, completion, [{ id: 'q1', level: 'notions', said: SAID }]).experiences[0].bullets.length, before.experiences[0].bullets.length, 'no job named: the skill alone');
});

test('completion: what was not asked, not a level, not a job, or says nothing is refused', () => {
  const completion = completionOf({ profile: profile(), analysis: analysisWith(requirement('Kafka'), requirement('Snowflake')) });
  const answer = (more) => [{ id: 'q1', level: 'working', said: SAID, ...more }];
  for (const [answers, expected] of [
    [[], /une question au moins/], ['x', /une question au moins/], [[null], /aucune question posée/],
    [answer({ id: 'q9' }), /aucune question posée/], [answer({ level: 'lab' }), /aucune question posée/], [answer({ where: 'nowhere' }), /aucune question posée/],
    [answer({ said: 'oui' }), /« Kafka » : une phrase de 15 à 300/], [answer({ said: 'x'.repeat(301) }), /une phrase de 15 à 300/], [answer({ said: 12 }), /une phrase de/],
    [[...answer(), ...answer()], /deux réponses/],
  ]) assert.throws(() => completedProfile(profile(), completion, answers), expected);
  assert.ok(!CLAIMS.includes('lab'));
});

const [CODE] = Object.keys(INVITES);
const SOURCES = [{ name: 'cv.txt', data: Buffer.from('Sam').toString('base64') }];
const offer = (role) => ({ offers: [{ title: role, text: PUBLIC_OFFER(role) }], sources: SOURCES });
const roomy = { service: true, perVisitorPerHour: 20, perDay: 50, maxQueued: 20, perInvite: 1, invites: INVITES };

/** A site whose runs miss Kafka; `runs` keeps what each was given. */
async function site(t, { fail = () => false, ...options } = {}) {
  const runs = [];
  const logged = [];
  const tailor = async (args) => {
    runs.push(args);
    if (fail(args, runs)) throw new Error('itsaresume answered 503: down');
    const analysis = analysisWith(requirement('Kafka', 'no', { importance: 'must' }));
    const result = fakeResult(args.offer);
    if (args.prepared) return { ...result, view: { ...result.view, fit: { ...result.view.fit, score: 81 } } };
    return { ...result, folder: result.dir, profile: profile(), completion: completionOf({ profile: profile(), analysis }), view: { ...result.view, kit: applicationKit(profile(), analysis) } };
  };
  const app = await startPublic(t, { ...roomy, tailor, log: (entry) => logged.push(entry), ...options });
  const guest = await app.visit('203.0.113.50', `/?i=${CODE}`);
  return { app, guest, runs, logged };
}
const answers = { answers: [{ id: 'q1', level: 'working', said: SAID }] };

test('completion: the CV is made again on the answers, with no file read and no credit spent, once', async (t) => {
  const { app, guest, runs, logged } = await site(t);
  const [{ id }] = JSON.parse((await guest.post('/api/jobs', offer('SRE'))).text);
  const first = await finished(guest, id, 'done');
  assert.deepEqual(first.completion.questions, [{ id: 'q1', asked: 'Kafka', must: true }]);
  assert.match(first.kit.message, /^Bonjour,/);
  assert.equal((await guest.post(`/api/jobs/${id}/complete`, { answers: [{ ...answers.answers[0], said: 'non' }] })).status, 400, 'a refused answer spends nothing');

  const sent = await guest.post(`/api/jobs/${id}/complete`, answers);
  assert.equal(sent.status, 202);
  const second = await finished(guest, JSON.parse(sent.text).id, 'done');
  assert.deepEqual([second.before, second.fit.score, second.completion], [72, 81, undefined]);
  assert.equal(runs[1].offer, runs[0].offer);
  assert.equal(runs[1].sources, undefined, 'the files are not read again');
  assert.equal(runs[1].prepared.profile.skills.at(-1).quote, SAID);
  assert.ok(runs[1].prepared.from, 'the offer’s list is where the first run left it');
  assert.equal(app.jobs.get(second.id).prepared, undefined, 'the profile goes when the run ends');
  assert.equal(JSON.parse((await guest.get('/api/status')).text).invite_left, 0, 'one CV of the link, not two');
  assert.equal((await finished(guest, id, 'done')).completion, undefined, 'asked once');
  assert.equal((await guest.post(`/api/jobs/${id}/complete`, answers)).status, 409);
  assert.deepEqual(logged.map((entry) => entry.completes ?? false), [false, true]);
  assert.ok(!JSON.stringify(logged).includes('topics'), 'the answers are not logged');
});

test('completion: another visitor’s run does not exist, an expired one says so, a failed one is due again', async (t) => {
  const { app, guest, runs } = await site(t, { fail: ({ prepared }, all) => prepared && all.length === 2 });
  const [{ id }] = JSON.parse((await guest.post('/api/jobs', offer('SRE'))).text);
  await finished(guest, id, 'done');
  const other = await app.visit('198.51.100.9', `/?i=${CODE}`);
  assert.equal((await other.post(`/api/jobs/${id}/complete`, answers)).status, 404);
  const down = JSON.parse((await guest.post(`/api/jobs/${id}/complete`, answers)).text);
  await finished(guest, down.id, 'failed');
  assert.ok((await finished(guest, id, 'done')).completion, 'the question is back');
  const again = JSON.parse((await guest.post(`/api/jobs/${id}/complete`, answers)).text);
  await finished(guest, again.id, 'done');
  assert.equal(runs.length, 3);

  const brief = await site(t, { serviceTtlMs: 5 });
  const [gone] = JSON.parse((await brief.guest.post('/api/jobs', offer('SRE'))).text);
  await finished(brief.guest, gone.id, 'expired');
  assert.equal((await brief.guest.post(`/api/jobs/${gone.id}/complete`, answers)).status, 410);
  assert.equal(brief.app.jobs.get(gone.id).result, null, 'the profile is gone with the CV');
});

test('completion: it is an attempt like another for the ban', async (t) => {
  const { guest } = await site(t, { banAfter: 1 });
  const [{ id }] = JSON.parse((await guest.post('/api/jobs', offer('SRE'))).text);
  await finished(guest, id, 'done');
  assert.equal((await guest.post(`/api/jobs/${id}/complete`, answers)).status, 429);
  assert.equal(BAN_AFTER, 30, 'the owner, 2026-12-23');
});

test('ten people arriving at once from one office all get their CV', async (t) => {
  const invites = Object.fromEntries(Array.from({ length: 10 }, (_, index) => [`office-${index}-${'a'.repeat(20)}`, { label: `Person ${index}` }]));
  const app = await startPublic(t, { ...roomy, invites, perDay: 150, perVisitorPerHour: 40, maxQueued: 12 });
  const people = await Promise.all(Object.keys(invites).map((code) => app.visit('203.0.113.7', `/?i=${code}`)));
  const sent = await Promise.all(people.map((person, index) => person.post('/api/jobs', offer(`SRE ${index}`))));
  assert.deepEqual(sent.map(({ status }) => status), Array(10).fill(202));
  const done = await Promise.all(people.map((person, index) => finished(person, JSON.parse(sent[index].text)[0].id, 'done')));
  assert.deepEqual(done.map(({ title }) => title), people.map((_, index) => `SRE ${index}`), 'each their own');
});

test('an invited visitor whose CVs were made elsewhere is told so; back from LinkedIn with the cookie, they are not', async (t) => {
  const { app, guest } = await site(t);
  const elsewhere = async (visitor) => JSON.parse((await visitor.get('/api/status')).text).invite_elsewhere;
  assert.equal(await elsewhere(guest), undefined, 'nothing made yet');
  const [{ id }] = JSON.parse((await guest.post('/api/jobs', offer('SRE'))).text);
  await finished(guest, id, 'done');
  assert.equal(await elsewhere(await app.visit('203.0.113.51', `/?i=${CODE}`)), true);
  assert.equal(await elsewhere(await app.visit('203.0.113.50', `/?i=${CODE}`, guest.cookie)), undefined);
});

/* ---------- The kit (6.24) ---------- */

test('the kit quotes lines of the profile only: a plain yes in the message, the gaps in the interview sheet', () => {
  const own = profile();
  const job = own.experiences.find((experience) => experience.bullets.some((bullet) => bullet.skills?.length));
  const line = job.bullets.find((bullet) => bullet.skills?.length);
  const skill = own.skills.find(({ id }) => id === line.skills[0]);
  const analysis = { ...analysisWith(requirement('Snowflake', 'no'), requirement('Proche', 'adjacent', { importance: 'must', skills: [skill.id] }), requirement(skill.name, 'yes', { importance: 'must', skills: [skill.id] }), requirement('Encore', 'yes', { skills: [skill.id] }), requirement('Rigueur', 'yes', { kind: 'quality' })), experiences: [{ id: job.id, bullets: [line.id] }] };
  const { message, interview } = applicationKit(own, analysis, { title: 'Ingénieur\nSRE' });
  assert.match(message, /Votre offre « Ingénieur SRE » m’intéresse/);
  assert.equal(message.split(line.fr).length, 2, 'one line said once, though it proves two requirements');
  assert.ok(message.endsWith(own.identity.name));
  for (const gap of ['Snowflake', 'Proche', 'Rigueur']) assert.ok(!message.includes(gap), gap);
  assert.deepEqual(interview.map(({ name }) => name), ['Proche', skill.name, 'Snowflake', 'Encore'], 'musts first, no quality');
  assert.deepEqual(interview[2], { name: 'Snowflake', must: false, match: 'no', proof: null, skills: [] });
  assert.equal(interview[1].proof, line.fr);
  const english = applicationKit(own, { ...analysis, language: 'en' }, {}).message;
  assert.match(english, /^Hello,\n\nI am interested in your position\./);
  assert.ok(english.includes(line.en));
});

test('the owner’s message and interview sheet are his: a public run on his profile shows neither', () => {
  const job = { id: 'j', status: 'done', steps: [], times: [], result: { ...fakeResult('x'), view: { ...fakeResult('x').view, kit: { message: 'x', interview: [] } }, completion: { questions: [], experiences: [] } } };
  const seen = view(job, { detail: true, publicMode: true });
  assert.deepEqual([seen.kit, seen.completion], [undefined, undefined]);
  assert.ok(view({ ...job, service: true }, { detail: true, publicMode: true }).kit);
  assert.ok(view(job, { detail: true, publicMode: false }).kit, 'on his own machine he has it');
});
