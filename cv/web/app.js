// itsaresume — the local page. Every text from the server or the model goes
// into the page through textContent: nothing here parses HTML or evaluates
// code (test/web.test.js keeps every such sink out of this file).

// 6.7: every text through t() (web/i18n.js, loaded first); the French is the key.
const { t, serverText, lang } = globalThis.i18n;
const token = document.querySelector('meta[name="csrf-token"]').content;
const $ = (id) => document.getElementById(id);
const MAX_TEXT = 60000;
// src/server.js: one profile file (MAX_SOURCE_BYTES), and all of them under the 8 MB body once base64.
const MAX_SOURCE_BYTES = 3 * 1024 * 1024;
const MAX_SOURCES_BYTES = 5 * 1024 * 1024;
/** A file's bytes as base64, for a JSON body. */
async function base64Of(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = '';
  for (let at = 0; at < bytes.length; at += 0x8000) binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  return btoa(binary);
}
// A job's progress seen 5 s late costs nothing (a local model runs for
// minutes); a tab out of sight asks nothing until it is back.
const POLL_MS = 5000;
const EXPIRY_POLL_MS = 60000;
// 6.17: a run of seconds, seen done 5 s late, would look a third longer.
const SHORT_POLL_MS = 1500;
const SHORT_RUN_MS = 120000;
const MODEL_NAMES = { auto: 'auto', claude: t('Claude seul'), local: t('IA locale seule') };
// 6.7: the server's notes on a model (src/models.js) are French; those with a
// time in them are read through their pattern.
const NOTE_PATTERNS = [
  [/^limite atteinte, levée à (.+)$/, 'limite atteinte, levée à {at}'], // i18n: key
  [/^limite d’usage atteinte à (.+)$/, 'limite d’usage atteinte à {at}'], // i18n: key
  [/^limite atteinte à (.+), peut-être levée$/, 'limite atteinte à {at}, peut-être levée'], // i18n: key
];
// 2026-11-30: the public server's French refusals with a number in them, read
// through their pattern (the English page translates them too).
const SERVER_PATTERNS = [
  [/^Colle le texte de l’offre \((.+) caractères au plus\)\.$/, 'Colle le texte de l’offre ({v0} caractères au plus).'], // i18n: key
  [/^Tes (\d+) CV offerts sont utilisés\. Pour en avoir d’autres, réponds au message LinkedIn qui t’a envoyé le lien\.$/, 'Tes {v0} CV offerts sont utilisés. Pour en avoir d’autres, réponds au message LinkedIn qui t’a envoyé le lien.'], // i18n: key
  [/^CV supprimé au bout de (\d+) min pour ta confidentialité : relance la génération \(sans décompter de crédit\)\.$/, 'CV supprimé au bout de {v0} min pour ta confidentialité : relance la génération (sans décompter de crédit).'], // i18n: key
  [/^Ce texte ne ressemble pas à une offre d’emploi \(entre (\d+) et (\d+) caractères\) : colle le texte d’une offre\.$/, 'Ce texte ne ressemble pas à une offre d’emploi (entre {v0} et {v1} caractères) : colle le texte d’une offre.'], // i18n: key
  [/^Tu as comparé (\d+) offres avec ce lien : c’est le maximum\. Tu peux encore faire tes CV\.$/, 'Tu as comparé {v0} offres avec ce lien : c’est le maximum. Tu peux encore faire tes CV.'], // i18n: key
  [/^« (.+) » : une phrase de (\d+) à (\d+) caractères, ce que tu as fait\.$/, '« {v0} » : une phrase de {v1} à {v2} caractères, ce que tu as fait.'], // i18n: key
  [/^Trop de demandes : accès suspendu pour (\d+) h\.$/, 'Trop de demandes : accès suspendu pour {v0} h.'], // i18n: key
  [/^Au plus (\d+) CV par heure et par visiteur : réessaie plus tard\.$/, 'Au plus {v0} CV par heure et par visiteur : réessaie plus tard.'], // i18n: key
  [/^Le plafond de (\d+) CV par jour est atteint aujourd’hui : réessaie demain\.$/, 'Le plafond de {v0} CV par jour est atteint aujourd’hui : réessaie demain.'], // i18n: key
];
function serverMessage(message) {
  for (const [pattern, key] of SERVER_PATTERNS) {
    const match = pattern.exec(message);
    if (match) return t(key, { v0: match[1], v1: match[2], v2: match[3] });
  }
  return serverText(message);
}
function noteText(note) {
  for (const [pattern, key] of NOTE_PATTERNS) {
    const match = pattern.exec(note);
    if (match) return t(key, { at: match[1] });
  }
  return t(note);
}
const seconds = (ms) => (Number.isFinite(ms) ? `${Math.round(ms / 1000)} s` : t('durée inconnue'));

/** An element with text only: attrs are properties, children are nodes or strings. */
function h(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key.startsWith('data-') || key.startsWith('aria-') || key === 'role') node.setAttribute(key, value);
    else node[key] = value;
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

