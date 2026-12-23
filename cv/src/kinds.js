// What a requirement is, read by code from its name and the profile: a
// personal quality, an administrative condition, a language, a
// certification or a degree settled with its level; the years it asks
// and the profile's experiences cite; the offer's examples merged into
// one row. normalize.js applies them to the model's answer.

import { isNever } from './score.js';
import { LANGUAGES, skillNames } from './profile.js';
import { defaultIndex, lookup, members, sameProducts } from './lexicon.js';
import { alternatives, canonical, enumerations, GENERIC, mentions, namesCondition, namesOperation, namesQuality, stem, STOP, wordsOf } from './text.js';

/** Lower is stricter: of two rows for one requirement, the stricter match is kept. */
export const STRICTNESS = { no: 0, adjacent: 1, yes: 2 };
/** A requirement asking for experience or seniority (2.27). */
export const ASKS_EXPERIENCE = /(?<![\p{L}])(?:exp[ée]riment[ée]e?s?|experienced|s[ée]niors?|s[ée]niorit[ée]|seniority|\d+\s*\+?\s*(?:ans|years))(?![\p{L}])/iu;
/** A text stating a number of years ("15 ans", "10 years"). */
export const STATES_YEARS = /\d+\s*\+?\s*(?:ans|years)(?![\p{L}])/iu;
/** 2.43: a profile whose first experience is this many years old or more is senior. */
export const SENIOR_YEARS = 8;
/** 2.40: the years a requirement asks for ("3 ans d'expérience DevOps"), or null. */
export function yearsAsked(name) {
  const found = YEARS.exec(String(name ?? ''));
  return found ? Number(found[1]) || NUMBERS[found[1].toLowerCase()] : null;
}
const NUMBERS = { un: 1, one: 1, deux: 2, two: 2, trois: 3, three: 3, quatre: 4, four: 4, cinq: 5, five: 5, six: 6, sept: 7, seven: 7, huit: 8, eight: 8, neuf: 9, nine: 9, dix: 10, ten: 10, quinze: 15, fifteen: 15 };
const YEARS = new RegExp(`(?<![\\p{L}\\p{N}])(\\d{1,2}|${Object.keys(NUMBERS).join('|')})\\s*\\+?\\s*(?:ans?|years?)(?![\\p{L}])`, 'iu');
/** Years asked of nothing in particular ("Cinq ans d'expérience professionnelle"): every experience counts. */
export const anyExperience = (name) => /exp[ée]rience/i.test(name) && wordsOf(String(name).replace(YEARS, ' ')).every((word) => STOP.has(word) || GENERIC.has(word) || /^(?:professionnelles?|professional|minimum|moins|least|years?|ans)$/.test(word));
/** A profile date ("2019", "12/2019") as a year with its months; none: now. */
export const yearOf = (date, end) => {
  const found = /^(?:(\d{1,2})\/)?(\d{4})$/.exec(String(date ?? '').trim());
  if (!found) return end ? new Date().getFullYear() + new Date().getMonth() / 12 : null;
  return Number(found[2]) + (found[1] ? (Number(found[1]) - 1) / 12 : 0);
};
/** The whole years the experiences citing one of `ids` span, overlaps once. */
export function yearsCited(experiences, ids) {
  const spans = (experiences ?? [])
    .filter((experience) => (experience.bullets ?? []).some((bullet) => (bullet.skills ?? []).some((id) => ids.has(id))))
    .map((experience) => [yearOf(experience.start, false), yearOf(experience.end, true)])
    .filter(([from, to]) => from !== null && to > from)
    .sort((a, b) => a[0] - b[0]);
  let total = 0;
  let reach = -Infinity;
  for (const [from, to] of spans) {
    if (to <= reach) continue;
    total += to - Math.max(from, reach);
    reach = to;
  }
  return Math.floor(total + 1e-9);
}
/**
 * Whether one of the requirement's content words is among the words of the
 * skills' names, aliases or terms. A name with no content word left ("QA")
 * cannot be judged this way and is left to the model. Terms count here: they
 * are the owner's words for what a skill covers, and leaving them out turned
 * honest readings ("Diagnostic d'incidents complexes" through N3 support)
 * into "to verify" (2.28b, measured on the real runs). 2.1d: a product
 * whose whole name is that short ("Go", "z/OS") is judged whole: a skill
 * must bear it.
 */
const SHORT_PRODUCTS = new Set(['go', 'r', 'c', 'c++', 'c#', 'f#', 'z/os']);

