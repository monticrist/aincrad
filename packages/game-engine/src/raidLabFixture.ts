import { ATTRIBUTE_KEYS, FLOOR1_WAVE_ZONES, FLOOR1_ZONES, floor1Template, type Attributes, type OperationPlan } from '@aincrad/shared';
import {
  ABILITY_SHAPES, BALANCE, BOSS_PATTERNS, DEFAULT_DIRECTIVES, NPC_ADVENTURERS, SWORD_SKILLS, getEncounter, getItem, getMonster, weaponSkillFor,
  type DirectiveCategory,
} from '@aincrad/game-data';
import { adventurer } from './adventurers.ts';
import { BOSS_RULES_VERSION, type BossPlan } from './bossCombat.ts';
import { FLOW_RULES_VERSION, OCCUPANCY_RULES_VERSION } from './combatFlow.ts';
import { IMPACT_RULES_VERSION } from './impact.ts';
import { WITHDRAW_RULES_VERSION } from './occupancy.ts';
import { SPATIAL_RULES_VERSION } from './front.ts';
import { SWEEP_RULES_VERSION } from './sweep.ts';
import { ASSAULT_RULES_VERSION } from './assault.ts';
import { CALIBRATION_RULES_VERSION } from './calibration.ts';
import { GUARD_RULES_VERSION } from './guardClash.ts';
import { monsterCombatant, playerCombatant, type CombatInit, type CombatantInit } from './combat.ts';
import { maxHpFor } from './character.ts';
import type { Confidence } from './knowledge.ts';
import { OPERATION_RULES_VERSION } from './raidOperation.ts';

/** six NPCs: with the player a party of 7, the limit before A34 (kept for the recorded R1.6a trials) */
export const FULL_PARTY = ['npc-tank-1', 'npc-striker-1', 'npc-support-1', 'npc-tank-2', 'npc-striker-2', 'npc-support-2'];
/** five NPCs: with the player a full party under the current limit of 6 (A34) */
export const PARTY6 = ['npc-tank-1', 'npc-striker-1', 'npc-support-1', 'npc-tank-2', 'npc-striker-2'];

export interface BossTrial {
  parties: number;
  /** combat-1.9: false keeps the old boss (no raid health, no waves) for comparison */
  pacing?: boolean;
  /** an operation plan in place of the floor-1 template */
  plan?: OperationPlan;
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
  rules?: typeof BOSS_RULES_VERSION | typeof OPERATION_RULES_VERSION | typeof FLOW_RULES_VERSION | typeof OCCUPANCY_RULES_VERSION | typeof IMPACT_RULES_VERSION | typeof GUARD_RULES_VERSION | typeof WITHDRAW_RULES_VERSION | typeof SPATIAL_RULES_VERSION | typeof SWEEP_RULES_VERSION | typeof ASSAULT_RULES_VERSION | typeof CALIBRATION_RULES_VERSION;
  operation?: boolean;
  /** battlefield size: the floor-1 room (40 × 20) or a larger review room (60 × 40); positions and zones scale */
  field?: '40x20' | '60x40';
  /** the Sentinels and their summon (default on) */
  sentinels?: boolean;
  /** Sword Skill loadout of every ally: novice (proficiency 0: first technique only), experienced (proficiency 250) */
  loadout?: 'novice' | 'experienced';
  tactics?: Partial<Record<DirectiveCategory, string>>;
  /** battle length in ticks (default: the server's boss limit, 300 s); long experiments run 18–40 minutes */
  maxTicks?: number;
  /** laboratory instrument (combat-1.8 ablations, experiment H) */
  lab?: CombatInit['lab'];
  /**
   * weapon of each party's player character (the NPCs keep their own): one-handed sword (default), or thrusting
   * weapons (rapier and spear alternating by party) to compare compositions
   */
  playerWeapons?: 'sword' | 'thrust';
}

const shift = (a: Attributes, d: number) => Object.fromEntries(ATTRIBUTE_KEYS.map((k) => [k, Math.max(1, a[k] + d)])) as Attributes;

