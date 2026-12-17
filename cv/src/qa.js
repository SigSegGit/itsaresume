// Manual QA: which model answers a run, and a private log of every run.
//
// The page offers three models: auto (the router's order, Claude then the
// local AI), Claude alone, the local AI alone. The router tries a named
// backend alone. The log is JSON lines in the output directory, the owner's,
// never in the repository: offers, choices, steps and outcome, to compare
// durations and outputs by model afterwards.

import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// 6.5: haiku, Claude Code on Haiku (the subscription), a router backend named claude-haiku.
export const MODELS = ['auto', 'claude', 'haiku', 'gemini', 'openai', 'groq', 'local'];
// 2.37: models whose analysis goes in two calls (Groq's free tier: 8 000
// tokens a minute, the whole analysis about 9 500). 2.37b: the local model
// too, measured on two corpus offers: same verdicts and scores, no retry
// (one before), 208 s against 217 s and 196 s against 379 s.
export const SPLIT = new Set(['groq', 'local']);
export const QA_LOG = 'qa-log.jsonl';

const BACKENDS = { auto: undefined, claude: 'claude-code', haiku: 'claude-haiku', gemini: 'gemini-cli', openai: 'openai', groq: 'groq', local: 'lm-studio' };

/** The router backend name for a model the page offers; undefined lets the router choose. */
export function backendFor(model) {
  if (!MODELS.includes(model)) throw new Error(`unknown model: ${model}`);
  return BACKENDS[model];
}

/** One run, one line, appended. */
export function appendQaLog(out, entry) {
  appendFileSync(join(out, QA_LOG), `${JSON.stringify(entry)}\n`);
}

/** The runs logged, oldest first; a torn line is skipped, no log is no run. */
export function readQaLog(out) {
  const file = join(out, QA_LOG);
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8').split('\n').flatMap((line) => {
    try {
      return line.trim() ? [JSON.parse(line)] : [];
    } catch {
      return [];
    }
  });
}

/** The generator's llm, every call of a run sent to the chosen backend. */
export function withModel(llm, model) {
  const backend = backendFor(model);
  return (call) => llm({ ...call, backend });
}
