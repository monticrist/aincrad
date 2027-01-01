import { describe, expect, it } from 'vitest';
import { BALANCE, HUNTING_AREAS, MONSTERS, NPC_ADVENTURERS, habitsOf, motionOf, type HuntingAreaDef, type MonsterDef } from '@aincrad/game-data';
import type { FeatureId, MoveManner } from '@aincrad/shared';
import { DEFAULT_POLICY, STARTING_POLICY, npcAlly, simulateHunting, type HuntAlly, type HuntState, type HuntingPolicy, type TraceEvent } from '../src/index.ts';
import { liveState } from './hunting-helpers.ts';

/** How moves come at whoever fights the creature (A86). Every rule is read from what happens in fights, not from the numbers. */
const M = BALANCE.hunting.manner, TICK = BALANCE.hunting.tickMs;
const home = (id: string) => Object.values(HUNTING_AREAS).find((a) => a.spawns.some((s) => s.monsterId === id))!;
/** its own ground with nothing else on it, and a fight in every bout */
const only = (id: string): HuntingAreaDef => ({ ...home(id), encounterChance: 1, surroundChance: 0, spawns: [{ monsterId: id, weight: 1 }] });
const move = (id: string, manner?: MoveManner) => MONSTERS[id]!.abilities.find((a) => !manner || a.manner === manner)!;
const known = (id: string, level: 'inferred' | 'verified' = 'verified') => ({ knowledge: Object.fromEntries(habitsOf(MONSTERS[id]!).map((a) => [`monster:${id}:ability:${a.id}`, level])) });
const hunter = (id: string, more: Partial<HuntState> = {}): HuntState => ({ ...liveState({ level: Math.max(3, MONSTERS[id]!.level), prof: 90, armorDef: 3, potions: 0 }), ...more });
const ally = (id: string): HuntAlly => npcAlly(NPC_ADVENTURERS.find((n) => n.id === id)!);
const KIND: Partial<HuntingPolicy> = { potionAt: 0, disengageAt: 0, retreatAt: 0, crystalAt: null };

/** every fight of `n` hunts of one fight each, as what happened in it */
function fights(id: string, state: HuntState, policy: Partial<HuntingPolicy> = {}, n = 160, field = only(id)): TraceEvent[][] {
  return Array.from({ length: n }, (_, i) => simulateHunting(state, field, { ...DEFAULT_POLICY, ...KIND, ...policy }, 1, (i + 1) * 7919, { traceBouts: 1 }).trace.flatMap((b) => b.ev));
}
/** what comes of one move, blow by blow: each use as the list of its blows */
function uses(ev: TraceEvent[], ability: string) {
  const out: { at: number; blows: { t: number; res: string; dmg: number }[]; cut: boolean }[] = [];
  let open: (typeof out)[number] | null = null;
  for (const e of ev) {
    if (e.k === 'wind') {
      if (e.ab !== ability) open = null;
      else if (!open || e.w !== M.blowGapMs) out.push(open = { at: e.t, blows: [], cut: false });
    } else if (e.k === 'mon' && e.ab === ability && !e.tgt) open?.blows.push({ t: e.t, res: e.res, dmg: e.dmg });
    else if (e.k === 'break' && open) { open.cut = true; open = null; }
  }
  return out;
}
const share = <T,>(xs: T[], f: (x: T) => boolean) => xs.filter(f).length / Math.max(1, xs.length);
const outOfTheWay = (r: string) => r === 'evade' || r === 'dodge', met = (r: string) => r === 'guard' || r === 'parry';