export function grounded(name, matched) {
  const wanted = wordsOf(name).filter((word) => !STOP.has(word) && !GENERIC.has(word)).map(stem);
  const whole = canonical(name).trim().toLowerCase();
  if (SHORT_PRODUCTS.has(whole)) return matched.some((skill) => skillNames(skill).some((own) => canonical(own).trim().toLowerCase() === whole));
  if (wanted.length === 0) return true;
  const named = new Set(matched.flatMap((skill) => skillNames(skill).flatMap((words) => wordsOf(words).map(stem))));
  return wanted.some((word) => named.has(word));
}

/**
 * Whether a requirement is a personal quality ("Pédagogie", "Capacité à
 * fédérer"): named with a quality word (text.js), and naming no product (a
 * word with a digit or a capital after a small letter: "GitHub", "ITIL v4";
 * an acronym is a team, "travailler avec les DBA", 2.27), no profile
 * skill and nothing never claimed. The code decides, not the model:
 * "Leadership Kubernetes" stays a requirement to score.
 */
export function isQuality(requirement, profile) {
  const name = canonical(requirement.name);
  return namesQuality(name) && !namesOperation(name) && !/\p{N}|\p{Ll}\p{Lu}/u.test(name) && !namesTechnology(name) && unbacked(requirement, profile);
}

/**
 * Whether a name names a curated technology concept: "Bases de données
 * relationnelles" is a technology, not the quality "relationnel" (2.28b).
 */
function namesTechnology(name) {
  return lookup(defaultIndex(), name).some((id) => id.startsWith('tech:'));
}

/** Nothing never claimed, and no profile skill, names the requirement. */
function unbacked(requirement, profile) {
  const name = canonical(requirement.name);
  if (isNever(requirement, profile.never)) return false;
  return !profile.skills.some((skill) => skillNames(skill).some((named) => mentions(name, named)));
}

/**
 * Whether a requirement is an administrative condition the profile does not
 * state ("Nationalité française", "Profil habilitable"): named with a
 * condition word (text.js), and no profile skill names it.
 */
export function isCondition(requirement, profile) {
  return namesCondition(canonical(requirement.name)) && unbacked(requirement, profile);
}

const REQUIRED = /obligatoire|exig[ée]|requis|imp[ée]rati|indispensable|required|mandatory|must/i;
/** The products a name's parentheses say are required ("Java (Kafka obligatoire)"). */
export function requiredInside(name) {
  const index = defaultIndex();
  return [...canonical(String(name ?? '')).matchAll(/\(([^()]*)\)/g)].filter(([, inside]) => REQUIRED.test(inside))
    .flatMap(([, inside]) => sameProducts(index, inside, inside).map((id) => index.byId.get(id).en));
}

/** The profile skills a name's parts name, each one, before any parenthesis; null when a part names none. */
export function partsNamed(name, byName) {
  const parts = String(name ?? '').split('(')[0].split(/[/,&+]/).map((part) => part.trim().toLowerCase()).filter(Boolean);
  const ids = parts.map((part) => byName.get(part));
  return ids.length && ids.every(Boolean) ? [...new Set(ids)] : null;
}

/** Words that state a language's level or use, nothing else ("Anglais courant (écrit et oral)"). */
const LANGUAGE_WORDS = new Set(`langue langues language languages niveau level courant courante courants fluent fluency
  bilingue bilingual professionnel professionnelle professional business natif native maternelle écrit écrite parlé
  parlée oral orale read written spoken requis requise exigé exigée souhaité souhaitée apprécié appréciée obligatoire
  indispensable excellent excellente working proficiency proficient technique technical notions notion basique
  basiques basics basic débutant beginner intermédiaire intermediate avancé advanced`.split(/\s+/));
/** Profile levels that meet a language requirement; "notions" does not. */
const WORKING_LEVEL = /natif|native|maternel|bilingu|courant|fluent|profession|\bc[12]\b/i;
/**
 * Language levels in order (2.7e, Rodin 2026-09-29: "Anglais bilingue exigé"
 * against "courant" was yes): notions, intermediate, professional, fluent,
 * bilingual, native.
 */
const LEVELS = [
  /notions?|basi(?:que|c)s?|d[ée]butant|beginner|[ée]l[ée]mentaire|scolaire|\ba[12]\b/i,
  /interm[ée]diaire|intermediate|\bb1\b/i,
  /profession|business|working|op[ée]rationnel|\bb2\b/i,
  /courant|fluent|fluency|avanc[ée]|advanced|\bc1\b/i,
  /bilingu|\bc2\b/i,
  /natif|native|maternel|mother tongue/i,
];
/** The levels a text names, lowest first. */
const levelsIn = (text) => LEVELS.flatMap((level, rank) => (level.test(text) ? [rank] : []));
const [languageName, languageLevel] = [0, 1].map((part) => (line) => String(line ?? '').split(/\s+—\s+/)[part] ?? '');

