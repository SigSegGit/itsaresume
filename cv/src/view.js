// What the web page shows of a run: plain data, no markup. The page builds
// its DOM from it with textContent only, so nothing here is ever read as HTML.

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { publicMenu } from './models.js';

export const FILES = ['cv.pdf', 'cv.docx', 'report.md'];

/** The run's result as the page needs it. */
export function jobView(result, loaded) {
  const { analysis, layout, ats, skipped, older = [], repairs = [], instructions = [], backend, attempts, dir } = result;
  const skills = new Map(loaded.full.skills.map((skill) => [skill.id, skill]));
  const titles = new Map((loaded.full.sources ?? []).map((source) => [source.id, source.title]));
  const assessment = new Map((loaded.assessment ?? []).map((entry) => [entry.id, entry]));
  const used = [...new Set([
    ...analysis.skill_groups.flatMap((choice) => choice.skills),
    ...analysis.requirements.flatMap((requirement) => requirement.skills),
  ])];
  return {
    language: analysis.language,
    fit: {
      score: analysis.fit.score,
      verdict: analysis.fit.verdict,
      model_score: analysis.fit.model_score ?? null,
      qualification: analysis.fit.qualification ?? null,
      rationale: analysis.fit.rationale ?? '',
      // 2.45: why the score is capped (score.js capOf), or null.
      cap: analysis.fit.cap ?? null,
    },
    headline: analysis.headline,
    summary: analysis.summary,
    requirements: analysis.requirements.map((requirement) => ({
      name: requirement.name,
      importance: requirement.importance,
      match: requirement.match,
      kind: requirement.kind === 'quality' ? 'quality' : 'skill',
      judged: requirement.judged === true,
      never: requirement.never === true,
      note: requirement.note ?? '',
      skills: requirement.skills.map((id) => ({ name: skills.get(id)?.name ?? id, lab: skills.get(id)?.level === 'lab' })),
    })),
    verification: used.filter((id) => assessment.has(id)).map((id) => {
      const entry = assessment.get(id);
      return {
        name: entry.name,
        level: entry.level,
        verdict: entry.verdict,
        sources: entry.evidence.map((e) => ({ title: titles.get(e.source) ?? e.source, grade: e.grade, stance: e.stance ?? 'for', quote: e.quote ?? '' })),
      };
    }),
    flags: used.flatMap((id) => assessment.get(id)?.flags ?? []),
    older,
    offer_instructions: instructions.length > 0,
    repairs,
    backend,
    attempts,
    layout: layout ?? null,
    ats: ats ?? null,
    skipped: skipped ?? null,
    files: FILES.filter((name) => existsSync(join(dir, name))),
  };
}

/** What a public visitor sees of a finished run: never the owner's notes. */
export const PUBLIC_FILES = new Set(['cv.pdf', 'cv.docx']);

/**
 * The header a public visitor sees: whose CV, and what can run. Not how the
 * owner's sources judge the profile (verdicts, the truth document), and no
 * raw error (a path, a router address).
 */
export function publicStatus(status, service = false) {
  // The other profiles' names (4.1) are people's: never listed publicly.
  // 2026-11-24: what customers cost the owner is his alone.
  const { profile = {}, profiles: _others, customer_budget: _spend, models, router, layout, ...rest } = status;
  const shown = profile.error !== undefined
    ? { error: 'profil indisponible' }
    : { name: profile.name, title: profile.title, skills: profile.skills, lab: profile.lab, never: profile.never };
  // 2026-11-30: what can answer and the wait, never why the rest cannot
  // (the owner's billing, his laptop); the router and layout as booleans.
  const menu = publicMenu(models);
  const up = Boolean(router?.up);
  return {
    ...rest,
    profile: shown,
    router: { up },
    layout: { word: Boolean(layout?.word), libre: Boolean(layout?.libre) },
    ...menu,
    can_generate: up && (models === undefined || menu.can_generate),
    wait: models === undefined ? 'unknown' : menu.wait,
    public: true,
    // 2026-11-24: whether a visitor may bring their own profile (service mode).
    service: Boolean(service),
  };
}

/** A job as the page sees it. */
export function view(job, { detail = false, publicMode = null, position } = {}) {
  // Router text and paths are the owner's: a visitor only learns that it failed.
  const error = publicMode && job.status === 'failed' ? 'échec' : job.error ?? null;
  const base = { id: job.id, title: job.title, status: job.status, steps: job.steps, error, elapsed_ms: job.elapsed?.() ?? null, model: job.model, via: job.via, ...(job.group ? { group: job.group } : {}), ...(job.service ? { service: true } : {}), ...(job.thin ? { thin: true } : {}), ...(Number.isFinite(job.before) ? { before: job.before } : {}), ...(position ? { position } : {}) };
  // 2026-11-30: a visitor's own CV says when it goes; a failed run, which
  // part failed ('source', 'offer', 'service') and whether its credit came back.
  if (job.expiresAt != null) base.expires_at = new Date(job.expiresAt).toISOString();
  if (job.status === 'failed' && job.failure) base.failure = { kind: job.failure, refunded: Boolean(job.refunded), ...(job.retryAt ? { retry_at: new Date(job.retryAt).toISOString() } : {}) };
  if (!job.result) return base;
  const { fit } = job.result.view;
  base.fit = { score: fit.score, verdict: fit.verdict, qualification: fit.qualification?.level ?? null };
  if (!detail) return base;
  const full = { ...base, ...job.result.view, fit, report: job.result.report };
  if (!publicMode) return full;
  // Past applications, sources, what the owner must confirm, the model's
  // comments (the rationale, each requirement's note: 8.46, an offer had it
  // write the owner's notes there) and the report are the owner's working notes.
  return {
    ...full,
    fit: { ...fit, rationale: '' },
    requirements: (full.requirements ?? []).map((requirement) => ({ ...requirement, note: '' })),
    older: [],
    flags: [],
    verification: [],
    repairs: [],
    // A recruiter reads the owner's CV: his message and his interview are not theirs.
    kit: job.service ? full.kit : undefined,
    // 6.23: what to ask the candidate, once.
    completion: job.service && !job.completed ? job.result.completion ?? undefined : undefined,
    report: undefined,
    files: full.files.filter((name) => PUBLIC_FILES.has(name)),
  };
}