async function api(path, body) {
  // The token goes with every call: in public mode it is also who the visitor is.
  const options = body === undefined
    ? { headers: { 'X-CSRF-Token': token } }
    : { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': token }, body: JSON.stringify(body) };
  const response = await fetch(path, { ...options, credentials: 'same-origin' });
  const data = await response.json().catch(() => ({}));
  // 2026-11-30: the server's message in the page's language, never a bare HTTP code.
  if (!response.ok) throw new Error(data.error ? serverMessage(data.error) : httpText(response.status));
  return data;
}

/** What an answer with no message means to a visitor. */
function httpText(status) {
  if (status === 413) return t('Fichiers trop volumineux : 3 Mo au plus chacun, 5 Mo en tout.');
  return t('Le serveur n’a pas pu répondre ({v0}) : réessaie dans un instant.', { v0: status });
}

/* ---------- Status ---------- */

function setPill(id, state, text) {
  const pill = $(id);
  pill.dataset.state = state;
  pill.textContent = text;
}

/* 8.43: the menu follows the router: a model that cannot answer is greyed
   with the server's note; the default is set once, and again when the chosen
   model goes away. Nothing can answer: no generation. */
// 2.22c-link: the questions are the owner's, on the local page only.
let local = false;
let modelChosen = false;
let modelsReady = true;
function applyModels(models) {
  if (!models) return;
  const select = $('model');
  for (const option of select.options) {
    const state = models.options[option.value];
    if (!state) continue;
    option.dataset.label ??= option.textContent;
    // 2.34 (the owner, 2026-11-10): what cannot answer stays in sight, greyed with its reason.
    option.disabled = !state?.available;
    option.textContent = state.note ? `${option.dataset.label} (${noteText(state.note)})` : option.dataset.label;
  }
  if ((!modelChosen || !models.options[select.value]?.available) && models.default) select.value = models.default;
  setReady(models.default !== null);
}

/* 6.17: the chosen model's usual time, in the menu and above the button. */
let typicalMs = {};
function showTypical() {
  for (const option of $('model').options) {
    if (option.dataset.label && typicalMs[option.value] && !option.disabled) option.textContent = `${option.dataset.label} · ≈ ${duration(typicalMs[option.value])}`;
  }
  const ms = typicalMs[$('model').value];
  $('eta-note').hidden = !ms;
  $('eta-note').textContent = ms ? t('Durée estimée : {v0} environ par CV, l’avancement s’affiche ici.', { v0: duration(ms) }) : '';
}

/* 2026-11-30: a visitor never sees the menu; nothing can answer, one plain sentence. */
function setReady(ready) {
  modelsReady = ready;
  $('service-note').hidden = ready || local;
  $('service-note').textContent = ready ? '' : t('Service momentanément saturé, réessaie dans quelques minutes.');
  renderOffers();
}

/* 4.11: two tabs: the stored profile, or this run's own sources. */
function tab(sources) {
  $('tab-stored').setAttribute('aria-selected', String(!sources));
  $('tab-sources').setAttribute('aria-selected', String(sources));
  $('sources-panel').hidden = !sources;
}

/** 4.12: the templates and palettes as a person reads them. */
const STYLE_LABELS = { 'two-column': t('Deux colonnes'), linear: t('Linéaire'), marine: t('Marine'), bordeaux: 'Bordeaux', foret: t('Forêt'), ardoise: t('Ardoise'), graphite: 'Graphite' };

/** 2.47: the public page's pitch to a recruiter: whose CV, his role, a sample;
    2026-11-30: to an invited candidate, what they get and how. */
function showPitch(profile, candidate) {
  if (!$('pitch').hidden) return;
  $('pitch').hidden = false;
  $('pitch-recruiter').hidden = candidate;
  $('pitch-candidate').hidden = !candidate;
  if (candidate) $('pitch').setAttribute('aria-labelledby', 'pitch-candidate-title');
  if (profile?.name) $('pitch-name').textContent = profile.name;
  if (profile?.title) {
    $('pitch-role').textContent = profile.title;
    $('pitch-role').hidden = false;
  }
  $('sample').addEventListener('click', async () => {
    // A candidate's own-profile tab waits for their file: the sample shows the stored profile, said so.
    if (candidate) {
      tab(false);
      $('sample-note').textContent = profile?.name ? t('Exemple sur le profil de {v0} : choisis « Mon CV » pour le tien.', { v0: profile.name }) : t('Exemple sur un profil de démonstration : choisis « Mon CV » pour le tien.');
      $('sample-note').hidden = false;
    }
    let sample;
    try {
      sample = await import('/sample-offer.js');
    } catch {
      return showError(t('Exemple indisponible : recharge la page.'));
    }
    $('paste').value = sample.SAMPLE_OFFER;
    // "auto" answers it from its past run: no model call after the first one.
    if (!$('model').querySelector('option[value="auto"]')?.disabled) $('model').value = 'auto';
    renderOffers();
    $('generate').click();
  });
}

/* 2026-11-24: the owner's applications, one per run folder (src/applications.js). */
const channelLabel = (channel) => ({ linkedin: 'LinkedIn', email: t('E-mail'), site: t('Site'), phone: t('Téléphone'), other: t('Autre') })[channel] ?? channel;
const statusLabel = (status) => ({ todo: t('À envoyer'), sent: t('Envoyée'), interview: t('Entretien'), offer: t('Offre reçue'), rejected: t('Refusée') })[status] ?? status;
let applicationsShown = false;
async function showApplications() {
  if (applicationsShown) return;
  let data;
  try {
    data = await api('/api/applications');
  } catch {
    return;
  }
  applicationsShown = true;
  $('applications-card').hidden = data.rows.length === 0;
  const filter = $('applications-filter');
  filter.replaceChildren(h('option', { value: '', text: t('Toutes') }), ...data.statuses.map((status) => h('option', { value: status, text: statusLabel(status) })));
  const counts = data.summary;
  $('applications-summary').textContent = t('{v0} candidatures · {v1} envoyées · {v2} entretiens ({v3}) · {v4} à relancer', { v0: counts.total, v1: counts.sent, v2: counts.interviews, v3: counts.rate == null ? '–' : `${counts.rate} %`, v4: counts.followUps });
  $('applications-weekly').textContent = t('Envoyées par semaine : {v0}', { v0: data.weekly.map((week) => `${week.week.slice(5)} ${week.sent}`).join(' · ') });
  const rows = data.rows.map((row) => {
    const select = h('select', { 'aria-label': t('Statut') }, data.statuses.map((status) => h('option', { value: status, text: statusLabel(status), ...(status === row.status ? { selected: true } : {}) })));
    const note = h('input', { type: 'text', value: row.note, maxLength: 500, placeholder: t('Remarque'), 'aria-label': t('Remarque') });
    const contact = h('input', { type: 'text', value: row.contact ?? '', maxLength: 120, placeholder: t('Contact'), 'aria-label': t('Contact') });
    const channel = h('select', { 'aria-label': t('Canal') }, ['', 'linkedin', 'email', 'site', 'phone', 'other'].map((value) => h('option', { value, text: value ? channelLabel(value) : '—', ...(value === (row.channel ?? '') ? { selected: true } : {}) })));
    const draft = h('button', { type: 'button', class: 'link', text: t('Brouillon de relance') });
    draft.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText((await api(`/api/applications/${encodeURIComponent(row.run)}/follow-up?lang=${lang}`)).text);
        draft.textContent = t('Copié !');
      } catch (failure) {
        showError(failure.message);
      }
    });
    const save = async () => {
      try {
        Object.assign(row, await api(`/api/applications/${encodeURIComponent(row.run)}`, { status: select.value, note: note.value, contact: contact.value, channel: channel.value }));
        tr.dataset.status = row.status;
      } catch (failure) {
        showError(failure.message);
      }
    };
    select.addEventListener('change', save);
    note.addEventListener('change', save);
    contact.addEventListener('change', save);
    channel.addEventListener('change', save);
    const tr = h('tr', { 'data-status': row.status },
      h('td', { text: row.date }),
      h('td', {}, row.title, ' ', row.follow_up ? h('span', { class: 'chip warn', text: t('À relancer') }) : null,
        ...row.files.map((file) => h('a', { class: 'cv-file', href: `/api/applications/${encodeURIComponent(row.run)}/${file}`, download: file, text: file.endsWith('.pdf') ? 'PDF' : 'Word' }))), h('td', { text: row.score == null ? '' : `${row.score}/100` }), h('td', {}, select, ' ', channel), h('td', {}, note, contact, row.status === 'sent' ? draft : null));
    return tr;
  });
  $('applications-rows').replaceChildren(...rows);
  filter.addEventListener('change', () => {
    for (const tr of rows) tr.hidden = Boolean(filter.value) && tr.dataset.status !== filter.value;
  });
}

/* 2026-11-24: the opinions people gave on their CVs, on the owner's page only. */
async function showFeedback() {
  let entries = [];
  try {
    entries = await api('/api/feedback');
  } catch {
    return;
  }
  $('feedback-card').hidden = entries.length === 0;
  $('feedback-list').replaceChildren(...entries.slice(0, 50).map((entry) => h('li', {},
    h('strong', { text: `${'★'.repeat(entry.rating)}${'☆'.repeat(5 - entry.rating)}` }),
    ` ${String(entry.at).slice(0, 10)} · ${entry.invite ?? t('sans invitation')} · ${entry.title ?? ''}`,
    entry.comment ? h('p', { text: entry.comment }) : null)));
}

