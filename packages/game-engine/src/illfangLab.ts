import { ABILITY_SHAPES, BALANCE, BOSS_PATTERNS, DEFAULT_DIRECTIVES, NPC_ADVENTURERS, SWORD_SKILLS, getItem, getMonster, weaponSkillFor } from '@aincrad/game-data';
import { ASSAULT_RULES_VERSION } from './assault.ts';
import { CALIBRATION_RULES_VERSION } from './calibration.ts';
import { adventurer } from './adventurers.ts';
import { initCombat, monsterCombatant, playerCombatant, stepCombat, type CombatEvent, type CombatInit, type CombatantInit, type Unit } from './combat.ts';
import { PARTY6, bossRaid } from './raidLabFixture.ts';
import type { ContactRecord } from './sweep.ts';
import { SWEEP_RULES_VERSION } from './sweep.ts';

/**
 * Illfang Stage 4 laboratory (combat-1.7): controlled experiments before the full raid. Each scenario is an ordinary
 * battle snapshot; scripted behaviour uses the engine's `lab` instrument (allies placed and answering attacks only,
 * the boss's pattern sequence). Real level-3 profiles (the NPC adventurers) and Illfang's real data.
 *
 *   lethal          a level-3 non-tank takes an unmitigated first contact of the heavy sweep
 *   clash           a level-3 defender meets the same sweep with a Sword Skill (its own perception and timing)
 *   ordered         five fighters on the sweep's path: ordered contacts and damage attenuation
 *   evadeFirst      as `ordered`, the first on the path evades: the second becomes the first contact, at full power
 *   counter         a defender's clash opens the vulnerability window
 *   window          offensive Sword Skills landing before, during and after the window
 *   rotation        two defenders, two strikers: the front passes from one defender to the other (AI)
 *   failedRotation  the second defender is not there: the boss turns to the strikers (AI)
 *   spin            the full rotational sweep through five fighters around the boss (accel / decel)
 *   raid48          the 48-player raid (8 parties of 6) under combat-1.7
 */
export type IllfangScenario = 'lethal' | 'clash' | 'ordered' | 'evadeFirst' | 'counter' | 'window' | 'rotation' | 'failedRotation' | 'spin' | 'raid48'
  | 'assaultA' | 'assaultB' | 'assaultC' | 'assaultD' | 'assaultE' | 'assaultF' | 'assaultG' | 'assaultH';
export const ILLFANG_SCENARIOS: readonly IllfangScenario[] = ['lethal', 'clash', 'ordered', 'evadeFirst', 'counter', 'window', 'rotation', 'failedRotation', 'spin', 'raid48',
  'assaultA', 'assaultB', 'assaultC', 'assaultD', 'assaultE', 'assaultF', 'assaultG', 'assaultH'];
/**
 * combat-1.8 Sword Skill assault experiments (same seeds, real profiles; the boss of A–D is a training dummy that never
 * attacks, so only space and timing decide):
 *   assaultA  three adjacent rapier users with Linear
 *   assaultB  spear users at compatible places and distances; one directly behind an ally
 *   assaultC  four sword users crowded close together, Horizontal available
 *   assaultD  rapier, spear, sword, dagger and mace at the same target
 *   assaultE  a defender clashes Illfang's heavy sweep; mixed strikers prepare for the opening (AI)
 *   assaultF  as E, the defender is a light striker whose clash usually fails
 *   assaultG  as E, with two Sentinels in the strikers' way
 *   assaultH  the 48-player raid under combat-1.8
 */

const BOSS_AT = { x: 16, y: 10 };
const deg = (d: number) => (d * Math.PI) / 180;
/** a point at `r` m from the boss, `a` degrees from its facing (west), + = its right side (north) */
const around = (a: number, r: number) => ({ x: BOSS_AT.x + Math.cos(Math.PI + deg(a)) * r, y: BOSS_AT.y + Math.sin(Math.PI + deg(a)) * r });