/** The floor-1 boss room as the server builds it (combat-1.0 snapshot, authored patterns, operation plan). */
export function bossRaid(o: BossTrial): CombatInit {
  const enc = getEncounter('f1-boss')!;
  const rules = o.rules ?? BOSS_RULES_VERSION;
  // combat-1.0 and later carry the attribute snapshot and the boss's authored patterns
  const snapshot = rules === BOSS_RULES_VERSION || rules === FLOW_RULES_VERSION || rules === OCCUPANCY_RULES_VERSION || rules === IMPACT_RULES_VERSION || rules === GUARD_RULES_VERSION || rules === WITHDRAW_RULES_VERSION || rules === SPATIAL_RULES_VERSION || rules === SWEEP_RULES_VERSION || rules === ASSAULT_RULES_VERSION || rules === CALIBRATION_RULES_VERSION;
  const big = o.field === '60x40';
  const field = big ? { w: 60, h: 40 } : { w: 40, h: 20 };
  // the larger room keeps the same layout, scaled (entrance west, boss east, centred)
  const sx = field.w / 40, sy = field.h / 20;
  const prof = o.loadout === 'novice' ? 0 : o.loadout === 'experienced' ? 250 : null;
  const npcs = o.npcs ?? ['npc-tank-1', 'npc-striker-1', 'npc-support-1'];
  const lv = o.level ?? 9;
  const d = o.competency ?? 0;
  const ids = 'ABCDEFGH'.slice(0, o.parties).split('');
  const combatants: CombatantInit[] = [];
  for (const [pi, pid] of ids.entries()) {
    // up to four parties in one column (as before); a larger raid in two columns of four, like the server (A34)
    const pos0 = (mi: number) => o.parties > 4
      ? { x: 2 + Math.floor(pi / 4) * 4.4 + (mi % 3) * 1.3, y: 1.5 + (pi % 4) * 4.6 + Math.floor(mi / 3) * 1.3 }
      : { x: 3 + (mi % 3) * 1.4, y: 2.5 + pi * 4.6 + Math.floor(mi / 3) * 1.2 };
    const pos = (mi: number) => { const p = pos0(mi); return big ? { x: p.x, y: p.y + (field.h - 20) / 2 } : p; };
    const weapon = getItem(o.playerWeapons === 'thrust' ? (pi % 2 ? 'ironSpear' : 'ironRapier') : 'ironSword')!.weapon!;
    const attributes = shift(Object.fromEntries(ATTRIBUTE_KEYS.map((k) => [k, BALANCE.creation.baseAttribute + 1])) as Attributes, d);
    // The historical Lv.9 comparison preset used endurance-only HP. Explicit levels use live growth.
    const maxHp = maxHpFor(o.level ?? 1, attributes);
    combatants.push(playerCombatant({
      id: `${pid}-p1`, nameKo: '플레이어', role: 'striker', partyId: pid, accountId: `acc-${pid}`, characterId: `ch-${pid}`, level: lv, hp: maxHp, maxHp,
      proficiency: prof ?? 100, attributes, weapon, armorDef: 2, potions: 3, retreatAt: 0.25,
      swordSkills: SWORD_SKILLS.filter((s) => s.weaponSkillId === weaponSkillFor(weapon.type) && s.unlockAt <= (prof ?? 100)),
    }, pos(0), { snapshot }));
    npcs.forEach((nid, i) => {
      const n0 = NPC_ADVENTURERS.find((x) => x.id === nid)!;
      const n = prof === null ? n0 : { ...n0, proficiency: prof };
      const a = adventurer(n);
      // The historical comparison keeps its whole roster on endurance-only HP.
      const hp = o.level == null ? maxHpFor(1, a.attributes) : a.hp;
      const base = playerCombatant({
        id: `${pid}-n${i}`, partyId: pid, nameKo: n.nameKo, role: a.role, level: a.level, proficiency: a.proficiency, hp, maxHp: hp,
        weapon: a.weapon, armorDef: a.armorDef, attributes: shift(a.attributes, d), swordSkills: a.skills, potions: 2, retreatAt: 0.2, characterId: '', accountId: '',
      }, pos(i + 1), { snapshot });
      // a loadout preset replaces the NPC's own techniques; its scripted timeline (written for them) is dropped
      combatants.push({ ...base, kind: 'npc', accountId: null, characterId: null, supplies: n.supplies, ...(prof === null ? { npcPlan: a.plan } : {}) });
    });
  }
  const hpScale = BALANCE.combat.monsterHpScale * (1 + BALANCE.raid.bossHpPerExtraParty * (o.parties - 1));
  // combat-1.9 raid pacing (raid health, guard waves through the inner passages); `pacing: false` measures without it
  const paced = rules === CALIBRATION_RULES_VERSION && o.pacing !== false && o.sentinels !== false;
  const zones = [...FLOOR1_ZONES, ...(paced ? FLOOR1_WAVE_ZONES : [])];
  let n = 0;
  for (const e of enc.enemies) for (let i = 0; i < e.count; i++) {
    const m = getMonster(e.monsterId)!;
    n++;
    if (!m.boss && o.sentinels === false) continue;
    const pos = m.boss ? { x: 34 * sx, y: 10 * sy } : { x: 29 * sx, y: (3 + ((n - 2) * 7) % 16) * sy };
    combatants.push(monsterCombatant(m, `e${n}`, pos, ABILITY_SHAPES, m.boss ? { hpScale, ...(snapshot ? { patterns: BOSS_PATTERNS[m.id] } : {}), raidPacing: paced } : {}));
  }
  const summonIds = o.sentinels === false ? [] : ['koboldLord', 'ruinKoboldSentinel'];
  const summons = Object.fromEntries(summonIds.map((id) => [id, monsterCombatant(getMonster(id)!, 'tmpl', { x: 0, y: 0 }, ABILITY_SHAPES)]));
  const knowledge: Record<string, Confidence> = {};
  if (o.knowledge && o.knowledge !== 'none') {
    for (const p of BOSS_PATTERNS.koboldLord!) knowledge[`monster:koboldLord:ability:${p.id}`] = o.knowledge;
  }
  return {
    floor: 1, rulesVersion: rules, seed: o.seed ?? 1, field, maxTicks: o.maxTicks ?? (paced ? BALANCE.combat.calibration.pacing.maxTicks : BALANCE.raid.bossMaxTicks), combatants, summons, knowledge,
    ...(o.lab ? { lab: o.lab } : {}),
    // combat-1.9: the player character leads its party (cohesion.ts)
    ...(rules === CALIBRATION_RULES_VERSION ? { partyLeaders: Object.fromEntries(ids.map((pid) => [pid, `${pid}-p1`])) } : {}),
    tactics: Object.fromEntries(ids.map((pid) => [pid, { ...DEFAULT_DIRECTIVES, ...o.tactics } as never])),
    ...(o.operation === false ? {} : { operation: { plan: o.plan ?? floor1Template(ids, { waves: paced }), zones: zones.map((z) => (big ? { ...z, x: z.x * sx, y: z.y * sy, radius: z.radius * Math.min(sx, sy) } : { ...z })), enemyClass: { koboldLord: 'boss' as const, ruinKoboldSentinel: 'add' as const } } }),
    ...(o.bossPlan ? { bossPlan: o.bossPlan } : {}),
  };
}

