import { BALANCE, getMonster, playerAttack, weaponSkillFor } from '@aincrad/game-data';
import type { Attributes, WeaponType } from '@aincrad/shared';
import type { CombatEvent, CombatState } from './combat.ts';
import { learnAttack, learnRegeneration, type AttackFamiliarity } from './familiarity.ts';
import { FieldPractice, challengeFor, fieldGrowthScale, fieldLimits } from './practice.ts';
import { proficiencyStat, statsAtFloor } from './opponent.ts';
import { gainFieldProficiency } from './proficiency.ts';
import type { HuntSkill } from './hunting.ts';

/** Settle once, from the authoritative complete event stream. Watching a replay grants nothing. */
export function battlePractice(state: CombatState, events: CombatEvent[], unitId: string, floor: number,
  initial: Attributes, learned: AttackFamiliarity, slotted?: HuntSkill, growthVersion?: 2,
  /** the weapon it entered with: what it does after that one broke (A58) teaches nothing about it */ entered?: WeaponType) {
  const attributes = { ...initial };
  let familiarity = structuredClone(learned);
  const unit = state.units.find((u) => u.id === unitId);
  const weapon = unit && (entered ?? unit.weaponType);
  let broke = false;
  const growth = fieldGrowthScale(floor, unit?.level ?? floor);
  if (!unit || !weapon) return { attributes, familiarity, skill: undefined }; // prior rules
  const skill = slotted?.id === weaponSkillFor(weapon) ? { ...slotted } : undefined;
  const opponents = new Map<string, FieldPractice>();
  const telegraphs = new Map<string, string>();
  for (const u of state.units) {
    const mon = u.monsterId && getMonster(u.monsterId);
    if (mon) opponents.set(u.id, new FieldPractice({ ...mon, stats: statsAtFloor(mon.stats, floor) }));
  }
  const cap = fieldLimits(floor).familiarity;
  for (const e of events) {
    if (e.k === 'broke' && e.u === unitId) broke = true;
    if (e.k === 'telegraph') telegraphs.set(e.u, e.ability);
    if (e.k === 'switch' && (e.u === unitId || e.partner === unitId)) opponents.get(e.target)?.add('cooperation');
    if (e.k === 'prep' && !broke && e.u === unitId && e.target && (e.act === 'skill' || e.act === 'attack')) {
      const opponent = opponents.get(e.target);
      if (opponent) familiarity = learnAttack(familiarity, {
        side: 'use', attack: e.pattern ? { weapon, pattern: e.pattern } : playerAttack(weapon, e.skill), swordSkillId: e.skill,
      }, attributes.observation, growth, cap, undefined, opponent.monster.stats);
    }
    if (e.k !== 'hit' && e.k !== 'avoid') continue;
    if (e.k === 'hit' && e.dot) continue; // wounds are not additional actions
    if (e.u === unitId && e.k === 'hit') {
      const p = opponents.get(e.target);
      p?.hit(e.skill);
      if (e.res === 'punish') p?.add('judgment');
      if (p && skill && !broke) {
        const gain = gainFieldProficiency(proficiencyStat(p.monster.stats), {
          current: skill.proficiency, recent: skill.recent, challenge: growth,
          base: e.skill ? BALANCE.hunting.profPerSwordSkill : BALANCE.hunting.profPerHit,
          context: `hunt:${p.monster.id}${e.skill ? ':ss' : ''}`,
          aptitude: 1 + 0.01 * (initial.skillExecution - BALANCE.creation.baseAttribute),
        });
        skill.proficiency = gain.proficiency;
        skill.recent = gain.recent;
      }
    }
    if (e.target !== unitId || e.res === 'miss' || e.res === 'blocked' || e.res === 'punish') continue;
    const p = opponents.get(e.u);
    if (!p) continue;
    const m = p.monster;
    if (!growthVersion && e.k === 'hit' && e.dmg > 0) {
      familiarity.regeneration = learnRegeneration(familiarity.regeneration, e.dmg, challengeFor(m) * growth, cap);
    }
    const id = e.k === 'hit' ? e.ability : e.res === 'dodge' ? telegraphs.get(e.u) : undefined;
    const attack = id ? [...m.abilities, ...(m.phases ?? []).flatMap((ph) => ph.abilities ?? [])].find((a) => a.id === id)?.attack : m.attack;
    if (attack) familiarity = learnAttack(familiarity, { side: 'face', attack }, attributes.observation, growth, cap, m.sprite, m.stats);
    p.defend(attack?.pattern, e.res === 'clash' || e.res === 'met' ? 'hit' : e.res === 'deflect' ? 'parry' : e.res, e.k === 'hit' ? e.dmg : 0);
  }
  // The live simulation has exact pre-hit HP, including fractional healing and potions.
  if (growthVersion && unit.regeneration) familiarity.regeneration = { ...unit.regeneration };
  for (const p of opponents.values()) p.apply(attributes, familiarity, floor, unit.level);
  return { attributes, familiarity, skill };
}
