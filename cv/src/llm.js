// The model, through itsaresume's HTTP endpoint (never a metered API).
//
// node:http rather than fetch: fetch (undici) gives up after 5 minutes
// without response headers, and itsaresume sends none until the model has
// answered — which a local model on a laptop can take longer than that to do.

import { request as httpRequest } from 'node:http';

/**
 * How long one answer may take by default: a Claude plan or a local GPU can
 * be slow. It must exceed the router backend's own timeout_secs, or the
 * client gives up on an answer the router is still waiting for.
 */
export const TIMEOUT_MS = 20 * 60 * 1000;

/** " (claude-code: usage limit; lm-studio: ...)": what each backend said, when the router tells. */
function attemptsOf(error) {
  const said = (Array.isArray(error?.attempts) ? error.attempts : [])
    .filter((attempt) => typeof attempt?.message === 'string' && attempt.message)
    .map((attempt) => `${attempt.backend ?? 'a backend'}: ${attempt.message}`);
  return said.length ? ` (${said.join('; ')})` : '';
}

/** The major of the router contract this client speaks (router 8.37). */
export const CONTRACT_MAJOR = 1;

/**
 * Why an answer's contract is not this client's, or null. No `contract` key
 * is a router older than the field: its answer is contract 1.0 by
 * construction (ADR in the router's docs/ARCHITECTURE.md, Contract).
 */
export function contractProblem(parsed) {
  if (!('contract' in parsed)) return null;
  const major = typeof parsed.contract === 'string' ? /^(\d+)\.\d+$/.exec(parsed.contract)?.[1] : undefined;
  if (major !== undefined && Number(major) === CONTRACT_MAJOR) return null;
  return `itsaresume speaks contract ${String(parsed.contract).slice(0, 20)}; this client speaks contract ${CONTRACT_MAJOR}.x`;
}

export function complete({ url, system, prompt, backend, schema, kind, audience, image, timeoutMs = TIMEOUT_MS }) {
  const target = new URL(`${url.replace(/\/$/, '')}/v1/complete`);
  // A named backend is tried alone by the router (8.22): a measure per model.
  // A schema asks for structured output (8.24); an older router ignores it.
  // A kind (8.34) lets a classify-only backend take a call that only chooses.
  // 2026-11-24: a customer's call says so; the router keeps it off the
  // owner's subscription (customer_billing). The owner's says nothing.
  // 2026-11-24: an image (an offer's screenshot) goes beside the prompt; the
  // router gives it only to a backend that reads images.
  const body = JSON.stringify({ prompt, system, ...(backend ? { backend } : {}), ...(schema ? { schema } : {}), ...(kind ? { kind } : {}), ...(audience === 'customer' ? { audience } : {}), ...(image ? { image } : {}) });
  return new Promise((resolve, reject) => {
    const outgoing = httpRequest(
      target,
      { method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } },
      (response) => {
        let raw = '';
        let ended = false;
        response.setEncoding('utf8');
        response.on('data', (chunk) => (raw += chunk));
        // A body cut short (the router or a proxy dropped the connection)
        // never ends: without this, the wait would last until the timer.
        response.on('close', () => {
          if (!ended) {
            clearTimeout(timer);
            reject(new Error(`itsaresume at ${url}: connection cut mid-answer (${raw.length} characters received)`));
          }
        });
        response.on('end', () => {
          ended = true;
          clearTimeout(timer);
          let parsed = {};
          try {
            parsed = JSON.parse(raw);
          } catch {
            // an unreadable body is reported below with the status
          }
          // Before anything else is read: another major may mean other fields.
          const problem = parsed && typeof parsed === 'object' ? contractProblem(parsed) : null;
          if (problem) reject(new Error(problem));
          else if (response.statusCode < 200 || response.statusCode >= 300) {
            const reason = parsed.error?.message ?? raw.slice(0, 200);
            reject(new Error(`itsaresume answered ${response.statusCode}: ${reason}${attemptsOf(parsed.error)}`));
          } else {
            if (typeof parsed.text !== 'string') reject(new Error('itsaresume answered without a text'));
            else resolve({ text: parsed.text, backend: parsed.backend, usage: parsed.usage ?? null });
          }
        });
      },
    );
    const timer = setTimeout(() => {
      outgoing.destroy();
      reject(new Error(`itsaresume at ${url} timed out after ${Math.round(timeoutMs / 1000)} s`));
    }, timeoutMs);
    outgoing.on('error', (error) => {
      clearTimeout(timer);
      reject(new Error(`cannot reach itsaresume at ${url}: ${error.message}`));
    });
    outgoing.end(body);
  });
}