describe('several blows in a row', () => {
  const roll = move('drumHare', 'flurry');
  it('come one after the other, each met by itself, and a guard that is up stays up', () => {
    const all = fights('drumHare', hunter('drumHare')).flatMap((ev) => uses(ev, roll.id));
    const whole = all.filter((u) => u.blows.length === roll.blows);
    expect(whole.length).toBeGreaterThan(30);
    for (const u of whole) expect(u.blows.map((b) => b.t - u.blows[0]!.t)).toEqual([0, M.blowGapMs, 2 * M.blowGapMs]);
    // getting out of the way of the first is no help against the next
    const afterDodge = whole.filter((u) => outOfTheWay(u.blows[0]!.res)).map((u) => u.blows[1]!.res);
    expect(share(afterDodge, (r) => r === 'hit' || r === 'counter')).toBeGreaterThan(0.4);
    // whoever swings in between has let the guard down
    const afterGuard = whole.flatMap((u) => u.blows.slice(1).filter((_, i) => met(u.blows[i]!.res))).map((b) => b.res);
    expect(afterGuard.length).toBeGreaterThan(8);
    for (const r of afterGuard) expect(['guard', 'counter']).toContain(r);
    // and it costs next to nothing: the arm is braced for it
    const guarded = (first: boolean) => whole.flatMap((u) => u.blows.filter((b, i) => b.res === 'guard' && (i === 0 || !met(u.blows[i - 1]!.res)) === first)).map((b) => b.dmg);
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    expect(mean(guarded(false))).toBeLessThan(mean(guarded(true)) * 0.6);
  });

  it('stop when one of them is stopped', () => {
    const cut = fights('drumHare', hunter('drumHare', known('drumHare')), { swordSkills: 'aggressive', defenseStyle: 'aggressive' }, 400).flatMap((ev) => uses(ev, roll.id)).filter((u) => u.cut);
    expect(cut.length).toBeGreaterThan(20);
    for (const u of cut) expect(u.blows.length).toBeLessThan(roll.blows!);
    expect(cut.some((u) => u.blows.length > 0)).toBe(true);
  });
});

describe('a grip', () => {
  const coil = move('vineSnake', 'grip');
  it('closes on nobody who got out of its way, and lets nobody go it has hold of', () => {
    const all = fights('vineSnake', hunter('vineSnake'), {}, 240).flatMap((ev) => uses(ev, coil.id));
    const free = all.filter((u) => u.blows[0] && outOfTheWay(u.blows[0].res)), held = all.filter((u) => u.blows[0] && !outOfTheWay(u.blows[0].res));
    expect(free.length).toBeGreaterThan(20);
    expect(held.length).toBeGreaterThan(60);
    for (const u of free) expect(u.blows).toHaveLength(1);
    for (const u of held) for (const b of u.blows.slice(1)) expect(['hit', 'counter']).toContain(b.res);
    expect(held.some((u) => u.blows.length === coil.blows)).toBe(true);
  });
});

describe('knowing a move, and fighting in the way that answers it', () => {
  const settled = (id: string, defenseStyle: HuntingPolicy['defenseStyle'], knows: boolean) => {
    const a = move(id);
    return fights(id, hunter(id, knows ? known(id, 'inferred') : {}), { defenseStyle }).flatMap((ev) => uses(ev, a.id)).flatMap((u) => u.blows.slice(0, 1)).map((b) => b.res).filter((r) => r !== 'counter');
  };
  it('on guard, whatever is to be met is met', () => {
    for (const id of ['drumHare', 'broomTail', 'rockMonkey', 'koboldSlinger']) {
      const sure = settled(id, 'guard', true);
      expect(sure.length, id).toBeGreaterThan(20);
      // but for what comes while one is in the middle of one's own swing
      for (const r of sure) expect(['guard', 'hit'], id).toContain(r);
      expect(share(sure, met), id).toBeGreaterThan(0.8);
      expect(share(settled(id, 'guard', false), met), id).toBeLessThan(0.7);
      expect(share(settled(id, 'evade', true), met), id).toBeLessThan(0.4);
    }
  });
  it('light on its feet, nobody is taken hold of', () => {
    expect(new Set(settled('vineSnake', 'evade', true))).toEqual(new Set(['dodge']));
    expect(share(settled('vineSnake', 'evade', false), outOfTheWay)).toBeLessThan(0.7);
    expect(share(settled('vineSnake', 'guard', true), outOfTheWay)).toBeLessThan(0.6);
  });
});

