import { describe, expect, it } from 'vitest';
import { BALANCE, HUNTING_AREAS, MONSTERS, habitsOf, shopWeapon } from '@aincrad/game-data';
import type { SwordSkillUsage } from '@aincrad/shared';
import { DEFAULT_POLICY, STARTING_POLICY, simulateHunting, type HuntState, type TraceEvent } from '../src/index.ts';
import { liveState } from './hunting-helpers.ts';
import { KIND, ally, fights, home, known, met, move, only, outOfTheWay, share, uses } from './manner-helpers.ts';

/** The manners of floor 2 (A89): they ask when a Sword Skill is used. Every rule is read from what happens in fights, not from the numbers. */
const M = BALANCE.hunting.manner, TICK = BALANCE.hunting.tickMs;
type Of<K extends TraceEvent['k']> = Extract<TraceEvent, { k: K }>;
const climber = (more: Partial<HuntState> = {}): HuntState => ({
  ...liveState({ level: 8, prof: 200, potions: 0, weapon: shopWeapon('oneHandedSword', 1)!.id, armorDef: BALANCE.gear.firstArmor }), ...more });
const team = (...ids: string[]) => ({ party: { role: 'striker' as const, leader: true, allies: ids.map(ally) } });
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
/** every technique this hunter has learned, in turn, as somebody does who has not settled on one */
const all = { swordSkillWeights: {} };

describe('one that runs past whoever lets it by', () => {
  it('has an open side until it has turned round, and none where it was stopped or has struck', () => {
    for (const id of ['tremblingOx', 'hornDrover']) {
      const run = move(id, 'past'), open = { by: [] as number[], met: [] as number[] };
      for (const ev of fights(id, climber(), { swordSkills: 'none' }, 400)) for (const u of uses(ev, run.id)) {
        const b = u.blows[0];
        if (!b) continue;
        const next = ev.find((e): e is Of<'hit'> => e.k === 'hit' && e.t > b.t && e.t < b.t + run.timing!.recoverMs);
        if (next && !next.punish && !ev.some((e) => e.k === 'wind' && e.t > b.t && e.t <= next.t)) open[outOfTheWay(b.res) ? 'by' : 'met'].push(next.dmg);
      }
      expect(Math.min(open.by.length, open.met.length), id).toBeGreaterThan(15);
      expect(mean(open.by), id).toBeGreaterThan(1.3 * mean(open.met));
    }
  });

  it('is let by every time by whoever knows it and is light on its feet', () => {
    const settled = (defenseStyle: 'evade' | 'guard', knows: boolean) => fights('tremblingOx', climber(knows ? known('tremblingOx', 'inferred') : {}), { defenseStyle, swordSkills: 'none' })
      .flatMap((ev) => uses(ev, move('tremblingOx').id)).flatMap((u) => u.blows.slice(0, 1)).map((b) => b.res).filter((r) => r !== 'counter');
    expect(new Set(settled('evade', true))).toEqual(new Set(['dodge']));
    expect(share(settled('evade', false), outOfTheWay)).toBeLessThan(0.75);
    expect(share(settled('guard', true), outOfTheWay)).toBeLessThan(0.75);
  });
});

