import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BALANCE, HUNTING_AREAS, NPC_ADVENTURERS, shopWeapon } from '@aincrad/game-data';
import { STARTING_POLICY, npcAlly, simulateHunting, type HuntResult, type HuntState, type HuntingPolicy } from '../src/index.ts';
import { liveState } from './hunting-helpers.ts';

/**
 * A hunt is settled several times a minute while its screen is open and every five minutes while nobody looks. Whatever it is
 * cut into, it has to come to the same, or looking at a hunt would change it.
 */
const TEAM = ['npc-tank-1', 'npc-support-1', 'npc-striker-1', 'npc-tank-2', 'npc-striker-2'].map((id) => npcAlly(NPC_ADVENTURERS.find((n) => n.id === id)!));
const HOUR = 3600 / BALANCE.hunting.boutSeconds;
const hunters = (size: number, tired = 0): HuntState => ({
  ...liveState({ level: 8, weapon: shopWeapon('oneHandedSword', 1).id, prof: 200, armorDef: BALANCE.gear.firstArmor, potions: 5 }),
  ...(size > 1 && { party: { role: 'striker', leader: true, allies: TEAM.slice(0, size - 1).map((a) => ({ ...a, mind: { ...a.mind!, stress: tired } })) } }),
});

/** what a hunt leaves behind, added up over the passes it was settled in */
function settle(start: HuntState, areaId: string, policy: HuntingPolicy, every: number, seed: number) {
  const sum = { kills: 0, col: 0, xp: 0, potions: 0, damage: [0, 0], left: [] as string[], breaks: 0, bouts: 0 };
  let state = start, rngState = seed, outcome: HuntResult['outcome'] = 'continue';
  while (sum.bouts < HOUR && outcome === 'continue') {
    const r = simulateHunting(state, HUNTING_AREAS[areaId]!, policy, Math.min(every, HOUR - sum.bouts), rngState);
    ({ state, rngState, outcome } = r);
    sum.kills += Object.values(r.kills).reduce((a, b) => a + b, 0);
    sum.col += r.col; sum.xp += r.xpGained; sum.potions += r.potionsUsed; sum.bouts += r.boutsUsed;
    sum.damage = [sum.damage[0]! + r.damageTaken, sum.damage[1]! + r.allyDamageTaken];
    sum.left.push(...r.left); sum.breaks += r.camp.breaks;
  }
  return { ...sum, state, rngState, outcome };
}

describe('a hunt comes to the same however often it is settled', () => {
  const GROUNDS = ['f1-west-field', 'f1-barren-terrace', 'f1-labyrinth-halls'];
  it.each([1, 3, 6])('%i hunting, with camp breaks and without', (size) => {
    let breaks = 0, left = 0;
    for (const [n, areaId] of GROUNDS.entries()) for (const breakAt of [undefined, null]) {
      const start = hunters(size, BALANCE.psyche.npcRestAbove - 10), policy = { ...STARTING_POLICY, breakAt }, seed = 7919 * (n + 1);
      const whole = settle(start, areaId, policy, HOUR, seed);
      for (const every of [1, 20]) expect(settle(start, areaId, policy, every, seed), `${areaId}, ${breakAt === null ? 'no breaks' : 'breaks'}, every ${every} bouts`).toEqual(whole);
      breaks += whole.breaks; left += whole.left.length;
    }
    // Only worth something if the parties did tire on the way: some made camp, and some went home where there was to be no camp.
    if (size > 1) { expect(breaks).toBeGreaterThan(0); expect(left).toBeGreaterThan(0); }
  }, 60_000);
});

/**
 * The first floor was once measured by rules no hunt was played by, and came out several times deadlier than the tables said.
 * These hold it to what the tables promise, by the rules the server gives every hunt.
 */
describe('what the first floor comes to', () => {
  /** hours spent hunting, one hunt after another; whoever dies is replaced */
  const spend = (start: HuntState, areaId: string, hours: number) => {
    let col = 0, deaths = 0;
    for (let h = 1; h <= hours; h++) { const r = settle(start, areaId, STARTING_POLICY, HOUR, h * 104729); col += r.col; deaths += +(r.outcome === 'dead'); }
    return { col: col / hours, deaths };
  };
  it('lets a hunter of the fitting level live outside the labyrinth, alone', () => {
    const lone = liveState({ level: 5, weapon: shopWeapon('oneHandedSword', 1).id, prof: 120, armorDef: BALANCE.gear.firstArmor, potions: 5 });
    const grounds = Object.values(HUNTING_AREAS).filter((a) => a.floor === 1 && !a.id.includes('labyrinth'));
    const deaths = Object.fromEntries(grounds.map((a) => [a.id, spend(lone, a.id, 8).deaths]));
    expect(grounds).toHaveLength(10);
    expect(Object.values(deaths).reduce((a, b) => a + b, 0), JSON.stringify(deaths)).toBeLessThanOrEqual(5);
  }, 60_000);

  it('pays a party more the farther it dares to go', () => {
    const [plain, terrace, labyrinth] = ['f1-west-field', 'f1-barren-terrace', 'f1-labyrinth-outskirts'].map((id) => spend(hunters(6), id, 8));
    expect(terrace!.col).toBeGreaterThan(plain!.col);
    expect(labyrinth!.col).toBeGreaterThan(plain!.col * 1.2);
  }, 60_000);

  it('is measured by the rules it is played by', () => {
    const dir = new URL('../../../scripts/', import.meta.url);
    const scripts = ['ground-trials', 'endurance-trials', 'species-trials', 'discovery-trials', 'story-trials', 'gear-trials', 'field-trials', 'party-field-trials',
      'rotation-trials', 'archetype-audit', 'boar-balance', 'combat-load', 'combat-paired', 'floor-growth', 'hunting-loop-audit', 'origin-distribution',
      'status-balance', 'weapon-aptitude'].map((n) => `${n}.mjs`);
    expect(readdirSync(dir)).toEqual(expect.arrayContaining(scripts));
    for (const file of scripts) expect(readFileSync(new URL(file, dir), 'utf8'), file).toMatch(/^(?=[^]*liveState\()(?![^]*makeState)/);
  });
});