/** the same creature with its move coming like anybody's */
function plain<T>(m: MonsterDef, run: () => T): T {
  const a = m.abilities[0]!, manner = a.manner;
  delete a.manner;
  try { return run(); } finally { a.manner = manner; }
}

describe('a sweep that reaches where one steps to, and a blow that comes late', () => {
  const avoided = (id: string, state: HuntState) => share(fights(id, state, { defenseStyle: 'evade' }, 400).flatMap((ev) => uses(ev, move(id).id)).flatMap((u) => u.blows).filter((b) => b.res !== 'counter'), (b) => outOfTheWay(b.res));
  it('are got out of the way of half as often', () => {
    for (const [id, state] of [['broomTail', hunter('broomTail')], ['broomTail', hunter('broomTail', known('broomTail'))], ['pauseMantis', hunter('pauseMantis')]] as const) {
      const now = avoided(id, state), otherwise = plain(MONSTERS[id]!, () => avoided(id, state));
      expect(now, id).toBeGreaterThan(otherwise * 0.3);
      expect(now, id).toBeLessThan(otherwise * 0.7);
    }
  });
  it('and whoever knows the habit of the late one sees it coming better than any other', () => {
    const knows = avoided('pauseMantis', hunter('pauseMantis', known('pauseMantis'))), otherwise = plain(MONSTERS.pauseMantis!, () => avoided('pauseMantis', hunter('pauseMantis', known('pauseMantis'))));
    expect(knows).toBe(otherwise);
    expect(knows).toBeGreaterThan(2 * avoided('pauseMantis', hunter('pauseMantis')));
  });
});

/** the stretches of a fight in which this move is being prepared, or any: until it lands, or is broken off */
const windups = (ev: TraceEvent[], ability?: string) => ev.flatMap((e, k) => {
  if (e.k !== 'wind' || (ability !== undefined && e.ab !== ability)) return [];
  const end = ev.slice(k + 1).find((x) => x.t > e.t && (x.k === 'break' || x.k === 'stagger' || x.k === 'kill'));
  return [{ from: e.t, to: Math.min(e.t + e.w, end?.t ?? Infinity) }];
});
const during = (w: { from: number; to: number }[], t: number) => w.some((x) => t > x.from && t < x.to);

describe('out of reach, or behind its quills', () => {
  it('nothing touches what is up in the air, and whoever knows that waits until it is down', () => {
    const dive = move('napeKite', 'aloft').id, run = (state: HuntState) => fights('napeKite', state, {}, 300).map((ev) => ({ ev, up: windups(ev, dive) }));
    const blows = (runs: ReturnType<typeof run>) => runs.flatMap(({ ev, up }) => ev.filter((e) => (e.k === 'hit' || e.k === 'miss') && during(up, e.t)));
    const blind = blows(run(hunter('napeKite')));
    expect(blind.length).toBeGreaterThan(20);
    for (const e of blind) expect(e.k).toBe('miss');
    const knows = run(hunter('napeKite', known('napeKite', 'inferred')));
    expect(blows(knows).length).toBeLessThan(blind.length * 0.4);
    expect(knows.some(({ ev, up }) => ev.some((e) => e.k === 'act' && e.a === 'wait' && during(up, e.t)))).toBe(true);
  });

  it('half of a blow is lost on raised quills, and it is no opening either', () => {
    const quills = move('burrPorcupine', 'bristle').id;
    let shut = 0;
    for (const ev of fights('burrPorcupine', hunter('burrPorcupine'), {}, 200)) {
      const up = windups(ev, quills);
      for (const e of ev) if (e.k === 'hit' && e.dmg > 0) {
        if (during(up, e.t)) { shut++; expect(e.shut).toBe(1); expect(e.punish).toBeUndefined(); } else if (!up.some((x) => e.t === x.from || e.t === x.to)) expect(e.shut).toBeUndefined();
      }
    }
    expect(shut).toBeGreaterThan(20);
  });

  it('both are wide open once it is over, as they are after no other blow', () => {
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    for (const id of ['napeKite', 'burrPorcupine']) {
      const a = move(id), after: number[] = [], otherwise: number[] = [];
      for (const ev of fights(id, hunter(id, known(id)), { swordSkills: 'none' }, 300)) {
        const up = windups(ev);
        // ordinary swings that land between two of its blows; one into the next wind-up is another matter
        for (const e of ev) if (e.k === 'hit' && !e.shut && !e.punish && !e.back && !up.some((x) => e.t >= x.from && e.t < x.to)) {
          const last = ev.filter((x): x is Extract<TraceEvent, { k: 'wind' }> => x.k === 'wind' && x.t + x.w <= e.t).at(-1);
          if (last && e.t < last.t + last.w + a.timing!.recoverMs) (last.ab === a.id ? after : otherwise).push(e.dmg);
        }
      }
      expect(Math.min(after.length, otherwise.length), id).toBeGreaterThan(20);
      expect(mean(after), id).toBeGreaterThan(1.5 * mean(otherwise));
    }
  });
});

