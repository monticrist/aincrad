import { describe, expect, it } from 'vitest';
import { BALANCE, HUNTING_AREAS, NPC_ADVENTURERS } from '@aincrad/game-data';
import { ATTRIBUTE_KEYS } from '@aincrad/shared';
import { STARTING_POLICY, npcAlly, npcCombatant, playerCombatant, simulateHunting, strainPercent, weakened, type HuntState, type PlayerCombatInput } from '../src/index.ts';
import { liveState } from './hunting-helpers.ts';

/** A88: whoever is strained is weaker in everything, by a share that grows exponentially. */
const PSY = BALANCE.psyche, FOREST = HUNTING_AREAS['f1-horunka-forest']!, OPEN = { ...STARTING_POLICY, breakAt: null };
const hunter = (stress: number, extra: Partial<HuntState> = {}): HuntState => ({
  ...liveState({ level: 5, prof: 120, weapon: 'ironSword', armorDef: 3, potions: 5 }), familiarity: { patterns: {}, weapons: {}, psyche: { stress } }, ...extra });
/** kills for each quarter of a minute spent hunting, in many short hunts that stay about as strained as they begin */
function pace(mk: () => HuntState, n = 90) {
  let kills = 0, bouts = 0;
  for (let i = 1; i <= n; i++) {
    const r = simulateHunting(mk(), FOREST, OPEN, 16, i * 7919);
    kills += Object.values(r.kills).reduce((a, b) => a + b, 0); bouts += r.camp.hunted;
  }
  return kills / bouts;
}

describe('what stress takes (A88)', () => {
  it('is nothing for a calm mind and about twice as much every fifteen points from there', () => {
    expect([0, 10, 15].map(strainPercent)).toEqual([0, 0, 0]);
    const at = [30, 45, 60, 75, 90].map(strainPercent);
    for (let i = 1; i < at.length; i++) expect(at[i]!).toBeGreaterThan(at[i - 1]! * 1.8);
    // steeper and steeper: the last steps cost more than all before them
    expect(at[4]! - at[3]!).toBeGreaterThan(at[3]!);
    expect(strainPercent(PSY.max)).toBe(Math.round(100 * PSY.weakness.most));
    expect(strainPercent(500)).toBe(strainPercent(PSY.max));
  });

  it('is taken from every attribute alike, and nothing at all is the very same', () => {
    const a = hunter(0).attributes;
    expect(weakened(a, 0)).toBe(a);
    for (const key of ATTRIBUTE_KEYS) expect(weakened(a, 20)[key]).toBeCloseTo(a[key] * 0.8);
  });

  it('makes a strained hunter slower to win, in hunts that began under it', () => {
    expect(pace(() => hunter(85))).toBeLessThan(pace(() => hunter(0)) * 0.9);
    const before = { combatRules: 'hunt-3' };
    expect(pace(() => hunter(85, before))).toBeGreaterThan(pace(() => hunter(0, before)) * 0.93);
  });

  it('is never lasting: what the hunter has learnt and its HP are not touched', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const s = hunter(85), r = simulateHunting(s, FOREST, OPEN, 20, seed * 31);
      for (const key of ATTRIBUTE_KEYS) expect(r.state.attributes[key]).toBeGreaterThanOrEqual(s.attributes[key]);
      expect(r.state.maxHp).toBeGreaterThanOrEqual(s.maxHp);
    }
  });

  it('comes out the same however often the hunt is settled', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const mk = () => hunter(70, { party: { role: 'striker', leader: true, allies: [ally(40)] } });
      const whole = simulateHunting(mk(), FOREST, OPEN, 60, seed * 977);
      let cut = simulateHunting(mk(), FOREST, OPEN, 1, seed * 977);
      for (let i = 1; i < 60 && cut.outcome === 'continue'; i++) cut = simulateHunting(cut.state, FOREST, OPEN, 1, cut.rngState);
      expect(cut.state).toEqual(whole.state);
    }
  });

  const npc = NPC_ADVENTURERS.find((n) => n.id === 'npc-striker-1')!;
  /** somebody who is no hired companion never asks for a rest, however strained */
  const ally = (stress: number) => { const a = structuredClone(npcAlly(npc)); return { ...a, kind: 'player' as const, mind: { ...a.mind!, stress } }; };
  it('goes for those who hunt along as well', () => {
    const beside = (stress: number) => () => hunter(0, { party: { role: 'striker', leader: true, allies: [ally(stress)] } });
    expect(pace(beside(100))).toBeLessThan(pace(beside(0)) * 0.95);
  });

  it('comes along into a battle, as it was when that began', () => {
    const s = hunter(0), at = { x: 1, y: 1 };
    const fighter = (stress?: number) => playerCombatant({ id: 'a1', nameKo: '', role: 'striker', partyId: 'p', accountId: '', characterId: '', level: 5, hp: 80, maxHp: 80,
      attributes: s.attributes, weapon: s.weapon, proficiency: 120, armorDef: 3, swordSkills: [], spares: [], potions: 0, retreatAt: 0.2, ...(stress !== undefined && { stress }) } satisfies PlayerCombatInput,
      at, { snapshot: true });
    const fresh = fighter(), worn = fighter(75), k = 1 - strainPercent(75) / 100;
    expect(fighter(0)).toEqual(fresh);
    expect(worn.atk).toBeCloseTo(fresh.atk * k);
    expect(worn.def - BALANCE.hunting.baseDef).toBeCloseTo((fresh.def - BALANCE.hunting.baseDef) * k);
    expect(worn.hands!.at(-1)!.atk).toBeCloseTo(fresh.hands!.at(-1)!.atk * k);
    expect(worn.attributes).toEqual(weakened(s.attributes, strainPercent(75)));
    expect(worn.intervalMs).toBeGreaterThan(fresh.intervalMs);
    expect(worn).toMatchObject({ hp: fresh.hp, maxHp: fresh.maxHp });
    expect(npcCombatant(npc, 'a2', 'p', at).atk).toBeGreaterThan(0);
  });
});
