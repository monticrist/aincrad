import { describe, expect, it } from 'vitest';
import type { FoeMotion, StageEventView } from '@aincrad/shared';
import { foeAt, grownBy, planMoves, poseOf, type FoePose } from '../src/components/game/foeMotion.ts';

/** How a foe moves through its attacks (A86): the recorded fight decides everything, the drawing only has to keep to it. */
const GOING: readonly FoeMotion[] = ['rush', 'thrust', 'bite', 'slash', 'strike', 'sweep', 'slam', 'drum', 'wrap', 'hold', 'plunge', 'quills', 'whirl', 'runby', 'pounce', 'bide'];
const STAYING: readonly FoeMotion[] = ['spray', 'throw', 'kick', 'burst'];
/** what comes with a ball before it, hangs over its target or sits on its back (A89): how far that is, and how high */
const BESIDE: readonly [FoeMotion, number, number][] = [['roll', 0.84, 0], ['drop', 2, 74], ['cling', 2.5, 25]];
/** what it does with nobody in its eye */
const ALONE: readonly FoeMotion[] = ['call', 'bound', 'topple'];
const ALL: readonly FoeMotion[] = [...GOING, ...STAYING, ...BESIDE.map(([how]) => how), ...ALONE];
const enc = { k: 'enc', t: 0 } as StageEventView;
const wind = (how: FoeMotion | undefined, w: number, more: object = {}) => ({ k: 'wind', t: 0, w, ability: '그 기술', ...(how && { how }), ...more }) as StageEventView;
const lands = (how: FoeMotion | undefined, more: object = {}) => ({ k: 'mon', t: 0, res: 'hit', dmg: 5, h: 90, ability: '그 기술', ...(how && { how }), ...more }) as StageEventView;
const last = (how: FoeMotion, more: object = {}) => (how === 'call' ? { k: 'howl', t: 0 } as StageEventView : how === 'bound' || how === 'topple' ? { k: 'gone', t: 0 } as StageEventView : lands(how, more));
const one = (how: FoeMotion, w = 1000, more: object = {}) => planMoves([enc, wind(how, w), last(how, more)], [0, 300, 300 + w], 1);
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
    for (const [how, reach, lift] of BESIDE) {
      const { pose } = foeAt(one(how), 1300)!;
      expect(pose.reach, how).toBeCloseTo(reach, 1);
      expect(Math.abs(pose.lift - lift), how).toBeLessThan(1);
    }
  });

  it('never jumps from one pose into another', () => {
    for (const how of [...ALL, 'past'] as (FoeMotion | 'past')[]) for (const w of [600, 1000, 1500]) {
      const moves = how === 'past' ? one('runby', w, { res: 'dodge' }) : one(how, w);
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
    // one that runs past looks like any other that runs until somebody lets it by
    const fought = (how: FoeMotion) => one(how, 1000, how === 'runby' ? { res: 'evade' } : {});
    for (const [i, a] of ALL.entries()) for (const b of ALL.slice(i + 1)) {
      let most = 0;
      for (let t = 300; t < 2000; t += 20) {
        const p = foeAt(fought(a), t)?.pose, q = foeAt(fought(b), t)?.pose;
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
    // what sits on a back stays there as long as it bites; what kicks stones stays where it stands, its back turned, and lashes out for each (A89)
    const row = (how: FoeMotion) => planMoves([enc, wind(how, 700), wind(how, 500), lands(how), wind(how, 500), lands(how), lands(how)], [0, 300, 1050, 1050, 1550, 1550, 2050], 1);
    for (let t = 1050; t <= 2050; t += 10) {
      const on = foeAt(row('cling'), t)!.pose, off = foeAt(row('kick'), t)!.pose;
      expect([on.reach, on.face]).toEqual([2.5, -1]);
      expect(off.reach).toBe(0);
      expect(off.tell).toBeGreaterThan(0.59);
    }
    for (const t of [1050, 1550, 2050]) expect(foeAt(row('kick'), t - 170)!.pose.tell).toBeCloseTo(1, 5);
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

  it('has not struck where something stopped it in the very moment it was due', () => {
    // due at 1280, and what fell on the quarter of a second after that came first
    for (const how of GOING) {
      const moves = planMoves([enc, wind(how, 980), { k: 'kill', t: 0, col: 1, drops: [], xp: 1, h: 90 } as unknown as StageEventView], [0, 300, 1300], 1);
      for (let t = 300; t < 1600; t += 10) if (how !== 'plunge') expect(foeAt(moves, t)?.pose.reach ?? 0, how).toBeLessThan(0.98);
    }
  });

  it('runs on where nobody is any more, turns, and comes home round whoever has let it by (A89)', () => {
    for (const res of ['dodge', 'evade']) {
      const moves = one('runby', 1000, { res }), poses = Array.from({ length: 90 }, (_, i) => foeAt(moves, 1300 + i * 10)!.pose);
      const far = poses.findIndex((p) => p.face === -1);
      expect(Math.max(...poses.map((p) => p.reach))).toBeGreaterThan(3);
      expect(far).toBeGreaterThan(10);
      expect(poses.slice(far).every((p) => p.face === -1 && p.run)).toBe(true);
      // it does not run through them on its way back
      expect(Math.abs(poses.find((p, i) => i > far && p.reach < 1.1)!.side)).toBeGreaterThan(10);
    }
    for (const res of ['hit', 'guard', 'parry', 'counter']) expect(Math.max(...Array.from({ length: 90 }, (_, i) => foeAt(one('runby', 1000, { res }), 1300 + i * 10)!.pose.reach))).toBe(1);
  });

  it('springs earlier than it was going to when what it lies in wait for comes (A89)', () => {
    const moves = planMoves([enc, wind('pounce', 1700), wind('pounce', 300, { sprung: 1 }), lands('pounce')], [0, 300, 800, 1100], 1);
    expect(moves.map((m) => [m.from, m.at])).toEqual([[300, 1100]]);
    // until then it is down on the ground, creeping nearer
    expect(foeAt(moves, 780)!.pose).toMatchObject({ tell: 1, run: false });
    expect(foeAt(moves, 780)!.pose.reach).toBeLessThan(0.24);
    expect(foeAt(moves, 1100)!.pose.reach).toBe(1);
  });

  it('turns its back when it is gone, and not a moment earlier (A89)', () => {
    for (const how of ['bound', 'topple'] as const) {
      // it was due at 1300, and got away on the quarter after that
      const moves = planMoves([enc, wind(how, 1000), last(how)], [0, 300, 1400], 1);
      for (let t = 300; t < 1400; t += 10) expect(foeAt(moves, t)!.pose, `${how} at ${t}`).toMatchObject({ face: 1, reach: 0 });
      expect(foeAt(moves, 1600)!.pose).toMatchObject({ face: -1, run: true });
    }
  });

  it('goes on lying where it lay when it is struck once more, and never gets up (A89)', () => {
    const moves = planMoves([enc, wind('topple', 2800), { k: 'kill', t: 0, col: 1, drops: [], xp: 1, h: 90 } as unknown as StageEventView], [0, 300, 1500], 1);
    for (let t = 700; t < 2300; t += 20) expect(foeAt(moves, t)!.pose, `at ${t}`).toMatchObject({ tell: 1, face: 1, reach: 0 });
  });

  it('rolls a ball that is bigger every time, and begins anew when it is broken, or with the next one that comes (A89)', () => {
    const turn = (grown?: number) => wind('roll', 1000, grown ? { grown } : {});
    const moves = planMoves([enc, turn(), lands('roll'), turn(1), lands('roll'), turn(2), { k: 'break', t: 0, ability: null } as StageEventView, turn(), lands('roll'), enc, turn()],
      [0, 300, 1300, 2000, 3000, 4000, 4600, 6000, 7000, 8000, 9000], 1);
    expect([100, 500, 1299, 1300, 2500, 3100, 4500, 4700, 6500, 7000, 7900, 8100, 9100].map((t) => grownBy(moves, t))).toEqual([0, 0, 0, 1, 1, 2, 2, 0, 0, 1, 1, 0, 0]);
    expect(grownBy(one('rush'), 1500)).toBe(0);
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
