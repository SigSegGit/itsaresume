// A visitor's headline and summary (2026-12-23). The model writes them, the
// checks of analysis.js hold them to the profile, and one refused sentence
// used to refuse the whole answer: asked again for every invented person on
// the real site, and no CV at all 2 times in 4 for the accountant. The checks
// are the same; what they refuse is taken out, and when nothing is left the
// candidate's own words, read in their file, are used instead.

import { LANGUAGES } from './profile.js';
import { LIMITS } from './guard.js';
import { validateAnalysis } from './analysis.js';

/** A profile read from a file (import.js): no titles or hooks written to choose from. */
export const readFromFile = (profile) => profile.from_file === true && !profile.titles?.length;

/** The first sentences of the candidate's own presentation, else of their latest work. */
function presentation(profile, lang) {
  const sentences = (text) => String(text ?? '').split(/(?<=[.!?])\s+/).filter((line) => line && line.length <= LIMITS.sentence);
  const said = sentences(profile.profile_facts?.[0]?.[lang]).slice(0, 2);
  return said.length ? said : (profile.experiences[0]?.bullets ?? []).flatMap((bullet) => sentences(bullet[lang])).slice(0, 1);
}

/**
 * The analysis with only the headline and the sentences the checks accept,
 * and the errors that are not about them, for the caller to refuse.
 * `context`: validateAnalysis's.
 */
export function inOwnWords(analysis, profile, context) {
  const lang = LANGUAGES.includes(analysis.language) ? analysis.language : 'fr';
  const check = (headline, summary) => validateAnalysis({ ...analysis, headline, summary }, profile, context).errors;
  const elsewhere = validateAnalysis({ ...analysis, headline: 'x', summary: ['x'], from_profile: true }, profile, context).errors;
  const wrong = (headline, summary) => check(headline, summary).filter((error) => !elsewhere.includes(error)).join('; ');
  const repairs = [];

  let { headline } = analysis;
  const refused = wrong(headline, ['x']);
  if (refused) {
    headline = profile.experiences[0]?.title[lang] ?? '';
    repairs.push(`headline taken out: ${refused}; the candidate's own job title instead`);
  }
  let summary = (Array.isArray(analysis.summary) ? analysis.summary : []).filter((sentence, index) => {
    const errors = wrong('x', [sentence]);
    if (errors) repairs.push(`summary ${index + 1} taken out: ${errors}`);
    return !errors;
  }).slice(0, LIMITS.sentences);
  if (!summary.length) {
    summary = presentation(profile, lang);
    repairs.push('summary: no sentence left, the candidate\'s own words instead');
  }
  const kept = { ...analysis, headline, summary };
  return { analysis: kept, repairs, errors: validateAnalysis({ ...kept, from_profile: true }, profile, context).errors };
}