describe('one that lies in wait for a Sword Skill', () => {
  /** each time it lay down: when, what came of it, and whether it had been brought out of its hiding */
  const waits = (id: string, state: HuntState, swordSkills: SwordSkillUsage, n = 200) => fights(id, state, { swordSkills }, n).flatMap((ev) => {
    const leap = move(id, 'lurk').id;
    return ev.flatMap((e, k) => {
      if (e.k !== 'wind' || e.ab !== leap || e.sprung) return [];
      const rest = ev.slice(k + 1), stop = rest.findIndex((x) => x.k === 'kill' || x.k === 'break' || (x.k === 'mon' && x.ab === leap));
      const till = rest.slice(0, stop < 0 ? undefined : stop + 1), came = till.find((x): x is Of<'wind'> => x.k === 'wind' && !!x.sprung), mon = till.find((x): x is Of<'mon'> => x.k === 'mon' && x.ab === leap);
      return [{ at: e.t, w: e.w, came, mon, bound: ev.filter((x): x is Of<'act'> => x.k === 'act' && x.a === 'skill') }];
    });
  });
  const handled = (w: { mon?: Of<'mon'> }) => outOfTheWay(w.mon!.res) || met(w.mon!.res);
  it('comes at once when one is begun, and finds hardly anybody who can guard or dodge', () => {
    for (const id of ['creviceLynx', 'rindMold', 'arenaBull']) {
      const seen = waits(id, climber(), 'aggressive'), came = seen.filter((w) => w.came && w.mon);
      expect(came.length, id).toBeGreaterThan(20);
      for (const w of came) {
        expect(w.came!.w, id).toBe(M.springMs);
        expect(w.mon!.t, id).toBeGreaterThanOrEqual(w.came!.t + M.springMs);
        expect(w.mon!.t, id).toBeLessThan(w.came!.t + M.springMs + TICK);
        expect(w.mon!.t, id).toBeLessThan(w.at + w.w + TICK);
        // a technique had been begun, and was not over yet
        expect(w.bound.some((a) => a.t <= w.came!.t && w.came!.t < a.t + a.d), id).toBe(true);
      }
      // but for whoever was nearly done with it
      expect(share(came, handled), id).toBeLessThan(0.2);
    }
  });
  it('waits in vain for whoever does without, and then comes out where everybody sees it', () => {
    for (const id of ['creviceLynx', 'rindMold', 'arenaBull']) {
      const seen = waits(id, climber(), 'none');
      expect(seen.length, id).toBeGreaterThan(30);
      expect(seen.every((w) => !w.came), id).toBe(true);
      const late = seen.filter((w) => w.mon);
      for (const w of late) expect(w.mon!.t - w.at, id).toBeGreaterThanOrEqual(w.w);
      expect(share(late, handled), id).toBeGreaterThan(0.4);
    }
  });
  it('is not given its moment by anybody who knows it and only takes safe openings, nor by a companion', () => {
    for (const id of ['creviceLynx', 'rindMold', 'arenaBull']) {
      const springs = (state: HuntState) => share(waits(id, state, 'opportunistic'), (w) => !!w.came);
      expect(springs(climber(known(id))), id).toBeLessThan(0.03);
      // a companion holds back from before it lies down; what it is in the middle of then is another matter
      const beside = fights(id, climber({ ...known(id), ...team('npc-tank-1', 'npc-striker-2') }), { swordSkills: 'none' }, 200).flat();
      const down = beside.filter((e): e is Of<'wind'> => e.k === 'wind' && e.ab === move(id).id && !e.sprung), came = beside.filter((e): e is Of<'wind'> => e.k === 'wind' && !!e.sprung);
      expect(down.length, id).toBeGreaterThan(30);
      expect(came.length / down.length, id).toBeLessThan(0.45);
    }
  });
});

describe('one whose blow grows every time', () => {
  const roll = move('dungRoller', 'grow').id;
  const told = (ev: TraceEvent[]) => ev.filter((e): e is Of<'wind'> => e.k === 'wind' && e.ab === roll);
  it('hurts more each time, up to a point', () => {
    const by: number[][] = [];
    for (const ev of fights('dungRoller', climber(), { swordSkills: 'none' }, 700)) for (const [k, e] of ev.entries()) {
      if (e.k !== 'mon' || e.ab !== roll || e.res !== 'hit') continue;
      const w = ev.slice(0, k).findLast((x): x is Of<'wind'> => x.k === 'wind');
      (by[w?.grown ?? 0] ??= []).push(e.dmg);
    }
    for (const g of [0, 1, 2, 3]) expect(by[g]!.length, `${g}`).toBeGreaterThan(15);
    for (const g of [1, 2, 3]) expect(mean(by[g]!), `${g}`).toBeGreaterThan(mean(by[g - 1]!) * 1.1);
    const most = Math.max(...by.keys());
    expect(most).toBeGreaterThan(M.grownTimes);
    expect(mean(by.slice(M.grownTimes + 1).flat())).toBeLessThan(mean(by[M.grownTimes]!) * 1.15);
  });
  it('counts only what this one has done, and begins anew when it was broken', () => {
    let again = 0, others = 0;
    for (const ev of fights('dungRoller', climber(known('dungRoller')), { swordSkills: 'aggressive', defenseStyle: 'aggressive' }, 500)) {
      let n = 0;
      for (const e of ev) {
        if (e.k === 'enc') { if (n) others++; n = 0; }
        else if (e.k === 'break' && e.ab === roll) { n = 0; again++; }
        else if (e.k === 'wind' && e.ab === roll) { expect(e.grown ?? 0).toBe(n); n++; }
      }
    }
    expect(Math.min(again, others)).toBeGreaterThan(10);
  });
  it('says nothing of it the first time', () => {
    for (const ev of fights('dungRoller', climber(), {}, 30)) expect(told(ev)[0]?.grown).toBeUndefined();
  });
});