/**
 * The first letters of a title's content words: offers name by them what a
 * CV writes in full ("AFGSU niveau 2", "DCG").
 */
const initialsOf = (title) => wordsOf(title).filter((word) => !STOP.has(word)).map((word) => word.normalize('NFD')[0]).join('').toUpperCase();
/** Whether `acronym` is those letters: all of them, or their start when it is long enough not to be chance. */
const shortFor = (acronym, title) => /^\p{Lu}{3,}$/u.test(acronym) && (initialsOf(title) === acronym || (acronym.length >= 4 && initialsOf(title).startsWith(acronym)));
/**
 * A certification an offer asks for: its word ("certification", "certifié",
 * "certified", not "certificats TLS") or a code offers name one by ("niveau
 * CKA"). Rodin, 2026-09-29: owning the skill is not holding the certificate.
 */
const CERTIFICATION = /(?<![\p{L}\p{N}])(certifi(?:cations?|[ée]e?s?|ed)|CKA|CKAD|CKS|RHCSA|RHCE|CCNA|CCNP|CISSP|OSCP|PMP|TOGAF|LPIC(?:-\d)?|AZ-\d{3})(?![\p{L}\p{N}])/iu;

/**
 * The profile's certification lines a certification requirement names, by a
 * word of three letters or more besides the certification words; `expired`
 * when every one of them says so, `partial` when they say some of the words
 * asked only (another certification of that vendor). null when the requirement asks for none.
 */
export function certificationOf(requirement, profile, lang) {
  const name = canonical(requirement.name);
  const short = (profile.certifications ?? []).filter((line) => (name.match(/\p{L}+/gu) ?? []).some((word) => LANGUAGES.some((l) => shortFor(word, line[l] ?? ''))));
  if (short.length) {
    // "AFGSU niveau 2" is not met by the level 1.
    const numbers = name.match(/\d+/g) ?? [];
    return {
      partial: !short.some((line) => numbers.every((number) => mentions(line[lang] ?? line.fr, number))),
      stated: short.map((line) => line[lang] ?? line.fr),
      expired: short.every((line) => LANGUAGES.some((l) => /expir/i.test(line[l] ?? ''))),
    };
  }
  if (!CERTIFICATION.test(name)) return null;
  // Each alternative ("AWS ou Azure"), its distinctive words: a line that says
  // them all is that certification; some only, another of the same family.
  const asked = name.split(/[,/]|(?<!\p{L})(?:ou|or)(?!\p{L})/iu)
    .map((part) => wordsOf(part).filter((word) => word.length >= 3 && !STOP.has(word) && !GENERIC.has(word) && !CERTIFICATION.test(word)))
    .filter((words) => words.length);
  const says = (line, words, how) => LANGUAGES.some((l) => words[how]((word) => mentions(line[l] ?? '', word)));
  const linesBy = (how) => (profile.certifications ?? []).filter((line) => asked.some((words) => says(line, words, how)));
  const whole = linesBy('every');
  const lines = whole.length ? whole : linesBy('some');
  return {
    partial: whole.length === 0 && lines.length > 0,
    stated: lines.map((line) => line[lang] ?? line.fr),
    expired: lines.length > 0 && lines.every((line) => LANGUAGES.some((l) => /expir/i.test(line[l] ?? ''))),
  };
}

/**
 * A degree an offer asks for: its word, a Bac+N, or a Master of something
 * ("Scrum Master", "Master Data" are not degrees). The model reads the skill
 * catalogue and has no education in it: "Diplôme non renseigné" beside a
 * Master's level diploma (seen 2026-11-02).
 */
const DEGREE = /(?<![\p{L}\p{N}])([ée]coles?\s+d['’]\s*ing[ée]nieurs?|engineering\s+school|dipl[oô]m[ée]?e?s?|degrees?|bac\s*\+\s*\d|master(?:'?s)?\s+(?:\d|en|in|of|informatique|computer)|(?:ou|or)\s+master)(?![\p{L}\p{N}])/iu;
/** The study levels a text names, in years after the baccalauréat. */
const STUDY_YEARS = [
  [/doctorat|doctorate|\bph\.?d\b/iu, 8],
  [/master|ing[ée]nieur|engineer/iu, 5],
  [/licence|bachelor/iu, 3],
];
const studyYears = (text) => [
  ...[...String(text ?? '').matchAll(/bac\s*\+\s*(\d)/giu)].map((found) => Number(found[1])),
  ...STUDY_YEARS.flatMap(([pattern, years]) => (pattern.test(String(text ?? '')) ? [years] : [])),
];