/**
 * The closers an answer still owes at its end ('}' and ']', innermost
 * first). A cut string or a wrong closer is left for JSON.parse to refuse.
 */
function missingClosers(text) {
  const open = [];
  let inString = false;
  let escaped = false;
  for (const char of text) {
    if (inString) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') inString = false;
    } else if (char === '"') inString = true;
    else if (char === '{') open.push('}');
    else if (char === '[') open.push(']');
    else if (char === '}' || char === ']') open.pop();
  }
  return open.reverse().join('');
}

/**
 * 2026-12-03 (Haiku without thinking): '"…cités.","},"requirements":', a comma
 * and a quote too many after a string. No valid JSON reads that way once the
 * answer was refused; only the first is taken out.
 */
const STRAY_QUOTE = /",("\}\s*,\s*"[^"\\]*"\s*:)/;

/** The text as it is, then with its missing closers, parsed; or undefined. */
function parseClosed(rest) {
  // 2026-11-24 (Haiku): a whole answer whose root never closed. Only the
  // missing closers are added; the analysis checks judge the rest.
  for (const candidate of [rest.slice(0, rest.lastIndexOf('}') + 1), rest + missingClosers(rest)]) {
    try {
      return JSON.parse(candidate);
    } catch {
      // the next candidate, then the caller's next reading
    }
  }
  return undefined;
}

/** The JSON object in a model's answer, fenced or wrapped in prose. */
export function extractJson(text) {
  const unfenced = text.replace(/```(?:json)?/g, '');
  const start = unfenced.indexOf('{');
  if (start >= 0) {
    const rest = unfenced.slice(start).trimEnd();
    const found = parseClosed(rest) ?? parseClosed(rest.replace(STRAY_QUOTE, '$1'));
    if (found !== undefined) return found;
  }
  throw new Error(`the model's answer holds no JSON object: ${text.slice(0, 200)}`);
}

const TOKEN_KEYS = ['input', 'output', 'cache_read', 'cache_creation'];

/**
 * Adds one answer's tokens into `tokens`, per backend (router 8.39), so the
 * owner reads what each run took of Claude's plan and of the local machine,
 * apart. An answer whose backend reported none counts as a call only.
 */
export function addTokens(tokens, answer) {
  // The name comes from the router's answer: a plain id, else "?" (never
  // "__proto__", which as a key would reach Object.prototype).
  const backend = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(answer.backend ?? '') && !['constructor', 'prototype'].includes(answer.backend) ? answer.backend : '?';
  const sum = (tokens[backend] ??= { calls: 0, ...Object.fromEntries(TOKEN_KEYS.map((key) => [key, 0])) });
  sum.calls += 1;
  for (const key of TOKEN_KEYS) {
    const count = answer.usage?.[key];
    if (Number.isSafeInteger(count) && count > 0) sum[key] += count;
  }
  return tokens;
}

/** `llm`, calling `onAnswer` with each answer once the model gave it. */
export function counted(llm, onAnswer) {
  return async (request) => {
    let answer;
    try {
      answer = await llm(request);
    } catch (error) {
      // What it spent is unknown: the call is counted, no token is made up.
      onAnswer({ failed: true });
      throw error;
    }
    onAnswer(answer);
    return answer;
  };
}

/** 2026-11-24: the same llm, every call marked as a customer's (the router decides what it may reach). */
export function asCustomer(llm) {
  return (call) => llm({ ...call, audience: 'customer' });
}