/** what a hunt of one fight has brought, and what happened in it */
const hunts = (id: string, state: HuntState, policy = {}, n = 200, field = only(id)) => Array.from({ length: n }, (_, i) => {
  const r = simulateHunting(state, field, { ...DEFAULT_POLICY, ...KIND, ...policy }, 1, (i + 1) * 7919, { traceBouts: 1 });
  return { r, ev: r.trace.flatMap((b) => b.ev) };
});

describe('one that runs for its life', () => {
  const away = move('springAntelope', 'flight');
  it('does so only when it is badly hurt, hops before it goes, and leaves nothing behind', () => {
    let gone = 0;
    for (const { r, ev } of hunts('springAntelope', climber(), { swordSkills: 'none' })) {
      for (const [k, e] of ev.entries()) if (e.k === 'wind' && e.ab === away.id) {
        const hp = ev.slice(0, k).findLast((x): x is Of<'hit'> => x.k === 'hit');
        expect(hp!.m).toBeLessThanOrEqual(M.flightBelow + 0.01);
      }
      const left = ev.filter((e) => e.k === 'gone').length, kills = ev.filter((e): e is Of<'kill'> => e.k === 'kill');
      gone += left;
      // what got away is nobody's: the hunt is worth what was beaten, and no more
      expect(Object.values(r.kills).reduce((a, b) => a + b, 0)).toBe(kills.length);
      expect(r.col).toBe(kills.reduce((a, e) => a + e.col, 0));
      for (const e of ev.filter((x) => x.k === 'gone')) expect(ev.some((w) => w.k === 'wind' && w.ab === away.id && e.t >= w.t + away.timing!.windupMs && e.t < w.t + away.timing!.windupMs + TICK)).toBe(true);
    }
    expect(gone).toBeGreaterThan(25);
  });
  it('is held by a Sword Skill that meets it hopping, and tries twice at the most', () => {
    const fled = (swordSkills: SwordSkillUsage) => { const runs = hunts('springAntelope', climber(known('springAntelope')), { swordSkills, ...all }, 300); return runs.flatMap((x) => x.ev).filter((e) => e.k === 'gone').length / runs.length; };
    expect(fled('opportunistic')).toBeLessThan(fled('none') * 0.75);
    for (const { ev } of hunts('springAntelope', climber(), { swordSkills: 'aggressive' })) {
      let n = 0;
      for (const e of ev) { if (e.k === 'enc') n = 0; else if (e.k === 'wind' && e.ab === away.id) expect(++n).toBeLessThanOrEqual(away.limit!); }
    }
  });
  it('makes room for the next of its group', () => {
    const field = { ...only('springAntelope'), surroundChance: 1 }, antelope = MONSTERS.springAntelope!, was = { hp: antelope.hp, breakable: away.breakable };
    // three hunters finish or hold nearly every one of them in time, so these are tougher than any that lives there
    antelope.hp *= 6; away.breakable = false;
    try {
      const all = hunts('springAntelope', climber(team('npc-tank-1', 'npc-striker-1')), { swordSkills: 'none' }, 80, field).map((x) => x.ev);
      const on = all.flatMap((ev) => ev.flatMap((e, k) => (e.k === 'gone' && (ev[k + 1] as Of<'enc'> | undefined)?.continuing ? [{ gone: e, next: ev[k + 1]! }] : [])));
      expect(on.length).toBeGreaterThan(20);
      for (const { gone, next } of on) expect(next.t).toBe(gone.t);
    } finally { antelope.hp = was.hp; if (was.breakable === undefined) delete away.breakable; else away.breakable = was.breakable; }
  });
});

