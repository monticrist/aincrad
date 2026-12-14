import { ATTRIBUTE_KEYS, type Attributes } from '@aincrad/shared';
import { ABILITY_SHAPES, BALANCE, DEFAULT_DIRECTIVES, NPC_ADVENTURERS, SWORD_SKILLS, getEncounter, getItem, getMonster, weaponSkillFor, type DirectiveCategory } from '@aincrad/game-data';
import { COMBAT_RULES_VERSION, monsterCombatant, npcCombatant, playerCombatant, type CombatInit } from '../src/combat.ts';
import type { Confidence } from '../src/knowledge.ts';
import { maxHpFor } from '../src/character.ts';

export function party(encounterId: string, opts: { seed?: number; npcs?: string[]; tactics?: Partial<Record<DirectiveCategory, string>>; knowledge?: Record<string, Confidence>; level?: number; retreatAt?: number } = {}): CombatInit {
  const enc = getEncounter(encounterId)!;
  const npcs = opts.npcs ?? ['npc-tank-1', 'npc-striker-1', 'npc-support-1'];
  const weapon = getItem('ironSword')!.weapon!;
  const lv = opts.level ?? enc.level + 1;
  const attributes = Object.fromEntries(ATTRIBUTE_KEYS.map((k) => [k, BALANCE.creation.baseAttribute + 1])) as Attributes;
  const maxHp = maxHpFor(lv, attributes);
  const proficiency = 100;
  const skills = SWORD_SKILLS.filter((s) => s.weaponSkillId === weaponSkillFor(weapon.type) && s.unlockAt <= proficiency);
  const combatants = [
    playerCombatant({
      id: 'p1', nameKo: '플레이어', role: 'striker', partyId: 'A', accountId: 'acc', characterId: 'ch', level: lv, hp: maxHp, maxHp, proficiency, attributes,
      weapon, armorDef: 2, swordSkills: skills, potions: 3, retreatAt: opts.retreatAt ?? 0.25,
    }, { x: 5, y: 10 }),
    ...npcs.map((id, i) => npcCombatant(NPC_ADVENTURERS.find((n) => n.id === id)!, `n${i}`, 'A', { x: 3 + i, y: 7 + i * 2 })),
  ];
  let n = 0;
  for (const e of enc.enemies) for (let i = 0; i < e.count; i++) {
    combatants.push(monsterCombatant(getMonster(e.monsterId)!, `e${++n}`, { x: 30 + (n % 3) * 2, y: 6 + n * 2 }, ABILITY_SHAPES));
  }
  const summons = Object.fromEntries(enc.enemies.map((e) => [e.monsterId, monsterCombatant(getMonster(e.monsterId)!, 'tmpl', { x: 0, y: 0 }, ABILITY_SHAPES)]));
  return {
    rulesVersion: COMBAT_RULES_VERSION, seed: opts.seed ?? 1, field: { w: 40, h: 20 }, maxTicks: 1800, combatants,
    tactics: { A: { ...DEFAULT_DIRECTIVES, ...opts.tactics } as never }, knowledge: opts.knowledge ?? {}, summons,
  };
}

/** A raid of `parties` identical parties (A, B, …) against a boss encounter, scaled like the server does. */
export function raid(encounterId: string, parties: number, opts: { seed?: number; level?: number; tactics?: Partial<Record<DirectiveCategory, string>>; knowledge?: Record<string, Confidence> } = {}): CombatInit {
  const base = party(encounterId, opts);
  const enc = getEncounter(encounterId)!;
  const ids = 'ABCD'.slice(0, parties).split('');
  const allies = base.combatants.filter((c) => c.side === 'ally');
  const combatants: CombatInit['combatants'] = ids.flatMap((pid, pi) => allies.map((c) => ({ ...structuredClone(c), id: `${pid}-${c.id}`, partyId: pid, pos: { x: c.pos.x + (pi % 2) * 2, y: (c.pos.y + pi * 4.5) % 19 } })));
  const R = BALANCE.raid;
  const hpScale = BALANCE.combat.monsterHpScale * (1 + R.bossHpPerExtraParty * (parties - 1));
  let n = 0;
  for (const e of enc.enemies) for (let i = 0; i < e.count; i++) {
    const m = getMonster(e.monsterId)!;
    combatants.push(monsterCombatant(m, `e${++n}`, { x: 32 + (n % 2) * 2, y: 4 + n * 3 }, ABILITY_SHAPES, m.boss ? { hpScale } : {}));
  }
  const summonIds = new Set([...enc.enemies.map((e) => e.monsterId), ...enc.enemies.flatMap((e) => getMonster(e.monsterId)!.phases?.flatMap((p) => p.summon ? [p.summon.monsterId] : []) ?? [])]);
  const summons = Object.fromEntries([...summonIds].map((id) => [id, monsterCombatant(getMonster(id)!, 'tmpl', { x: 0, y: 0 }, ABILITY_SHAPES)]));
  return { ...base, maxTicks: R.bossMaxTicks, combatants, summons, tactics: Object.fromEntries(ids.map((pid) => [pid, { ...DEFAULT_DIRECTIVES, ...opts.tactics } as never])) };
}
