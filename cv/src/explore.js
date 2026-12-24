// 6.29: "which of these offers should I apply to?", for a visitor. One short
// call lists what an offer asks (src/listing.js); everything else is code: the
// rules that judge a CV, run with no answer from the model, so what counts is
// what the profile says by itself. Lower than the CV's own score (44 for 77,
// 81 for 90, measured 2026-12-23), but in the right order: another trade's
// offer never passed 21. Nothing is written on the server.

import { createHash } from 'node:crypto';
import { fromJsonResume } from './import.js';
import { detectLanguage } from './language.js';
import { listRequirements } from './listing.js';
import { normalize } from './normalize.js';
import { validateProfile } from './profile.js';

/** What the profile already says of the listed requirements: counts, names and an order. */
export function fitOf({ listed, profile, offer }) {
  const { analysis } = normalize({
    language: detectLanguage(offer), fit: { rationale: '' }, headline: '', summary: [], experiences: [], skill_groups: [],
    requirements: listed.map(({ name, importance }) => ({ name, importance, match: 'no', skills: [], note: '' })),
  }, structuredClone(profile), { offer });
  const rows = analysis.requirements.filter(({ kind }) => kind !== 'quality' && kind !== 'condition');
  const named = (match) => rows.filter((row) => row.match === match).sort((a, b) => (b.importance === 'must') - (a.importance === 'must')).map(({ name }) => name);
  return { score: Number.isFinite(analysis.fit.score) ? analysis.fit.score : 0, total: rows.length, covered: named('yes'), near: named('adjacent'), missing: named('no') };
}

/** Listings kept in memory a while (they hold what an offer asks, no person): the CV made next reads them. */
export function memoryListings({ most = 200, ttlMs = 30 * 60 * 1000, now = Date.now } = {}) {
  const kept = new Map();
  const key = (offer) => createHash('sha256').update(offer).digest('hex');
  return {
    read(offer) {
      const entry = kept.get(key(offer));
      return entry && entry.at > now() - ttlMs ? entry.listed : null;
    },
    write(offer, listed) {
      kept.set(key(offer), { listed, at: now() });
      for (const [id, { at }] of kept) if (kept.size > most || at <= now() - ttlMs) kept.delete(id);
    },
  };
}

/** One offer against a visitor's own JSON Resume; an Error when that file makes no profile. */
export async function explore({ resume, offer, llm, cache }) {
  const profile = fromJsonResume(resume);
  if (validateProfile(profile).errors.length) throw new Error('unusable resume');
  let listed = cache.read(offer);
  if (!listed) {
    listed = await listRequirements({ offer, llm });
    if (!listed.length) throw new Error('nothing listed');
    cache.write(offer, listed);
  }
  return fitOf({ listed, profile, offer });
}