describe('one that plays dead', () => {
  const trick = move('slyRaccoonDog', 'feign');
  const lies = (ev: TraceEvent[]) => ev.findIndex((e) => e.k === 'wind' && e.ab === trick.id);
  it('fools whoever does not know it: the weapon is lowered, and it is gone without leaving anything', () => {
    const fooled = hunts('slyRaccoonDog', climber(), { swordSkills: 'none' }, 300).filter(({ ev }) => lies(ev) >= 0);
    expect(fooled.length).toBeGreaterThan(60);
    for (const { r, ev } of fooled) {
      expect(ev[lies(ev) + 1]!.k).toBe('gone');
      // it looks beaten, and nothing of it has broken
      expect(ev.slice(0, lies(ev)).findLast((e): e is Of<'hit'> => e.k === 'hit')!.m).toBe(0);
      const kills = ev.filter((e): e is Of<'kill'> => e.k === 'kill');
      expect(r.col).toBe(kills.reduce((a, e) => a + e.col, 0));
    }
    // and it is noticed the sooner or the later, as any other move is
    const noticed = share(fooled, ({ r }) => (r.observations[`monster:slyRaccoonDog:ability:${trick.id}`] ?? 0) > 0);
    expect(noticed).toBeGreaterThan(0.2);
    expect(noticed).toBeLessThan(1);
  });
  it('fools nobody who knows it, nor anybody in company', () => {
    for (const state of [climber(known('slyRaccoonDog', 'inferred')), climber(team('npc-striker-1'))]) {
      const seen = hunts('slyRaccoonDog', state, { swordSkills: 'none' }, 300).filter(({ ev }) => lies(ev) >= 0);
      expect(seen.length).toBeGreaterThan(40);
      expect(share(seen, ({ ev }) => ev.some((e) => e.k === 'gone'))).toBeLessThan(0.02);
      // one blow is enough, and nobody misses what lies there
      expect(share(seen, ({ ev }) => { const next = ev.slice(lies(ev) + 1).find((e) => e.k === 'hit' || e.k === 'ally' || e.k === 'miss'); return next?.k !== 'miss'; })).toBe(1);
    }
  });
  it('does it once, and only the last of a group does', () => {
    const field = { ...only('slyRaccoonDog'), surroundChance: 1 };
    for (const { ev } of hunts('slyRaccoonDog', climber({ ...known('slyRaccoonDog'), ...team('npc-tank-1', 'npc-striker-1') }), {}, 200, field)) {
      const k = lies(ev);
      if (k < 0) continue;
      const rest = ev.slice(k + 1), over = rest.findIndex((e) => e.k === 'enc' && !e.continuing), same = over < 0 ? rest : rest.slice(0, over);
      expect(same.some((e) => e.k === 'enc' || (e.k === 'wind' && e.ab === trick.id))).toBe(false);
    }
  });
});

describe('one that calls others than its own', () => {
  it('brings a cow, which is worth what a cow is worth', () => {
    const call = move('bellowFrog'), cow = MONSTERS[call.calls!]!;
    expect(cow.id).toBe('tremblingCow');
    let heard = 0, cows = 0;
    for (const { r, ev } of hunts('bellowFrog', climber(), { swordSkills: 'none' }, 300)) {
      const howls = ev.filter((e) => e.k === 'howl').length, came = ev.filter((e): e is Of<'enc'> => e.k === 'enc' && e.mon === cow.id).length;
      expect(came).toBeLessThanOrEqual(howls);
      heard += howls; cows += came;
      if (r.kills[cow.id]) expect(r.observations[`monster:${cow.id}:sighted`]).toBeGreaterThan(0);
    }
    expect(heard).toBeGreaterThan(30);
    // whoever called may be the last that is fought, if the hunter breaks off
    expect(cows).toBeGreaterThan(heard * 0.6);
    // and a cow lives there as well, so that nobody is told of a creature from elsewhere
    expect(home('bellowFrog').spawns.some((s) => s.monsterId === cow.id)).toBe(true);
  });
  it('brings nobody when it is cut short', () => {
    const heard = (swordSkills: SwordSkillUsage) => { const ev = fights('bellowFrog', climber(known('bellowFrog')), { swordSkills, ...all }, 300).flat(); return ev.filter((e) => e.k === 'howl').length / ev.filter((e) => e.k === 'wind' && e.ab === move('bellowFrog').id).length; };
    for (const u of ['opportunistic', 'aggressive'] as const) expect(heard(u), u).toBeLessThan(heard('none') * 0.9);
  });
});

