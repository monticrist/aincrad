import { ABILITY_SHAPES, BALANCE, BOSS_PATTERNS, DEFAULT_DIRECTIVES, NPC_ADVENTURERS, getMonster } from '@aincrad/game-data';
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
export type IllfangScenario = 'lethal' | 'clash' | 'ordered' | 'evadeFirst' | 'counter' | 'window' | 'rotation' | 'failedRotation' | 'spin' | 'raid48';
export const ILLFANG_SCENARIOS: readonly IllfangScenario[] = ['lethal', 'clash', 'ordered', 'evadeFirst', 'counter', 'window', 'rotation', 'failedRotation', 'spin', 'raid48'];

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

function room(combatants: CombatantInit[], lab: CombatInit['lab'], seed: number, maxTicks: number): CombatInit {
  const m = getMonster('koboldLord')!;
  const boss = monsterCombatant(m, 'e1', { ...BOSS_AT }, ABILITY_SHAPES, { hpScale: BALANCE.combat.monsterHpScale, patterns: BOSS_PATTERNS.koboldLord });
  const parties = [...new Set(combatants.map((c) => c.partyId!))];
  return {
    floor: 1, rulesVersion: SWEEP_RULES_VERSION, seed, field: { w: 32, h: 20 }, maxTicks, combatants: [...combatants, boss], summons: {},
    knowledge: Object.fromEntries(BOSS_PATTERNS.koboldLord!.map((p) => [`monster:koboldLord:ability:${p.id}`, 'observed' as const])),
    tactics: Object.fromEntries(parties.map((p) => [p, { ...DEFAULT_DIRECTIVES } as never])),
    ...(lab ? { lab } : {}),
  };
}

const STRIKER = 'npc-striker-1';
const DEFENDER = 'npc-tank-1';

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
  }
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
    bossHp: [boss.hp, boss.maxHp], dps: Math.round(dealt / (minutes * 60)),
  };
}
