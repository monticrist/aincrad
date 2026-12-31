import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BALANCE, FIELD_BEASTS, HUNTING_AREAS, MONSTERS, NPC_ADVENTURERS, QUESTS, SOURCE_PEOPLE, beastWounds, getBeast, shopWeapon, type FieldBeastDef } from '@aincrad/game-data';
import { STARTING_POLICY, beastGround, beastRound, beastStage, beastThanks, fieldMonster, getTown, npcAlly, simulateHunting, townFragment, type HuntState } from '../src/index.ts';
import { liveState } from './hunting-helpers.ts';

/** The great beasts of the field (A76). How strong they are is measured by scripts/beast-trials.mjs; what a meeting is, is held to here. */
const quest = BALANCE.quest as { quarryChance: number }, usual = quest.quarryChance;
beforeAll(() => { quest.quarryChance = 1; });
afterAll(() => { quest.quarryChance = usual; });

const all = FIELD_BEASTS.flatMap((b) => b.stages.map((stage) => ({ b, stage, m: MONSTERS[stage.monsterId]! })));
const allies = (n: number) => NPC_ADVENTURERS.filter((x) => x.floor === 1).slice(0, n).map((x) => npcAlly(x));
function out(b: FieldBeastDef, companions: number, more: Partial<HuntState> = {}): HuntState {
  const area = HUNTING_AREAS[b.grounds[0]!]!;
  return {
    ...liveState({ level: 30, prof: 600, potions: 9, armorDef: 60, weapon: shopWeapon('oneHandedSword', b.floor).id }), quarry: [b.stages[0]!.monsterId],
    knowledge: Object.fromEntries(area.roads.map((r) => [townFragment(r.town), 'verified' as const])), knowledgeCounts: {},
    ...(companions && { party: { role: 'striker' as const, leader: true, allies: allies(companions) } }), ...more,
  };
}
const go = (b: FieldBeastDef, state: HuntState, bouts: number, seed: number, policy: object = {}) =>
  simulateHunting(state, HUNTING_AREAS[b.grounds[0]!]!, { ...STARTING_POLICY, ...policy }, bouts, seed, { traceBouts: bouts });
const metIn = (r: ReturnType<typeof go>) => r.trace.flatMap((t) => t.ev).filter((e) => e.k === 'enc' && e.great);