/** Diplomas an offer names by their letters alone ("DCG ou équivalent"). */
const DIPLOMAS = /(?<![\p{L}\p{N}])(?:BTS|DUT|DEUST|BEP|DCG|DSCG)(?![\p{L}\p{N}])/u;
/** What a degree's name says besides its subject. */
const DEGREE_WORDS = /^(?:dipl[oô]m[ée]?e?s?|degrees?|[ée]coles?|school|[ée]tat|state|[ée]quivalente?s?|equivalent|exig[ée]e?|requise?|required|souhait[ée]e?|appr[ée]ci[ée]e?|obligatoire|minimum|niveau|level|formations?|sup[ée]rieure?s?|valide|reconnue?|titulaire)$/iu;
/** The subjects a degree is asked in, one list of words per alternative ("infirmier anesthésiste"). */
const subjectsOf = (name) => name.replace(/\([^()]*\)/g, ' ').split(/[/,]|(?<!\p{L})(?:ou|or)(?!\p{L})/iu)
  .map((part) => (part.match(/[\p{L}\p{N}]{3,}/gu) ?? []).filter((word) => !STOP.has(word.toLowerCase()) && !GENERIC.has(word.toLowerCase()) && !DEGREE_WORDS.test(word)))
  .filter((words) => words.length);
/** Whether a school's title says every word of one of the subjects, in full or by its letters. */
function teaches(school, subjects) {
  const titles = LANGUAGES.map((l) => String(school.title?.[l] ?? ''));
  const said = new Set(titles.flatMap((title) => wordsOf(title).map(stem)));
  return !subjects.length || subjects.some((words) => words.every((word) => said.has(stem(word.toLowerCase())) || titles.some((title) => title.split(/\s+—\s+/).some((part) => shortFor(word, part)))));
}

/**
 * The profile's answer to a degree requirement: met when a school reaches the
 * lowest level asked; when none is named, any school, `near` when it does not
 * say the subject asked (a nurse is not a nurse anaesthetist: seen
 * 2026-12-23, the diploma of the second granted to the first). null when it
 * asks for none.
 */
export function degreeOf(requirement, profile, lang) {
  const name = String(requirement.name ?? '');
  if (!DEGREE.test(name) && !DIPLOMAS.test(name)) return null;
  const asked = studyYears(name);
  const needed = asked.length ? Math.min(...asked) : 0;
  const met = (profile.education ?? []).filter((school) => {
    const held = LANGUAGES.flatMap((l) => studyYears(school.title?.[l]));
    return held.length ? Math.max(...held) >= needed : needed === 0;
  });
  const subjects = asked.length ? [] : subjectsOf(name);
  const taught = met.filter((school) => teaches(school, subjects));
  return { met: met.length > 0, near: met.length > 0 && !taught.length, stated: (taught.length ? taught : met).map((school) => school.title[lang] ?? school.title.fr) };
}

/**
 * The kind a requirement left at "no" has under today's rules, in
 * normalize()'s order: quality, condition, language, certification, degree, or null
 * for a skill. A run older than a rule kept no kind (2.22b reads them all).
 */
export function settledKind(requirement, profile, lang = 'fr') {
  if (requirement.kind) return requirement.kind;
  if (isQuality(requirement, profile)) return 'quality';
  if (isCondition(requirement, profile)) return 'condition';
  if (requirement.never) return null;
  if (languageOf(requirement, profile, lang)) return 'language';
  if (certificationOf(requirement, profile, lang)) return 'certification';
  if (degreeOf(requirement, profile, lang)) return 'degree';
  return null;
}

/**
 * What a migration asks for is its target: "Migration de Puppet vers
 * Ansible" is met through Ansible, not the Puppet it leaves (Rodin, 2026-09-29).
 */
const MIGRATION = /\b(?:migrations?|migrer|migrate|migrating|passage|transition|bascule)\b.*?\b(?:de|des|du|depuis|from)\s+.+?\s+(?:vers|to|→|->)\s+(.+)$/iu;
export const asked = (name) => MIGRATION.exec(String(name ?? ''))?.[1] ?? name;

/**
 * The profile's languages a requirement asks for, when it asks for nothing
 * else ("Anglais professionnel", not "Documentation technique en anglais"):
 * `stated` their profile lines, `met` whether each is at a working level.
 */
