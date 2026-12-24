// 6.29: "Ma recherche": the visitor's profile, their CVs and what became of
// each, kept in this browser only and only once they say so. The server still
// forgets everything. Every text goes in through textContent (h, web/app.js).
globalThis.search = (() => {
  const KEY = 'itsaresume.search';
  const MOST = 40;
  const FOLLOW_UP_DAYS = 7;
  const DAY = 24 * 3600_000;
  const STATUSES = ['todo', 'sent', 'interview', 'offer', 'rejected'];

  /** What is kept, or nothing: another version's, or a corrupt one, is not read. */
  function load(storage) {
    try {
      const kept = JSON.parse(storage.getItem(KEY));
      return kept?.resume && Array.isArray(kept.applications) ? kept : null;
    } catch {
      return null;
    }
  }
  /** false when the browser refuses (private window, full): said, never silent. */
  function save(storage, kept) {
    try {
      storage.setItem(KEY, JSON.stringify(kept));
      return true;
    } catch {
      return false;
    }
  }
  /** The profile and one more CV; the same run is kept once, the oldest leave past MOST. */
  function withRun(kept, id, run, now = Date.now()) {
    const { resume, ...application } = run;
    const others = (kept?.applications ?? []).filter((entry) => entry.id !== id);
    return { resume, applications: [{ id, at: now, status: 'todo', ...application }, ...others].slice(0, MOST) };
  }
  function withStatus(kept, id, status, now = Date.now()) {
    return { ...kept, applications: kept.applications.map((entry) => (entry.id === id ? { ...entry, status, ...(status === 'sent' ? { sentAt: now } : {}) } : entry)) };
  }
  /** Sent a week ago and still no answer. */
  const due = (entry, now = Date.now()) => entry.status === 'sent' && Number.isFinite(entry.sentAt) && now - entry.sentAt >= FOLLOW_UP_DAYS * DAY;
  /** The follow-up in the offer's language: the title, the date and the name, nothing else. */
  function followUp(entry, name) {
    const sent = new Date(entry.sentAt);
    const [day, month, year] = [String(sent.getDate()).padStart(2, '0'), String(sent.getMonth() + 1).padStart(2, '0'), sent.getFullYear()];
    return entry.lang === 'en'
      ? `Hello,\n\nI am following up on my application for the "${entry.title}" position, sent on ${year}-${month}-${day}. I am still very interested: could you tell me where the recruitment process stands?\n\nI remain available for a call at your convenience.\n\nBest regards,\n${name}`
      : `Bonjour,\n\nJe me permets de revenir vers vous au sujet de ma candidature au poste « ${entry.title} », envoyée le ${day}/${month}/${year}. Le poste m'intéresse toujours : pourriez-vous me dire où en est le processus de recrutement ?\n\nJe reste disponible pour un échange à votre convenance.\n\nBien cordialement,\n${name}`;
  }
  /** Compared offers, the best covered first; one that could not be read last. */
  const ranked = (rows) => rows.map((row, at) => ({ ...row, at })).sort((a, b) => (b.fit?.score ?? -1) - (a.fit?.score ?? -1) || a.at - b.at);
  /** Another trade's offers never passed 21, the right ones were 44 and more (2026-12-23). */
  const levelOf = (score) => (score >= 40 ? 'good' : score >= 22 ? 'fair' : 'far');

  /**
   * The card and its buttons. `page`: app.js's own helpers; `offers`: the
   * waiting list; `make(offer)`: puts one offer back and starts its CV.
   */
  function create({ $, h, t, api, storage, offers, renderOffers, make, showError }) {
    let kept = load(storage);
    let shown = false;
    const store = (next) => {
      if (!save(storage, next)) {
        showError(t('Ton navigateur refuse de garder ces données (navigation privée, ou mémoire pleine).'));
        return false;
      }
      kept = next;
      render();
      return true;
    };
    const button = (text, onClick, kind = 'link') => {
      const node = h('button', { type: 'button', class: kind, text });
      node.addEventListener('click', onClick);
      return node;
    };
    const nameOf = () => kept?.resume?.basics?.name ?? '';

    function rowOf(entry) {
      const labels = { todo: t('À envoyer'), sent: t('Envoyée'), interview: t('Entretien'), offer: t('Offre reçue'), rejected: t('Refusée') };
      const status = h('select', { 'aria-label': t('État de la candidature {v0}', { v0: entry.title }) }, STATUSES.map((value) => h('option', { value, text: labels[value], ...(value === entry.status ? { selected: true } : {}) })));
      status.value = entry.status;
      status.addEventListener('change', () => store(withStatus(kept, entry.id, status.value)));
      let reminder = null;
      if (due(entry)) {
        const message = h('textarea', { rows: 9, class: 'message', 'aria-label': t('Message de relance') });
        message.value = followUp(entry, nameOf());
        reminder = h('details', { class: 'follow-up' }, h('summary', { text: t('Sans réponse depuis {v0} jours : relance prête', { v0: Math.floor((Date.now() - entry.sentAt) / DAY) }) }), message);
      }
      return h('li', { class: 'kept' },
        h('strong', { text: entry.title }), h('span', { class: 'chip', text: `${entry.score}/100` }), h('span', { class: 'meta', text: new Date(entry.at).toLocaleDateString() }),
        status, h('a', { href: `/cv.html?kept=${encodeURIComponent(entry.id)}`, target: '_blank', rel: 'noopener', text: t('Ouvrir le CV') }),
        button(t('Retirer'), () => store({ ...kept, applications: kept.applications.filter((other) => other.id !== entry.id) })), reminder);
    }

    function render() {
      $('search-card').hidden = !shown || !kept;
      $('kept-profile').hidden = !shown || !kept;
      $('compare').hidden = !shown || !kept || offers.length < 2;
      $('add').hidden = shown && !kept;
      if (!kept) return;
      $('kept-name').textContent = t('Ton profil est gardé dans ce navigateur : {v0}. Pas besoin de joindre un fichier.', { v0: nameOf() || t('sans nom') });
      const count = (status) => kept.applications.filter((entry) => entry.status === status).length;
      $('search-summary').textContent = t('{v0} CV · {v1} envoyée(s) · {v2} entretien(s) · {v3} à relancer', { v0: kept.applications.length, v1: count('sent'), v2: count('interview'), v3: kept.applications.filter((entry) => due(entry)).length });
      $('search-rows').replaceChildren(...kept.applications.map(rowOf));
    }

    /** One offer after the other, each row in its place as it comes. */
    async function compare() {
      const batch = offers.slice();
      const rows = [];
      $('compare').disabled = true;
      showError(null);
      for (const offer of batch) {
        $('compare').textContent = t('Comparaison… {v0}/{v1}', { v0: rows.length + 1, v1: batch.length });
        let row;
        try {
          row = { offer, fit: await api('/api/explore', { resume: kept.resume, offer: offer.text }) };
        } catch (error) {
          row = { offer, error: error.message };
        }
        rows.push(row);
        $('compare-rows').replaceChildren(...ranked(rows).map(resultOf));
        $('compare-result').hidden = false;
      }
      $('compare').disabled = false;
      $('compare').textContent = t('À quelles offres postuler ?');
    }
    function resultOf({ offer, fit, error }) {
      if (!fit) return h('li', { class: 'compared' }, h('strong', { text: offer.title }), h('p', { class: 'error', text: t('Non comparée : {v0}', { v0: error }) }));
      const [tone, label] = { good: ['ok', t('À tenter d’abord')], fair: ['warn', t('Possible')], far: ['bad', t('Loin de ton CV')] }[levelOf(fit.score)];
      return h('li', { class: 'compared' },
        h('strong', { text: offer.title }), h('span', { class: `chip ${tone}`, text: label }),
        h('p', { text: t('Ton CV dit déjà {v0} des {v1} points demandés, et {v2} de proches.', { v0: fit.covered.length, v1: fit.total, v2: fit.near.length }) }),
        fit.missing.length ? h('p', { class: 'help', text: t('Il ne dit rien de : {v0}', { v0: fit.missing.slice(0, 5).join(', ') }) }) : null,
        button(t('Faire ce CV'), () => make(offer), 'secondary'));
    }

    /** The button under a finished CV; once pressed, the next ones are kept by themselves. */
    async function keep(id) {
      return store(withRun(kept, id, await api(`/api/jobs/${id}/keep`)));
    }
    function keepButton(job) {
      if (!shown || kept?.applications.some((entry) => entry.id === job.id)) return null;
      const node = button(t('Garder mon profil et ce CV dans ce navigateur'), async () => {
        node.disabled = true;
        try {
          if (await keep(job.id)) box.replaceChildren(h('p', { class: 'help', text: t('Gardé : retrouve-le dans « Ma recherche ». Tu peux coller l’offre suivante.') }));
        } catch (error) {
          node.disabled = false;
          showError(error.message);
        }
      }, 'secondary');
      const box = h('div', { class: 'keep' }, node, h('p', { class: 'help', text: t('Pour les offres suivantes : ni fichier à renvoyer, ni CV perdu, et tes relances suivies. Rien n’est gardé sur le serveur ; évite sur un ordinateur partagé.') }));
      return box;
    }

    $('compare').addEventListener('click', compare);
    $('forget').addEventListener('click', () => {
      try {
        storage.removeItem(KEY);
      } catch { /* nothing was kept */ }
      kept = null;
      render();
    });
    return {
      show() { shown = true; render(); },
      render,
      keepButton,
      /** A finished CV: kept by itself once the person chose to. */
      async done(job) {
        if (shown && kept && !kept.applications.some((entry) => entry.id === job.id)) await keep(job.id).catch(() => {});
      },
      /** The kept profile as a source file of a run, or null. */
      source: () => (shown && kept ? { name: 'profil.json', text: JSON.stringify(kept.resume) } : null),
    };
  }
  return { load, save, withRun, withStatus, due, followUp, ranked, levelOf, create, KEY };
})();
