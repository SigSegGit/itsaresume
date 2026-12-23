// Safe repairs of a model's answer, before validation.
//
// A repair may move a selection to where it belongs, or remove one the
// profile cannot back. The only thing it adds is a profile skill to a
// requirement named exactly like that skill — the profile's own words, not a
// guess. It never touches the headline or the summary: the free text is where
// invention lives, and it is either valid as written or refused.

import { capOf, CORE_MISSED_CAP, isNever, neverSays, qualification, scoreOf } from './score.js';
import { identityNames, kindOf, LANGUAGES, skillNames } from './profile.js';
import { blocked } from './evidence.js';
import { backsRequirement } from './tailor.js';
import { cleanName, LIMITS } from './guard.js';
import { alike, defaultIndex, members, otherName, skillConcepts, technologies } from './lexicon.js';
import { coverage, STRONG_LEVELS } from './coverage.js';
import { importanceIn } from './importance.js';
import { linkedSkills, placesOnConcept, sameConcepts } from './links.js';
import { canonical, mentions, statedIn } from './text.js';
import { anyExperience, asked, ASKS_EXPERIENCE, certificationOf, degreeOf, grounded, isCondition, isQuality, languageOf, mergeExamples, partsNamed, requiredInside, SENIOR_YEARS, settledKind, STATES_YEARS, STRICTNESS, yearOf, yearsAsked, yearsCited } from './kinds.js';

export { SENIOR_YEARS, settledKind, yearsAsked, yearsCited };

/** The skills column: at most this many groups shown, and skills in each (the prompt says so; the model does not always listen). */
export const MAX_GROUPS = 6;
export const MAX_GROUP_SKILLS = 6;

/** Verdict thresholds, the same as the ones the prompt states. */
export function verdictFor(score) {
  if (score >= 80) return 'strong';
  if (score >= 60) return 'good';
  if (score >= 40) return 'partial';
  return 'weak';
}

/**
 * `value` itself when it is a known id; the part before a colon when that is
 * one (seen: "bullet-id: the bullet's text"); otherwise `value` unchanged.
 */
function idOf(value, known, repairs) {
  if (typeof value !== 'string' || known.has(value)) return value;
  const prefix = value.split(':')[0].trim();
  if (value.includes(':') && known.has(prefix)) {
    repairs.push(`"${value.slice(0, 60)}" read as the id ${prefix}`);
    return prefix;
  }
  return value;
}

