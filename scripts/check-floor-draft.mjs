// Floor draft check: node --import tsx scripts/check-floor-draft.mjs <floor | file>
// A draft (docs/drafts/CURSOR_BRIEF.md) is material for a floor; the game never reads it. This holds it to the brief's
// format and to what can be counted. Whether it is any good is for a reader to say.
// Messages are in English because some terminals here garble Korean.
import { existsSync, readFileSync } from 'node:fs';
import {
  ENCOUNTERS, FLOORS, FLOOR_BOSS_NOTES, HUNTING_AREAS, ITEMS, MAP_TERRAIN, MONSTERS, MONSTER_ROLES, MONSTER_WEAPON_NAMES,
  NPC_ADVENTURERS, PATTERN_NAMES, SWORD_SKILLS,
} from '@aincrad/game-data';
import { ATTRIBUTE_KEYS, FIELD_SCENES, MONSTER_SPRITES, WEAPON_TYPES } from '@aincrad/shared';

const arg = process.argv[2];
const file = /^\d+$/.test(arg ?? '') ? `docs/drafts/floor-${arg.padStart(2, '0')}.json` : arg;
const stop = (why) => { console.error(why); process.exit(2); };
if (!file) stop('usage: node --import tsx scripts/check-floor-draft.mjs <floor | file>');
if (!existsSync(file)) stop(`${file} does not exist (run this from the project folder)`);

const text = readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
if (text.includes('\uFFFD')) stop(`${file} is not saved as UTF-8`);
let draft;
try { draft = JSON.parse(text); } catch (e) { stop(`${file} is not valid JSON: ${e.message}`); }

/* ------------------------------------------------------------ what the game can play */

const LOOKS = [...MONSTER_SPRITES];
const TRAITS = ['quickness', 'footwork', 'precision', 'deception', 'poise', 'pressure'];
const PATTERNS = Object.keys(PATTERN_NAMES);
/** what a hunter can answer with: nobody bites or sprays */
const ANSWERS = PATTERNS.filter((p) => p !== 'bite' && p !== 'spray');
const ARMS = [...Object.keys(MONSTER_WEAPON_NAMES), null];
const ROLES = Object.keys(MONSTER_ROLES).filter((r) => r !== 'commander');
const WINDUPS = ['short', 'medium', 'long'];
const EFFECTS = ['none', 'web', 'foam', 'lure', 'snatch', 'howl', 'cut', 'new'];
const MOVES = ['frontal', 'overhead', 'circle', 'leap', 'signature'];
/** What a role promises must be there for the player to find (MONSTER_ROLES[role].evidence). */
const PROMISE = {
  charger: [(m) => m.skill.pattern === 'charge', 'a skill whose pattern is "charge"'],
  sprayer: [(m) => m.skill.pattern === 'spray', 'a skill whose pattern is "spray"'],
  bruiser: [(m) => m.skill.windup !== 'short' && m.skill.pattern !== null, 'a heavy blow one can see coming: windup medium or long'],
  skirmisher: [(m) => m.weakTo.includes('sweep'), '"sweep" in weakTo'],
  stinger: [(m) => m.weakTo.includes('thrust'), '"thrust" in weakTo'],
  bulwark: [(m) => m.weakTo.includes('strike'), '"strike" in weakTo'],
};
/** People of the source works never appear here by name. */
const SOURCE_PEOPLE = ['키리토', '아스나', '클라인', '에길', '시리카', '리즈벳', '아르고', '디아벨', '키바오', '히스클리프', '카야바',
  '유우키', '키즈멜', '사치', '유이', '리파', '시논', '앨리스', '유지오', '린드', '모르테', '네즈하'];

const floor = draft?.floor;
const example = floor === 1;
/** The town with the teleport gate, where the game already has the floor. */
const gate = FLOORS[floor]?.towns[0];
/**
 * How much one draft holds (brief, section 5). Floor 1 is the example and may hold less. The drafts of floors 2 to 10 were
 * first written when a floor had two towns and few areas. As they are they stay good as material; one that is being widened
 * says which towns its areas are near, and from then on it is held to the present amounts.
 */
