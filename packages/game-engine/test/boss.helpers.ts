import { ATTRIBUTE_KEYS, FLOOR1_ZONES, floor1Template, type Attributes } from '@aincrad/shared';
import {
  ABILITY_SHAPES, BALANCE, BOSS_PATTERNS, DEFAULT_DIRECTIVES, NPC_ADVENTURERS, SWORD_SKILLS, getEncounter, getItem, getMonster, weaponSkillFor,
  type DirectiveCategory,
} from '@aincrad/game-data';
import { adventurer } from '../src/adventurers.ts';
import { BOSS_RULES_VERSION, type BossPlan } from '../src/bossCombat.ts';
import { FLOW_RULES_VERSION, OCCUPANCY_RULES_VERSION } from '../src/combatFlow.ts';
import { IMPACT_RULES_VERSION } from '../src/impact.ts';
import { WITHDRAW_RULES_VERSION } from '../src/occupancy.ts';
import { GUARD_RULES_VERSION } from '../src/guardClash.ts';
import { monsterCombatant, playerCombatant, type CombatInit, type CombatantInit } from '../src/combat.ts';
import { maxHpFor } from '../src/character.ts';
import type { Confidence } from '../src/knowledge.ts';
import { OPERATION_RULES_VERSION } from '../src/raidOperation.ts';

/** six NPCs: with the player a party of 7, the limit before A34 (kept for the recorded R1.6a trials) */
export const FULL_PARTY = ['npc-tank-1', 'npc-striker-1', 'npc-support-1', 'npc-tank-2', 'npc-striker-2', 'npc-support-2'];
/** five NPCs: with the player a full party under the current limit of 6 (A34) */
export const PARTY6 = ['npc-tank-1', 'npc-striker-1', 'npc-support-1', 'npc-tank-2', 'npc-striker-2'];

export interface BossTrial {
  parties: number;
  /** NPC members per party next to the player (party size = npcs + 1) */
  npcs?: string[];
  seed?: number;
  level?: number;
  /** attribute points added to (or taken from) every attribute of every ally */
  competency?: number;
  /** what the raid knows about the boss patterns */
  knowledge?: Confidence | 'none';
  bossPlan?: BossPlan;
  /** 'combat-0.9' runs the identical room under the previous rules (stagger-lock baseline) */
  rules?: typeof BOSS_RULES_VERSION | typeof OPERATION_RULES_VERSION | typeof FLOW_RULES_VERSION | typeof OCCUPANCY_RULES_VERSION | typeof IMPACT_RULES_VERSION | typeof GUARD_RULES_VERSION | typeof WITHDRAW_RULES_VERSION;
  operation?: boolean;
  tactics?: Partial<Record<DirectiveCategory, string>>;
}

const shift = (a: Attributes, d: number) => Object.fromEntries(ATTRIBUTE_KEYS.map((k) => [k, Math.max(1, a[k] + d)])) as Attributes;

