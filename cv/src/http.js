// The web server's HTTP plumbing: the headers every answer carries, a
// bounded body, and the errors that become a status. No route lives here.

import { timingSafeEqual } from 'node:crypto';

export const MAX_BODY = 256 * 1024;
export const HEADERS = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Cache-Control': 'no-store',
};

/** A plain value set into an HTML page the server sends: never read as markup. */
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ENTITIES[char]);

export class HttpError extends Error {
  constructor(status, message, { close = false } = {}) {
    super(message);
    this.status = status;
    // Close the connection once answered: the body was not read to its end.
    this.close = close;
  }
}

/** Past this much, an oversized body is not even drained: the socket is cut. */
const DRAIN_LIMIT = 4 * MAX_BODY;

export function send(response, status, body, type = 'application/json; charset=utf-8', extra = {}) {
  response.writeHead(status, { ...HEADERS, 'Content-Type': type, ...extra });
  response.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

/**
 * The body, at most MAX_BODY bytes. Over it the answer is a 413 the client
 * receives (audit 2026-09-27: the socket used to be cut first). Up to
 * DRAIN_LIMIT a body, declared or streamed, is drained, discarded, then
 * answered: answering before the client has sent its body made the close
 * reset the connection under the response (1 run in 30, 2026-10-01). Only a
 * length declared past DRAIN_LIMIT is refused unread, and there a reset is
 * accepted.
 */
export function readBody(request, limit = MAX_BODY) {
  const drain = Math.max(DRAIN_LIMIT, 4 * limit);
  return new Promise((resolve, reject) => {
    const tooLarge = () => new HttpError(413, `the request is larger than ${limit} bytes`, { close: true });
    if (Number(request.headers['content-length']) > drain) {
      reject(tooLarge());
      return;
    }
    let size = 0;
    const chunks = [];
    request.on('data', (chunk) => {
      size += chunk.length;
      if (size <= limit) chunks.push(chunk);
      else if (size > drain) request.destroy();
    });
    request.on('end', () => (size > limit ? reject(tooLarge()) : resolve(Buffer.concat(chunks).toString('utf8'))));
    request.on('error', reject);
  });
}

/** A path segment unescaped; a broken escape names nothing (null), never a 500. */
export const decoded = (part) => {
  try {
    return decodeURIComponent(part);
  } catch {
    return null;
  }
};

export const sameToken = (given, token) =>
  typeof given === 'string' && given.length === token.length && timingSafeEqual(Buffer.from(given), Buffer.from(token));