const WIDE = floor <= 5 ? { towns: 3, areas: 4, monsters: 12 } : { towns: 4, areas: 6, monsters: 18 };
const FIRST = floor <= 5 ? { towns: 2, areas: 1, monsters: 6 } : { towns: 2, areas: 3, monsters: 12 };
const early = floor >= 2 && floor <= 10 && Array.isArray(draft.areas) && !draft.areas.some((a) => a?.near);
const LEAST = early ? FIRST : WIDE;
const AMOUNT = example ? { towns: [1, 5], areas: [1, 12], monsters: [1, 18], bosses: [1, 2], companions: [0, 6], gear: true }
  : { towns: [LEAST.towns, WIDE.towns + 1], areas: [LEAST.areas, WIDE.areas + 3], monsters: [LEAST.monsters, WIDE.monsters + 6],
    bosses: [2, 2], companions: floor === 2 ? [0, 0] : [6, 6], gear: floor > 5 };

/* ------------------------------------------------------------ pieces */

const problems = [];
const bad = (at, what) => void problems.push(`${at}: ${what}`);

/** Exactly these keys ("x?" may be left out). False if one is missing: what is inside is then not looked at. */
function shape(at, v, keys) {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) { bad(at, 'must be an object'); return false; }
  const names = keys.split(' '), known = names.map((k) => k.replace('?', ''));
  const missing = names.filter((k) => !k.endsWith('?') && !(k in v));
  for (const k of missing) bad(`${at}.${k}`, 'is missing');
  for (const k of Object.keys(v)) if (!known.includes(k)) bad(`${at}.${k}`, 'is not part of the format');
  return missing.length === 0;
}
function each(at, v, [min, max], look) {
  if (!Array.isArray(v)) return bad(at, 'must be a list');
  if (v.length < min || v.length > max) bad(at, `has ${v.length}, needs ${min === max ? min : `${min} to ${max}`}`);
  v.forEach((x, i) => look(`${at}[${i}]`, x, i));
}
const oneOf = (at, v, list) => list.includes(v) || bad(at, `must be one of: ${list.join(', ')}`);
const someOf = (at, v, count, list) => {
  each(at, v, count, (where, x) => oneOf(where, x, list));
  if (Array.isArray(v) && new Set(v).size < v.length) bad(at, 'names something twice');
};

function sized(at, v, min, max) {
  if (typeof v !== 'string') { bad(at, 'must be text'); return false; }
  const n = [...v.trim()].length;
  if (n < min || n > max) bad(at, `is ${n} characters long, keep it between ${min} and ${max}`);
  return true;
}
/** Korean a player reads: no figures (their place is {n}; "2층" is a place, not a figure), no Latin letters, no shouting. */
function plain(at, v, min, max) {
  if (!sized(at, v, min, max)) return false;
  if (/[0-9A-Za-z]/.test(v.replaceAll('{n}', '').replace(/\d+층/g, ''))) bad(at, 'has a figure or Latin letters (write {n} where a number belongs)');
  if (/[!~…]|\p{Extended_Pictographic}/u.test(v)) bad(at, 'has an exclamation mark, tilde, ellipsis or emoji');
  return true;
}
function sentence(at, v, min, max, ending = '.') {
  if (plain(at, v, min, max) && !v.endsWith(ending)) bad(at, `must end with "${ending}"`);
}

const bare = (s) => s.replace(/[\s·]/g, '');
const used = { names: new Map(), ids: new Map() };
/** First come, first served, in the game and in this draft. */
function claim(kind, at, v) {
  const before = used[kind].get(kind === 'names' ? bare(v) : v);
  if (before) bad(at, before === 'the game' ? 'is already used in the game' : `is already used at ${before}`);
  else used[kind].set(kind === 'names' ? bare(v) : v, at);
}
function name(at, v, max) { if (plain(at, v, 2, max)) claim('names', at, v); }
function id(at, v, form = /^[a-z][a-zA-Z0-9]*$/) {
  if (typeof v !== 'string' || !form.test(v)) return bad(at, `must look like ${form}`);
  claim('ids', at, v);
}
if (!example) {
  const abilities = Object.values(MONSTERS).flatMap((m) => m.abilities.map((a) => a.nameKo));
  const named = [...Object.values(MONSTERS), ...Object.values(ITEMS), ...Object.values(HUNTING_AREAS), ...ENCOUNTERS, ...NPC_ADVENTURERS,
    ...Object.values(FLOORS).flatMap((f) => f.towns), ...Object.values(SWORD_SKILLS)];
  for (const n of [...abilities, ...named.map((x) => x.nameKo)]) if (n) used.names.set(bare(n), 'the game');
  for (const k of [...Object.keys(MONSTERS), ...Object.keys(ITEMS), ...Object.keys(HUNTING_AREAS), ...ENCOUNTERS.map((e) => e.id)]) used.ids.set(k, 'the game');
}