describe('what was thrown', () => {
  it('flies back at whoever threw it when it is caught on a weapon, and only then', () => {
    const stone = move('rockMonkey', 'thrown').id;
    let caught = 0, back = 0;
    for (const ev of fights('rockMonkey', hunter('rockMonkey'), { defenseStyle: 'guard' }, 200)) {
      const hits = ev.filter((e): e is Extract<TraceEvent, { k: 'hit' }> => e.k === 'hit' && e.back === 1);
      const stones = ev.filter((e): e is Extract<TraceEvent, { k: 'mon' }> => e.k === 'mon' && e.ab === stone && (e.res === 'guard' || e.res === 'parry'));
      for (const h of hits) { expect(stones.some((s) => h.t - s.t === 2 * TICK)).toBe(true); expect(h.dmg).toBeGreaterThan(0); expect(h.ss).toBeNull(); }
      caught += stones.length; back += hits.length;
      expect(hits.length).toBeLessThanOrEqual(stones.length);
    }
    expect(caught).toBeGreaterThan(40);
    // but for those caught at the very end of a fight
    expect(back).toBeGreaterThan(caught * 0.8);
  });
});

describe('a covered front', () => {
  const front = (id: string) => MONSTERS[id]!.front!;
  it('takes half of what comes from before it, except while it winds up a blow', () => {
    for (const id of ['lidTurtle', 'koboldShieldbearer']) {
      let covered = 0, open = 0;
      for (const ev of fights(id, hunter(id), {}, 80)) {
        const up = windups(ev);
        for (const e of ev) if (e.k === 'hit' && e.dmg > 0) {
          if (e.shut) covered++;
          if (during(up, e.t)) { open++; expect(e.shut, id).toBeUndefined(); }
        }
      }
      expect(covered, id).toBeGreaterThan(80);
      expect(open, id).toBeGreaterThan(20);
    }
  });

  it('does not reach round to whoever stands at its side', () => {
    const covered = (allies: HuntAlly[]) => {
      const party = allies.length ? { party: { role: 'striker' as const, leader: true, allies } } : {};
      const blows = fights('koboldShieldbearer', hunter('koboldShieldbearer', party), {}, 120).flat().filter((e): e is Extract<TraceEvent, { k: 'hit' | 'ally' }> => (e.k === 'hit' || e.k === 'ally') && e.dmg > 0);
      return { all: share(blows, (e) => e.shut === 1), mine: share(blows.filter((e) => e.k === 'hit'), (e) => e.shut === 1), theirs: share(blows.filter((e) => e.k === 'ally'), (e) => e.shut === 1) };
    };
    const alone = covered([]), two = covered([ally('npc-tank-1')]);
    // it faces one of them at a time, whoever that is: the other strikes past the shield
    expect(two.mine).toBeLessThan(alone.mine);
    expect(two.theirs).toBeLessThan(alone.mine);
    expect(two.all).toBeLessThan(alone.all * 0.7);
  });

  it('is learned of by hitting it, and sometimes by watching', () => {
    const fact = `monster:lidTurtle:ability:${front('lidTurtle').id}`;
    const fought = simulateHunting(hunter('lidTurtle'), only('lidTurtle'), { ...DEFAULT_POLICY, ...KIND }, 1, 5);
    expect(fought.observations[fact]).toBeGreaterThanOrEqual(1);
    const watch = Array.from({ length: 60 }, (_, i) => simulateHunting(hunter('lidTurtle'), only('lidTurtle'), { ...DEFAULT_POLICY, ...KIND, engage: 'scout', scoutFocus: 'monster' }, 1, i + 1));
    const seen = watch.filter((r) => r.observations[fact]).length;
    expect(seen).toBeGreaterThan(8);
    expect(seen).toBeLessThan(55);
  });
});

