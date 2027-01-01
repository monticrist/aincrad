import { describe, expect, it } from 'vitest';
import type { FoeMotion, StageEventView } from '@aincrad/shared';
import { foeAt, planMoves, poseOf, type FoePose } from '../src/components/game/foeMotion.ts';

/** How a foe moves through its attacks (A86): the recorded fight decides everything, the drawing only has to keep to it. */
const GOING: readonly FoeMotion[] = ['rush', 'thrust', 'bite', 'slash', 'strike', 'sweep', 'slam', 'drum', 'wrap', 'hold', 'plunge', 'quills', 'whirl'];
const STAYING: readonly FoeMotion[] = ['spray', 'throw'];
const enc = { k: 'enc', t: 0 } as StageEventView;
const wind = (how: FoeMotion | undefined, w: number, more: object = {}) => ({ k: 'wind', t: 0, w, ability: '그 기술', ...(how && { how }), ...more }) as StageEventView;
const lands = (how: FoeMotion | undefined, more: object = {}) => ({ k: 'mon', t: 0, res: 'hit', dmg: 5, h: 90, ability: '그 기술', ...(how && { how }), ...more }) as StageEventView;
const one = (how: FoeMotion, w = 1000) => planMoves([enc, wind(how, w), lands(how)], [0, 300, 300 + w], 1);
const sums = (p: FoePose, q: FoePose) => Math.abs(p.reach - q.reach) + Math.abs(p.side - q.side) / 15 + Math.abs(p.lift - q.lift) / 15 + Math.abs(p.turn - q.turn) * 4 + Math.abs(p.long - q.long) * 5 + Math.abs(p.tell - q.tell);

describe('a foe on the stage (A86)', () => {
  it('touches its target at the very moment the recording says, with its feet on the ground', () => {
    for (const how of GOING) {
      const [m] = one(how), { pose } = foeAt([m!], 1300)!;
      expect(pose.reach, how).toBeGreaterThan(0.9);
      expect(pose.reach, how).toBeLessThanOrEqual(1);
      expect(pose.lift, how).toBeCloseTo(0, 5);
      // and not a moment earlier
      expect(foeAt([m!], 1300 - 260)!.pose.reach > 0.9 && how !== 'plunge', how).toBe(false);
    }
    for (const how of STAYING) for (let t = 300; t < 1900; t += 20) expect(foeAt(one(how), t)?.pose.reach ?? 0, how).toBeLessThan(0.15);
  });

  it('never jumps from one pose into another', () => {
    for (const how of [...GOING, ...STAYING, 'call'] as FoeMotion[]) for (const w of [600, 1000, 1500]) {
      const moves = one(how, w);
      let last = foeAt(moves, 300)!.pose;
      for (let t = 304; t < 3600; t += 4) {
        const pose = foeAt(moves, t)?.pose ?? { ...last, reach: 0, side: 0, lift: 0, turn: 0, long: 1, tell: 0 };
        expect(Math.abs(pose.reach - last.reach), `${how} ${w} at ${t}`).toBeLessThan(0.11);
        expect(Math.abs(pose.lift - last.lift), `${how} ${w} at ${t}`).toBeLessThan(3);
        expect(Math.abs(pose.tell - last.tell), `${how} ${w} at ${t}`).toBeLessThan(0.12);
        last = pose;
      }
    }
  });

  it('looks another way for every kind of attack, before it strikes or while it does', () => {
    const all = [...GOING, ...STAYING, 'call'] as FoeMotion[];
    for (const [i, a] of all.entries()) for (const b of all.slice(i + 1)) {
      let most = 0;
      for (let t = 300; t < 2000; t += 20) {
        const p = foeAt(one(a), t)?.pose, q = foeAt(one(b), t)?.pose;
        if (p && q) most = Math.max(most, sums(p, q));
      }
      expect(most, `${a} and ${b}`).toBeGreaterThan(0.35);
    }
  });

  it('stays with its target for a row of blows, although each is announced before the last one is settled', () => {
    for (const how of ['drum', 'wrap'] as const) {
      const moves = planMoves([enc, wind(how, 700), wind(how, 500), lands(how), wind(how, 500), lands(how), lands(how)], [0, 300, 1050, 1050, 1550, 1550, 2050], 1);
      expect(moves.map((m) => m.at)).toEqual([1050, 1550, 2050]);
      expect(moves.map((m) => m.after)).toEqual([undefined, 1050, 1550]);
      for (const t of [1050, 1550, 2050]) expect(foeAt(moves, t)!.pose.reach, how).toBe(1);
      for (let t = 1050; t <= 2050; t += 10) expect(foeAt(moves, t)!.pose.reach, how).toBeGreaterThan(0.9);
    }
  });

  it('goes back from a blow that is broken off, and never strikes it', () => {
    for (const how of GOING) {
      const moves = planMoves([enc, wind(how, 1000), { k: 'break', t: 0, ability: '그 기술' } as StageEventView], [0, 300, 900], 1);
      expect(moves).toHaveLength(1);
      for (let t = 300; t < 1400; t += 10) if (how !== 'plunge') expect(foeAt(moves, t)?.pose.reach ?? 0, how).toBeLessThan(0.3);
      expect(foeAt(moves, 1400), how).toBeNull();
      expect(poseOf(moves[0]!, 1160).tell, how).toBeCloseTo(0, 5);
    }
  });

  it('starts the next move from where the last one has left it', () => {
    const moves = planMoves([enc, wind('rush', 600), lands('rush'), wind('bite', 600), lands('bite')], [0, 300, 900, 1100, 1700], 1);
    expect(moves[1]!.lead).toBeDefined();
    expect(foeAt(moves, 1101)!.pose.reach).toBeCloseTo(poseOf(moves[0]!, 1101).reach, 1);
  });

  it('knows when a stone came back, and has the sound of a call at its end', () => {
    const back = { k: 'hit', t: 0, dmg: 3, m: 0.9, back: 1 } as StageEventView, [m] = planMoves([enc, wind('throw', 900), lands('throw'), back], [0, 300, 1200, 1700], 1);
    expect(m!.back).toBe(1700);
    const [call] = planMoves([enc, wind('call', 1400), { k: 'howl', t: 0 } as StageEventView], [0, 300, 1700], 1);
    expect([call!.how, call!.at, call!.cut]).toEqual(['call', 1700, undefined]);
  });

  it('only shows what it is winding up for where nothing may move', () => {
    for (const how of GOING) for (let t = 300; t < 2400; t += 20) {
      const pose = foeAt(one(how), t, true)?.pose;
      if (pose) expect([pose.reach, pose.side, pose.lift, pose.turn, pose.long, pose.tell], how).toEqual([0, 0, 0, 0, 1, t < 1300 ? 1 : 0]);
    }
  });

  it('leaves a recording that does not say how to the plain lunge, and takes one that begins in the middle of a blow', () => {
    expect(planMoves([enc, wind(undefined, 600), lands(undefined)], [0, 300, 900], 1)).toEqual([]);
    const [m] = planMoves([lands('bite', { ability: null })], [520], 1);
    expect([m!.from, m!.at, m!.own]).toEqual([180, 520, false]);
  });
});