/** Names nobody may read before meeting the thing, and what everyone can read from the start. */
const hidden = [], open = [];
const register = existsSync('docs/CANON_REFERENCES.md') ? readFileSync('docs/CANON_REFERENCES.md', 'utf8') : '';
function source(at, v) {
  if (v === null || !shape(at, v, 'ref took')) return;
  if (/^[CA]\d{2}$/.test(v.ref)) { if (!register.includes(`| ${v.ref} |`)) bad(`${at}.ref`, 'is not in docs/CANON_REFERENCES.md'); }
  else if (!/^https:\/\/\S+$/.test(v.ref)) bad(`${at}.ref`, 'must be a link (https://…) or an entry of docs/CANON_REFERENCES.md such as C05');
  sized(`${at}.took`, v.took, 2, 60);
}
const traits = (at, v) => shape(at, v, TRAITS.join(' '))
  && TRAITS.forEach((k) => (Number.isInteger(v[k]) && v[k] >= 1 && v[k] <= 5) || bad(`${at}.${k}`, 'must be a whole number from 1 to 5'));

/* ------------------------------------------------------------ parts of a floor */

const species = new Map(), areas = new Map(), towns = new Map();
const onFloor = (table, own, key) => own.has(key) || (table[key]?.nativeFloor ?? table[key]?.floor) === floor;

/** What a field monster and a boss's guard have in common. */
function fighter(at, m) {
  id(`${at}.id`, m.id); name(`${at}.name`, m.name, 12);
  if (typeof m.name === 'string') hidden.push(m.name);
  oneOf(`${at}.look`, m.look, LOOKS); oneOf(`${at}.role`, m.role, ROLES);
  traits(`${at}.traits`, m.traits);
  if (shape(`${at}.attack`, m.attack, 'pattern weapon')) { oneOf(`${at}.attack.pattern`, m.attack.pattern, PATTERNS); oneOf(`${at}.attack.weapon`, m.attack.weapon, ARMS); }
  someOf(`${at}.weakTo`, m.weakTo, [1, 2], ANSWERS); someOf(`${at}.resists`, m.resists, [0, 2], ANSWERS);
  const lists = Array.isArray(m.weakTo) && Array.isArray(m.resists);
  if (lists && m.weakTo.some((p) => m.resists.includes(p))) bad(at, 'is weak to and resists the same pattern');
  sentence(`${at}.hint`, m.hint, 10, 34, '세요.');
  sized(`${at}.answer`, m.answer, 15, 120); sized(`${at}.unlike`, m.unlike, 15, 120);
  if (!shape(`${at}.skill`, m.skill, 'name pattern windup breakable effect fact newEffect?')) return;
  const s = m.skill, on = `${at}.skill`;
  name(`${on}.name`, s.name, 10); oneOf(`${on}.windup`, s.windup, WINDUPS); oneOf(`${on}.effect`, s.effect, EFFECTS);
  oneOf(`${on}.pattern`, s.pattern, s.effect === 'howl' ? [null] : PATTERNS);
  sentence(`${on}.fact`, s.fact, 15, 60);
  oneOf(`${on}.breakable`, s.breakable, [true, false]);
  if (s.windup === 'short' && s.breakable) bad(`${on}.breakable`, 'a short windup is over before anyone can break it off: make it false, or the windup longer');
  if (!s.breakable && /끊을 수 있|끊기 쉽|끊긴다/.test(s.fact)) bad(`${on}.fact`, 'says it can be broken off, but breakable is false');
  if (s.breakable && /끊을 수 없|끊기지 않/.test(s.fact)) bad(`${on}.fact`, 'says it cannot be broken off, but breakable is true');
  if (s.effect === 'new') sized(`${on}.newEffect`, s.newEffect, 10, 120);
  else if ('newEffect' in s) bad(`${on}.newEffect`, 'belongs only with the effect "new"');
  if (s.effect === 'cut' && !m.attack?.weapon) bad(`${on}.effect`, '"cut" needs a monster with a weapon');
  const [kept, what] = PROMISE[m.role] ?? [];
  if (kept && lists && !kept(m)) bad(at, `the role ${m.role} needs ${what}`);
}