export function normalize(input, profile, { assessment, offer } = {}) {
  const analysis = structuredClone(input);
  const repairs = [];
  const bulletIds = new Set(profile.experiences.flatMap((experience) => experience.bullets.map((bullet) => bullet.id)));
  const skillIds = new Set(profile.skills.map((skill) => skill.id));
  let placement = null;
  const usable = () => profile.skills.filter((skill) => !out.has(skill.id));
  // The owner's "same" rulings place their skill on the concept their words
  // name, as its name would (links.js, the owner 2026-10-27).
  const ruledPlaces = (map) => {
    for (const [id, ids] of sameConcepts(profile.links)) {
      if (profile.skills.some((skill) => skill.id === id) && !out.has(id)) map.set(id, new Set([...(map.get(id) ?? []), ...ids]));
    }
    return map;
  };
  const placed = () => (placement ??= ruledPlaces(skillConcepts(defaultIndex(), usable())));
  let naming = null;
  const placedByName = () => (naming ??= ruledPlaces(skillConcepts(defaultIndex(), usable(), { terms: false })));
  for (const choice of analysis.experiences ?? []) {
    choice.bullets = (choice.bullets ?? []).map((bullet) => idOf(bullet, bulletIds, repairs));
  }
  for (const choice of analysis.skill_groups ?? []) {
    choice.skills = (choice.skills ?? []).map((skill) => idOf(skill, skillIds, repairs));
  }
  for (const requirement of analysis.requirements ?? []) {
    // What kind of row this is (a personal quality, merged examples) is the code's call.
    delete requirement.kind;
    delete requirement.members;
    delete requirement.never_members;
    delete requirement.judged;
    delete requirement.equivalent;
    if (requirement.importance !== 'must' && requirement.importance !== 'nice') {
      repairs.push(`requirement ${cleanName(requirement.name) ?? '?'}: importance not must or nice, read as must`);
      requirement.importance = 'must';
    }
    requirement.skills = (requirement.skills ?? []).map((skill) => idOf(skill, skillIds, repairs));
    // A long name is cut; an unsafe one is left for validation to refuse (guard.js).
    const name = cleanName(requirement.name);
    if (name && name !== requirement.name) {
      if (name.length < String(requirement.name).trim().length) repairs.push(`requirement name cut to ${LIMITS.name} characters: ${name}`);
      requirement.name = name;
    }
  }

  // Skills the evidence contradicts or does not support are out, whatever
  // the model picked: they may be neither shown nor used to meet a requirement.
  const out = blocked(assessment);
  const allowed = (id, where) => {
    if (!out.has(id)) return true;
    repairs.push(`skill ${id} is ${out.get(id).verdict} by the evidence: dropped from ${where}`);
    return false;
  };
  for (const choice of analysis.skill_groups ?? []) {
    choice.skills = choice.skills.filter((id) => allowed(id, `group ${choice.id}`));
  }
  for (const requirement of analysis.requirements ?? []) {
    requirement.skills = requirement.skills.filter((id) => allowed(id, `requirement ${requirement.name}`));
  }
  const skills = new Map(profile.skills.map((skill) => [skill.id, skill]));
  const experienceIds = new Set(profile.experiences.map((experience) => experience.id));
  const owner = new Map();
  for (const experience of profile.experiences) {
    for (const bullet of experience.bullets) owner.set(bullet.id, experience.id);
  }


  // A requirement named exactly like a profile skill (or one of its aliases),
  // or whose every part is, is met by that skill: the profile's own words
  // settle it, not the model. Names and aliases only: a term is too loose
  // ("Sécurité (IA)" is not SecOps, 2026-10-04; "stockage" is not P2P, "AI"
  // is not alerting, 2026-10-06).
  const byIdentity = new Map();
  for (const skill of profile.skills) {
    if (out.has(skill.id)) continue;
    for (const name of identityNames(skill)) if (!byIdentity.has(name)) byIdentity.set(name, skill.id);
  }

  // A requirement the offer does not state is the model's invention (it would
  // bring R&D projects and short missions onto the CV, and score): dropped.
  if (offer !== undefined) {
    const named = technologies(defaultIndex(), offer);
    analysis.requirements = (analysis.requirements ?? []).filter((requirement) => {
      if (statedIn(offer, String(requirement.name ?? '')) || otherName(defaultIndex(), named, String(requirement.name ?? ''))) return true;
      repairs.push(`requirement ${requirement.name}: not stated in the offer, dropped`);
      return false;
    });
    // What the candidate never claims counts when the offer names it, even if
    // the model left it out of the table (importance unknown: counted as must).
    for (const entry of profile.never ?? []) {
      const names = [entry.name, ...(entry.aliases ?? [])];
      if (!names.some((name) => mentions(offer, name))) continue;
      if ((analysis.requirements ?? []).some((requirement) => isNever(requirement, [entry]))) continue;
      repairs.push(`requirement ${entry.name}: named in the offer, never claimed in the profile, added as a must`);
      (analysis.requirements ??= []).push({ name: entry.name, importance: 'must', match: 'no', skills: [], note: '', never: true });
    }
    // Must or nice: where the offer gives a cue ("serait un plus",
    // "obligatoire"), the offer decides, not the model (2.6, ADR-9).
    for (const requirement of analysis.requirements ?? []) {
      const said = importanceIn(offer, String(requirement.name ?? ''));
      if (!said || said === requirement.importance) continue;
      repairs.push(`requirement ${requirement.name}: ${said} by the offer's cue, the model said ${requirement.importance}`);
      requirement.importance = said;
    }
  }

  const keys = [];
  // "Postgres" beside "PostgreSQL": one thing by two names, one row.
  const index = defaultIndex();
  const productKey = (name) => {
    const ids = technologies(index, String(name ?? ''));
    if (ids.size !== 1 || !otherName(index, ids, String(name))) return null;
    const [id] = ids;
    const skill = index.byId.get(id)?.kind === 'Tool' && profile.skills.find((owned) => otherName(index, ids, owned.name));
    return skill ? `skill:${skill.id}` : index.byId.get(id)?.kind === 'Tool' ? `product:${id}` : null;
  };
  for (const requirement of analysis.requirements ?? []) {
    const named = byIdentity.get(String(requirement.name ?? '').trim().toLowerCase());
    // The profile's own name settles it, and that skill alone meets it: an
    // extra skill the model adds may not lift a lab-only match to full credit.
    if (named && (requirement.match !== 'yes' || requirement.skills.length !== 1 || requirement.skills[0] !== named)) {
      const others = requirement.skills.filter((id) => id !== named);
      repairs.push(`requirement ${requirement.name}: named like the profile skill ${named}, now yes with that skill alone${others.length ? ` (dropped: ${others.join(', ')})` : ''}${requirement.match !== 'yes' ? ` (was ${requirement.match})` : ''}`);
      requirement.match = 'yes';
      requirement.skills = [named];
    }
    // Every part of the name names a profile skill ("Fortinet / FortiGate",
    // "HA (haute disponibilité réseau)", 2026-10-02): those skills meet it.
    // One part the profile does not name ("Kubernetes / Docker") leaves it.
    const parts = named ? null : partsNamed(requirement.name, byIdentity);
    if (parts && (requirement.match !== 'yes' || requirement.skills.join() !== parts.join())) {
      repairs.push(`requirement ${requirement.name}: each part named like a profile skill (${parts.join(', ')}), now yes${requirement.match !== 'yes' ? ` (was ${requirement.match})` : ''}`);
      requirement.match = 'yes';
      requirement.skills = parts;
    }
    keys.push(named ? `skill:${named}` : parts ? `skill:${parts.join('+')}` : productKey(requirement.name) ?? `name:${String(requirement.name ?? '').trim().toLowerCase()}`);
    // Profile v4, §3.10: what the candidate never claims stays a gap, whatever the model thought.
    if (isNever(requirement, profile.never)) {
      if (requirement.match !== 'no' || !requirement.never) repairs.push(`requirement ${requirement.name}: never claimed in the profile, now no${requirement.match !== 'no' ? ` (was ${requirement.match})` : ''}`);
      requirement.match = 'no';
      requirement.skills = [];
      requirement.never = true;
      requirement.note = 'never claimed (profile)';
    }
    const known = (requirement.skills ?? []).filter((id) => skills.has(id));
    for (const id of (requirement.skills ?? []).filter((id) => !skills.has(id))) {
      repairs.push(`requirement ${requirement.name}: unknown skill ${id} dropped`);
    }
    // A pick the requirement's concept holds is not the model's reading only
    // (seen 2026-09-29: "SQL" through PostgreSQL and Oracle demoted to
    // verify), and another name of that pick's concept meets it too ("Shell"
    // kept KSH and dropped Bash, expert: "Shell" names KSH in the profile).
    // Only the model's extra picks are dropped for a named requirement (above).
    // The owner's rulings on this requirement's words (2.25a, links.json):
    // "no" takes a skill out, "same" grounds it, "near" holds at adjacent.
    const ruled = requirement.never ? { same: [], near: [], no: [] } : linkedSkills(profile.links, asked(requirement.name));
    for (const id of known.filter((id) => ruled.no.includes(id))) {
      known.splice(known.indexOf(id), 1);
      repairs.push(`requirement ${requirement.name}: the owner ruled ${skills.get(id).name} unrelated, dropped`);
    }
    const met = (requirement.match === 'yes' || requirement.match === 'adjacent') && known.length > 0 && !requirement.never;
    // Names and aliases only: a term is broader than a name (2026-10-06), and
    // "intelligence artificielle", a term of an alerting skill, is no other
    // name of an LLM skill (2.28b).
    const held = met ? [...members(defaultIndex(), asked(requirement.name), placedByName()), ...ruled.same].filter((id) => known.includes(id)) : [];
    for (const id of (met ? alike(defaultIndex(), asked(requirement.name), placedByName(), known) : []).filter((id) => !known.includes(id))) {
      known.push(id);
      repairs.push(`requirement ${requirement.name}: the profile's ${skills.get(id).name} meets it too`);
    }
    requirement.skills = known;
    // A requirement is fully met only through a skill the profile names for
    // it: one of its content words is among the words of the skill's name,
    // aliases or terms. Otherwise the match is the model's reading only
    // ("Cycles de delivery" through CI/CD and GitOps): half credit at most,
    // flagged to verify, and still a gap of the qualification. Zeroing it
    // turned real matches into false gaps.
    if ((requirement.match === 'yes' || requirement.match === 'adjacent') && known.length > 0 && held.length === 0 && !grounded(asked(requirement.name), known.map((id) => skills.get(id)))) {
      repairs.push(`requirement ${requirement.name}: no profile skill names it, the model's reading only: adjacent, to verify${requirement.match !== 'adjacent' ? ` (was ${requirement.match})` : ''}`);
      requirement.match = 'adjacent';
      requirement.judged = true;
    }
    if (requirement.match === 'yes' && known.length > 0 && known.every((id) => ruled.near.includes(id))) {
      repairs.push(`requirement ${requirement.name}: the owner ruled it near ${known.map((id) => skills.get(id).name).join(', ')}: adjacent, never yes (was yes)`);
      requirement.match = 'adjacent';
    }
    // 2.60: a skill held at notions level is near the requirement, never meets it.
    if (requirement.match === 'yes' && known.length > 0 && known.every((id) => skills.get(id)?.level === 'notions')) {
      repairs.push(`requirement ${requirement.name}: its skills are at notions level only (${known.map((id) => skills.get(id).name).join(', ')}): adjacent, never yes (was yes)`);
      requirement.match = 'adjacent';
    }
    if ((requirement.match === 'yes' || requirement.match === 'adjacent') && requirement.skills.length === 0) {
      repairs.push(`requirement ${requirement.name}: marked ${requirement.match} without a profile skill, now no (was ${requirement.match})`);
      requirement.match = 'no';
    } else if (requirement.match === 'no' && requirement.skills.length > 0) {
      repairs.push(`requirement ${requirement.name}: marked no, its skills dropped`);
      requirement.skills = [];
    }
    // A personal quality is for the interview: no profile skill backs it, and
    // as an unmet must-have it sank the qualification (seen: "Profil
    // polyvalent", "Curieux techniquement", partial became not qualified).
    // It is met (the owner, 2026-10-14: collaboration and soft skills "ne
    // peuvent pas sortir autrement qu'en OK"), never adjacent nor a gap.
    if (isQuality(requirement, profile)) {
      requirement.kind = 'quality';
      requirement.match = 'yes';
      delete requirement.judged;
      requirement.skills = [];
      repairs.push(`requirement ${requirement.name}: a personal quality, not scored (to show in interview)`);
    }
    // An administrative condition the profile does not state (nationality,
    // clearance, permit) is for the candidate to confirm: "no" read as a
    // refusal on the public page (2026-10-02).
    if (requirement.kind !== 'quality' && requirement.match === 'no' && isCondition(requirement, profile)) {
      requirement.kind = 'condition';
      requirement.skills = [];
      repairs.push(`requirement ${requirement.name}: an administrative condition, to confirm (not scored)`);
    }
    // A language is the profile's languages to answer, not a skill's (seen:
    // "Anglais professionnel" no beside "Anglais — bilingue"): met at a
    // working level, no at "notions", the profile's line said either way.
    const spoken = requirement.never || requirement.kind === 'quality' || requirement.kind === 'condition' ? null : languageOf(requirement, profile, analysis.language);
    if (spoken) {
      const { match } = spoken;
      if (requirement.match !== match) repairs.push(`requirement ${requirement.name}: a language, ${match} by the profile (${spoken.stated.join(', ')}) (was ${requirement.match})`);
      requirement.kind = 'language';
      requirement.match = match;
      requirement.skills = [];
      requirement.note = `profile: ${spoken.stated.join(', ')}`;
      delete requirement.judged;
    }
    // A certification is the profile's certifications to answer, never a
    // skill's: met when a certification line names it, adjacent when that
    // line says it expired, no otherwise, whatever the model read.
    const certified = requirement.never || requirement.kind === 'quality' || requirement.kind === 'condition' || spoken ? null : certificationOf(requirement, profile, analysis.language);
    if (certified) {
      const match = certified.stated.length === 0 ? 'no' : certified.expired || certified.partial ? 'adjacent' : 'yes';
      if (requirement.match !== match) repairs.push(`requirement ${requirement.name}: a certification, ${match} by the profile's certifications (was ${requirement.match})`);
      requirement.kind = 'certification';
      requirement.match = match;
      requirement.skills = [];
      requirement.note = certified.stated.length ? `profile: ${certified.stated.join(', ')}` : 'no such certification in the profile';
      delete requirement.judged;
    }
    // A degree is the profile's education to answer, never a skill's.
    const degree = requirement.never || requirement.kind === 'quality' || requirement.kind === 'condition' || spoken || certified ? null : degreeOf(requirement, profile, analysis.language);
    if (degree) {
      const match = degree.near ? 'adjacent' : degree.met ? 'yes' : 'no';
      if (requirement.match !== match) repairs.push(`requirement ${requirement.name}: a degree, ${match} by the profile's education`);
      requirement.kind = 'degree';
      requirement.match = match;
      requirement.skills = [];
      requirement.note = degree.met ? `profile: ${degree.stated.join(', ')}` : 'no such degree in the profile';
      if (degree.near) requirement.judged = true;
      else delete requirement.judged;
    }
    // The profile's own answer (2.28b-iii, coverage.js): what the whole
    // profile holds for this requirement, whatever the model picked or said.
    // It only raises a verdict: "SQL" read through Python, "Maîtrise du SQL"
    // left adjacent, "Conteneurisation" marked no (seen: false "non" on
    // generic rows) are met through the skills that hold them; a tool of a
    // held family or a bullet that states it is adjacent, to verify. Never
    // claimed, a quality, a condition, a language or a certification is
    // settled above.
    if (!requirement.never && requirement.kind === undefined) {
      const found = coverage(asked(requirement.name), {
        index: defaultIndex(),
        placed: placed(),
        named: placedByName(),
        skills,
        // A ruling that places its skill on a concept acts through that
        // concept, not on every requirement containing its words ("IA
        // générative" is not met by the ruling on "IA").
        ruled: { ...ruled, same: linkedSkills((profile.links ?? []).filter((link) => !placesOnConcept(link)), asked(requirement.name)).same },
        experiences: profile.experiences,
        usable: (id) => !out.has(id),
      });
      // A yes through lab or notions skills only is weaker than one through a
      // well-held skill: "Cloud public" through GCP (notions) gives way to AWS.
      const weak = (row) => row.match === 'yes' && row.skills.length > 0 && row.skills.every((id) => !STRONG_LEVELS.has(skills.get(id)?.level));
      const rank = (row) => 2 * STRICTNESS[row.match] - (row.judged || weak(row) ? 1 : 0);
      if (found && rank(found) > rank(requirement)) {
        const before = requirement.match;
        const names = found.skills.map((id) => skills.get(id).name);
        if (found.match === 'yes') {
          const skill = skills.get(found.skills[0]);
          repairs.push(`requirement ${requirement.name}: marked ${before}, the profile's ${skill.name} (${skill.level}) is one: yes`);
        } else if (found.via === 'concept') {
          repairs.push(`requirement ${requirement.name}: marked ${before}, the profile holds ${names.join(', ')}: adjacent`);
        } else {
          repairs.push(`requirement ${requirement.name}: marked ${before}, ${found.note}`);
        }
        requirement.match = found.match;
        requirement.skills = found.skills;
        if (found.judged) requirement.judged = true;
        else delete requirement.judged;
        if (found.via === 'concept') requirement.equivalent = names;
        requirement.note = [requirement.note, found.note].filter(Boolean).join('; ');
      }
    }
    // 2.40: "N years of X" counted on the dated experiences whose bullets
    // cite the row's skills (overlaps once). It only raises: an umbrella
    // skill ("devops", "seniority") no bullet cites counts 0 years, and the
    // replay of 2026-11-12 showed a lowering rule would refuse 10 honest yes.
    const wanted = yearsAsked(requirement.name);
    if (wanted && !requirement.never && requirement.kind === undefined && requirement.match !== 'yes' && requirement.skills?.length) {
      // The years of the skill asked for alone: not a neighbour's, nor of a
      // skill held at notions or ruled "near" (2026-12-22).
      const own = new Set(members(defaultIndex(), asked(requirement.name), placedByName()));
      const its = requirement.skills.filter((id) => (own.has(id) || skillNames(skills.get(id)).some((known) => mentions(requirement.name, known)))
        && !['notions', 'lab'].includes(skills.get(id).level) && !ruled.near.includes(id));
      const span = yearsCited(profile.experiences, new Set(its));
      if (span >= wanted) {
        repairs.push(`requirement ${requirement.name}: ${wanted} years asked, the experiences citing it span ${span} years: yes (was ${requirement.match})`);
        requirement.match = 'yes';
        delete requirement.judged;
      }
    }
    if (wanted && !requirement.never && requirement.kind === undefined && requirement.match !== 'yes' && anyExperience(requirement.name)) {
      // Asked of no skill: the whole career answers, the skills it cites back it.
      const cited = [...new Set(profile.experiences.flatMap((experience) => experience.bullets.flatMap((bullet) => bullet.skills ?? [])))].filter((id) => STRONG_LEVELS.has(skills.get(id)?.level));
      const career = yearsCited(profile.experiences, new Set(cited));
      if (career >= wanted) {
        repairs.push(`requirement ${requirement.name}: ${wanted} years asked, the experiences span ${career} years: yes (was ${requirement.match})`);
        Object.assign(requirement, { match: 'yes', skills: cited.slice(0, 1) });
        delete requirement.judged;
      }
    }
    // "Java (Kafka obligatoire)": what the parenthesis requires is required.
    const missing = requirement.match === 'yes' && requirement.kind === undefined ? requiredInside(requirement.name).filter((label) => !members(defaultIndex(), label, placedByName()).length) : [];
    if (missing.length) {
      repairs.push(`requirement ${requirement.name}: it requires ${missing.join(', ')} too, which the profile does not hold: adjacent, to verify (was yes)`);
      Object.assign(requirement, { match: 'adjacent', judged: true });
    }
  }

  // One row per requirement: a row repeated (or two names of one profile
  // skill) counts once, with the stricter match and the higher importance.
  const merged = new Map();
  (analysis.requirements ?? []).forEach((requirement, index) => {
    const key = requirement.never ? `never:${(profile.never ?? []).find((entry) => neverSays(entry, requirement.name) && otherName(defaultIndex(), technologies(defaultIndex(), entry.name), requirement.name))?.name.toLowerCase() ?? requirement.name.toLowerCase()}` : keys[index];
    const kept = merged.get(key);
    if (!kept) return merged.set(key, { row: requirement, count: 1 });
    kept.count += 1;
    if (STRICTNESS[requirement.match] < STRICTNESS[kept.row.match]) kept.row = { ...requirement, importance: kept.row.importance };
    if (requirement.importance === 'must') kept.row.importance = 'must';
  });
  for (const { row, count } of merged.values()) {
    if (count > 1) repairs.push(`requirement ${row.name}: listed ${count} times, counted once`);
  }
  if (analysis.requirements) analysis.requirements = [...merged.values()].map(({ row }) => row);
  if (offer !== undefined && analysis.requirements) analysis.requirements = mergeExamples(analysis.requirements, offer, profile, repairs, analysis.language);

  // Experiences: every bullet goes under the experience that owns it, in the
  // order the model gave; an experience id that is really a bullet id counts
  // as that bullet.
  const bullets = new Map();
  const order = [];
  const place = (experienceId, bulletId) => {
    if (!bullets.has(experienceId)) {
      bullets.set(experienceId, []);
      order.push(experienceId);
    }
    if (bulletId && !bullets.get(experienceId).includes(bulletId)) bullets.get(experienceId).push(bulletId);
  };
  for (const choice of analysis.experiences ?? []) {
    if (experienceIds.has(choice.id)) place(choice.id);
    else if (owner.has(choice.id)) {
      repairs.push(`${choice.id} is a bullet, not an experience: moved under ${owner.get(choice.id)}`);
      place(owner.get(choice.id), choice.id);
    } else repairs.push(`unknown experience ${choice.id} dropped`);
    for (const bullet of choice.bullets ?? []) {
      if (!owner.has(bullet)) repairs.push(`unknown bullet ${bullet} dropped`);
      else {
        if (experienceIds.has(choice.id) && owner.get(bullet) !== choice.id) {
          repairs.push(`bullet ${bullet} moved from ${choice.id} to ${owner.get(bullet)}`);
        }
        place(owner.get(bullet), bullet);
      }
    }
  }
  // An offer far from the profile: the model may rightly select nothing. The
  // main experiences stand in, with no bullet chosen, rather than a refusal.
  if (order.length === 0) {
    for (const experience of profile.experiences) if (kindOf(experience) === 'main') place(experience.id);
    repairs.push('no experience selected: the main experiences of the profile stand in');
  }
  // Profile v4, rule 3: a short mission or an R&D project earns its place by
  // backing a requirement the offer states (tailor.js enforces it; this says so).
  const backs = backsRequirement(profile, analysis);
  const experienceById = new Map(profile.experiences.map((experience) => [experience.id, experience]));
  for (const id of order) {
    const experience = experienceById.get(id);
    if (kindOf(experience) === 'main') continue;
    const bulletOf = new Map(experience.bullets.map((bullet) => [bullet.id, bullet]));
    bullets.set(id, bullets.get(id).filter((bullet) => {
      if (backs(bulletOf.get(bullet))) return true;
      repairs.push(`bullet ${bullet} (${kindOf(experience) === 'rnd' ? 'R&D project' : 'short mission'}) backs no requirement the offer states: dropped`);
      return false;
    }));
  }
  analysis.experiences = order.map((id) => ({ id, bullets: bullets.get(id) }));

  // Skill groups: every skill goes to its own group, in the order given.
  const groups = new Map();
  const groupOrder = [];
  const put = (groupId, skillId) => {
    if (!groups.has(groupId)) {
      groups.set(groupId, []);
      groupOrder.push(groupId);
    }
    if (skillId && !groups.get(groupId).includes(skillId)) groups.get(groupId).push(skillId);
  };
  const groupIds = new Set(profile.skill_groups.map((group) => group.id));
  for (const choice of analysis.skill_groups ?? []) {
    if (!groupIds.has(choice.id)) repairs.push(`unknown skill group ${choice.id} dropped`);
    for (const id of choice.skills ?? []) {
      const skill = skills.get(id);
      if (!skill) repairs.push(`unknown skill ${id} dropped`);
      else {
        if (groupIds.has(choice.id) && skill.group !== choice.id) repairs.push(`skill ${id} moved to its group ${skill.group}`);
        put(skill.group, id);
      }
    }
  }
  // A skill that meets a requirement is in the column even when the model did
  // not list it (2.7g: open since the 2026-09-27 audit). A hidden group never
  // shows; a skill the evidence blocks never enters.
  const listed = new Set([...groups.values()].flat());
  const unseen = new Set(profile.skill_groups.filter((group) => group.hidden).map((group) => group.id));
  for (const requirement of analysis.requirements ?? []) {
    if (requirement.match === 'no') continue;
    for (const id of requirement.skills ?? []) {
      const skill = skills.get(id);
      if (!skill || listed.has(id) || out.has(id) || unseen.has(skill.group)) continue;
      put(skill.group, skill.id);
      listed.add(id);
      repairs.push(`skill ${id}: meets ${requirement.name}, added to the skills column`);
    }
  }
  analysis.skill_groups = groupOrder.map((id) => ({ id, skills: groups.get(id) }));

  // The skills column (seen: 50 skills picked, the column ran onto a second
  // page and pushed every optional bullet out): the skills that meet a
  // requirement first, then the model's order; at most MAX_GROUPS shown groups
  // of MAX_GROUP_SKILLS. Hidden groups never show, so they are not counted.
  const met = new Set((analysis.requirements ?? []).filter((r) => r.match !== 'no').flatMap((r) => r.skills));
  const hidden = new Set(profile.skill_groups.filter((group) => group.hidden).map((group) => group.id));
  // Beyond MAX_GROUPS, the groups holding a met skill are kept first, each
  // in the model's order.
  const shownChoices = analysis.skill_groups.filter((choice) => !hidden.has(choice.id));
  const holdsMet = (choice) => choice.skills.some((id) => met.has(id));
  const kept = new Set([...shownChoices.filter(holdsMet), ...shownChoices.filter((choice) => !holdsMet(choice))].slice(0, MAX_GROUPS).map((choice) => choice.id));
  analysis.skill_groups = analysis.skill_groups.filter((choice) => {
    if (hidden.has(choice.id) || kept.has(choice.id)) return true;
    repairs.push(`skill group ${choice.id}: beyond ${MAX_GROUPS} groups, left out`);
    return false;
  });
  for (const choice of analysis.skill_groups) {
    const ordered = [...choice.skills.filter((id) => met.has(id)), ...choice.skills.filter((id) => !met.has(id))];
    if (!hidden.has(choice.id) && ordered.length > MAX_GROUP_SKILLS) {
      repairs.push(`skill group ${choice.id}: ${ordered.length} skills, cut to ${MAX_GROUP_SKILLS}`);
      ordered.length = MAX_GROUP_SKILLS;
    }
    choice.skills = ordered;
  }

  // With titles in the profile, the headline and the summary are chosen by id
  // among the profile's titles and facts and taken verbatim, in the analysis
  // language: the CV then holds no word the model wrote.
  if (profile.titles?.length) {
    const lang = LANGUAGES.includes(analysis.language) ? analysis.language : 'fr';
    const titles = new Map(profile.titles.map((title) => [title.id, title]));
    const facts = new Map((profile.profile_facts ?? []).map((fact) => [fact.id, fact]));
    const pick = (ids, known, max) => [...new Set(Array.isArray(ids) ? ids : [])].filter((id) => known.has(id)).slice(0, max);
    // The summary is one hook, the first the model listed, and at most one
    // supporting fact; a note is context for the model, never CV text. No
    // hook, no summary: validation refuses it and the model is asked again.
    const listed = pick(analysis.summary_ids, facts, Infinity);
    const hook = listed.find((id) => facts.get(id).kind === 'hook');
    const fact = listed.find((id) => facts.get(id).kind === 'fact');
    for (const id of listed.filter((id) => id !== hook && id !== fact)) {
      const kind = facts.get(id).kind;
      repairs.push(kind === 'note' ? `summary: ${id} is a note (context only), not printed` : `summary: ${id} left out, ${kind === 'hook' ? 'one hook only' : 'one supporting fact at most'}`);
    }
    // 2.27: a met must asking for experience ("Profil expérimenté") is shown
    // by the years: when the hook states none, the profile's fact stating
    // them takes the supporting place.
    const seasoned = (analysis.requirements ?? []).find((requirement) =>
      requirement.importance === 'must' && requirement.match !== 'no' && ASKS_EXPERIENCE.test(canonical(requirement.name)));
    const years = [...facts.values()].find((entry) => entry.kind === 'fact' && STATES_YEARS.test(entry[lang] ?? ''));
    let support = fact;
    if (hook && seasoned && years && !STATES_YEARS.test(facts.get(hook)[lang] ?? '') && support !== years.id) {
      repairs.push(`summary: ${years.id} in place of ${support ?? 'nothing'}, it states the years ${seasoned.name} asks for`);
      support = years.id;
    }
    analysis.summary = hook ? [hook, support].filter(Boolean).map((id) => facts.get(id)[lang]) : [];
    const headed = pick(analysis.headline_ids, titles, 2);
    // A must met only through skills the CV never shows (a hidden group) and
    // named by none of the text picked (summary, bullets, skills column) is
    // put on the page by the profile's title naming it, second after the
    // model's first (2.7f, seen 2026-09-29: "DevOps", a must, was nowhere on
    // the CV). A second title naming such a must is never pushed out. No
    // title, or no place: said, for the owner.
    const bulletText = new Map(profile.experiences.flatMap((experience) => experience.bullets).map((bullet) => [bullet.id, bullet[lang] ?? '']));
    const shownText = [
      ...analysis.summary,
      ...(analysis.experiences ?? []).flatMap((choice) => (choice.bullets ?? []).map((id) => bulletText.get(id) ?? '')),
      ...(analysis.skill_groups ?? []).filter((choice) => !hidden.has(choice.id)).flatMap((choice) => choice.skills.map((id) => skills.get(id)?.name ?? '')),
    ].join('\n');
    const musts = (analysis.requirements ?? [])
      .filter((requirement) => requirement.importance === 'must' && requirement.match !== 'no' && (requirement.skills ?? []).length > 0)
      .filter((requirement) => requirement.skills.every((id) => hidden.has(skills.get(id)?.group)))
      .map((requirement) => ({ name: requirement.name, names: [requirement.name, ...requirement.skills.map((id) => skills.get(id).name)] }));
    const naming = (id, must) => must.names.some((name) => mentions(titles.get(id)[lang], name));
    const untold = musts.filter((must) => !must.names.some((name) => mentions(shownText, name)));
    const unshown = untold.filter((must) => !headed.some((id) => naming(id, must)));
    const free = headed.length === 1 || (headed.length === 2 && !untold.some((must) => naming(headed[1], must)));
    unshown.forEach((must, index) => {
      const title = profile.titles.find((entry) => naming(entry.id, must));
      if (title && index === 0 && free) {
        headed.splice(1, 1, title.id);
        repairs.push(`headline: ${title[lang]} second, it names ${must.name}, a must the CV would not show`);
      } else {
        repairs.push(`requirement ${must.name}: a must met through skills the CV does not show, and ${title ? 'the headline has no place left for its title' : 'no profile title names it'}: not on the page`);
      }
    });
    analysis.headline = headed.map((id) => titles.get(id)[lang]).join(' · ');
    analysis.from_profile = true;
    repairs.push('headline and summary taken from the profile (titles and facts chosen by id)');
  }

  // The score is computed from the (repaired) requirement table; the model's
  // own figure is kept alongside, for comparison only.
  const fit = analysis.fit ?? {};
  const lab = new Set(profile.skills.filter((skill) => skill.level === 'lab').map((skill) => skill.id));
  // 2.43: eight years of experience or more is a senior profile.
  const starts = (profile.experiences ?? []).map((experience) => yearOf(experience.start, false)).filter((year) => year !== null);
  const senior = starts.length > 0 && new Date().getFullYear() - Math.min(...starts) >= SENIOR_YEARS;
  const score = scoreOf(analysis.requirements ?? [], { lab, offer, senior });
  const cap = capOf(analysis.requirements ?? [], { offer, senior });
  if (cap) repairs.push(`score capped at ${CORE_MISSED_CAP}: ${cap}`);
  analysis.fit = {
    ...fit,
    model_score: fit.score,
    score,
    ...(cap ? { cap } : {}),
    verdict: score === null ? undefined : verdictFor(score),
    qualification: qualification(analysis.requirements ?? [], { lab, never: profile.never }),
  };

  return { analysis, repairs };
}