function npc(id: string, nid: string, partyId: string, pos: { x: number; y: number }): CombatantInit {
  const n = NPC_ADVENTURERS.find((x) => x.id === nid)!;
  const a = adventurer(n);
  const base = playerCombatant({
    id, partyId, nameKo: n.nameKo, role: a.role, level: a.level, proficiency: a.proficiency, hp: a.hp, maxHp: a.hp,
    weapon: a.weapon, armorDef: a.armorDef, attributes: a.attributes, swordSkills: a.skills, potions: 2, retreatAt: 0.2, characterId: '', accountId: '',
  }, pos, { snapshot: true });
  return { ...base, kind: 'npc', accountId: null, characterId: null, supplies: n.supplies };
}

type LabWeapon = 'sword' | 'rapier' | 'spear' | 'dagger' | 'mace';
const LAB_ITEM: Record<LabWeapon, string> = { sword: 'ironSword', rapier: 'thinRapier', spear: 'shortSpear', dagger: 'shortDagger', mace: 'woodenMace' };

/** A level-3 striker (the rapier striker's profile) with a given weapon and techniques, for the assault experiments. */
function fighter(id: string, weapon: LabWeapon, skills: string[], pos: { x: number; y: number }, partyId = 'A'): CombatantInit {
  const n = NPC_ADVENTURERS.find((x) => x.id === STRIKER)!;
  const a = adventurer(n);
  const item = getItem(LAB_ITEM[weapon])!.weapon!;
  const base = playerCombatant({
    id, partyId, nameKo: n.nameKo, role: 'striker', level: a.level, proficiency: 250, hp: a.hp, maxHp: a.hp,
    weapon: item, armorDef: a.armorDef, attributes: a.attributes, potions: 2, retreatAt: 0.2, characterId: '', accountId: '',
    swordSkills: SWORD_SKILLS.filter((s) => skills.includes(s.id)),
  }, pos, { snapshot: true });
  return { ...base, kind: 'npc', accountId: null, characterId: null, supplies: 0 };
}

function room(combatants: CombatantInit[], lab: CombatInit['lab'], seed: number, maxTicks: number, rules: string = SWEEP_RULES_VERSION, extra: CombatantInit[] = []): CombatInit {
  const m = getMonster('koboldLord')!;
  const boss = monsterCombatant(m, 'e1', { ...BOSS_AT }, ABILITY_SHAPES, { hpScale: BALANCE.combat.monsterHpScale, patterns: BOSS_PATTERNS.koboldLord });
  const parties = [...new Set(combatants.map((c) => c.partyId!))];
  return {
    floor: 1, rulesVersion: rules, seed, field: { w: 32, h: 20 }, maxTicks, combatants: [...combatants, boss, ...extra], summons: {},
    knowledge: Object.fromEntries(BOSS_PATTERNS.koboldLord!.map((p) => [`monster:koboldLord:ability:${p.id}`, 'observed' as const])),
    tactics: Object.fromEntries(parties.map((p) => [p, { ...DEFAULT_DIRECTIVES } as never])),
    ...(lab ? { lab } : {}),
  };
}

const STRIKER = 'npc-striker-1';
const DEFENDER = 'npc-tank-1';
const DUMMY = { dummy: true, still: true, noBasic: true };

/** Mixed weapons waiting in front of the boss at the ready distance, either side of the defender (angles ±40–65°). */
function front(r: number): CombatantInit[] {
  return [
    fighter('m1', 'rapier', ['linear', 'rapierTwinThrust'], around(-45, r)),
    fighter('m2', 'spear', ['spearLineThrust', 'spearSweep'], around(-62, r + 0.3)),
    fighter('m3', 'sword', ['slant', 'vertical', 'horizontal', 'rageSpike'], around(45, r)),
    fighter('m4', 'dagger', ['daggerVitalThrust', 'daggerTwinFang'], around(62, r - 0.2)),
    fighter('m5', 'mace', ['maceDownswing', 'maceShatter'], around(-30, r + 0.6)),
  ];
}