function checkAreas() {
  each('areas', draft.areas, AMOUNT.areas, (at, a) => {
    if (a?.id) areas.set(a.id, a); // known even if something is missing, so that one slip is reported once
    if (!shape(at, a, 'id name kind scene after near? residents? note map source')) return;
    id(`${at}.id`, a.id, new RegExp(`^f${floor}-[a-z]+(-[a-z]+)*$`)); name(`${at}.name`, a.name, 14); sentence(`${at}.note`, a.note, 18, 48);
    open.push([`${at}.name`, a.name], [`${at}.note`, a.note]);
    oneOf(`${at}.kind`, a.kind, ['field', 'labyrinth']); oneOf(`${at}.scene`, a.scene, FIELD_SCENES);
    source(`${at}.source`, a.source);
    if ('near' in a) someOf(`${at}.near`, a.near, [1, 3], [...towns.keys()]);
    else if (!example && !early) bad(`${at}.near`, 'is missing');
    if ('residents' in a) someOf(`${at}.residents`, a.residents, [0, 4], Object.values(MONSTERS).filter((m) => m.nativeFloor === floor).map((m) => m.id));
    each(`${at}.map`, a.map, [5, 5], (where, row) => {
      if (typeof row !== 'string' || row.length !== 8) bad(where, 'must be 8 letters');
      else if ([...row].some((c) => !MAP_TERRAIN.includes(c))) bad(where, `uses a letter other than ${MAP_TERRAIN.join(' ')}`);
    });
    if (!Array.isArray(a.map)) return;
    const count = (c) => a.map.join('').split(c).length - 1;
    if (count('E') !== 1 || !a.map.some((row) => row?.[0] === 'E')) bad(`${at}.map`, 'needs exactly one E, in the first column');
    if (count('C') !== 1) bad(`${at}.map`, 'needs exactly one C');
    if (count('D') < 1 || count('D') > 4) bad(`${at}.map`, 'needs one to four D');
  });
  const all = [...areas.values()];
  const labyrinth = all.filter((a) => a.kind === 'labyrinth'), last = draft.towns?.[1]?.id;
  if (labyrinth.length !== 1) bad('areas', 'needs exactly one labyrinth');
  if (labyrinth[0]?.near && last && labyrinth[0].near[0] !== last) bad(labyrinth[0].id, `near: must begin with ${last}, the town before the labyrinth`);
  if (all.some((a) => a.near)) for (const t of towns.keys()) if (t !== draft.towns[0]?.id && !all.some((a) => a.near?.includes?.(t))) bad(t, 'is near none of the areas, so nobody could find it');
  if (example) return;
  for (const a of all) if (a.after && !onFloor(HUNTING_AREAS, areas, a.after)) bad(a.id, 'after: is not an area of this floor');
  const first = all.filter((a) => a.after === null).length;
  if (first !== (floor <= 5 ? 0 : 1)) bad('areas', floor <= 5 ? 'after: this floor already has its first area, so none may be null' : 'after: exactly one area (the first) must be null');
}