export function languageOf(requirement, profile, lang) {
  const words = wordsOf(requirement.name);
  const namesOf = (entry) => LANGUAGES.map((l) => languageName(entry[l]).toLowerCase());
  const named = (profile.languages ?? []).filter((entry) => namesOf(entry).some((name) => words.includes(name)));
  if (!named.length) return null;
  const names = new Set(named.flatMap(namesOf));
  if (!words.every((word) => names.has(word) || STOP.has(word) || GENERIC.has(word) || LANGUAGE_WORDS.has(word))) return null;
  return {
    stated: named.map((entry) => entry[lang] ?? entry.fr),
    match: languageMatch(requirement.name, named),
  };
}

/**
 * yes when every language named is held at the level the requirement asks
 * (its lowest, if it names several) or, when it asks none, at a working
 * level; adjacent when held at a working level below the one asked; no
 * otherwise.
 */
function languageMatch(name, named) {
  const [asked] = levelsIn(name);
  const held = named.map((entry) => Math.max(-1, ...LANGUAGES.flatMap((l) => levelsIn(languageLevel(entry[l])))));
  const working = named.every((entry) => LANGUAGES.some((l) => WORKING_LEVEL.test(languageLevel(entry[l]))));
  if (asked === undefined) return working ? 'yes' : 'no';
  if (held.every((rank) => rank >= asked)) return 'yes';
  return working ? 'adjacent' : 'no';
}

/** Words that name a category, not a product ("IIS web server"). */
const CATEGORY_WORDS = new Set(['web', 'server', 'servers', 'serveur', 'serveurs', 'database', 'databases', 'tool', 'tools', 'outil', 'outils',
  'platform', 'platforms', 'plateforme', 'plateformes', 'engine', 'engines', 'service', 'services', 'framework', 'frameworks']);

/**
 * A requirement's name without its category words: the model writes "IIS
 * web server" where the offer lists "(IIS, Apache, NGINX or Tomcat)" (2.10,
 * seen on a real run where IIS and Apache counted as musts twice).
 * "Apache Kafka" keeps its "Kafka".
 */
function core(name) {
  const kept = String(name ?? '').split(/\s+/).filter((word) => !CATEGORY_WORDS.has(word.toLowerCase()));
  return kept.length ? kept.join(' ') : String(name ?? '');
}

/**
 * The offer's examples in parentheses ("outils GenAI (Claude Code, GitHub
 * Copilot, BMad, etc.)") state one requirement, not one per example (seen:
 * five musts, 5/100). The rows an enumeration names are merged, enumerations
 * sharing a row are united, and the merged row is met as its best example is
 * (yes, then adjacent; client experience before lab): a never-claimed
 * example is said so in the report, and adds no must of its own.
 */
export function mergeExamples(requirements, offer, profile, repairs, lang) {
  const lab = new Set(profile.skills.filter((skill) => skill.level === 'lab').map((skill) => skill.id));
  const parent = requirements.map((_, index) => index);
  const root = (index) => (parent[index] === index ? index : (parent[index] = root(parent[index])));
  for (const inside of [...enumerations(offer), ...alternatives(offer)]) {
    // A language the profile names is settled on its own, level included,
    // never merged (seen 2026-09-30: "English, Spanish, and French or
    // Italian" became one row no longer read as a language, and the run was
    // refused twice).
    const named = requirements.flatMap((requirement, index) =>
      requirement.kind !== 'quality' && requirement.kind !== 'certification' && languageOf(requirement, profile, lang) === null && mentions(inside, core(requirement.name)) ? [index] : []);
    for (const index of named.slice(1)) parent[root(index)] = root(named[0]);
  }
  const groups = new Map();
  requirements.forEach((requirement, index) => groups.set(root(index), [...(groups.get(root(index)) ?? []), requirement]));
  const strength = (row) => 2 * STRICTNESS[row.match] + (row.skills.length > 0 && row.skills.every((id) => lab.has(id)) ? 0 : 1);
  return [...groups.values()].map((members) => {
    if (members.length === 1) return members[0];
    const best = members.reduce((kept, row) => (strength(row) > strength(kept) ? row : kept));
    const names = members.map((row) => row.name);
    const never = members.filter((row) => row.never).map((row) => row.name);
    repairs.push(`requirements ${names.join(', ')}: examples the offer lists together, counted as one`);
    return {
      name: names.join(' / '),
      importance: members.some((row) => row.importance === 'must') ? 'must' : 'nice',
      match: best.match,
      skills: best.skills,
      note: `examples the offer lists together: ${names.join(', ')}${never.length ? `; never claimed: ${never.join(', ')}` : ''}`,
      members: names,
      ...(never.length ? { never_members: never } : {}),
      ...(never.length === members.length ? { never: true } : {}),
    };
  });
}