let ownTabOffered = false;
// 2026-11-30: the server's estimate of a visitor's wait (eta_s, else wait_s), in seconds; null when unknown.
let waitSeconds = null;
async function refreshStatus() {
  try {
    const { profile, profiles, router, models, layout, public: open, styles, service, invited, customer_budget: budget, can_generate: canGenerate, invite, invite_left: left, invite_quota: quota, invite_elsewhere: elsewhere, eta_s: eta, wait_s: wake, typical_ms: typical } = await api('/api/status');
    waitSeconds = Number.isFinite(eta) && eta > 0 ? eta : Number.isFinite(wake) && wake > 0 ? wake : null;
    // 4.12: the CV's template and palette, the default selected.
    if (styles) {
      const fill = (id, names, chosen) => $(id).replaceChildren(...names.map((name) => h('option', { value: name, text: STYLE_LABELS[name] ?? name, ...(name === chosen ? { selected: true } : {}) })));
      fill('template', styles.templates, styles.default.template);
      fill('palette', styles.palettes, styles.default.palette);
      $('style-row').hidden = false;
    }
    local = !open;
    if (!open) showApplications();
    $('questions-link').hidden = Boolean(open);
    if (!open) showFeedback();
    applyModels(models);
    typicalMs = typical ?? {};
    showTypical();
    // 4.1: several profiles (the owner's --profiles): choose the one to tailor to.
    if (!open && profiles?.length > 1 && $('profile-row').hidden) {
      $('profile').replaceChildren(...profiles.map((id) => {
        const option = document.createElement('option');
        option.value = id;
        option.textContent = id;
        return option;
      }));
      $('profile-row').hidden = false;
    }
    // Public mode: a recruiter pastes one offer; splitting an email is the owner's.
    if (open) {
      const candidate = Boolean(service && invited);
      showPitch(profile, candidate);
      // 2026-11-30: no menu, no owner pill; whether anything can answer, in one sentence.
      $('model-row').hidden = true;
      $('status-profile').hidden = candidate;
      if (canGenerate !== undefined) setReady(canGenerate !== false);
      // The count is the invitation's (--per-invite), never written in the page.
      if (Number.isInteger(quota)) $('pitch-quota').textContent = typicalMs.auto ? t('{v0} CV offerts, environ {v1} chacun.', { v0: quota, v1: duration(typicalMs.auto) }) : t('{v0} CV offerts, environ 2 minutes chacun.', { v0: quota });
      if (Number.isInteger(left) && Number.isInteger(quota)) {
        $('invite-left').textContent = t('{v0} CV offerts · {v1} restants', { v0: quota, v1: left });
        $('invite-left').hidden = false;
      }
      $('invite-note').hidden = invite !== 'invalid' && !elsewhere;
      $('invite-note').textContent = invite === 'invalid' ? t('Ce lien d’invitation n’est plus valable : pour en avoir un nouveau, réponds au message LinkedIn qui t’a envoyé le lien.')
        : elsewhere ? t('Un CV a déjà été fait avec ce lien, sur un autre appareil ou un autre navigateur : il ne s’affiche que là-bas.') : '';
      $('sources-privacy').hidden = false;
      if (candidate) mine.show();
      $('threshold-row').hidden = true;
      // A recruiter reads the owner's CV: the candidate's profile; an invitee, their own.
      $('foot-profile').replaceChildren(candidate ? t('Chaque ligne du CV vient de ton profil, rien n’est inventé') : t('Chaque ligne du CV vient du profil du candidat, rien n’est inventé'), ' · ', h('a', { href: '/privacy.html', text: t('Données personnelles') }));
      $('split').hidden = true;
      if (!candidate) $('add').hidden = true;
      $('status-router').hidden = true;
      $('status-layout').hidden = true;
      $('foot-owner').textContent = t('Aucune candidature envoyée · l’offre est analysée par une IA, sous le contrôle du code');
      rankAllowed = false;
      $('import-row').hidden = true;
      // 2026-11-24: in service mode a visitor brings their own profile (files only).
      $('sources-card').hidden = !service;
      $('links-row').hidden = true;
      // 2026-12-01: what each choice gives, in two plain lines.
      $('tab-sources').replaceChildren(h('strong', { text: t('Mon CV') }), h('span', { class: 'sub', text: t('à partir de ton CV ou de ton profil LinkedIn') }));
      $('tab-stored').replaceChildren(h('strong', { text: t('Un exemple') }), h('span', { class: 'sub', text: profile.name ? t('sur le profil de {v0}, pour voir le résultat', { v0: profile.name }) : t('sur un profil de démonstration, pour voir le résultat') }));
      // A stranger reads what to bring and the size cap; what happens to it is #sources-privacy.
      $('sources-help').textContent = t('Ton CV actuel (.docx, .pdf), le PDF de ton profil LinkedIn (Plus → Enregistrer au format PDF) ou ton export LinkedIn (.zip), 3 Mo au plus chacun.');
      // A person invited from LinkedIn came for their own CV: that tab first, once.
      if (service && invited && !ownTabOffered) {
        ownTabOffered = true;
        $('tab-sources').click();
      }
      $('drop-help').textContent = service
        ? t('Colle le texte d’une offre d’emploi : tu obtiens le CV adapté à l’offre (le tien avec « Mon CV »), et une évaluation honnête de l’adéquation. Une offre à la fois.')
        : t('Colle le texte d’une offre d’emploi : tu obtiens le CV de {v0} adapté à l’offre, et une évaluation honnête de l’adéquation. Une offre à la fois ; une offre déjà traitée est servie aussitôt.', { v0: profile.name ?? t('ce candidat') });
    }
    if (profile.error) setPill('status-profile', 'bad', t('Profil invalide'));
    else {
      // Public mode serves no assessment (verdicts, truth): the owner's.
      const verified = profile.verdicts ? t(' · {v0} vérifiées', { v0: profile.verdicts.verified ?? 0 }) : '';
      setPill('status-profile', 'ok', t('{v0} · {v1} compétences{v2}', { v0: profile.name, v1: profile.skills, v2: verified }));
      $('status-profile').title = profile.truth ?? '';
    }
    setPill('status-router', router.up ? 'ok' : 'bad', router.up ? t('Routeur joignable') : t('Routeur injoignable'));
    // 2026-11-24: customers' spend today against the router's ceilings.
    $('status-customers').hidden = !budget;
    if (budget) {
      const full = (budget.requests_limit != null && budget.requests >= budget.requests_limit) || (budget.tokens_limit != null && budget.tokens >= budget.tokens_limit);
      setPill('status-customers', full ? 'bad' : 'ok', t('Clients aujourd’hui : {v0}/{v1} requêtes', { v0: budget.requests, v1: budget.requests_limit ?? '∞' }));
    }
    setPill('status-layout', layout.word || layout.libre ? 'ok' : 'warn', layout.word ? t('Word : PDF et page pleine') : layout.libre ? t('LibreOffice : PDF et page pleine') : t('Sans moteur de mise en page : DOCX seul'));
  } catch (error) {
    setPill('status-profile', 'bad', t('Statut indisponible : {v0}', { v0: error.message }));
  }
}

/* ---------- Offers ---------- */

const offers = [];
// 6.29: what the visitor keeps on this device (web/search.js).
const storage = (() => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
})();
const mine = globalThis.search.create({
  $, h, t, api, storage, offers, showError, renderOffers: () => renderOffers(),
  make: (offer) => {
    const others = offers.filter((other) => other !== offer);
    offers.splice(0, offers.length, offer);
    $('tab-sources').click();
    $('generate').click();
    // The others wait for their turn.
    offers.push(...others);
    renderOffers();
  },
});

function showError(message) {
  const box = $('offers-error');
  box.hidden = !message;
  box.textContent = message ?? '';
}