/** The floor-1 boss room as the server builds it (combat-1.0 snapshot, authored patterns, operation plan). */
export function bossRaid(o: BossTrial): CombatInit {
  const enc = getEncounter('f1-boss')!;
  const rules = o.rules ?? BOSS_RULES_VERSION;
  // combat-1.0 and later carry the attribute snapshot and the boss's authored patterns
  const snapshot = rules === BOSS_RULES_VERSION || rules === FLOW_RULES_VERSION || rules === OCCUPANCY_RULES_VERSION || rules === IMPACT_RULES_VERSION || rules === GUARD_RULES_VERSION || rules === WITHDRAW_RULES_VERSION;
  const npcs = o.npcs ?? ['npc-tank-1', 'npc-striker-1', 'npc-support-1'];
  const lv = o.level ?? 9;
  const d = o.competency ?? 0;
  const ids = 'ABCDEFGH'.slice(0, o.parties).split('');
  const combatants: CombatantInit[] = [];
  for (const [pi, pid] of ids.entries()) {
    // up to four parties in one column (as before); a larger raid in two columns of four, like the server (A34)
    const pos = (mi: number) => o.parties > 4
      ? { x: 2 + Math.floor(pi / 4) * 4.4 + (mi % 3) * 1.3, y: 1.5 + (pi % 4) * 4.6 + Math.floor(mi / 3) * 1.3 }
      : { x: 3 + (mi % 3) * 1.4, y: 2.5 + pi * 4.6 + Math.floor(mi / 3) * 1.2 };
    const weapon = getItem('ironSword')!.weapon!;
    const attributes = shift(Object.fromEntries(ATTRIBUTE_KEYS.map((k) => [k, BALANCE.creation.baseAttribute + 1])) as Attributes, d);
    const maxHp = maxHpFor(lv, attributes);
    combatants.push(playerCombatant({
      id: `${pid}-p1`, nameKo: '플레이어', role: 'striker', partyId: pid, accountId: `acc-${pid}`, characterId: `ch-${pid}`, level: lv, hp: maxHp, maxHp,
      proficiency: 100, attributes, weapon, armorDef: 2, potions: 3, retreatAt: 0.25,
      swordSkills: SWORD_SKILLS.filter((s) => s.weaponSkillId === weaponSkillFor(weapon.type) && s.unlockAt <= 100),
    }, pos(0), { snapshot }));
    npcs.forEach((nid, i) => {
      const n = NPC_ADVENTURERS.find((x) => x.id === nid)!;
      const a = adventurer(n);
      const base = playerCombatant({
        id: `${pid}-n${i}`, partyId: pid, nameKo: n.nameKo, role: a.role, level: a.level, proficiency: a.proficiency, hp: a.hp, maxHp: a.hp,
        weapon: a.weapon, armorDef: a.armorDef, attributes: shift(a.attributes, d), swordSkills: a.skills, potions: 2, retreatAt: 0.2, characterId: '', accountId: '',
      }, pos(i + 1), { snapshot });
      combatants.push({ ...base, kind: 'npc', accountId: null, characterId: null, supplies: n.supplies, npcPlan: a.plan });
    });
  }
  const hpScale = BALANCE.combat.monsterHpScale * (1 + BALANCE.raid.bossHpPerExtraParty * (o.parties - 1));
  let n = 0;
  for (const e of enc.enemies) for (let i = 0; i < e.count; i++) {
    const m = getMonster(e.monsterId)!;
    n++;
    const pos = m.boss ? { x: 34, y: 10 } : { x: 29, y: 3 + ((n - 2) * 7) % 16 };
    combatants.push(monsterCombatant(m, `e${n}`, pos, ABILITY_SHAPES, m.boss ? { hpScale, ...(snapshot ? { patterns: BOSS_PATTERNS[m.id] } : {}) } : {}));
  }
  const summonIds = ['koboldLord', 'ruinKoboldSentinel'];
  const summons = Object.fromEntries(summonIds.map((id) => [id, monsterCombatant(getMonster(id)!, 'tmpl', { x: 0, y: 0 }, ABILITY_SHAPES)]));
  const knowledge: Record<string, Confidence> = {};
  if (o.knowledge && o.knowledge !== 'none') {
    for (const p of BOSS_PATTERNS.koboldLord!) knowledge[`monster:koboldLord:ability:${p.id}`] = o.knowledge;
  }
  return {
    floor: 1, rulesVersion: rules, seed: o.seed ?? 1, field: { w: 40, h: 20 }, maxTicks: BALANCE.raid.bossMaxTicks, combatants, summons, knowledge,
    tactics: Object.fromEntries(ids.map((pid) => [pid, { ...DEFAULT_DIRECTIVES, ...o.tactics } as never])),
    ...(o.operation === false ? {} : { operation: { plan: floor1Template(ids), zones: [...FLOOR1_ZONES], enemyClass: { koboldLord: 'boss' as const, ruinKoboldSentinel: 'add' as const } } }),
    ...(o.bossPlan ? { bossPlan: o.bossPlan } : {}),
  };
}

