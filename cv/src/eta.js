// 6.17: how long a generation takes with each model, from its own last runs.

/**
 * Before any run is known, a whole generation's usual time (analysis, layout,
 * PDF), from the owner's runs of 2026-11 and 2026-12. A model absent here was
 * never measured: no figure is made up for it.
 */
export const TYPICAL_MS = { haiku: 30_000, claude: 45_000, gemini: 120_000, local: 8 * 60_000 };

const KEPT = 5;
const FRESH_MS = 30 * 24 * 3600_000;

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/**
 * `runs`: the QA log's entries, oldest first. Only generations that ended
 * well, ran for real and are recent count: the settings change, and a run of
 * two months ago says little of today's. `of(model, resolved)`: `resolved`
 * is the model "auto" would use.
 */
export function createEstimates(runs = [], now = Date.now()) {
  const kept = new Map();
  const add = (model, ms) => {
    if (!model || !(ms > 0)) return;
    kept.set(model, [...(kept.get(model) ?? []), ms].slice(-KEPT));
  };
  for (const entry of runs) {
    if (entry?.status === 'done' && !entry.reused && now - Date.parse(entry.at) < FRESH_MS) add(entry.model, entry.elapsed_ms);
  }
  const known = (model) => (kept.has(model) ? Math.round(median(kept.get(model))) : TYPICAL_MS[model] ?? null);
  const of = (model, resolved = null) => {
    if (model !== 'auto' || kept.has('auto')) return known(model);
    return known(resolved && resolved !== 'auto' ? resolved : 'claude');
  };
  return { add, of };
}

/** Each model's time for the page's menu; a model to wake or load first counts that too. */
export function typicalTimes(estimates, models) {
  const times = {};
  for (const [name, option] of Object.entries(models?.options ?? {})) {
    const ms = name === 'compare' ? null : estimates.of(name, models.default);
    if (ms !== null) times[name] = ms + (option?.wait_s ?? 0) * 1000;
  }
  return times;
}