/** Mixed weapons around the boss's flank and back (out of the heavy sweep's cone), at radius `r`. */
function mixed(r = 2.7): CombatantInit[] {
  return [
    fighter('m1', 'rapier', ['linear', 'rapierTwinThrust'], around(95, r)),
    fighter('m2', 'spear', ['spearLineThrust', 'spearSweep'], around(120, r + 0.8)),
    fighter('m3', 'sword', ['slant', 'vertical', 'horizontal', 'rageSpike'], around(145, r)),
    fighter('m4', 'dagger', ['daggerVitalThrust', 'daggerTwinFang'], around(170, r - 0.2)),
    fighter('m5', 'mace', ['maceDownswing', 'maceShatter'], around(-160, r)),
  ];
}

/** The battle snapshot of a scenario. */
export function illfangScenario(id: IllfangScenario, seed = 1): CombatInit {
  const once = { patterns: ['lordCleave'], still: true, noBasic: true };
  switch (id) {
    case 'lethal':
      return room([npc('s1', STRIKER, 'A', around(0, 2.4))], { allies: { s1: 'hold' }, boss: once }, seed, 30);
    case 'clash':
      return room([npc('d1', DEFENDER, 'A', around(0, 2.4))], { allies: { d1: 'clash' }, boss: once }, seed, 30);
    case 'ordered':
    case 'evadeFirst': {
      const spots = [[60, 2.7], [30, 2.7], [0, 2.4], [-30, 2.7], [-60, 2.7]] as const;
      const cs = spots.map(([a, r], i) => npc(`s${i + 1}`, STRIKER, 'A', around(a, r)));
      const allies = Object.fromEntries(cs.map((c) => [c.id, 'hold' as const]));
      if (id === 'evadeFirst') allies.s1 = 'evade' as never;
      // the boss aims at the middle one (nearest); the first on its path (its right side) is s1
      return room(cs, { allies, boss: once }, seed, 30);
    }
    case 'counter':
      return room([npc('d1', DEFENDER, 'A', around(0, 2.4)), npc('s1', STRIKER, 'A', around(160, 2.2))], { allies: { d1: 'clash', s1: 'hold' }, boss: once }, seed, 60);
    case 'window': {
      // three strikers behind the boss, out of the sweep, each with one scripted technique: completes before the window,
      // inside it, after it (the window opens when the sweep ends, at about tick 17)
      const cs = [npc('d1', DEFENDER, 'A', around(0, 2.4)), npc('s1', STRIKER, 'A', around(150, 2.2)), npc('s2', STRIKER, 'A', around(180, 2.2)), npc('s3', STRIKER, 'A', around(-150, 2.2))];
      return room(cs, { allies: { d1: 'clash', s1: 'clash', s2: 'clash', s3: 'clash' }, boss: once, strikes: [{ u: 's1', atTick: 9 }, { u: 's2', atTick: 20 }, { u: 's3', atTick: 40 }] }, seed, 70);
    }
    case 'rotation':
    case 'failedRotation': {
      const cs = [npc('d1', DEFENDER, 'A', around(0, 2.5)), npc('s1', STRIKER, 'A', around(120, 3.6)), npc('s2', 'npc-striker-2', 'A', around(-120, 3.6))];
      if (id === 'rotation') cs.push(npc('d2', 'npc-tank-2', 'A', around(40, 4.4)));
      return room(cs, undefined, seed, 1200);
    }
    case 'spin': {
      const cs = [0, 72, 144, 216, 288].map((a, i) => npc(`s${i + 1}`, STRIKER, 'A', around(a - 36, a === 0 ? 2.4 : 2.8)));
      return room(cs, { allies: Object.fromEntries(cs.map((c) => [c.id, 'hold' as const])), boss: { patterns: ['lordSweep'], still: true, noBasic: true } }, seed, 40);
    }
    case 'raid48':
      return bossRaid({ parties: 8, npcs: PARTY6, seed, rules: SWEEP_RULES_VERSION, knowledge: 'observed' });
    case 'assaultA': {
      // three rapier users side by side (20° apart at 2.5 m: their lunges converge on the body without touching)
      const cs = [80, 100, 120].map((a, i) => fighter(`r${i + 1}`, 'rapier', ['linear'], around(a, 2.5)));
      return room(cs, { boss: DUMMY }, seed, 60, ASSAULT_RULES_VERSION);
    }
    case 'assaultB': {
      // two spears side by side at 3.3 m, a third further out between them, a fourth straight behind the first
      const cs = [fighter('p1', 'spear', ['spearLineThrust'], around(85, 3.3)), fighter('p2', 'spear', ['spearLineThrust'], around(105, 3.3)),
        fighter('p3', 'spear', ['spearLineThrust'], around(95, 4.2)), fighter('p4', 'spear', ['spearLineThrust'], around(85, 4.3))];
      return room(cs, { boss: DUMMY }, seed, 60, ASSAULT_RULES_VERSION);
    }
    case 'assaultC': {
      // four sword users crowded 0.9 m apart; each knows Slant, Vertical and Horizontal
      const cs = [75, 95, 115, 135].map((a, i) => fighter(`w${i + 1}`, 'sword', ['slant', 'vertical', 'horizontal'], around(a, 2.6)));
      return room(cs, { boss: DUMMY }, seed, 80, ASSAULT_RULES_VERSION);
    }
    case 'assaultD':
      return room(mixed(), { boss: DUMMY }, seed, 80, ASSAULT_RULES_VERSION);
    case 'assaultE':
    case 'assaultF':
    case 'assaultG': {
      // the strikers wait at the ready distance beside the defender, inside the boss's front arc but outside the sweep
      const def = id === 'assaultF' ? npc('d1', STRIKER, 'A', around(0, 2.4)) : npc('d1', DEFENDER, 'A', around(0, 2.4));
      const cs = [def, ...front(4.2)];
      const sentinels = id === 'assaultG' ? [-50, 50].map((a, i) => monsterCombatant(getMonster('ruinKoboldSentinel')!, `x${i + 1}`, around(a, 3.0), ABILITY_SHAPES)) : [];
      return room(cs, { allies: { d1: 'clash' }, boss: { patterns: ['lordCleave'], still: true, noBasic: true } }, seed, 400, ASSAULT_RULES_VERSION, sentinels);
    }
    case 'assaultH':
      return bossRaid({ parties: 8, npcs: PARTY6, seed, rules: ASSAULT_RULES_VERSION, knowledge: 'observed' });
  }
}