describe('a call for others', () => {
  it('is whistled no more than twice in a fight, and brings nobody when it is cut short', () => {
    const whistle = move('whistleMarmot');
    expect(whistle.limit).toBe(2);
    const runs = fights('whistleMarmot', hunter('whistleMarmot', { features: ['analyst'] as FeatureId[] }), { swordSkills: 'none' }, 300);
    const calls = runs.map((ev) => ev.filter((e) => e.k === 'wind' && e.ab === whistle.id).length);
    // several stand together at times, and each has its own breath
    expect(Math.max(...calls)).toBeGreaterThan(0);
    const heard = (swordSkills: HuntingPolicy['swordSkills']) => { let n = 0, tried = 0; for (const ev of fights('whistleMarmot', hunter('whistleMarmot', known('whistleMarmot')), { swordSkills }, 300)) { n += ev.filter((e) => e.k === 'howl').length; tried += ev.filter((e) => e.k === 'wind' && e.ab === whistle.id).length; } return n / tried; };
    expect(heard('opportunistic')).toBeLessThan(heard('none') * 0.9);
  });
});

describe('hunting where they live', () => {
  it('comes to the same however it is settled', () => {
    for (const areaId of ['f1-west-field', 'f1-north-plain', 'f1-east-pass', 'f1-horunka-forest', 'f1-labyrinth-outskirts', 'f1-wind-grassland', 'f1-barren-terrace']) {
      const team = { role: 'striker' as const, leader: true, allies: [ally('npc-tank-1'), ally('npc-striker-2')] };
      for (const s of [hunter('koboldShieldbearer', { potions: 5 }), { ...hunter('koboldShieldbearer', { potions: 5 }), party: team }]) {
        const whole = simulateHunting(s, HUNTING_AREAS[areaId]!, STARTING_POLICY, 60, 77);
        let state = s, rng = 77, xp = 0, left = 60;
        while (left > 0) {
          const r = simulateHunting(state, HUNTING_AREAS[areaId]!, STARTING_POLICY, Math.min(left, 7), rng);
          state = r.state; rng = r.rngState; xp += r.xpGained; left -= r.boutsUsed;
          if (r.outcome !== 'continue') break;
        }
        expect(xp, areaId).toBe(whole.xpGained);
        expect(rng, areaId).toBe(whole.rngState);
        expect(state, areaId).toEqual(whole.state);
      }
    }
  });

  it('every ground open from the start has a creature met nowhere else', () => {
    const first = Object.values(HUNTING_AREAS).filter((a) => a.floor === 1);
    const homes = (id: string) => first.filter((a) => a.spawns.some((s) => s.monsterId === id)).length;
    for (const a of first) expect(a.spawns.some((s) => homes(s.monsterId) === 1), a.nameKo).toBe(true);
  });

  it('no two moves of theirs look alike where they come differently', () => {
    const own = Object.values(MONSTERS).filter((m) => m.abilities.some((a) => a.manner));
    for (const m of own) for (const a of m.abilities) if (a.manner && a.manner !== 'wide') expect(motionOf(m, a.id), m.id).not.toBe(a.attack?.pattern);
  });
});