function checkMonsters() {
  each('monsters', draft.monsters, AMOUNT.monsters, (at, m) => {
    if (m?.id) species.set(m.id, m);
    if (!shape(at, m, 'id name home alsoIn? with? share look role traits attack weakTo resists skill hint material answer unlike source')) return;
    fighter(at, m); source(`${at}.source`, m.source);
    if ('alsoIn' in m) { someOf(`${at}.alsoIn`, m.alsoIn, [0, 3], [...areas.keys()]); if (m.alsoIn?.includes?.(m.home)) bad(`${at}.alsoIn`, 'names its home again'); }
    if (!areas.has(m.home)) bad(`${at}.home`, 'must be one of the areas in this draft');
    oneOf(`${at}.share`, m.share, ['common', 'some', 'rare']);
    if (shape(`${at}.material`, m.material, 'name about')) { name(`${at}.material.name`, m.material.name, 12); sentence(`${at}.material.about`, m.material.about, 4, 40); }
  });
  const all = [...species.values()].filter((m) => m.skill && Array.isArray(m.weakTo));
  const livesIn = (m, a) => m.home === a.id || !!m.alsoIn?.includes?.(a.id);
  const neighbours = (m) => [...areas.values()].filter((a) => livesIn(m, a)).flatMap((a) => [...all.filter((x) => x !== m && livesIn(x, a)).map((x) => x.id), ...(a.residents ?? [])]);
  for (const m of all) if ('with' in m) someOf(`${m.id}.with`, m.with, [0, 2], [...new Set(neighbours(m))]);
  if (example) return;
  for (const a of areas.values()) {
    const local = all.filter((m) => livesIn(m, a)), number = local.length + (a.residents?.length ?? 0);
    if (number < 4) bad(a.id, `has ${number} candidates, needs at least 4`);
    if (!early && !local.some((m) => m.with?.some?.((w) => a.residents?.includes(w) || local.some((x) => x.id === w)))) bad(a.id, 'needs a mixed group: a monster whose "with" names another that lives here');
    if (!local.some((m) => m.share === 'common')) bad(a.id, 'needs a monster whose share is common');
    for (const r of ROLES) if (local.filter((m) => m.role === r).length > 2) bad(a.id, `has more than two of the role ${r}`);
  }
  const kinds = new Map();
  for (const m of all) {
    const kind = [m.role, m.skill.pattern, m.skill.windup, m.skill.breakable, m.skill.effect, [...m.weakTo].sort()].join('|');
    if (kinds.has(kind)) bad(m.id, `plays the same as ${kinds.get(kind)} (role, skill and weakness are equal): change one of them`);
    kinds.set(kind, m.id);
  }
  if (new Set(all.flatMap((m) => m.weakTo)).size < 3) bad('monsters', 'weakTo: use at least three different patterns over all candidates');
  const seen = all.filter((m) => m.skill.windup !== 'short');
  for (const b of [true, false]) if (!seen.some((m) => m.skill.breakable === b)) bad('monsters', `no skill one can see coming (windup medium or long) has breakable ${b}: the floor needs both`);
  const fresh = all.filter((m) => m.skill.effect === 'new').length;
  if (fresh > all.length / 6) bad('monsters', `effect "new": ${fresh}, at most one in six`);
}

function checkFights() {
  each('fights', draft.fights, example ? [1, 3] : [3, 3], (at, f, i) => {
    if (!shape(at, f, 'id name area enemies idea')) return;
    if (f.id !== `f${floor}-e${i + 1}`) bad(`${at}.id`, `must be f${floor}-e${i + 1}`);
    name(`${at}.name`, f.name, 10); open.push([`${at}.name`, f.name]); sized(`${at}.idea`, f.idea, 20, 140);
    if (!onFloor(HUNTING_AREAS, areas, f.area)) bad(`${at}.area`, 'is not an area of this floor');
    let count = 0;
    each(`${at}.enemies`, f.enemies, [1, 3], (where, e) => {
      if (!shape(where, e, 'monster count')) return;
      if (!onFloor(MONSTERS, species, e.monster)) bad(`${where}.monster`, 'is not a monster of this floor');
      count += Number.isInteger(e.count) && e.count > 0 ? e.count : NaN;
    });
    if (!(count >= 2 && count <= 6)) bad(`${at}.enemies`, 'needs 2 to 6 enemies in all');
  });
  if (example || !Array.isArray(draft.fights)) return;
  if (new Set(draft.fights.map((f) => f?.area)).size < 3) bad('fights', 'must be in three different areas');
  if (!draft.fights.some((f) => f?.enemies?.length > 1)) bad('fights', 'at least one must mix two species');
}