/* ------------------------------------------------------------ combat-1.9 damage calibration rooms */

export type CalibrationMode = 'hold' | 'guard' | 'clash' | 'evade' | 'exposed';
export interface CalibrationFighter {
  id: string;
  /** the level-3 tank (sword and shield) or the rapier striker, as the NPC adventurers are */
  profile: 'defender' | 'striker';
  mode: CalibrationMode;
  /** degrees from the boss's facing (+ = its right) and distance (m) */
  at: [number, number];
  weapon?: LabWeapon;
  /** armour (× the profile's), endurance points over the profile's, starting HP fraction */
  armor?: number;
  endurance?: number;
  hpFrac?: number;
}

/**
 * A controlled room for the damage calibration: placed fighters answer one pattern of Illfang's (still, no basic
 * attack) with a fixed defence; `lab.contacts` keeps every contact's breakdown. `nodachi` applies the weapon phase's
 * attack multiplier (the phase's data) without the guard summon that precedes it.
 */
export function calibrationRoom(spec: { seed: number; pattern: string; fighters: CalibrationFighter[]; nodachi?: boolean; rules?: string; maxTicks?: number; strikeAt?: number }): CombatInit {
  const cs = spec.fighters.map((f) => {
    const base = f.weapon || f.profile === 'striker' ? fighterOf(f) : npc(f.id, DEFENDER, 'A', around(f.at[0], f.at[1]));
    const armorDef = (base.def ?? 0) * (f.armor ?? 1);
    const attributes = f.endurance && base.attributes ? { ...base.attributes, endurance: base.attributes.endurance + f.endurance } : base.attributes;
    return { ...base, def: armorDef, ...(attributes ? { attributes } : {}), ...(f.hpFrac !== undefined ? { hp: Math.max(1, Math.round(base.maxHp * f.hpFrac)) } : {}) };
  });
  const allies = Object.fromEntries(spec.fighters.map((f) => [f.id, f.mode]));
  const strikes = spec.fighters.filter((f) => f.mode === 'exposed').map((f) => ({ u: f.id, atTick: spec.strikeAt ?? 6 }));
  const init = room(cs, { allies, boss: { patterns: [spec.pattern], still: true, noBasic: true }, contacts: true, ...(strikes.length ? { strikes } : {}) },
    spec.seed, spec.maxTicks ?? 40, spec.rules ?? CALIBRATION_RULES_VERSION);
  if (spec.nodachi) {
    const m = getMonster('koboldLord')!;
    const mult = m.phases?.find((p) => p.id === 'weapon')?.atkMult ?? 1;
    init.combatants = init.combatants.map((c) => (c.id === 'e1' ? { ...c, atk: c.atk * mult } : c));
  }
  return init;
}