describe('the great beasts of the field (A76)', () => {
  it('are one on a floor, on grounds of that floor, and live nowhere else', () => {
    expect(new Set(FIELD_BEASTS.map((b) => b.floor)).size).toBe(FIELD_BEASTS.length);
    for (const b of FIELD_BEASTS) {
      expect(new Set(b.grounds).size, b.id).toBe(b.grounds.length);
      for (const id of b.grounds) expect(HUNTING_AREAS[id]?.floor, id).toBe(b.floor);
      expect(getTown(b.town), b.id).toBeDefined();
      for (const t of b.bars?.towns ?? []) expect(getTown(t), t).toBeDefined();
      // it cannot stand on a ground nobody is let through to
      for (const a of b.bars?.areas ?? []) { expect(HUNTING_AREAS[a]?.floor, a).toBe(b.floor); expect(b.grounds, a).not.toContain(a); }
      expect(b.bars?.towns ?? [], b.id).not.toContain(b.town);
    }
    for (const { b, m } of all) {
      expect(m.named?.great, m.id).toBe(true);
      for (const a of Object.values(HUNTING_AREAS)) expect(a.spawns.some((s) => s.monsterId === m.id || s.with?.some((w) => w.monsterId === m.id)), `${m.id} in ${a.id}`).toBe(false);
      for (const q of QUESTS) for (const s of q.steps) expect(s.requirement?.kind === 'quarry' && s.requirement.monsterId === m.id, `${b.id} in ${q.id}`).toBe(false);
    }
  });

  it('are told of without a name of the source works, and briefly enough for a phone', () => {
    for (const b of FIELD_BEASTS) for (const text of [b.leadKo, b.thanksKo, b.stays.nameKo, b.stays.textKo, b.bars?.wordKo ?? '', b.again.waitKo, b.again.comesKo, b.again.leadKo, b.again.fallKo ?? '', ...b.stages.flatMap((s) => [s.signKo, s.overKo])]) {
      expect(text.length, text).toBeLessThanOrEqual(140);
      for (const who of SOURCE_PEOPLE) if (who.length > 2) expect(text.includes(who), who).toBe(false);
      expect(/[가-힣](이\(가\)|을\(를\)|은\(는\)|와\(과\))/.test(text), text).toBe(false);
    }
  });

  it('go their round a ground a step, and change with their wounds until the last', () => {
    for (const b of FIELD_BEASTS) {
      const n = b.grounds.length;
      for (const step of [-3, 0, 5, 12_345]) {
        expect(b.grounds).toContain(beastGround(b, step));
        expect(beastGround(b, step + n)).toBe(beastGround(b, step));
        if (n > 1) expect(beastGround(b, step + 1)).not.toBe(beastGround(b, step));
      }
      let wounds = 0;
      b.stages.forEach((stage, index) => { for (let have = 0; have < stage.wounds; have++) expect(beastStage(b, wounds++)).toEqual({ stage, index, have }); });
      expect(wounds).toBe(beastWounds(b));
      expect(beastStage(b, wounds)).toBeNull();
      expect(beastStage(b, wounds + 4)).toBeNull();
    }
  });

  it('are followed by another of their kind once the ground has rested, and by none before', () => {
    for (const b of FIELD_BEASTS) {
      const rest = BALANCE.world.beast.rest[b.floor - 1]!;
      expect(rest, b.id).toBeGreaterThan(0);
      expect(beastRound(b, [], 5)).toEqual({ round: 1, since: -Infinity });
      // while it rests it is the one that has fallen that is told of
      for (const step of [90, 100, 100 + rest - 1]) expect(beastRound(b, [100], step)).toEqual({ round: 1, since: -Infinity });
      expect(beastRound(b, [100], 100 + rest)).toEqual({ round: 2, since: 100 + rest });
      expect(beastRound(b, [100, 100 + rest + 3], 100 + 2 * rest + 2)).toEqual({ round: 2, since: 100 + rest });
      expect(beastRound(b, [100, 100 + rest + 3], 100 + 2 * rest + 3)).toEqual({ round: 3, since: 100 + 2 * rest + 3 });
      // looked at again later, a step of long ago is still what it was
      expect(beastRound(b, [100, 100 + rest + 3], 40).round).toBe(1);
    }
  });

  it('are thanked for by the wound, up to a few of them', () => {
    const { perWound, upTo } = BALANCE.world.beast;
    for (const b of FIELD_BEASTS) {
      const of = (n: number) => beastThanks(b, n).col, each = perWound[b.floor - 1]!;
      expect(of(1)).toBe(each);
      expect(of(upTo)).toBe(upTo * each);
      expect(of(upTo + 5)).toBe(of(upTo));
      expect(beastThanks(b, 1).items.teleportCrystal).toBe(BALANCE.world.beast.crystals);
    }
  });

  it('are stood up to once, won or lost, and then the hunt is an ordinary one again', () => {
    for (const b of FIELD_BEASTS) {
      let won = 0;
      for (const seed of [1, 2, 3, 4]) {
        const r = go(b, out(b, 3), 12, seed);
        expect(r.met, `${b.id} ${seed}`).toHaveLength(1);
        expect(r.met![0]!.id).toBe(b.stages[0]!.monsterId);
        expect(metIn(r)).toHaveLength(1);
        expect(r.state.quarry ?? []).not.toContain(b.stages[0]!.monsterId);
        won += +r.met![0]!.won;
      }
      expect(won, b.id).toBeGreaterThan(0);
      // however the hunt is cut into pieces
      const whole = go(b, out(b, 3), 12, 2), half = go(b, out(b, 3), 5, 2), rest = go(b, half.state, 7, half.rngState);
      expect([...(half.met ?? []), ...(rest.met ?? [])].map((m) => [m.id, m.won])).toEqual(whole.met!.map((m) => [m.id, m.won]));
      expect(rest.state.xp).toBe(whole.state.xp);
    }
    // whoever goes after none meets none
    expect(go(getBeast('f1-wisteria')!, out(getBeast('f1-wisteria')!, 3, { quarry: [] }), 12, 1).met).toBeUndefined();
  });

  it('show themselves to three at least who can stand, and to nobody half spent', () => {
    const b = getBeast('f1-wisteria')!, { least } = BALANCE.world.beast;
    expect(least).toBe(3);
    for (const seed of [1, 2, 3]) {
      expect(go(b, out(b, 0), 8, seed).met, 'alone').toBeUndefined();
      expect(go(b, out(b, 1), 8, seed).met, 'two').toBeUndefined();
      expect(go(b, out(b, 2), 8, seed).met, 'three').toHaveLength(1);
      const tired = out(b, 2);
      tired.hp = tired.maxHp * (BALANCE.hunting.chief.fitHp - 0.45);
      // no line of the player's says to rest first
      expect(go(b, tired, 1, seed, { restAt: 0, breakAt: 0, potionAt: 0, disengageAt: 0, retreatAt: 0 }).met, 'hurt').toBeUndefined();
    }
  });

  it('may be looked at first, which does not use the meeting up', () => {
    const b = getBeast('f1-wisteria')!, r = go(b, out(b, 3), 6, 1, { engage: 'scout' });
    expect(metIn(r).length).toBeGreaterThan(0);
    expect(metIn(r).every((e) => e.k === 'enc' && e.scout)).toBe(true);
    expect(r.met).toBeUndefined();
    expect(r.state.quarry).toContain('wisteriaBoar');
  });

  it('are worth more than what else walks there, but not a day of hunting', () => {
    for (const { b, m } of all) {
      const area = HUNTING_AREAS[b.grounds[0]!]!, great = fieldMonster(area, m, 0.5), usualXp = Math.max(...area.spawns.map((s) => fieldMonster(area, MONSTERS[s.monsterId]!, 0.5).xp));
      expect(great.xp, m.id).toBeGreaterThan(3 * usualXp);
      expect(great.xp, m.id).toBeLessThan(40 * usualXp);
    }
  });

  it('leave a shade in which nerves settle sooner', () => {
    const b = getBeast('f1-wisteria')!, area = HUNTING_AREAS[b.grounds[0]!]!;
    expect(b.stays.shade).toBe(true);
    const tense = out(b, 0, { quarry: [], familiarity: { patterns: {}, weapons: {}, psyche: { stress: 70 } }, camp: { reason: 'stress', setup: 0, bouts: 0 } });
    const after = (shade: boolean) => simulateHunting(structuredClone(tense), { ...area, ...(shade && { shade: true as const }) }, STARTING_POLICY, 4, 5).state.familiarity.psyche!.stress;
    expect(after(true)).toBeLessThan(after(false));
    expect(after(false)).toBeLessThan(70);
  });
});