function firstLine(text) {
  return (text.split('\n').find((line) => line.trim()) ?? t('Offre')).replace(/^[\s/#*-]+/, '').slice(0, 80);
}

/**
 * Section headings an offer has once; twice in one text means two offers
 * pasted together, which would give one CV scored against both.
 */
// 2.53: no skills heading here: one offer repeats "Compétences attendues" per domain.
const HEADINGS = [/^contexte\b/, /^missions? principales?\b/, /^responsabilit[ée]s\b/, /^profil (recherch[ée]|&)/, /^description du poste\b/, /^informations mission\b/];

function repeatedHeading(text) {
  const lines = text.split('\n').map((line) => line.trim().toLowerCase().replace(/^[^\p{L}]+/u, ''));
  return HEADINGS.find((heading) => lines.filter((line) => heading.test(line)).length > 1);
}

function addOffer(text, title) {
  const clean = text.trim();
  if (!clean) return;
  if (repeatedHeading(clean)) {
    showError(t('Ce texte semble contenir plusieurs offres (une même rubrique y apparaît deux fois) : utilise « Détecter plusieurs offres », ou colle-les une par une.'));
    return;
  }
  if (clean.length > MAX_TEXT) {
    showError(t('Offre trop longue ({v0} caractères, {v1} au plus).', { v0: clean.length, v1: MAX_TEXT }));
    return;
  }
  offers.push({ text: clean, title: title || firstLine(clean) });
  renderOffers();
}

// 5.2b: the owner's page ranks the waiting offers (no analysis), keeps the best.
const RANK_TOP = 3;
/** A button busy while `work` runs; its error shown, its label back. */
async function withButton(id, busy, work) {
  showError(null);
  const button = $(id);
  const label = button.textContent;
  button.disabled = true;
  button.textContent = busy;
  try {
    await work();
  } catch (error) {
    showError(`${label} : ${error.message}`);
  } finally {
    button.disabled = false;
    button.textContent = label;
  }
}
/** One line: each ranked row, chosen or not, its share and estimated tokens. */
function showRanking(what, rows) {
  const list = rows.map((row) => `${row.chosen ? '✓' : '✗'} ${row.name} ${Math.round(row.share * 100)} % (~${row.tokens} tokens)`).join(' · ');
  $('rank-result').textContent = (what === 'profils' ? t('Classement des profils par couverture : {rows}', { rows: list }) : t('Classement des offres par couverture : {rows}', { rows: list }));
  $('rank-result').hidden = false;
}
let rankAllowed = true;

function renderOffers() {
  const list = $('offers');
  list.replaceChildren(...offers.map((offer, index) => {
    // 2.31a: the name names the run and its folder; optional, the first line by default.
    const title = h('input', { type: 'text', value: offer.title, maxLength: 80, placeholder: t('Nom de l’offre (facultatif)'), title: t('Nom du run, modifiable : il nomme aussi son dossier'), 'aria-label': t('Nom de l’offre {n} (facultatif)', { n: index + 1 }) });
    title.addEventListener('input', () => { offer.title = title.value; });
    const remove = h('button', { type: 'button', class: 'link', text: t('Retirer'), 'aria-label': t('Retirer l’offre {n}', { n: index + 1 }) });
    remove.addEventListener('click', () => {
      offers.splice(index, 1);
      renderOffers();
    });
    return h('li', { class: 'offer' }, title, remove, h('span', { class: 'meta', text: t('{v0} lignes · {v1} caractères', { v0: offer.text.split('\n').length, v1: offer.text.length }) }));
  }));
  $('rank').hidden = !rankAllowed || offers.length <= RANK_TOP;
  $('match').hidden = !rankAllowed || offers.length !== 1;
  mine.render();
  const button = $('generate');
  // 2.47: a pasted offer is enough, no "add" step first.
  button.disabled = (offers.length === 0 && !$('paste').value.trim()) || !modelsReady;
  button.textContent = offers.length > 1 ? t('Générer les {v0} CV', { v0: offers.length }) : t('Générer le CV');
}

async function readFiles(fileList) {
  for (const file of fileList) {
    // 2.53: a pdf or docx goes base64 in one request (256 KB at most);
    // 2026-11-24: an image (a phone screenshot) up to 5 MB, the owner's page only.
    const image = /\.(png|jpe?g|webp)$/i.test(file.name);
    if (file.size > (image ? 5 * 1024 * 1024 : /\.(pdf|docx)$/i.test(file.name) ? 180 * 1024 : MAX_TEXT * 4)) {
      showError(t('{v0} : fichier trop gros ; colle plutôt le texte de l’offre.', { v0: file.name }));
      continue;
    }
    const title = file.name.replace(/\.(txt|md|pdf|docx|png|jpe?g|webp)$/i, '');
    // 2.53: a pdf or docx is read by the server, its text comes back; an
    // image is transcribed there by a model, then checked as an offer.
    if (/\.(pdf|docx|png|jpe?g|webp)$/i.test(file.name)) {
      try {
        const { text } = await api('/api/offer-text', { name: file.name, data: await base64Of(file) });
        addOffer(text, title);
      } catch (error) {
        showError(`${file.name} : ${error.message}`);
      }
      continue;
    }
    addOffer(await file.text(), title);
  }
}

function setupOffers() {
  // 2.47: the Generate button follows what is pasted.
  $('paste').addEventListener('input', renderOffers);
  $('add').addEventListener('click', () => {
    showError(null);
    addOffer($('paste').value);
    $('paste').value = '';
  });
  $('split').addEventListener('click', async () => {
    showError(null);
    const text = $('paste').value;
    if (!text.trim()) return showError(t('Colle d’abord le texte à découper.'));
    const button = $('split');
    button.disabled = true;
    button.textContent = t('Détection…');
    try {
      const found = await api('/api/split', { text });
      for (const offer of found.offers) addOffer(offer.text, offer.title);
      // Each repair says what happened: kept as one offer, or lines left out.
      if (found.repairs.length) showError(t('Découpage : {v0}.', { v0: found.repairs.join(' ; ') }));
      $('paste').value = '';
    } catch (error) {
      showError(t('Découpage impossible : {v0}', { v0: error.message }));
    } finally {
      button.disabled = false;
      button.textContent = t('Détecter plusieurs offres');
    }
  });
  const drop = $('drop');
  const input = $('files');
  drop.addEventListener('click', () => input.click());
  drop.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      input.click();
    }
  });
  input.addEventListener('change', () => readFiles(input.files).then(() => { input.value = ''; }));
  drop.addEventListener('dragover', (event) => {
    event.preventDefault();
    drop.classList.add('over');
  });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (event) => {
    event.preventDefault();
    drop.classList.remove('over');
    readFiles(event.dataTransfer.files);
  });
  // 4.5: the employer's side, the profiles ranked for the one waiting offer.
  $('match').addEventListener('click', () => withButton('match', t('Classement…'), async () => {
    const { rows } = await api('/api/match', { offer: { title: offers[0].title, text: offers[0].text }, top: RANK_TOP });
    showRanking('profils', rows);
  }));
  // 4.5: a JSON Resume file, or the CSV files of a LinkedIn export.
  $('import').addEventListener('click', () => withButton('import', t('Import…'), async () => {
    const files = [...$('import-files').files];
    if (!files.length) throw new Error(t('choisis un fichier .json ou les .csv de l’export LinkedIn'));
    const json = files.find((file) => file.name.toLowerCase().endsWith('.json'));
    const body = json ? { resume: JSON.parse(await json.text()) } : { linkedin: Object.fromEntries(await Promise.all(files.map(async (file) => [file.name, await file.text()]))) };
    const done = await api('/api/profiles', { id: $('import-id').value.trim(), ...body });
    $('rank-result').textContent = t('Profil « {v0} » importé ; à confirmer : {v1} ligne(s). Recharge la page pour le choisir.', { v0: done.id, v1: done.to_confirm.length });
    $('rank-result').hidden = false;
  }));
  $('rank').addEventListener('click', () => withButton('rank', t('Classement…'), async () => {
    const { rows } = await api('/api/rank', { offers: offers.map(({ title, text }) => ({ title, text })), top: RANK_TOP });
    const kept = rows.filter((row) => row.chosen).map((row) => offers[row.index]);
    offers.splice(0, offers.length, ...kept);
    renderOffers();
    showRanking('offres', rows);
  }));
  $('tab-stored').addEventListener('click', () => tab(false));
  $('tab-sources').addEventListener('click', () => tab(true));
  /** The sources tab's files (base64), links and threshold, or nothing on the stored-profile tab. */
  const runSources = async () => {
    if ($('sources-panel').hidden) return {};
    // The server's caps (src/server.js), said before a long upload is refused.
    const chosen = [...$('source-files').files];
    const heavy = chosen.find((file) => file.size > MAX_SOURCE_BYTES);
    if (heavy) throw new Error(t('{v0} : fichier trop gros (3 Mo au plus). Pour LinkedIn, le PDF de ton profil (Plus → Enregistrer au format PDF) suffit.', { v0: heavy.name }));
    if (chosen.reduce((sum, file) => sum + file.size, 0) > MAX_SOURCES_BYTES) throw new Error(t('Tes fichiers dépassent 5 Mo à eux tous : garde les plus utiles.'));
    const kept = chosen.length ? null : mine.source();
    const files = kept ? [{ name: kept.name, data: await base64Of(new Blob([kept.text])) }] : await Promise.all(chosen.map(async (file) => ({ name: file.name, data: await base64Of(file) })));
    const links = local ? $('source-links').value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean) : [];
    if (!files.length && !links.length) {
      $('source-files').focus?.();
      throw new Error(local ? t('ajoute au moins un fichier ou un lien du candidat') : t('Ajoute ton CV ou le PDF de ton profil LinkedIn, puis Générer.'));
    }
    // Public: no link is ever fetched for a visitor; files only. 2026-11-30: and
    // no threshold to understand: always a CV, with its honest score.
    return { sources: files, ...(local ? { links } : {}), threshold: local ? Number($('threshold').value) : 0 };
  };
  $('generate').addEventListener('click', async () => {
    showError(null);
    if (!offers.length && $('paste').value.trim()) {
      addOffer($('paste').value);
      $('paste').value = '';
    }
    const batch = offers.splice(0, offers.length);
    renderOffers();
    try {
      const jobs = await api('/api/jobs', { offers: batch.map(({ title, text }) => ({ title, text })), model: $('model').value, profile: $('profile-row').hidden ? undefined : $('profile').value, ...($('style-row').hidden ? {} : { style: { template: $('template').value, palette: $('palette').value } }), ...(await runSources()) });
      jobs.forEach?.((job, index) => sent.set(job.id, batch[index]));
      poll();
    } catch (error) {
      offers.push(...batch);
      renderOffers();
      showError(t('Génération refusée : {v0}', { v0: error.message }));
    }
  });
}