function fighterOf(f: CalibrationFighter): CombatantInit {
  if (f.profile === 'defender') {
    // the tank's profile with another weapon
    const n = NPC_ADVENTURERS.find((x) => x.id === DEFENDER)!;
    const a = adventurer(n);
    const item = getItem(LAB_ITEM[f.weapon!])!.weapon!;
    const base = playerCombatant({
      id: f.id, partyId: 'A', nameKo: n.nameKo, role: a.role, level: a.level, proficiency: a.proficiency, hp: a.hp, maxHp: a.hp,
      weapon: item, armorDef: a.armorDef, attributes: a.attributes, potions: 2, retreatAt: 0.2, characterId: '', accountId: '',
      swordSkills: SWORD_SKILLS.filter((s) => s.weaponSkillId === weaponSkillFor(item.type) && s.unlockAt <= a.proficiency),
    }, around(f.at[0], f.at[1]), { snapshot: true });
    return { ...base, kind: 'npc', accountId: null, characterId: null, supplies: 0 };
  }
  if (!f.weapon) return npc(f.id, STRIKER, 'A', around(f.at[0], f.at[1]));
  const n = NPC_ADVENTURERS.find((x) => x.id === STRIKER)!;
  const item = getItem(LAB_ITEM[f.weapon])!.weapon!;
  return fighter(f.id, f.weapon, SWORD_SKILLS.filter((s) => s.weaponSkillId === weaponSkillFor(item.type) && s.unlockAt <= 250).map((s) => s.id), around(f.at[0], f.at[1]));
}

/** Rings of fighters filling an attack's reach, nearest first (dense: 0.8 m apart), or spread out (`spacing` m). */
export function packedPlaces(n: number, arcDeg: number, spacing = 0.8, r0 = 1.4, dr = 0.6): [number, number][] {
  const out: [number, number][] = [];
  for (let r = r0; out.length < n; r += dr) {
    const span = (arcDeg * Math.PI) / 180;
    const k = Math.max(1, Math.floor((span * r) / spacing));
    for (let i = 0; i < k && out.length < n; i++) {
      const a = arcDeg >= 360 ? (360 * i) / k : -arcDeg / 2 + (arcDeg * (i + 0.5)) / k;
      out.push([Math.round(a * 10) / 10, Math.round(r * 100) / 100]);
    }
  }
  return out;
}

