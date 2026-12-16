import { ATTRIBUTE_KEYS, FLOOR1_ZONES, floor1Template, type Attributes } from '@aincrad/shared';
import {
  ABILITY_SHAPES, BALANCE, BOSS_PATTERNS, DEFAULT_DIRECTIVES, NPC_ADVENTURERS, SWORD_SKILLS, getEncounter, getItem, getMonster, weaponSkillFor,
  type DirectiveCategory,
} from '@aincrad/game-data';
import { adventurer } from './adventurers.ts';
import { BOSS_RULES_VERSION, type BossPlan } from './bossCombat.ts';
import { FLOW_RULES_VERSION, OCCUPANCY_RULES_VERSION } from './combatFlow.ts';
import { IMPACT_RULES_VERSION } from './impact.ts';
import { WITHDRAW_RULES_VERSION } from './occupancy.ts';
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