function checkBosses() {
  const noted = FLOOR_BOSS_NOTES[floor]?.nameKo;
  each('bosses', draft.bosses, AMOUNT.bosses, (at, b, i) => {
    if (!shape(at, b, 'id name look body traits weakTo resists idea basic moves changes guard raidWork clues lastAttackItem needsNew source')) return;
    // two plans for one boss share its name; the second may name the first one's guard by id
    const first = i > 0 ? draft.bosses[0] : null;
    if (b.id !== first?.id) id(`${at}.id`, b.id);
    if (b.name !== first?.name) name(`${at}.name`, b.name, 16);
    hidden.push(String(b.name));
    if (noted && !String(b.name).includes(noted)) bad(`${at}.name`, 'must be the boss already noted for this floor (FLOOR_BOSS_NOTES in upperFloors.ts)');
    oneOf(`${at}.look`, b.look, LOOKS); traits(`${at}.traits`, b.traits); source(`${at}.source`, b.source);
    someOf(`${at}.weakTo`, b.weakTo, [1, 2], ANSWERS); someOf(`${at}.resists`, b.resists, [0, 2], ANSWERS);
    sentence(`${at}.body`, b.body, 20, 80); sized(`${at}.idea`, b.idea, 40, 240);
    if (shape(`${at}.basic`, b.basic, 'name pattern fact')) {
      if (b.basic.name !== first?.basic?.name) name(`${at}.basic.name`, b.basic.name, 10);
      oneOf(`${at}.basic.pattern`, b.basic.pattern, PATTERNS); sentence(`${at}.basic.fact`, b.basic.fact, 15, 60);
    }
    const moves = new Map();
    each(`${at}.moves`, b.moves, [4, 6], (where, m) => {
      if (!shape(where, m, 'id name kind pattern windup danger often from fact answer')) return;
      id(`${where}.id`, m.id); name(`${where}.name`, m.name, 10); moves.set(m.id, m);
      oneOf(`${where}.kind`, m.kind, MOVES); oneOf(`${where}.pattern`, m.pattern, PATTERNS); oneOf(`${where}.windup`, m.windup, WINDUPS);
      oneOf(`${where}.danger`, m.danger, [1, 2, 3, 4, 5]); oneOf(`${where}.often`, m.often, ['often', 'sometimes', 'rare']); oneOf(`${where}.from`, m.from, [100, 75, 50, 25]);
      sentence(`${where}.fact`, m.fact, 15, 60); sized(`${where}.answer`, m.answer, 15, 120);
      if (m.danger >= 4 && m.windup === 'short') bad(where, 'a move this dangerous must give a warning: windup medium or long');
    });
    const all = [...moves.values()], of = (k) => all.filter((m) => m.kind === k).length;
    if (of('signature') !== 1) bad(`${at}.moves`, 'needs exactly one signature move');
    if (new Set(all.map((m) => m.kind)).size < 4) bad(`${at}.moves`, 'needs at least four different kinds');
    if (!all.some((m) => m.from === 100 && m.kind !== 'signature')) bad(`${at}.moves`, 'needs moves it has from the start (from 100)');
    if (!all.some((m) => m.from < 100)) bad(`${at}.moves`, 'needs a move that appears later (from 75, 50 or 25)');
    each(`${at}.changes`, b.changes, [2, 3], (where, c) => {
      if (!shape(where, c, 'at what text')) return;
      oneOf(`${where}.at`, c.at, [75, 50, 25]); oneOf(`${where}.what`, c.what, ['guards', 'weapon', 'new']); sentence(`${where}.text`, c.text, 10, 60);
    });
    if (typeof b.guard === 'string') { if (!first || b.guard !== first.guard?.id) bad(`${at}.guard`, 'an id alone must be that of the guard described in the first plan'); }
    else if (shape(`${at}.guard`, b.guard, 'id name look role traits attack weakTo resists skill hint answer unlike')) fighter(`${at}.guard`, b.guard);
    each(`${at}.raidWork`, b.raidWork, [3, 6], (where, w) => sized(where, w, 6, 60));
    each(`${at}.clues`, b.clues, [3, 3], (where, c, k) => {
      if (!shape(where, c, 'cells reveals')) return;
      if (c.cells !== [10, 20, 30][k]) bad(`${where}.cells`, `must be ${[10, 20, 30][k]}`);
      someOf(`${where}.reveals`, c.reveals, [1, 2], ['boss', 'guard', ...moves.keys()]);
    });
    if (shape(`${at}.lastAttackItem`, b.lastAttackItem, 'name slot weapon about')) {
      const it = b.lastAttackItem, on = `${at}.lastAttackItem`;
      name(`${on}.name`, it.name, 14); sentence(`${on}.about`, it.about, 10, 60); oneOf(`${on}.slot`, it.slot, ['weapon', 'armor']);
      oneOf(`${on}.weapon`, it.weapon, it.slot === 'weapon' ? WEAPON_TYPES : [null]);
    }
    each(`${at}.needsNew`, b.needsNew, [0, 2], (where, n) => sized(where, n, 10, 120));
    if (b.changes?.some?.((c) => c?.what === 'new') && !b.needsNew?.length) bad(`${at}.needsNew`, 'must say what the "new" change needs');
  });
  if (Array.isArray(draft.bosses) && !draft.bosses.some((b) => b?.needsNew?.length === 0)) bad('bosses', 'at least one plan must work with what the game has (needsNew empty)');
}