/* ---------- Jobs ---------- */

/** 6.23: the offers of this page's runs, so that a failed one starts again without pasting. */
const sent = new Map();
function retryOf(job) {
  const offer = job.service && sent.get(job.id);
  if (!offer) return null;
  // Another file, or a later hour: the offer comes back, the person decides. Else, again at once.
  const waits = ['source', 'scan', 'limit'].includes(job.failure?.kind);
  const button = h('button', { type: 'button', class: 'secondary retry', text: waits ? t('Reprendre cette offre') : t('Réessayer maintenant') });
  button.addEventListener('click', () => {
    button.disabled = true;
    sent.delete(job.id);
    offers.push(offer);
    renderOffers();
    $('tab-sources').click();
    if (waits) $('source-files').focus?.();
    else $('generate').click();
  });
  return button;
}

/* 6.23: what the offer asks and the files never say, asked once; the answers make a better CV, free. */
const completing = new Map();
const CLAIMS = [['', t('Non, ou pas vraiment')], ['notions', t('Notions')], ['working', t('Oui, je m’en sers')], ['proficient', t('Oui, je maîtrise')], ['expert', t('Oui, je suis expert')]];
function completionOf(job, detail) {
  const { questions, experiences } = detail.completion;
  const rows = questions.map((question) => {
    const level = h('select', { 'aria-label': question.asked }, CLAIMS.map(([value, text]) => h('option', { value, text })));
    const where = h('select', { 'aria-label': t('Dans quel poste ?') }, [h('option', { value: '', text: t('Dans quel poste ? (facultatif)') }), ...experiences.map(({ id, label }) => h('option', { value: id, text: label }))]);
    const said = h('textarea', { rows: 2, maxLength: 300, placeholder: t('Une phrase : ce que tu as fait, avec quoi, pour quel résultat.'), 'aria-label': t('Ce que tu as fait avec {v0}', { v0: question.asked }) });
    const more = h('div', { class: 'claim' }, where, said);
    more.hidden = true;
    level.addEventListener('change', () => { more.hidden = !level.value; });
    return { question, level, where, said, node: h('li', {}, h('strong', { text: question.asked }), question.must ? h('span', { class: 'chip warn', text: t('requis') }) : null, level, more) };
  });
  const error = h('p', { class: 'error', role: 'alert' });
  error.hidden = true;
  const send = h('button', { type: 'button', class: 'primary', text: t('Refaire mon CV avec mes réponses (offert)') });
  send.addEventListener('click', async () => {
    const answers = rows.filter(({ level }) => level.value).map(({ question, level, where, said }) => ({ id: question.id, level: level.value, ...(where.value ? { where: where.value } : {}), said: said.value }));
    send.disabled = true;
    error.hidden = true;
    try {
      if (!answers.length) throw new Error(t('Réponds « oui » à une question au moins : sans rien de plus à dire, ce CV est déjà le bon.'));
      const again = await api(`/api/jobs/${job.id}/complete`, { answers });
      const { completion } = detail;
      detail.completion = undefined;
      // A completed CV that failed is due again: so are the questions.
      completing.set(again.id, () => {
        completing.delete(again.id);
        detail.completion = completion;
        renderJob(job);
      });
      renderJob(job);
      poll();
    } catch (failure) {
      error.textContent = failure.message;
      error.hidden = false;
      send.disabled = false;
    }
  });
  return h('details', { class: 'completion', open: true },
    h('summary', { text: t('Améliore ce CV : l’offre demande {v0} point(s) que ton CV ne dit pas', { v0: questions.length }) }),
    h('p', { class: 'help', text: t('Tu l’as fait sans l’avoir écrit ? Dis-le avec tes mots : ta phrase entre dans le CV telle quelle. Sinon, laisse « non » : rien ne sera inventé.') }),
    h('ul', { class: 'questions-list' }, rows.map(({ node }) => node)), send, error);
}

/* 6.24: the message and the interview sheet that go with the CV (src/kit.js: code, no model). */
const TOPIC = {
  yes: (topic) => (topic.proof ? t('Raconte : « {v0} »', { v0: topic.proof }) : t('Ton CV le cite sans exemple : prépare une situation vécue.')),
  adjacent: (topic) => t('Tu n’as que du proche ({v0}) : dis-le, puis ce que tu en transposerais.', { v0: topic.skills.join(', ') || t('à préciser') }),
  no: () => t('Ton CV n’en dit rien : reconnais-le simplement, et dis comment tu l’apprendrais.'),
};
function kitOf(kit) {
  const message = h('textarea', { rows: 12, class: 'message', 'aria-label': t('Message au recruteur') });
  message.value = kit.message;
  const copy = h('button', { type: 'button', class: 'secondary', text: t('Copier le message') });
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(message.value);
      copy.textContent = t('Copié !');
    } catch {
      message.focus?.();
      message.select?.();
    }
  });
  return [
    h('details', { class: 'kit' }, h('summary', { text: t('Message au recruteur, prêt à relire') }), message, copy),
    kit.interview.length ? h('details', { class: 'kit' }, h('summary', { text: t('Prépare ton entretien ({v0} sujets)', { v0: kit.interview.length }) }),
      h('ul', { class: 'list' }, kit.interview.map((topic) => h('li', {}, h('strong', { text: topic.name }), topic.must ? ` (${t('requis')})` : '', ' : ', TOPIC[topic.match]?.(topic) ?? '')))) : null,
  ];
}

const STEPS = [
  ['sources', t('Lecture de ton profil')],
  ['wake', t('Réveil de l’IA locale')],
  ['load', t('Chargement du modèle local')],
  ['listing', t('Lecture de l’offre')],
  ['analysis', t('Analyse')],
  ['layout', t('Mise en page')],
  ['pdf', 'PDF'],
  ['ats', t('Contrôle ATS')],
  ['done', t('Terminé')],
];
const QUALIFICATION = {
  qualified: ['ok', t('Qualifié')],
  partial: ['warn', t('Partiellement qualifié')],
  'not-qualified': ['bad', t('Non qualifié')],
};
const VERDICT = { strong: t('fort'), good: t('bon'), partial: t('partiel'), weak: t('faible') };
const MATCH = { yes: ['ok', t('oui')], adjacent: ['warn', t('proche')], no: ['bad', t('non')] };
/** The code's gap labels, in the page's language. */
const GAP_LABELS = [[/ \(never claimed\)$/, t(' (jamais revendiqué)')], [/ \(lab only\)$/, t(' (lab uniquement)')], [/ \(to verify\)$/, t(' (à vérifier)')]];
const gapLabel = (gap) => GAP_LABELS.reduce((text, [pattern, label]) => text.replace(pattern, label), gap);
/** 2.45: the cap's reason in French (score.js capOf writes it in English). */
const capLabel = (cap) => {
  const core = /^core: (.+), the technology the title leads with, is missed$/.exec(cap);
  if (core) return t('Score plafonné à 30 : {v0}, la technologie en tête du titre, manque au profil.', { v0: core[1] });
  if (cap.startsWith('level:')) return t('Score plafonné à 30 : poste junior ou de premier niveau, profil senior.');
  return t('Score plafonné à 30 : {v0}', { v0: cap });
};
const details = new Map();
const cards = new Map();