/* ------------------------------------------------------------ measuring a run */

export interface SweepContact extends ContactRecord { inst: number; pattern: string; hp: number; maxHp: number; died: boolean }

export interface IllfangLabReport {
  scenario: string;
  seed: number;
  ticks: number;
  outcome: string | null;
  contacts: SweepContact[];
  /** per attack instance: pattern, stopped, contacts, momentum spent */
  attacks: { inst: number; pattern: string; contacts: number; stoppedAt: number | null; spent: number; full: string[] }[];
  clashes: { u: string; res: string; errMs: number; ratio: number; at: number }[];
  windows: { from: number; until: number; openers: string[] }[];
  refused: number;
  /** Sword Skill hits on the boss: tick, relative to the nearest window (from / until), with the window multiplier */
  skillHits: { t: number; u: string; dmg: number; vuln: boolean; window: number | null; rel: 'before' | 'inside' | 'after' | 'none' }[];
  /** whom the boss fought over time, and how often it changed */
  attention: { t: number; target: string }[];
  /** boss facing samples (deg) every 5 ticks, and turns per minute above 45° */
  facing: number[];
  ally: { id: string; role: string | null; hp: number; maxHp: number; state: string; regen: number; dmgDealt: number; dmgTaken: number; clashFull: number; clashPartial: number; clashFailed: number; vulnHits: number; engagedTicks: number }[];
  bossHp: [number, number];
  dps: number;
  /** combat-1.8 Sword Skill assault measures (zero under earlier rules) */
  assault: AssaultMeasures;
}

export interface AssaultMeasures {
  prepared: number; anticipated: number; preparedBeforeWindow: number; commits: number; cancels: number; lapses: number; cuts: number;
  /** average pre-motion and armed holding per preparation (ms) */
  preMotionMs: number; armedMs: number;
  spaceWaitTicks: number; roomDenied: number; conflicts: Record<string, number>; altSkills: number; interference: number; obstructed: number; lungesBlocked: number;
  avgLungeM: number;
  /** Sword Skill impacts on the boss: ticks with two or more at once, the most at once, and per skill and per weapon */
  simultaneousTicks: number; maxSimultaneous: number; bySkill: Record<string, number>; byWeapon: Record<string, number>;
  /** amplified Sword Skill damage, damage per window, windows without an amplified hit */
  amplifiedDmg: number; dmgPerWindow: number; missedWindows: number;
  /** impacts relative to the window they fell nearest to (ticks after it opened): histogram in 5-tick bins */
  impactBins: number[];
  /** Sword Skill damage per square metre of committed corridor */
  dmgPerM2: number;
  takenPrep: number; takenExec: number; takenPost: number;
}

