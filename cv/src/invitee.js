// 2026-11-30: what the server keeps of, and tells, a stranger invited from
// LinkedIn who brings their own profile (service mode). Plain data, no I/O.

import { escapeHtml } from './http.js';
import { NO_TEXT } from './text.js';

/** Whom a visitor asks for an invitation or more CVs (no address in the code). */
export const ASK = 'réponds au message LinkedIn qui t’a envoyé le lien';

/** The refusals a public visitor can meet, in French for a non-developer. */
export const PUBLIC_TEXT = {
  session: 'Session expirée : recharge la page.',
  sources: '10 fichiers au plus, 3 Mo chacun, au nom de fichier ordinaire (ton CV en .docx ou .pdf, ton PDF ou ton export LinkedIn).',
  threshold: 'Le score minimal est un nombre entier de 0 à 100.',
  offer: (max) => `Colle le texte de l’offre (${max.toLocaleString('fr-FR')} caractères au plus).`,
  invite: `Un CV sur ton propre profil se fait sur invitation : pour en avoir une, ${ASK}.`,
  completed: 'Ce CV a déjà été complété, ou n’attend aucune réponse : recharge la page.',
  kept: 'Ton profil gardé ne se lit plus : refais un CV avec ton fichier, puis garde-le de nouveau.',
  busy: 'Service momentanément saturé, réessaie dans quelques minutes.',
  explored: (most) => `Tu as comparé ${most} offres avec ce lien : c’est le maximum. Tu peux encore faire tes CV.`,
  used: (quota) => `Tes ${quota} CV offerts sont utilisés. Pour en avoir d’autres, ${ASK}.`,
  expired: (ms) => `CV supprimé au bout de ${Math.max(1, Math.round(ms / 60_000))} min pour ta confidentialité : relance la génération (sans décompter de crédit).`,
};

/**
 * What the owner's QA log keeps of a run on a visitor's own profile: how it
 * went, never what it says of the person (headline, summary, the mapping of
 * requirements to their skills), nor the offer they applied to.
 */
export function serviceEntry(entry) {
  const { at, id, invite, status, model, via, backend, tokens, elapsed_ms: elapsed, steps, attempts, fit, completes } = entry;
  return { at, id, service: true, ...(completes ? { completes } : {}), invite, status, model, via, reused: false, backend, tokens, attempts, elapsed_ms: elapsed, steps, score: fit?.score ?? null, failure: entry.failure ?? null, analysis: null, listed: null, dir: null };
}

// An answer from the router or a model that did not come: the service, not the visitor.
const SERVICE = /router|itsaresume|refused|ECONN|socket|timed? ?out|timeout|unreachable|unavailable|overloaded|quota|rate.?limit|usage limit|credits? remaining|budget|HTTP (?:4(?:03|29)|5\d\d)|not allowed|no backend/i;

/**
 * Why a visitor's run failed, as a category the page can act on: 'service'
 * (the AI did not answer: retry later), 'scan' (their PDF is a picture),
 * 'source' (their files made no profile: another file), 'offer' (the offer could not be analysed).
 */
export function failureKind(message, steps = []) {
  if (String(message ?? '').includes(NO_TEXT)) return 'scan';
  if (SERVICE.test(String(message ?? ''))) return 'service';
  const last = steps.at(-1)?.step;
  return last === 'sources' || last === undefined ? 'source' : 'offer';
}

/**
 * The privacy notice with what this server really does filled in: the
 * controller (--controller, else the site's publisher, generically), the
 * contact (--contact, else the LinkedIn message), the ban (--ban-hours) and
 * the CV's time to live. HTML-escaped; replaced by a function, so a `$` in a
 * value is text, never a replacement pattern.
 */
export function privacyPage(template, publicMode, ttlMs) {
  const values = {
    __CONTROLLER__: publicMode?.controller ? escapeHtml(publicMode.controller) : 'l’éditeur de ce site',
    __CONTACT__: publicMode?.contact ? escapeHtml(publicMode.contact) : ASK,
    __BAN_HOURS__: String(publicMode?.banHours ?? 24),
    __TTL_MIN__: String(Math.max(1, Math.round(ttlMs / 60_000))),
  };
  return Object.entries(values).reduce((page, [key, value]) => page.replaceAll(key, () => value), template);
}

/** The median of the last runs' durations, in seconds, times the runs ahead and this one; null when none was measured. */
export function etaSeconds(durations, ahead = 0) {
  if (!durations.length) return null;
  const sorted = [...durations].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  const median = sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  return Math.max(1, Math.ceil((median * (ahead + 1)) / 1000));
}

/** An invitation as its visitor reads it: valid, dead (revoked or mistyped), or none; the CVs it has left, and whether all of them were made on another device. */
export function inviteStatus({ label, presented, quota, used, own = 0 }) {
  const invite = label ? 'valid' : presented ? 'invalid' : 'none';
  return { invited: Boolean(label), invite, invite_quota: label ? quota : null, invite_left: label ? Math.max(0, quota - used) : null, ...(label && used > 0 && own === 0 ? { invite_elsewhere: true } : {}) };
}