function stepsOf(job) {
  const reached = new Map();
  for (const step of job.steps) reached.set(step.step, step);
  const last = job.steps.at(-1)?.step;
  return h('ol', { class: 'steps' }, STEPS.filter(([key]) => reached.has(key) || key === 'done').map(([key, label]) => {
    const step = reached.get(key);
    const extra = key === 'analysis' && step?.attempt > 1 ? t(' (essai {n})', { n: step.attempt }) : key === 'layout' && step ? t(' ({n} mesures)', { n: step.layouts }) : '';
    const state = job.status === 'done' || (reached.has(key) && key !== last) ? 'done' : key === last && job.status === 'running' ? 'now' : '';
    return h('li', { class: state, text: label + extra });
  }));
}

/* 6.17 (the owner, 2026-12-17): how far a generation is and what is left. The
   clock fills the bar against the model's usual time; each step reached holds
   it between two marks, so a real step counts more than the clock. It never
   goes back and is never full before the end. */
const STEP_RANGE = { sources: [0, 0.1], wake: [0, 0.3], load: [0, 0.3], listing: [0.03, 0.25], analysis: [0.1, 0.85], layout: [0.7, 0.95], pdf: [0.88, 0.97], ats: [0.92, 0.98] };
const progress = new Map();

/** "20 s", rounded up to 5 s; past a minute and a half, "2 min". */
function duration(ms) {
  if (ms > 90000) return t('{v0} min', { v0: Math.ceil(ms / 60000) });
  return t('{v0} s', { v0: Math.max(5, Math.ceil(ms / 5000) * 5) });
}

function doneShare(job, elapsed) {
  const ratio = elapsed / job.eta_ms;
  const clock = ratio <= 1 ? 0.9 * ratio : 0.9 + 0.08 * (1 - Math.exp(2 - 2 * ratio));
  const ranges = job.steps.map(({ step }) => STEP_RANGE[step]).filter(Boolean);
  const low = Math.max(0, ...ranges.map((range) => range[0]));
  const high = Math.max(0.1, ...ranges.map((range) => range[1]));
  return Math.max(low, Math.min(clock, high));
}

function showProgress(entry) {
  const { job, seenAt, bar, fill, text } = entry;
  if (job.waits_limit) {
    text.textContent = t('La limite d’usage de l’IA est atteinte : la génération reprend d’elle-même dans {v0} environ. Tu peux laisser l’onglet ouvert.', { v0: duration(job.starts_in_ms) });
    return;
  }
  if (job.status === 'queued') {
    text.textContent = Number.isFinite(job.starts_in_ms) && job.eta_ms ? t('Départ dans {v0} environ, puis {v1} de génération.', { v0: duration(job.starts_in_ms), v1: duration(job.eta_ms) }) : '';
    return;
  }
  if (!job.eta_ms) return;
  const elapsed = (job.elapsed_ms ?? 0) + Date.now() - seenAt;
  entry.share = Math.max(entry.share, doneShare(job, elapsed));
  const percent = Math.round(entry.share * 100);
  bar.setAttribute('aria-valuenow', String(percent));
  fill.style.setProperty('--done', `${percent}%`);
  const left = job.eta_ms - elapsed;
  text.textContent = `${percent} % · ${left > 0 ? t('encore {v0} environ', { v0: duration(left) }) : t('Plus long que d’habitude, c’est toujours en cours.')}`;
}