/** Runs a scenario tick by tick and records what the weapon met and what followed. */
export function runIllfangLab(init: CombatInit, scenario = 'custom'): IllfangLabReport {
  const s = initCombat(init);
  const boss = s.units.find((u) => u.monsterId === 'koboldLord')!;
  const contacts: SweepContact[] = [];
  const attacks: IllfangLabReport['attacks'] = [];
  const events: CombatEvent[] = [];
  const facing: number[] = [];
  const engaged = new Map<string, number>();
  const hpBefore = new Map<string, number>();
  const regen = new Map<string, number>();
  const flushed = new Set<number>();
  let cur: Unit['act'] = null;
  const flush = (act: NonNullable<Unit['act']>) => {
    const run = act.sweep!;
    for (const c of run.log) {
      const u = s.units.find((x) => x.id === c.u)!;
      contacts.push({ ...c, inst: act.instance!, pattern: act.boss!.id, hp: u.hp, maxHp: u.maxHp, died: u.state === 'down' });
    }
    attacks.push({ inst: act.instance!, pattern: act.boss!.id, contacts: run.log.length, stoppedAt: run.stopped ?? null, spent: run.spent, full: [...run.full] });
  };
  while (s.tick < init.maxTicks && !s.outcome) {
    for (const u of s.units) hpBefore.set(u.id, u.hp);
    const ev = stepCombat(init, s, [], s.tick + 1);
    events.push(...ev);
    // healing over time (regeneration, potions) as the HP gained between ticks without being struck
    for (const u of s.units) if (u.side === 'ally') {
      const gain = u.hp - (hpBefore.get(u.id) ?? u.hp);
      const struck = ev.some((e) => e.k === 'hit' && e.target === u.id);
      if (gain > 0 && !struck) regen.set(u.id, (regen.get(u.id) ?? 0) + gain);
    }
    const act = boss.act;
    if (cur && (act !== cur || cur.phase === 'recover' || boss.state !== 'active') && !flushed.has(cur.instance!)) { flush(cur); flushed.add(cur.instance!); cur = null; }
    if (act?.sweep && act.phase === 'prep') cur = act;
    if (s.tick % 5 === 0) facing.push(Math.round((boss.facing * 180) / Math.PI) % 360);
    for (const u of s.units) if (u.side === 'ally' && u.state === 'active' && Math.hypot(u.pos.x - boss.pos.x, u.pos.y - boss.pos.y) <= 2.25 + 0.3 + 0.25) engaged.set(u.id, (engaged.get(u.id) ?? 0) + 1);
  }
  if (cur && !flushed.has(cur.instance!)) flush(cur);
  const windows = events.filter((e): e is Extract<CombatEvent, { k: 'vulnerable' }> => e.k === 'vulnerable' && e.res === 'open').map((e) => ({ from: e.t, until: e.until!, openers: e.openers }));
  const skillHits = events.filter((e): e is Extract<CombatEvent, { k: 'hit' }> => e.k === 'hit' && e.target === boss.id && Boolean(e.skill) && e.res !== 'clash')
    .map((e) => {
      const w = windows.find((x) => e.t >= x.from - 15 && e.t < x.until + 15) ?? null;
      const rel = !w ? 'none' as const : e.t < w.from ? 'before' as const : e.t < w.until ? 'inside' as const : 'after' as const;
      return { t: e.t, u: e.u, dmg: e.dmg, vuln: Boolean(e.vuln), window: w ? w.from : null, rel };
    });
  const minutes = Math.max(1, s.tick) * BALANCE.combat.tickMs / 60000;
  const assault = assaultMeasures(s.units, events, boss.id, windows);
  const dealt = s.units.filter((u) => u.side === 'ally').reduce((n, u) => n + u.stats.dmgDealt, 0);
  return {
    scenario, seed: init.seed, ticks: s.tick, outcome: s.outcome ?? null, contacts, attacks,
    clashes: events.filter((e): e is Extract<CombatEvent, { k: 'clash' }> => e.k === 'clash').map((e) => ({ u: e.u, res: e.res, errMs: e.errMs, ratio: e.ratio, at: e.at })),
    windows, refused: events.filter((e) => e.k === 'vulnerable' && e.res === 'refractory').length, skillHits,
    attention: events.filter((e): e is Extract<CombatEvent, { k: 'attention' }> => e.k === 'attention').map((e) => ({ t: e.t, target: e.target })),
    facing,
    ally: s.units.filter((u) => u.side === 'ally').map((u) => ({
      id: u.id, role: u.role, hp: u.hp, maxHp: u.maxHp, state: u.state, regen: Math.round(regen.get(u.id) ?? 0), dmgDealt: u.stats.dmgDealt, dmgTaken: u.stats.dmgTaken,
      clashFull: u.stats.clashFull ?? 0, clashPartial: u.stats.clashPartial ?? 0, clashFailed: u.stats.clashFailed ?? 0, vulnHits: u.stats.vulnHits ?? 0,
      engagedTicks: engaged.get(u.id) ?? 0,
    })),
    bossHp: [boss.hp, boss.maxHp], dps: Math.round(dealt / (minutes * 60)), assault,
  };
}