describe('one that remembers everybody\'s favourite technique', () => {
  const magpie = MONSTERS.keenMagpie!, eye = magpie.keen!;
  /** one who has done the same thing four hundred times */
  const wont = (id: string, more: Partial<HuntState> = {}) => { const s = climber(more); return { ...s, familiarity: { ...s.familiarity, swordSkills: { [id]: { value: 1, seen: 400 } } } }; };
  const tries = (ev: TraceEvent[], id: string) => ev.filter((e): e is Of<'hit'> | Of<'miss'> => (e.k === 'hit' || e.k === 'miss') && e.ss === id);
  it('steps out of its way, and of no other\'s', () => {
    const favourite = 'slant', other = 'horizontal';
    const landed = (id: string) => share(tries(fights(magpie.id, wont(favourite), { swordSkills: 'aggressive', swordSkillId: id }, 250).flat(), id), (e) => e.k === 'hit');
    expect(landed(favourite)).toBeLessThan(landed(other) * 0.75);
    // the same technique against a creature without that eye
    const elsewhere = share(tries(fights('windWasp', wont(favourite), { swordSkills: 'aggressive', swordSkillId: favourite }, 250).flat(), favourite), (e) => e.k === 'hit');
    expect(landed(favourite)).toBeLessThan(elsewhere * 0.75);
  });
  it('is found out by being seen through, and then something else is tried', () => {
    const favourite = 'slant', fact = `monster:${magpie.id}:ability:${eye.id}`;
    const met = hunts(magpie.id, wont(favourite), { swordSkills: 'aggressive', swordSkillId: favourite }, 60);
    for (const { r, ev } of met) if (ev.some((e) => e.k === 'read' && e.ss === favourite && e.n === BALANCE.hunting.learn.maxStacks)) expect(r.observations[fact]).toBeGreaterThan(0);
    expect(share(met, ({ r }) => (r.observations[fact] ?? 0) > 0)).toBeGreaterThan(0.8);
    const used = (state: HuntState) => { const skills = fights(magpie.id, state, { swordSkills: 'aggressive', ...all }, 250).flat().filter((e): e is Of<'act'> => e.k === 'act' && e.a === 'skill'); return share(skills, (e) => e.ss === favourite); };
    expect(used(wont(favourite))).toBeGreaterThan(0.1);
    expect(used(wont(favourite, known(magpie.id)))).toBeLessThan(0.02);
  });
  it('knows nothing of whoever has used none yet, nor of a stranger at one\'s side', () => {
    const ev = fights(magpie.id, climber(team('npc-striker-1')), { swordSkills: 'none' }, 80).flat();
    expect(ev.some((e) => e.k === 'read' && e.n === BALANCE.hunting.learn.maxStacks && e.who > 0 && !ev.some((x) => x.k === 'read' && x.who === e.who && x.ss === e.ss && x.n === 1))).toBe(false);
  });
});

describe('hunting on floor 2', () => {
  const grounds = Object.values(HUNTING_AREAS).filter((a) => a.floor === 2);
  it('comes to the same however it is settled', () => {
    for (const a of grounds) for (const s of [climber({ potions: 5 }), climber({ potions: 5, ...team('npc-tank-1', 'npc-striker-2') })]) {
      const whole = simulateHunting(s, a, STARTING_POLICY, 40, 77);
      let state = s, rng = 77, xp = 0, left = 40;
      while (left > 0) {
        const r = simulateHunting(state, a, STARTING_POLICY, Math.min(left, 7), rng);
        state = r.state; rng = r.rngState; xp += r.xpGained; left -= r.boutsUsed;
        if (r.outcome !== 'continue') break;
      }
      expect([xp, rng], a.id).toEqual([whole.xpGained, whole.rngState]);
      expect(state, a.id).toEqual(whole.state);
    }
  });

  it('has a creature on every ground that is met nowhere else', () => {
    const homes = (id: string) => grounds.filter((a) => a.spawns.some((s) => s.monsterId === id)).length;
    for (const a of grounds) expect(a.spawns.some((s) => homes(s.monsterId) === 1), a.nameKo).toBe(true);
    // and something on each that comes at one in a way of its own
    for (const a of grounds) expect(a.spawns.some((s) => habitsOf(MONSTERS[s.monsterId]!).some((h) => h.manner || h === MONSTERS[s.monsterId]!.front || h === MONSTERS[s.monsterId]!.keen || h.kind === 'packHowl')), a.nameKo).toBe(true);
  });
});
