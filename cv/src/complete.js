// 6.23: a candidate's second, better CV. The first run says what the offer
// asks and their files never say; the page asks them, their own sentences
// join the profile (kept in memory beside the run, never on disk) and the CV
// is made again, free, once. ADR-6 holds: a model never writes an answer.

import { mergeAnswers } from './answers.js';
import { gatherQuestions } from './questions.js';
import { oneLine } from './text.js';

/** Past this many, a person closes the page. */
export const MOST_QUESTIONS = 6;
/** What a candidate may claim, from the page: no "lab", a word of the owner's. */
export const CLAIMS = ['notions', 'working', 'proficient', 'expert'];
export const SAID = { min: 15, max: 300 };
const GROUP = 'completed';

/** What to ask after a run: `{ questions: [{ id, asked, must }], experiences: [{ id, label }] }`, or null when nothing is missing. */
export function completionOf({ profile, analysis }) {
  const questions = gatherQuestions([{ name: 'run', offer: null, analysis }], { profile })
    .sort((a, b) => b.must - a.must)
    .slice(0, MOST_QUESTIONS)
    .map(({ asked, must }, index) => ({ id: `q${index + 1}`, asked, must: must > 0 }));
  if (!questions.length) return null;
  const lang = analysis.language ?? 'fr';
  return { questions, experiences: profile.experiences.map((job) => ({ id: job.id, label: [job.title[lang], job.org[lang]].filter((text) => text && text !== '—').join(' — ') })) };
}

/**
 * The profile with the candidate's answers: each a skill at the level they
 * claim and, where they say in which job, their sentence as a line of it. An
 * answer to a question never asked, a level or a job that does not exist, a
 * sentence too short to mean anything: an Error in the reader's words.
 */
export function completedProfile(profile, { questions, experiences }, answers) {
  if (!Array.isArray(answers) || !answers.length || answers.length > questions.length) throw new Error('Réponds à une question au moins.');
  const asked = new Map(questions.map((question) => [question.id, question.asked]));
  const known = new Set(experiences.map(({ id }) => id));
  const said = new Map();
  const claims = answers.map((answer) => {
    const name = asked.get(answer?.id);
    if (!name || !CLAIMS.includes(answer.level) || (answer.where != null && !known.has(answer.where))) throw new Error('Cette réponse ne correspond à aucune question posée : recharge la page.');
    const sentence = typeof answer.said === 'string' ? oneLine(answer.said) : '';
    if (sentence.length < SAID.min || sentence.length > SAID.max) throw new Error(`« ${name} » : une phrase de ${SAID.min} à ${SAID.max} caractères, ce que tu as fait.`);
    said.set(answer.id, { sentence, where: answer.where ?? null });
    return { id: answer.id, asked: name, answer: 'yes', name, level: answer.level, group: GROUP, said: sentence };
  });
  const open = structuredClone(profile);
  if (!open.skill_groups.some(({ id }) => id === GROUP)) open.skill_groups.push({ id: GROUP, title: { fr: 'Compétences complémentaires', en: 'Further skills' } });
  const { profile: merged, errors } = mergeAnswers(open, claims);
  if (errors.length) throw new Error('Une même question a reçu deux réponses, ou ton profil le dit déjà.');
  for (const [id, { sentence, where }] of said) {
    const job = merged.experiences.find((experience) => experience.id === where);
    if (job) job.bullets.push({ id: `answer-${id}-line`, fr: sentence, en: sentence, skills: [`answer-${id}`] });
  }
  return merged;
}