function checkQuest() {
  const q = draft.quest;
  if (!shape('quest', q, 'name summary steps')) return;
  name('quest.name', q.name, 14); sentence('quest.summary', q.summary, 30, 90); open.push(['quest.name', q.name], ['quest.summary', q.summary]);
  const task = (at, s) => {
    plain(`${at}.goalText`, s.goalText, 4, 44); open.push([`${at}.goalText`, s.goalText]);
    someOf(`${at}.reward`, s.reward, [1, 3], ['xp', 'col', 'clue']);
    const g = s.goal, on = `${at}.goal`;
    const extra = { level: '', observe: ' monster fact', deliver: ' item', kills: ' area' }[g?.kind];
    if (extra === undefined) return bad(`${on}.kind`, 'must be one of: level, observe, deliver, kills');
    if (!shape(on, g, `kind${extra}`)) return;
    if (g.kind === 'observe') { oneOf(`${on}.fact`, g.fact, ['interval', 'attack', 'defense', 'skill', 'weakness']); if (!onFloor(MONSTERS, species, g.monster)) bad(`${on}.monster`, 'is not a monster of this floor'); }
    if (g.kind === 'deliver' && g.item !== 'healingPotion' && !onFloor(MONSTERS, species, g.item)) bad(`${on}.item`, 'must be healingPotion or a monster of this floor (its material)');
    if (g.kind === 'kills' && !onFloor(HUNTING_AREAS, areas, g.area)) bad(`${on}.area`, 'is not an area of this floor');
  };
  each('quest.steps', q.steps, [3, 4], (at, s) => {
    if (!shape(at, s, s?.choices ? 'name text choices' : 'name text goal goalText reward')) return;
    plain(`${at}.name`, s.name, 2, 12); sentence(`${at}.text`, s.text, 25, 90); open.push([`${at}.name`, s.name], [`${at}.text`, s.text]);
    if (!s.choices) return task(at, s);
    each(`${at}.choices`, s.choices, [3, 3], (where, c) => {
      if (!shape(where, c, 'name text goal goalText reward')) return;
      plain(`${where}.name`, c.name, 2, 8); sentence(`${where}.text`, c.text, 20, 70); open.push([`${where}.name`, c.name], [`${where}.text`, c.text]);
      task(where, c);
    });
    if (new Set(s.choices.map((c) => c?.goal?.kind)).size < 3) bad(`${at}.choices`, 'must ask for three different kinds of goal');
  });
  if (q.steps?.filter?.((s) => s?.choices).length !== 1) bad('quest.steps', 'needs exactly one step with choices');
}

