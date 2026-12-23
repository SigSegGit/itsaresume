// 6.24: what goes with the CV: a message to the recruiter and an interview
// sheet, put together by code from the lines the profile holds. No model
// call, so nothing invented and nothing spent: a sentence is a line of the
// profile, or one of the few written here.

import { oneLine } from './text.js';

/** How many proofs a message quotes, and how long one may be: it is read on a phone. */
const PROOFS = 3;
const PROOF_CHARS = 220;
/** Requirements an interview sheet prepares. */
const TOPICS = 10;

const WORDS = {
  fr: {
    hello: 'Bonjour,',
    seen: (title) => `Votre offre${title ? ` « ${title} »` : ''} m’intéresse.`,
    proofs: 'Ce que j’ai fait et que vous demandez :',
    proof: (name, text) => `- ${name} : ${text}`,
    end: 'Mon CV adapté à votre offre est joint. Quand pourrions-nous en parler ?',
    bye: 'Cordialement,',
  },
  en: {
    hello: 'Hello,',
    seen: (title) => `I am interested in your ${title ? `"${title}" ` : ''}position.`,
    proofs: 'What I have done that you ask for:',
    proof: (name, text) => `- ${name}: ${text}`,
    end: 'My CV, tailored to your offer, is attached. When could we talk?',
    bye: 'Kind regards,',
  },
};

/** `{ message, interview: [{ name, must, match, proof, skills }] }` for one run. */
export function applicationKit(profile, analysis, { title = '' } = {}) {
  const lang = analysis.language === 'en' ? 'en' : 'fr';
  const words = WORDS[lang];
  const picked = new Set((analysis.experiences ?? []).flatMap((choice) => choice.bullets ?? []));
  const lines = profile.experiences.flatMap((experience) => experience.bullets);
  // The lines the CV shows first: the recruiter finds in it what the message says.
  const ordered = [...lines.filter((line) => picked.has(line.id)), ...lines.filter((line) => !picked.has(line.id))];
  const names = new Map(profile.skills.map((skill) => [skill.id, skill.name]));
  const proofOf = (requirement) => {
    const line = ordered.find((entry) => (entry.skills ?? []).some((id) => requirement.skills.includes(id)));
    return line ? oneLine(line[lang]) : null;
  };
  const interview = (analysis.requirements ?? [])
    .filter((requirement) => requirement.kind !== 'quality' && requirement.kind !== 'condition')
    .sort((a, b) => Number(b.importance === 'must') - Number(a.importance === 'must'))
    .slice(0, TOPICS)
    .map((requirement) => ({
      name: requirement.name, must: requirement.importance === 'must', match: requirement.match,
      proof: requirement.match === 'no' ? null : proofOf(requirement),
      skills: requirement.skills.map((id) => names.get(id)).filter(Boolean),
    }));
  // One line said once, though it proves two requirements; only a plain yes is written to a recruiter.
  const quoted = new Set();
  const proofs = interview.filter(({ match, proof }) => match === 'yes' && proof && proof.length <= PROOF_CHARS && !quoted.has(proof) && quoted.add(proof)).slice(0, PROOFS);
  const message = [
    words.hello, '',
    words.seen(oneLine(title)),
    ...(proofs.length ? ['', words.proofs, ...proofs.map(({ name, proof }) => words.proof(name, proof))] : []),
    '', words.end, '', words.bye, oneLine(profile.identity?.name ?? ''),
  ].join('\n').trimEnd();
  return { message, interview };
}