/** combat-1.8 measures from the units' records and the event stream (what happened, not what was planned). */
export function assaultMeasures(units: Unit[], events: CombatEvent[], bossId: string, windows: { from: number; until: number }[]): AssaultMeasures {
  const allies = units.filter((u) => u.side === 'ally');
  const sum = (k: keyof Unit['stats']) => allies.reduce((n, u) => n + ((u.stats[k] as number | undefined) ?? 0), 0);
  const conflicts: Record<string, number> = {};
  for (const u of allies) for (const [k, v] of Object.entries(u.stats.conflicts ?? {})) conflicts[k] = (conflicts[k] ?? 0) + v;
  const weaponOf = new Map(units.map((u) => [u.id, u.weaponType ?? '-']));
  const hits = events.filter((e): e is Extract<CombatEvent, { k: 'hit' }> => e.k === 'hit' && e.target === bossId && Boolean(e.skill) && e.res !== 'clash' && e.res !== 'met');
  const perTick = new Map<number, Set<string>>();
  const bySkill: Record<string, number> = {};
  const byWeapon: Record<string, number> = {};
  for (const h of hits) {
    (perTick.get(h.t) ?? perTick.set(h.t, new Set()).get(h.t)!).add(h.u);
    bySkill[h.skill!] = (bySkill[h.skill!] ?? 0) + 1;
    const w = weaponOf.get(h.u) ?? '-';
    byWeapon[w] = (byWeapon[w] ?? 0) + 1;
  }
  const sizes = [...perTick.values()].map((x) => x.size);
  const amp = hits.filter((h) => h.vuln);
  const inWin = (t: number) => windows.find((w) => t >= w.from && t < w.until);
  const winDmg = hits.filter((h) => inWin(h.t)).reduce((n, h) => n + h.dmg, 0);
  const bins = Array.from({ length: 6 }, () => 0);
  for (const h of hits) { const w = inWin(h.t); if (w) bins[Math.min(5, Math.floor((h.t - w.from) / 5))]!++; }
  const prepared = sum('assaultPrepared');
  const skillDmg = hits.reduce((n, h) => n + h.dmg, 0);
  return {
    prepared, anticipated: sum('assaultAnticipated'), preparedBeforeWindow: sum('preparedBeforeWindow'), commits: sum('assaultCommits'),
    cancels: sum('assaultCancels'), lapses: sum('assaultLapses'), cuts: sum('assaultCuts'),
    preMotionMs: prepared ? Math.round((sum('preMotionTicks') * BALANCE.combat.tickMs) / prepared) : 0,
    armedMs: prepared ? Math.round((sum('armedTicks') * BALANCE.combat.tickMs) / prepared) : 0,
    spaceWaitTicks: sum('spaceWaitTicks'), roomDenied: sum('roomDenied'), conflicts, altSkills: sum('altSkills'), interference: sum('interference'), obstructed: sum('obstructed'), lungesBlocked: sum('lungesBlocked'),
    avgLungeM: sum('assaultCommits') ? Math.round((sum('lungeM') / sum('assaultCommits')) * 100) / 100 : 0,
    simultaneousTicks: sizes.filter((n) => n >= 2).length, maxSimultaneous: Math.max(0, ...sizes), bySkill, byWeapon,
    amplifiedDmg: amp.reduce((n, h) => n + h.dmg, 0), dmgPerWindow: windows.length ? Math.round(winDmg / windows.length) : 0,
    missedWindows: windows.filter((w) => !amp.some((h) => h.t >= w.from && h.t < w.until)).length, impactBins: bins,
    dmgPerM2: sum('spaceM2') ? Math.round((skillDmg / sum('spaceM2')) * 10) / 10 : 0,
    takenPrep: sum('takenPrep'), takenExec: sum('takenExec'), takenPost: sum('takenPost'),
  };
}