/** The job's bar and its sentence: the same nodes from one answer to the next, so that they move smoothly. */
function progressOf(job) {
  let entry = progress.get(job.id);
  if (!entry) {
    const fill = h('div', { class: 'fill' });
    entry = { share: 0, fill, bar: h('div', { role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-label': t('Avancement de « {v0} »', { v0: job.title }) }, fill), text: h('p', { class: 'progress-text' }) };
    progress.set(job.id, entry);
  }
  entry.job = job;
  entry.seenAt = Date.now();
  entry.bar.className = job.status === 'running' && !job.eta_ms ? 'progress unknown' : 'progress';
  showProgress(entry);
  return [entry.bar, entry.text];
}
globalThis.setInterval?.(() => document.hidden || progress.forEach(showProgress), 500);

function ring(score) {
  const node = h('div', { class: 'ring', role: 'img', 'aria-label': t('Adéquation {v0} sur 100', { v0: score }) },
    h('span', {}, String(score), h('small', { text: '/ 100' })));
  node.style.setProperty('--value', String(score));
  node.style.setProperty('--color', score >= 70 ? 'var(--ok)' : score >= 45 ? 'var(--warn)' : 'var(--bad)');
  return node;
}

function requirementsTable(requirements) {
  const rows = requirements.map((r) => {
    const [tone, label] = MATCH[r.match] ?? ['', r.match];
    const covered = r.never
      ? [h('span', { class: 'chip bad', text: t('jamais revendiqué') })]
      : r.skills.map((s) => h('span', { class: `chip ${s.lab ? 'lab' : ''}`, text: s.lab ? `${s.name} · lab` : s.name }));
    // A match no profile skill names is the model's reading: shown with its note, to verify.
    const judged = r.judged ? h('div', { class: 'quote', text: t('à vérifier : {v0}', { v0: r.note || t('rapprochement du modèle') }) }) : null;
    return h('tr', {}, h('td', { text: r.name }), h('td', { text: r.importance === 'must' ? t('requis') : t('souhaité') }),
      h('td', {}, h('span', { class: `chip ${tone}`, text: label })), h('td', {}, covered.length ? covered : '—', judged));
  });
  return h('div', { class: 'table-wrap' }, h('table', {},
    h('thead', {}, h('tr', {}, [t('Exigence'), t('Importance'), t('Couverte'), t('Par')].map((name) => h('th', { text: name })))),
    h('tbody', {}, rows)));
}

/**
 * Personal qualities are not scored: one the profile backs names its skills,
 * one it does not is to be shown in interview. Never a "no": the absence of
 * a line in the profile is not a verdict on the person.
 */
function qualitiesList(qualities) {
  return h('ul', { class: 'list' }, qualities.map((r) => h('li', {
    text: r.skills.length
      ? t('{v0} — appuyé par : {v1}', { v0: r.name, v1: r.skills.map((s) => s.name).join(', ') })
      : t('{v0} — à montrer en entretien : ton profil n’en dit rien encore', { v0: r.name }),
  })));
}

function verification(items) {
  return h('ul', { class: 'list' }, items.map((item) => h('li', {},
    h('strong', { text: item.name }), ' — ',
    h('span', { class: `chip ${item.verdict === 'verified' ? 'ok' : item.verdict === 'self-declared' ? 'info' : 'warn'}`, text: item.verdict }),
    item.sources.slice(0, 2).map((s) => h('div', { class: 'quote', text: t('{v0} ({v1}) : « {v2} »', { v0: s.title, v1: s.grade, v2: s.quote }) })))));
}

function resultOf(job, detail) {
  const fit = detail.fit;
  const scored = detail.requirements.filter((r) => r.kind !== 'quality' && r.kind !== 'condition');
  const conditions = detail.requirements.filter((r) => r.kind === 'condition');
  const qualities = detail.requirements.filter((r) => r.kind === 'quality');
  const [qTone, qLabel] = QUALIFICATION[fit.qualification?.level] ?? ['', t('Qualification inconnue')];
  const gaps = fit.qualification?.gaps ?? [];
  const toConfirm = [
    ...detail.older.map((o) => t('{v0} : cité par {v1}, absent du profil — à confirmer, puis ajouter au profil si vrai', { v0: o.requirement, v1: o.sources.join(', ') })),
    ...detail.flags,
  ];
  const layout = detail.layout ? t('{v0} page(s)', { v0: detail.layout.pages.toFixed(2) }) : t('mise en page non mesurée');
  const ats = detail.ats ? (detail.ats.problems.length ? t('ATS : {v0} problème(s)', { v0: detail.ats.problems.length }) : t('ATS : texte lisible, dans l’ordre')) : '';
  const downloads = detail.files.map((name) => h('a', {
    class: name === 'cv.pdf' ? 'main' : '',
    href: `/api/jobs/${job.id}/files/${name}`,
    download: '',
    text: { 'cv.pdf': 'CV (PDF)', 'cv.docx': 'CV (Word)', 'report.md': t('Rapport') }[name],
  }));
  downloads.push(h('a', { href: `/cv.html?job=${encodeURIComponent(job.id)}`, target: '_blank', rel: 'noopener', text: job.service ? t('Corriger et imprimer') : t('Page A4') }));
  if (local) downloads.push(h('a', { href: `/questions.html?job=${encodeURIComponent(job.id)}`, text: t('Compléter le profil') }));
  return [
    h('div', { class: 'result' }, ring(fit.score), h('div', {},
      h('div', { class: 'verdict' },
        h('span', { class: `chip ${qTone}`, text: qLabel }),
        h('span', { class: 'chip', text: t('adéquation {v0}', { v0: VERDICT[fit.verdict] ?? fit.verdict }) }),
        h('span', { class: 'chip', text: `${layout}${ats ? ` · ${ats}` : ''}` })),
      h('p', { class: 'headline', text: detail.headline }),
      h('ul', { class: 'summary' }, detail.summary.map((s) => h('li', { text: s }))),
      gaps.length ? h('p', { class: 'gaps', text: t('Écarts sur l’essentiel : {v0}', { v0: gaps.map(gapLabel).join(', ') }) }) : null,
      // 2.45: why the score is capped (score.js capOf).
      fit.cap ? h('p', { class: 'gaps', text: capLabel(fit.cap) }) : null,
      detail.offer_instructions ? h('p', { class: 'gaps', text: t("Cette offre contient des consignes adressées au candidat ou à une IA : elles n'ont pas été appliquées.") }) : null,
      detail.skipped ? h('p', { class: 'gaps', text: t('Non fait : {v0}', { v0: detail.skipped.reason }) }) : null)),
    h('div', { class: 'downloads' }, downloads),
    Number.isFinite(detail.before) ? h('p', { class: 'help', text: t('Score avant tes réponses : {v0} ; maintenant : {v1}.', { v0: detail.before, v1: fit.score }) }) : null,
    job.service ? mine.keepButton(job) : null,
    detail.completion ? completionOf(job, detail) : null,
    ...(detail.kit ? kitOf(detail.kit) : []),
    h('details', {}, h('summary', { text: t('Exigences de l’offre ({v0})', { v0: scored.length }) }), requirementsTable(scored)),
    qualities.length ? h('details', {}, h('summary', { text: t('Savoir-être, non notés ({v0})', { v0: qualities.length }) }), qualitiesList(qualities)) : null,
    conditions.length ? h('details', {}, h('summary', { text: t('Conditions à confirmer, non notées ({v0})', { v0: conditions.length }) }),
      h('ul', { class: 'list' }, conditions.map((r) => h('li', { text: t('{v0} — à confirmer : ton profil n’en dit rien', { v0: r.name }) })))) : null,
    toConfirm.length ? h('details', { open: true }, h('summary', { text: t('À confirmer avant envoi ({v0})', { v0: toConfirm.length }) }),
      h('ul', { class: 'list' }, toConfirm.map((line) => h('li', { text: line })))) : null,
    h('details', {}, h('summary', { text: t('Preuves des compétences affichées ({v0})', { v0: detail.verification.length }) }), verification(detail.verification)),
    detail.fit.rationale ? h('details', {}, h('summary', { text: t('Commentaire du modèle (non vérifié)') }), h('p', { class: 'quote', text: detail.fit.rationale })) : null,
    // 2026-11-30: a visitor learns how long, not which backend or machine answered.
    h('p', { class: 'help', text: !local ? t('Généré en {v0}.', { v0: seconds(detail.elapsed_ms) }) : t('Modèle demandé : {v0}, via {v1} · répondu par {v2} en {v3} essai(s), {v4}.', { v0: MODEL_NAMES[detail.model] ?? detail.model, v1: detail.via === 'vm' ? t('la VM') : t('le portable'), v2: detail.backend, v3: detail.attempts, v4: seconds(detail.elapsed_ms) }) }),
  ];
}

/* 2026-11-30: a visitor's failed run says whose fault and what next: the
   server's public category (failure.kind, src/view.js), and whether its free
   CV came back (failure.refunded: any failed counted run, not only 'service'). */
const retryTime = (at) => {
  const when = new Date(at ?? NaN);
  if (Number.isNaN(when.getTime())) return '—';
  const time = `${String(when.getHours()).padStart(2, '0')}:${String(when.getMinutes()).padStart(2, '0')}`;
  return when.getTime() - Date.now() > 24 * 3600_000 ? `${when.toLocaleDateString(lang)} ${time}` : time;
};
function failureText(job) {
  const kind = job.failure?.kind ?? job.error_kind ?? job.error;
  const text = {
    service: t('Service IA indisponible : réessaie dans 5 min.'),
    limit: t('La limite d’usage de l’IA est atteinte. Réessaie à partir de {v0}.', { v0: retryTime(job.failure?.retry_at) }),
    scan: t('Ton PDF est une image (un scan ou une photo) : son texte ne peut pas être lu. Envoie le fichier Word, ou le PDF de ton profil LinkedIn (Plus → Enregistrer au format PDF).'),
    source: t('Ton fichier n’a pas pu être lu : essaie le PDF LinkedIn (Plus → Enregistrer au format PDF).'),
    offer: t('L’offre n’a pas pu être lue : colle le texte complet de l’annonce, puis relance.'),
  }[kind] ?? t('La génération a échoué : réessaie dans quelques minutes. Si cela se reproduit, essaie le PDF de ton profil LinkedIn.');
  return job.failure?.refunded ? `${text} ${t('Ce CV offert n’est pas décompté.')}` : text;
}

/** When a visitor's CV goes (the server's expires_at; its time to live is the server's, never written here). */
function deletionNotice(job) {
  const at = Date.parse(job.expires_at ?? '');
  if (!Number.isFinite(at)) return t('Télécharge-le maintenant : il sera effacé sous peu pour ta confidentialité.');
  return t('Télécharge-le maintenant : il est effacé à {v0}.', { v0: new Date(at).toTimeString().slice(0, 5) });
}

function renderJob(job) {
  let card = cards.get(job.id);
  // A finished card is rebuilt only when it changes: an opened section or a comment being typed stays.
  const active = job.status === 'queued' || job.status === 'running';
  // A running one when its step does; its bar moves by itself (6.17).
  const key = `${job.status}|${job.title}|${details.has(job.id)}|${Boolean(details.get(job.id)?.completion)}${active ? `|${job.steps.length}|${job.position}|${waitSeconds}` : ''}`;
  const bar = active ? progressOf(job) : [];
  if (!active) progress.delete(job.id);
  if (card?.dataset.key === key) return;
  if (!card) {
    card = h('article', { class: 'job', 'aria-label': job.title });
    cards.set(job.id, card);
    $('jobs').prepend(card);
  }
  const status = {
    queued: ['', Number.isInteger(job.position) ? (job.position === 1 ? t('en attente : prochain dans la file') : t('en attente : {n}e dans la file', { n: job.position })) : t('en attente')],
    running: ['info', t('en cours')],
    done: ['ok', t('prêt')],
    failed: ['bad', t('échec')],
    expired: ['warn', t('expiré : CV supprimé pour ta confidentialité')],
  }[job.status] ?? ['', job.status];
  const expired = job.status === 'expired';
  if (expired) details.delete(job.id);
  // The server's clock (audit 2026-09-27): running, it grows; done, it stays.
  const elapsed = Number.isFinite(job.elapsed_ms) && !active ? ` · ${Math.round(job.elapsed_ms / 1000)} s` : '';
  // 2.31a: a run can be renamed at any time, to be found again.
  const rename = h('button', { type: 'button', class: 'link rename', text: t('Renommer'), 'aria-label': t('Renommer « {v0} »', { v0: job.title }) });
  rename.addEventListener('click', () => renameJob(job));
  const children = [h('div', { class: 'job-head' }, h('h3', { text: job.title }), rename, h('span', { class: `chip ${status[0]}`, text: status[1] + elapsed }))];
  if (job.status !== 'done' && !expired) children.push(...bar, stepsOf(job));
  if (!local && active && !job.eta_ms) {
    const wait = waitSeconds ? t('Compte environ {v0} min ; tu peux laisser l’onglet ouvert.', { v0: Math.max(1, Math.ceil(waitSeconds / 60)) }) : t('Compte 1 à 3 minutes ; tu peux laisser l’onglet ouvert.');
    children.push(h('p', { class: 'help', text: wait }));
  }
  if (job.status === 'failed') children.push(h('p', { class: 'error', text: local ? job.error ?? t('échec') : failureText(job) }), retryOf(job) ?? '');
  if (expired) children.push(h('p', { class: 'help', text: t('Ce CV a été supprimé pour ta confidentialité : relance la génération pour en refaire un.') }));
  // 2026-12-01: a thin offer ran; its result is said to rest on little.
  if (job.thin) children.push(h('p', { class: 'gaps', text: t('Offre succincte : le CV et le score s’appuient sur peu d’éléments. Colle l’offre complète si tu l’as.') }));
  if (job.status === 'done' && job.service) children.push(h('p', { class: 'gaps', text: deletionNotice(job) }));
  const detail = details.get(job.id);
  if (detail) children.push(...resultOf(job, detail).filter(Boolean));
  if (job.status === 'done') children.push(opinionOf(job));
  card.replaceChildren(...children);
  card.dataset.key = key;
  $('jobs-empty').hidden = true;
}

/* 2.31b: one card for a comparison; each model keeps its own card, its CV and report. */
const groupCards = new Map();
async function renderGroup(id) {
  if (groupCards.get(id)?.done) return;
  const group = await api(`/api/groups/${id}`);
  let card = groupCards.get(id)?.card;
  if (!card) {
    card = h('article', { class: 'job', 'aria-label': t('Comparaison : {title}', { title: group.title }) });
    $('jobs').prepend(card);
  }
  groupCards.set(id, { card, done: group.status === 'done' });
  const head = h('div', { class: 'job-head' }, h('h3', { text: t('Comparaison : {title}', { title: group.title }) }), h('span', { class: `chip ${group.comparison ? 'ok' : 'info'}`, text: group.comparison ? t('prête') : t('en cours') }));
  if (!group.comparison) return card.replaceChildren(head);
  const { models, rows, leads } = group.comparison;
  const cells = (tag, values) => h('tr', {}, ...values.map((value) => h(tag, { text: value === null || value === undefined ? '–' : String(value) })));
  const done = models.filter((model) => model.status === 'done').map((model) => model.model);
  const differ = rows.filter((row) => !row.agree);
  return card.replaceChildren(head,
    ...(leads.length ? [h('ul', {}, ...leads.map((lead) => h('li', { text: lead.text })))] : []),
    h('table', {}, cells('th', [t('Modèle'), t('Statut'), t('Score'), t('Verdict'), t('Durée (s)'), t('Tokens'), t('Tentatives'), t('Réparations'), t('Verdicts changés')]),
      ...models.map((m) => cells('td', [m.model, m.status, m.score, m.verdict, m.elapsed_ms === null ? null : Math.round(m.elapsed_ms / 1000), m.tokens, m.attempts, m.repairs, m.verdicts_changed]))),
    ...(differ.length ? [h('table', {}, cells('th', [t('Désaccords'), ...done]), ...differ.map((row) => cells('td', [row.name, ...done.map((name) => row.verdicts[name])])))] : []),
    h('a', { href: `/api/groups/${id}/compare.md`, text: t('Télécharger la comparaison') }));
}

/* 2026-11-24: an opinion on a CV (a rating, a comment, what it would be worth) for the owner. */
const opinions = new Set();
const PRICES = [0, 5, 10, 20, 50];
function opinionOf(job) {
  if (opinions.has(job.id)) return h('p', { class: 'muted', text: t('Merci pour votre avis !') });
  const rating = h('select', { 'aria-label': t('Note') }, [5, 4, 3, 2, 1].map((value) => h('option', { value: String(value), text: `${'★'.repeat(value)}${'☆'.repeat(5 - value)}` })));
  const comment = h('textarea', { rows: 3, maxLength: 2000, placeholder: t('Ce qui est juste, ce qui manque, ce qui gêne…'), 'aria-label': t('Commentaire') });
  const price = h('select', { 'aria-label': t('Combien paieriez-vous pour ce CV ?') }, [h('option', { value: '', text: t('Combien paieriez-vous pour ce CV ? (facultatif)') }),
    ...PRICES.map((value) => h('option', { value: String(value), text: value ? `${value} €` : t('Rien : seulement gratuit') }))]);
  const error = h('p', { class: 'error', hidden: true });
  const send = h('button', { type: 'button', text: t('Envoyer mon avis') });
  send.addEventListener('click', async () => {
    send.disabled = true;
    try {
      await api(`/api/jobs/${job.id}/feedback`, { rating: Number(rating.value), comment: comment.value, price: price.value === '' ? null : Number(price.value) });
      opinions.add(job.id);
      box.replaceWith(opinionOf(job));
    } catch (failure) {
      error.textContent = failure.message;
      error.hidden = false;
      send.disabled = false;
    }
  });
  const box = h('details', { class: 'opinion' }, h('summary', { text: t('Votre avis sur ce CV') }), rating, comment, price, send, error);
  return box;
}

async function renameJob(job) {
  const title = window.prompt(t('Nouveau nom du run :'), job.title);
  if (title === null || !title.trim() || title.trim() === job.title) return;
  try {
    job.title = (await api(`/api/jobs/${job.id}/title`, { title: title.trim() })).title;
    renderJob(job);
  } catch (error) {
    showError(t('Renommage refusé : {v0}', { v0: error.message }));
  }
}

let polling = false;
const pollDelay = (jobs) => (jobs.some((job) => job.status === 'running' && job.eta_ms && job.eta_ms <= SHORT_RUN_MS) ? SHORT_POLL_MS : POLL_MS);
let wake = () => {};
let woken = false;
const rest = (ms) => new Promise((resolve) => { wake = resolve; setTimeout(resolve, ms); });
async function poll() {
  // Asleep until a CV expires, it would show a new run a minute late.
  woken = true;
  if (polling) return wake();
  polling = true;
  try {
    for (;;) {
      woken = false;
      if (document.hidden) {
        await new Promise((resolve) => setTimeout(resolve, POLL_MS));
        continue;
      }
      const jobs = await api('/api/jobs');
      for (const job of jobs) {
        if (job.status === 'done' && !details.has(job.id)) {
          details.set(job.id, await api(`/api/jobs/${job.id}`));
          if (job.service) await mine.done(job);
        }
        renderJob(job);
        if (job.status === 'failed') completing.get(job.id)?.();
      }
      for (const id of new Set(jobs.map((job) => job.group).filter(Boolean))) await renderGroup(id);
      // 2026-11-30: a visitor's CV is deleted after the server's time to live; the page keeps asking, slowly, to say so.
      const active = jobs.some((job) => job.status === 'queued' || job.status === 'running');
      if (!active && !jobs.some((job) => job.service && job.status === 'done')) break;
      // Asked while it was reading: read again, the answer may be older than the run.
      if (!woken) await rest(active ? pollDelay(jobs) : EXPIRY_POLL_MS);
    }
  } catch (error) {
    showError(t('Suivi interrompu : {v0}', { v0: error.message }));
  } finally {
    polling = false;
  }
}

setupOffers();
renderOffers();
$('model').addEventListener('change', () => { modelChosen = true; showTypical(); });
refreshStatus();
// Every 30 s while in sight, and when the menu is opened (a test sandbox has no interval).
globalThis.setInterval?.(() => document.hidden || refreshStatus(), 30000);
$('model').addEventListener('focus', refreshStatus);
poll();
