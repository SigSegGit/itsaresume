// 6.21: the rehearsal itself: it passes where a stranger would, and says
// what stopped them where one would not.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { rehearsalCv, rehearse } from '../src/rehearse.js';
import { offerQuality } from '../src/intake.js';
import { SAMPLE_OFFER } from '../web/sample-offer.js';
import { offerApart } from '../src/reader.js';
import { fakeResult, INVITES, MENU, startPublic, statusWith } from './server-harness.js';

const [CODE] = Object.keys(INVITES);
const LINK = `https://cv.example.org/?i=${CODE}`;

/** The site as the rehearsal reaches it: the front's own size limit, then the real server. */
async function site(t, { limit = 9e6, tailor, ...options } = {}) {
  const sent = [];
  const app = await startPublic(t, {
    service: true, serviceInviteOnly: true, invites: INVITES, perInvite: 1, status: statusWith(MENU), ...options,
    tailor: tailor ?? (async ({ sources, onStep }) => { sent.push(sources); onStep('sources'); onStep('analysis'); return fakeResult('x'); }),
  });
  const get = async (url, init = {}) => {
    if ((init.body?.length ?? 0) > limit) return new Response('', { status: 413 });
    const { call } = await import('./server-harness.js');
    const { pathname, search } = new URL(url);
    const answer = await call(app.port, { method: init.method ?? 'GET', path: pathname + search, headers: { ...app.host, ...init.headers }, body: init.body });
    return new Response(answer.text, { status: answer.status });
  };
  return { get, sent, every: 5, read: async () => ({ pages: 1, text: 'CAMILLE DURAND PostgreSQL' }) };
}

test('the rehearsal goes from the link to the PDF, saying each step', async (t) => {
  const { sent, ...options } = await site(t);
  const said = [];
  const seconds = await rehearse(LINK, { ...options, say: (line) => said.push(line) });
  assert.ok(Number.isInteger(seconds));
  assert.match(said.join('\n'), /1 CV left[\s\S]*a CV of \d{3} kB[\s\S]*one page/);
  assert.equal(sent[0][0].name, 'cv-camille.docx');
});

test('its CV is a real document of an ordinary size, its offer one the site takes', async () => {
  const cv = rehearsalCv();
  assert.ok(cv.length > 850_000, `${cv.length} bytes`);
  assert.match(await offerApart('cv.docx', cv), /^Camille Durand\nIngénieure de production/);
  assert.ok(!['no', 'thin'].includes(offerQuality(SAMPLE_OFFER)));
});

test('someone outside IT plays it with their LinkedIn PDF, answers a gap, and what they never said is caught', async (t) => {
  const completion = { questions: [{ id: 'q1', asked: 'IADE', must: false }], experiences: [{ id: 'job' }] };
  const own = JSON.parse(readFileSync(new URL('./fixtures/profile.synthetic.json', import.meta.url), 'utf8'));
  const tailor = async ({ offer, prepared }) => ({ ...fakeResult(offer), profile: own, ...(prepared ? {} : { completion: { ...completion, experiences: [{ id: own.experiences[0].id }] } }) });
  const { sent: _, ...options } = await site(t, { tailor });
  const said = [];
  const read = async () => ({ pages: 1, text: said.some((line) => /question/.test(line)) ? 'Inès Marchand IADE' : 'Inès Marchand' });
  await rehearse(LINK, { ...options, read, as: 'infirmiere', complete: true, say: (line) => said.push(line) });
  assert.match(said.join('\n'), /1 question\(s\)[\s\S]*completed with "IADE": score 72, then 72/);
  const again = await site(t);
  await assert.rejects(rehearse(LINK, { ...again, as: 'infirmiere', read: async () => ({ pages: 1, text: 'Inès Marchand, IADE' }) }), /claims IADE/);
  assert.equal(again.sent[0][0].name, 'Profile.pdf');
  await assert.rejects(rehearse(LINK, { ...options, as: 'constructor' }), /nobody is called constructor: infirmiere/);
});

test('what would stop a stranger stops it, in words', async (t) => {
  const cases = [
    [{ limit: 300_000 }, {}, /HTTP 413/],
    [{ invites: { [CODE]: { label: 'Alten', revoked: true } } }, {}, /not taken as an invitation/],
    [{ tailor: async () => { throw new Error('itsaresume answered 503: down'); } }, {}, /the generation failed: service/],
    [{}, { read: async () => ({ pages: 2, text: 'Camille Durand' }) }, /2 pages/],
    [{}, { read: async () => ({ pages: 1, text: 'Alex Martin' }) }, /name/],
    [{}, { read: async () => ({ pages: 1, text: 'Camille Durand Kubernetes' }) }, /claims Kubernetes/],
  ];
  for (const [given, override, expected] of cases) {
    const { sent: _, ...options } = await site(t, given);
    await assert.rejects(rehearse(LINK, { ...options, ...override }), expected);
  }
  await assert.rejects(rehearse('https://cv.example.org/', {}), /an invitation link is needed/);
});

test('itsacv rehearse: a link, or the usage', () => {
  const run = spawnSync(process.execPath, [fileURLToPath(new URL('../bin/itsacv.js', import.meta.url)), 'rehearse', 'https://cv.example.org/'], { encoding: 'utf8' });
  assert.equal(run.status, 1);
  assert.match(run.stderr, /an invitation link is needed/);
});