/** Per-battle boss-combat metrics from the authoritative event stream. */
export function bossMetrics(init: CombatInit, r: { events: any[]; state: any }) {
  const boss = r.state.units.find((u: any) => u.monsterId === 'koboldLord');
  const ev = r.events;
  const count = (f: (e: any) => boolean) => ev.filter(f).length;
  const tele = ev.filter((e) => e.k === 'telegraph' && e.u === boss.id);
  const byPattern: Record<string, { n: number; hits: number; victims: number[] }> = {};
  for (const t of tele) byPattern[t.ability] ??= { n: 0, hits: 0, victims: [] };
  for (const t of tele) {
    const hits = ev.filter((e) => e.k === 'hit' && e.u === boss.id && e.ability === t.ability && e.t === t.until).length;
    byPattern[t.ability]!.n++;
    byPattern[t.ability]!.hits += hits;
    byPattern[t.ability]!.victims.push(hits);
  }
  let staggerTicks = 0;
  for (const s of ev.filter((e) => e.k === 'stagger' && e.u === boss.id)) staggerTicks += s.until - s.t;
  const allies = r.state.units.filter((u: any) => u.side === 'ally');
  const sum = (k: string) => allies.reduce((n: number, u: any) => n + (u.stats[k] ?? 0), 0);
  const end = ev.find((e) => e.k === 'end');
  // damage dealt to the boss by its state: a major stagger, an ordinary recovery, or normal combat
  const majors = ev.filter((e) => e.k === 'stagger' && e.u === boss.id && e.kind === 'major').map((e) => [e.t, e.until]);
  const recovers = ev.filter((e) => e.k === 'recover' && e.u === boss.id).map((e) => [e.t, e.until]);
  const within = (t: number, xs: number[][]) => xs.some(([a, b]) => t >= a! && t < b!);
  const dmgByState = { normal: 0, recovery: 0, major: 0 };
  for (const e of ev) if (e.k === 'hit' && e.target === boss.id) {
    dmgByState[within(e.t, majors) ? 'major' : within(e.t, recovers) ? 'recovery' : 'normal'] += e.dmg;
  }
  return {
    dmgByState,
    outcome: end?.outcome, ticks: end?.t ?? null,
    bossHpLeft: Math.round((boss.hp / boss.maxHp) * 100),
    staggers: count((e) => e.k === 'stagger' && e.u === boss.id),
    flinch: count((e) => e.k === 'stagger' && e.u === boss.id && e.kind === 'flinch'),
    major: count((e) => e.k === 'stagger' && e.u === boss.id && e.kind === 'major'),
    staggerShare: end ? staggerTicks / end.t : 0,
    telegraphs: tele.length, byPattern,
    bossHitsLanded: count((e) => e.k === 'hit' && e.u === boss.id),
    parryFull: count((e) => e.k === 'parryResolve' && e.res === 'full'),
    parryPartial: count((e) => e.k === 'parryResolve' && e.res === 'partial'),
    parryFailed: count((e) => e.k === 'parryResolve' && e.res === 'failed'),
    parryNone: count((e) => e.k === 'parryResolve' && e.res === 'none'),
    /** damage the signature attack dealt per instance, by how the parry went */
    signatureDmg: Object.fromEntries(['full', 'partial', 'failed', 'none'].map((res) => {
      const xs = ev.filter((e) => e.k === 'parryResolve' && e.res === res).map((p) => ev.filter((h) => h.k === 'hit' && h.u === boss.id && h.t === p.t && h.ability === p.ability).reduce((n, h) => n + h.dmg, 0));
      return [res, xs];
    })),
    wideVictims: tele.filter((t) => t.ability === 'lordCleave' || t.ability === 'lordSweep').map((t) => ev.filter((e) => e.k === 'hit' && e.u === boss.id && e.ability === t.ability && e.t === t.until).length),
    wideDmg: ev.filter((e) => e.k === 'hit' && e.u === boss.id && (e.ability === 'lordCleave' || e.ability === 'lordSweep')).reduce((n, e) => n + e.dmg, 0),
    parryAttempts: sum('parryAttempts'), parrySuccesses: sum('parrySuccesses'), mitigated: sum('impactMitigated'),
    mistimed: count((e) => e.k === 'parry' && e.res === 'mistimed'), aborts: count((e) => e.k === 'parry' && e.res === 'abort'),
    counterStagger: count((e) => e.k === 'counter' && e.res === 'stagger'), counterLate: count((e) => e.k === 'counter' && e.res === 'late'),
    counterWindows: count((e) => e.k === 'counterWindow'),
    evades: sum('evadeDecisions'), dodges: sum('dodges'),
    down: allies.filter((u: any) => u.state === 'down').length, allies: allies.length,
    dmgTaken: sum('dmgTaken'), skills: sum('skillsUsed'),
  };
}