function checkPeopleAndGear() {
  each('towns', draft.towns, AMOUNT.towns, (at, t, i) => {
    if (!shape(at, t, 'id name about safeZone? source')) return;
    id(`${at}.id`, t.id, new RegExp(`^f${floor}-[a-z]+(-[a-z]+)*$`)); sentence(`${at}.about`, t.about, 15, 60);
    if (!gate || example || i > 0) name(`${at}.name`, t.name, 12);
    else if (early) plain(`${at}.name`, t.name, 2, 12); // from before the game had it: may be spelled in another way
    else if (t.name !== gate.nameKo || t.id !== gate.id) bad(at, `must be the gate town the game already has on this floor: id ${gate.id}, and its name (FLOORS in the game data)`);
    open.push([`${at}.name`, t.name], [`${at}.about`, t.about]); source(`${at}.source`, t.source);
    if ('safeZone' in t) oneOf(`${at}.safeZone`, t.safeZone, i === 0 ? [true] : [true, false]);
  });
  if (draft.towns?.filter?.((t) => t?.safeZone === false).length > 1) bad('towns', 'safeZone: at most one town without a safe zone');
  each('companions', draft.companions, AMOUNT.companions, (at, c) => {
    if (!shape(at, c, 'name role weapon focus note')) return;
    name(`${at}.name`, c.name, 6); oneOf(`${at}.role`, c.role, ['defender', 'striker', 'supporter']); oneOf(`${at}.weapon`, c.weapon, WEAPON_TYPES);
    someOf(`${at}.focus`, c.focus, [3, 3], ATTRIBUTE_KEYS.filter((k) => k !== 'positioning')); sentence(`${at}.note`, c.note, 14, 34); open.push([`${at}.note`, c.note]);
    if (SOURCE_PEOPLE.includes(c.name)) bad(`${at}.name`, 'is a character of the source works');
  });
  if (!example && draft.companions?.length === 6) {
    for (const r of ['defender', 'striker', 'supporter']) if (draft.companions.filter((c) => c?.role === r).length !== 2) bad('companions', `needs two of the role ${r}`);
    if (new Set(draft.companions.map((c) => c?.weapon)).size < 4) bad('companions', 'need at least four different weapons');
  }
  const g = draft.gear;
  if (!AMOUNT.gear) return g === null || bad('gear', 'must be null: this floor already has its gear');
  if (!shape('gear', g, 'shopPrefix shopArmor forgePrefix forgeFrom needleArmor needleFrom')) return;
  for (const k of ['shopPrefix', 'forgePrefix']) { plain(`gear.${k}`, g[k], 2, 8); open.push([`gear.${k}`, g[k]]); }
  for (const [k, keys] of [['shopArmor', 'id name about'], ['needleArmor', 'id name']]) {
    if (!shape(`gear.${k}`, g[k], keys)) continue;
    id(`gear.${k}.id`, g[k].id); name(`gear.${k}.name`, g[k].name, 12); open.push([`gear.${k}.name`, g[k].name]);
    if (g[k].about) sentence(`gear.${k}.about`, g[k].about, 8, 40);
  }
  for (const k of ['forgeFrom', 'needleFrom']) someOf(`gear.${k}`, g[k], [1, 2], [...species.keys()]);
}

/* ------------------------------------------------------------ the whole */

if (!Number.isInteger(floor) || floor < 1 || floor > 100) stop('floor must be a whole number from 1 to 100');
if (/^\d+$/.test(arg) && floor !== Number(arg)) bad('floor', `is ${floor}, but the file is for floor ${arg}`);
if (shape('draft', draft, 'floor theme lesson towns areas monsters fights bosses quest companions gear questions')) {
  sized('theme', draft.theme, 15, 120); sized('lesson', draft.lesson, 30, 200);
  for (const t of Array.isArray(draft.towns) ? draft.towns : []) if (t?.id) towns.set(t.id, t);
  checkAreas(); checkMonsters(); checkFights(); checkBosses(); checkQuest(); checkPeopleAndGear();
  each('questions', draft.questions, [0, 10], (at, q) => sized(at, q, 5, 300));
  for (const n of new Set(hidden)) {
    // the whole name, its last word (the species) and any word long enough to give it away
    const words = n.split(' '), clues = new Set([n, words.at(-1), ...words.filter((w) => w.length > 2)].filter((w) => w.length > 1));
    for (const [at, v] of open) for (const w of clues) if (String(v).includes(w)) bad(at, `gives away "${w}", a name players must find out for themselves`);
  }
  // Every town but the gate's has to be found. Only the quest may spread the rumour of one.
  for (const t of [...towns.values()].slice(1)) for (const [at, v] of open) {
    if (/^(areas|fights|companions|gear)/.test(at) && t.name && String(v).includes(t.name)) bad(at, `names the town ${t.id}, which players must find first`);
  }
  for (const who of SOURCE_PEOPLE) if (who.length > 2 && text.includes(who)) bad('draft', `mentions ${who}, a character of the source works`);
}
const count = (k) => (Array.isArray(draft[k]) ? draft[k].length : 0);
console.log(`${file}: floor ${floor}, ${['towns', 'areas', 'monsters', 'fights', 'bosses', 'companions'].map((k) => `${count(k)} ${k}`).join(', ')}`);
if (problems.length) {
  console.log(`${problems.length} to fix:\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
if (early) {
  console.log(`note: an earlier, smaller draft, good as material. The brief now asks for ${WIDE.towns} towns, ${WIDE.areas} areas that say which towns they are near, ${WIDE.monsters} monsters and mixed groups;`);
  console.log('      whoever widens it (section 0 of the brief) is held to that from the first "near" on.');
}
console.log('OK: the format holds. What it is worth is up to you: go through section 9 of the brief.');