export interface DuelAlly { id: string; item?: string; role?: 'tank' | 'striker' | 'support'; at: { x: number; y: number }; competency?: number; proficiency?: number }

/**
 * A controlled room: the floor-1 boss alone at (20, 10) using only the given authored patterns (forced: high weight,
 * no warm-up, one target is enough), against hand-placed players of party A. For isolating one mechanic per test.
 */
export function bossDuel(o: {
  allies: DuelAlly[]; patterns: string[]; seed?: number; knowledge?: Confidence | 'none'; bossPlan?: BossPlan;
  tactics?: Partial<Record<DirectiveCategory, string>>; cooldownMs?: number; maxTicks?: number;
  rules?: typeof BOSS_RULES_VERSION | typeof FLOW_RULES_VERSION | typeof OCCUPANCY_RULES_VERSION | typeof IMPACT_RULES_VERSION | typeof GUARD_RULES_VERSION | typeof WITHDRAW_RULES_VERSION;
}): CombatInit {
  const lv = 9;
  const combatants: CombatantInit[] = o.allies.map((a) => {
    const weapon = getItem(a.item ?? 'ironSword')!.weapon!;
    const attributes = shift(Object.fromEntries(ATTRIBUTE_KEYS.map((k) => [k, BALANCE.creation.baseAttribute + 1])) as Attributes, a.competency ?? 0);
    const maxHp = maxHpFor(lv, attributes) * 4;
    return playerCombatant({
      id: a.id, nameKo: a.id, role: a.role ?? 'striker', partyId: 'A', accountId: `acc-${a.id}`, characterId: `ch-${a.id}`, level: lv, hp: maxHp, maxHp,
      proficiency: a.proficiency ?? 100, attributes, weapon, armorDef: 2, potions: 0, retreatAt: 0.05,
      swordSkills: SWORD_SKILLS.filter((s) => s.weaponSkillId === weaponSkillFor(weapon.type) && s.unlockAt <= (a.proficiency ?? 100)),
    }, a.at, { snapshot: true });
  });
  const lord = getMonster('koboldLord')!;
  const patterns = BOSS_PATTERNS.koboldLord!.filter((p) => o.patterns.includes(p.id))
    .map((p) => ({ ...p, weight: 1e6, firstAfterMs: 0, minTargets: 1, phases: undefined, cooldownMs: o.cooldownMs ?? p.cooldownMs }));
  combatants.push(monsterCombatant(lord, 'e1', { x: 20, y: 10 }, ABILITY_SHAPES, { hpScale: 40, patterns }));
  const knowledge: Record<string, Confidence> = {};
  if (o.knowledge && o.knowledge !== 'none') for (const p of BOSS_PATTERNS.koboldLord!) knowledge[`monster:koboldLord:ability:${p.id}`] = o.knowledge;
  return {
    floor: 1, rulesVersion: o.rules ?? BOSS_RULES_VERSION, seed: o.seed ?? 1, field: { w: 40, h: 20 }, maxTicks: o.maxTicks ?? 600, combatants, summons: {}, knowledge,
    tactics: { A: { ...DEFAULT_DIRECTIVES, ...o.tactics } as never }, ...(o.bossPlan ? { bossPlan: o.bossPlan } : {}),
  };
}

/** Points on a circle around the duel boss (angle in degrees, 180 = west, facing the allies' side). */
export const around = (deg: number, r = 1.3) => ({ x: 20 + Math.cos((deg * Math.PI) / 180) * r, y: 10 + Math.sin((deg * Math.PI) / 180) * r });
