import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BALANCE } from '@aincrad/game-data';
import type { OperationPlan } from '@aincrad/shared';
import {
  ASSAULT_RULES_VERSION, CALIBRATION_RULES_VERSION, FULL_PARTY, PARTY6, bossRaid, braced, desertChance, distanceFactor, initCombat, preyBonus, stepCombat, wallEscape,
  type CombatEvent, type CombatInit, type CombatState, type LeapSim, type Unit,
} from '../src/index.ts';

const RT = BALANCE.combat.calibration.rout;
const LP = BALANCE.combat.calibration.leap;
const TICK = BALANCE.combat.tickMs;
/** at most one settling push between overlapping bodies (occupancy.settle); any walking step is several times more */
const SETTLE_M = BALANCE.combat.occupancy.settle + 1e-6;

function run(init: CombatInit, until: number) {
  const s = initCombat(init);
  const ev: CombatEvent[] = [];
  while (s.tick < until && !s.outcome) ev.push(...stepCombat(init, s, [], Math.min(until, s.tick + 50)));
  return { s, ev };
}

/** What happens to those who run is the subject here, so many run: the live game keeps desertion rare (raid pacing). */
function manyDesert() {
  const D = RT.desert as { hpWeight: number; morale: number };
  const live = { ...D };
  beforeAll(() => { Object.assign(D, { hpWeight: 0.2, morale: 0.1 }); });
  afterAll(() => { Object.assign(D, live); });
}

const unit = (hp: number, z: number) => ({ hp, maxHp: 100, flow: { coh: { pace: 1, z } } }) as unknown as Unit;

describe('combat-1.9 rout: where the wounded stand, who runs', () => {
  it('waiting distance is a draw around the band, pushed out by the square of lost HP', () => {
    expect(distanceFactor(unit(100, 0))).toBeCloseTo(1, 9);
    // a draw moves it nearer or further, within its clamps
    expect(distanceFactor(unit(100, -1))).toBeCloseTo(1 - RT.spread.sigma, 9);
    expect(distanceFactor(unit(100, 1))).toBeCloseTo(1 + RT.spread.sigma, 9);
    expect(distanceFactor(unit(100, -10))).toBeCloseTo(RT.spread.min, 9);
    // the shift grows with the square of what it has lost: half HP a quarter of the way, empty all the way
    const half = distanceFactor(unit(50, 0)) - 1, low = distanceFactor(unit(20, 0)) - 1;
    expect(half).toBeCloseTo(RT.hpFar * 0.25, 9);
    expect(low).toBeCloseTo(RT.hpFar * 0.64, 9);
    expect(low / half).toBeGreaterThan(0.8 / 0.5);
  });

  it('an NPC is likelier to run the lower its HP — steeply, by the square — and its leader can hold it', () => {
    const m = BALANCE.combat.calibration.cohesion.morale.base;
    expect(desertChance(RT.desert.below, m, 0)).toBe(0);
    const at = (hp: number) => desertChance(hp, m, 0);
    // each step down in HP costs more than the one before
    expect(at(0.4) - at(0.6)).toBeGreaterThan(at(0.6) - at(0.8));
    expect(at(0.2) - at(0.4)).toBeGreaterThan(at(0.4) - at(0.6));
    // a commanding leader (charisma on the field) and high morale keep it in line; low morale pushes it out
    expect(desertChance(0.3, m, 10)).toBeLessThan(at(0.3));
    expect(desertChance(0.3, 0.9, 0)).toBeLessThan(desertChance(0.3, 0.2, 0));
    expect(desertChance(0, 0, 0)).toBeLessThanOrEqual(RT.desert.max);
  });

  let r19: { s: CombatState; ev: CombatEvent[] };
  beforeAll(() => { r19 = run(bossRaid({ parties: 4, npcs: PARTY6, seed: 2, knowledge: 'observed', rules: CALIBRATION_RULES_VERSION }), 3000); });

  it('fighters draw their own distances, and only wounded NPCs desert', () => {
    const zs = r19.s.units.filter((u) => u.side === 'ally' && u.flow?.coh?.z !== undefined).map((u) => u.flow!.coh!.z!);
    expect(zs.length).toBeGreaterThan(10);
    const mean = zs.reduce((a, z) => a + z, 0) / zs.length;
    const sd = Math.sqrt(zs.reduce((a, z) => a + (z - mean) ** 2, 0) / zs.length);
    expect(sd).toBeGreaterThan(0.4);
    for (const e of r19.ev.filter((x) => x.k === 'desert') as Extract<CombatEvent, { k: 'desert' }>[]) {
      const u = r19.s.units.find((x) => x.id === e.u)!;
      expect(u.kind).toBe('npc');
      expect(e.hp).toBeLessThan(RT.desert.below);
    }
  });

  it('is deterministic: the same seed runs the same rout', () => {
    const again = run(bossRaid({ parties: 4, npcs: PARTY6, seed: 2, knowledge: 'observed', rules: CALIBRATION_RULES_VERSION }), 3000);
    const pick = (ev: CombatEvent[]) => JSON.stringify(ev.filter((e) => ['desert', 'relief', 'rout', 'bound'].includes(e.k)));
    expect(pick(again.ev)).toBe(pick(r19.ev));
  });
});

describe('combat-1.9 relief: leaders ask, the commander decides', () => {
  it('a strained party asks before any answer; a party on watch is traded only with its post handed over', () => {
    const plan = { version: 1, parties: {
      A: [{ id: 'a-boss', kind: 'engageBoss' }],
      B: [{ id: 'b-watch', kind: 'standbyAdds', destination: { kind: 'zone', zoneId: 'gateNorth' }, between: 'wait' }],
      C: [{ id: 'c-boss', kind: 'engageBoss' }],
      D: [{ id: 'd-reserve', kind: 'hold', destination: { kind: 'zone', zoneId: 'rally' }, arrival: { quorum: 'majority' } }],
    } } as OperationPlan;
    const { ev } = run(bossRaid({ parties: 4, npcs: PARTY6, seed: 4, knowledge: 'observed', rules: CALIBRATION_RULES_VERSION, sentinels: true, plan }), 5000);
    const relief = ev.filter((e) => e.k === 'relief') as Extract<CombatEvent, { k: 'relief' }>[];
    expect(relief.some((e) => e.res === 'request')).toBe(true);
    // the watch at the passage passes from party to party: whoever holds it is only taken off with it handed over
    let watch = 'B', handedOver = 0;
    for (const e of relief.filter((x) => x.res !== 'request')) {
      // every answer follows a request from that party
      expect(relief.some((r) => r.res === 'request' && r.party === e.party && r.t < e.t)).toBe(true);
      if (e.res !== 'granted') continue;
      const takes = ev.some((o) => o.k === 'order' && o.t === e.t && (o as { party: string }).party === e.party
        && (o as { kind: string }).kind === 'standbyAdds');
      expect(takes).toBe(e.by === watch);
      if (takes) { watch = e.party; handedOver++; }
    }
    expect(handedOver).toBeGreaterThan(0);
    // a granted relief sends the fresh party at the boss
    for (const g of relief.filter((x) => x.res === 'granted')) {
      expect(ev.some((e) => e.k === 'order' && e.t === g.t && (e as { party: string }).party === g.by && (e as { kind: string }).kind === 'engageBoss')).toBe(true);
    }
  });
});

describe('combat-1.9 relief: a post goes only to a party that can hold it', () => {
  manyDesert();
  it('a strained party takes over a post only with postQuorum of it still fighting; a broken one is not given it', () => {
    const plan = { version: 1, parties: {
      A: [{ id: 'a-boss', kind: 'engageBoss' }],
      B: [{ id: 'b-watch', kind: 'standbyAdds', destination: { kind: 'zone', zoneId: 'gateNorth' }, between: 'wait' }],
      C: [{ id: 'c-boss', kind: 'engageBoss' }],
      D: [{ id: 'd-boss', kind: 'engageBoss' }],
    } } as OperationPlan;
    let trades = 0, keptFromBroken = 0;
    for (const seed of [1, 2, 6]) {
      const init = bossRaid({ parties: 4, npcs: PARTY6, seed, knowledge: 'observed', rules: CALIBRATION_RULES_VERSION, sentinels: true, plan });
      // no opening guards: B stays quiet at its post, a party the commander could trade with
      init.combatants = init.combatants.filter((c) => c.side !== 'enemy' || c.monsterId === 'koboldLord');
      const s = initCombat(init);
      while (s.tick < 3000 && !s.outcome) {
        const ev = stepCombat(init, s, [], s.tick + 1);
        for (const e of ev) {
          if (e.k !== 'relief' || e.res === 'request') continue;
          const mine = s.units.filter((u) => u.side === 'ally' && u.partyId === e.party);
          const share = mine.filter((u) => u.state === 'active').length / mine.length;
          const op = s.op!;
          const post = op.missions.find((m) => m.id === op.parties.B!.active);
          const tookPost = ev.some((o) => o.k === 'order' && (o as { party: string }).party === e.party && (o as { kind: string }).kind === 'standbyAdds');
          if (tookPost) { trades++; expect(share).toBeGreaterThanOrEqual(RT.relief.postQuorum); }
          else if (e.res === 'refused' && share < RT.relief.postQuorum && post?.kind === 'standbyAdds' && post.state !== 'executing') keptFromBroken++;
        }
      }
    }
    // the rule is live both ways: posts are still traded, and a quiet post is kept from a broken party
    expect(trades).toBeGreaterThan(0);
    expect(keptFromBroken).toBeGreaterThan(0);
  });
});

describe('combat-1.9 boss bounds', () => {
  it('bounds far faster than a fighter runs; a defender on its path stops it short; older rules walk', () => {
    const bounds = r(ASSAULT_RULES_VERSION);
    expect(bounds.length).toBe(0);
    const b19 = r(CALIBRATION_RULES_VERSION);
    expect(b19.length).toBeGreaterThan(5);
    const flying = b19.filter((e) => e.ms > 0);
    for (const e of flying) {
      const m = Math.hypot(e.tx - e.x, e.ty - e.y);
      // never a bound in place: a free bound is at least a real hop (the wall pull never leaves less); one a defender's
      // line stopped short is cut there, but still a move
      expect(m).toBeGreaterThanOrEqual(e.held ? 0.3 - 0.15 : LP.minHopM - 0.15);
      expect(m).toBeLessThanOrEqual(LP.hopM[1] + 0.15);
    }
    // a defender's line meets some of them
    expect(flying.some((e) => e.held)).toBe(true);
    const speed = Math.max(...flying.map((e) => Math.hypot(e.tx - e.x, e.ty - e.y) / (e.ms / 1000)));
    expect(speed).toBeGreaterThan(2.5 * BALANCE.combat.speed.player);
    // and over ground, landings included: overwhelmingly faster than anyone runs (no one outruns it)
    const sustained = ((LP.hopM[0] + LP.hopM[1]) / 2) / ((LP.airMs + LP.landMs) / 1000);
    expect(sustained).toBeGreaterThan(2.5 * Math.max(BALANCE.combat.speed.player, BALANCE.combat.speed.npc));
  });

  function r(rules: string) {
    const { ev } = run(bossRaid({ parties: 4, npcs: PARTY6, seed: 2, knowledge: 'observed', rules: rules as never }), 2000);
    return ev.filter((e) => e.k === 'bound') as Extract<CombatEvent, { k: 'bound' }>[];
  }

  it('pressed against a wall between its patterns, it bounds back towards the room', () => {
    const boss = { id: 'e1', side: 'enemy', monsterId: 'koboldLord', pos: { x: 0.9, y: 10 }, facing: 0, flow: {} } as unknown as Unit;
    let seed = 7;
    const sim = {
      init: { field: { w: 40, h: 20 } }, s: { units: [boss] }, t: 100, allies: () => [], ev: () => {},
      rng: { next: () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32) },
    } as unknown as LeapSim;
    expect(wallEscape(sim, boss)).toBe(true);
    const b = boss.flow!.bound!;
    expect(b.to.x).toBeGreaterThan(b.from.x + LP.minHopM);
    // not again at once
    boss.flow!.bound = undefined;
    expect(wallEscape(sim, boss)).toBe(false);
  });
});

describe('combat-1.9 the boss hunts those who run', () => {
  manyDesert();
  it('a fighter running away draws it, the more the more wounded; a wounded one still fighting a little', () => {
    const u = (hp: number, state: Unit['state']) => ({ hp, maxHp: 100, state }) as unknown as Unit;
    const sim = {} as LeapSim;
    expect(preyBonus(sim, u(100, 'active'))).toBe(0);
    expect(preyBonus(sim, u(60, 'active'))).toBe(0);
    expect(preyBonus(sim, u(20, 'active'))).toBeCloseTo(LP.chase.wounded * 0.64, 9);
    expect(preyBonus(sim, u(90, 'withdrawing'))).toBeCloseTo(LP.chase.prey * 1.01, 9);
    expect(preyBonus(sim, u(20, 'withdrawing'))).toBeCloseTo(LP.chase.prey * 1.64, 9);
  });

  it('turns on deserters while others still fight; under 1.8 a fighter who runs is safe from it', () => {
    const hunted = (rules: string) => {
      const { ev } = run(bossRaid({ parties: 4, npcs: PARTY6, seed: 2, knowledge: 'observed', rules }), 3000);
      const ran = new Set<string>();
      let n = 0;
      for (const e of ev) {
        if (e.k === 'desert' || e.k === 'withdraw') ran.add(e.u);
        else if (e.k === 'attention' && ran.has(e.target)) n++;
      }
      return { ran: ran.size, n };
    };
    const v19 = hunted(CALIBRATION_RULES_VERSION);
    expect(v19.ran).toBeGreaterThan(0);
    expect(v19.n).toBeGreaterThan(0);
    expect(hunted(ASSAULT_RULES_VERSION).n).toBe(0);
  });
});

describe('combat-1.9 thrown by a blow, trampled by a bound', () => {
  const HR = BALANCE.combat.calibration.hitReact;
  const curve = (loss: number) => Math.min(HR.knockMax, HR.knockM + HR.knockMax * (loss / HR.fullAt) ** HR.pow);
  let r: { s: CombatState; ev: CombatEvent[] };
  const init = bossRaid({ parties: 4, npcs: PARTY6, seed: 2, knowledge: 'observed', rules: CALIBRATION_RULES_VERSION });
  it('a blow throws its victim steeply further the more it took: metres for a heavy one, never a push for a light one', () => {
    r = run(init, 3000);
    const maxHp = new Map(initCombat(init).units.map((u) => [u.id, u.maxHp]));
    type Knock = Extract<CombatEvent, { k: 'knock' }>;
    let checked = 0;
    for (const h of r.ev) {
      if (h.k !== 'hit' || h.u !== 'e1' || h.dmg <= 0) continue;
      const k = r.ev.find((e) => e.k === 'knock' && e.t === h.t && e.u === h.target) as Knock | undefined;
      if (!k || k.wall) continue;
      const want = curve(h.dmg / maxHp.get(h.target)!);
      // the full throw, or a technique driven into the blow kept its footing (× metKnock); the field edge cuts short
      const full = Math.abs(k.m - want) < 0.06, met = Math.abs(k.m - want * HR.metKnock) < 0.06;
      expect(full || met || k.m < want).toBe(true);
      checked++;
    }
    expect(checked).toBeGreaterThan(20);
    // the curve itself: light blows barely move, heavy ones fly far, and doubling the loss more than doubles the throw
    expect(curve(0.05)).toBeLessThan(1);
    expect(curve(0.3)).toBeGreaterThan(4.5);
    expect(curve(0.45)).toBe(HR.knockMax);
    expect(curve(0.3) - HR.knockM).toBeGreaterThan(2 * (curve(0.15) - HR.knockM));
  });

  it('a throw is a flight: the fighter lands where it was thrown, and is held until it has landed and steadied', () => {
    type Knock = Extract<CombatEvent, { k: 'knock' }>;
    const k = r.ev.find((e) => e.k === 'knock' && (e as Knock).air! > 300) as Knock;
    expect(k).toBeDefined();
    const s = initCombat(init);
    stepCombat(init, s, [], k.t + 1);
    const u = s.units.find((x) => x.id === k.u)!;
    expect(u.flow?.flung).toBeDefined();
    expect(u.holdUntil).toBeGreaterThanOrEqual(k.t + Math.round(k.air! / TICK));
    stepCombat(init, s, [], k.t + Math.ceil(k.air! / TICK) + 1);
    if (u.flow?.flung === undefined && s.units.find((x) => x.id === k.u)!.state !== 'down') {
      // landed on its throw's end (the settling of overlapping bodies aside)
      expect(Math.hypot(u.pos.x - k.tx!, u.pos.y - k.ty!)).toBeLessThan(0.3);
    }
  });

  it('thrown far, it crashes down: damage growing with the distance, at its landing, only past fallFromM', () => {
    const F = BALANCE.combat.calibration.fling;
    type Knock = Extract<CombatEvent, { k: 'knock' }>;
    type Fall = Extract<CombatEvent, { k: 'fall' }>;
    const maxHp = new Map(initCombat(init).units.map((u) => [u.id, u.maxHp]));
    const falls = r.ev.filter((e) => e.k === 'fall') as Fall[];
    expect(falls.length).toBeGreaterThan(0);
    for (const f of falls) {
      // the throw it lands from: the last one of this fighter before its landing
      const k = (r.ev.filter((e) => e.k === 'knock' && e.u === f.u && e.t < f.t && (e as Knock).air) as Knock[]).at(-1)!;
      expect(f.t).toBe(k.t + Math.max(1, Math.round(k.air! / TICK)));
      expect(k.m).toBeGreaterThan(F.fallFromM);
      const want = Math.round(maxHp.get(f.u)! * F.fallPerM * (k.m - F.fallFromM) * (k.wall ? F.wallMult : 1));
      expect(Math.abs(f.dmg - want)).toBeLessThanOrEqual(1);
    }
    // a short throw lands softly
    const soft = (r.ev.filter((e) => e.k === 'knock' && (e as Knock).air && (e as Knock).m <= F.fallFromM) as Knock[]);
    for (const k of soft.slice(0, 20)) expect(falls.some((f) => f.u === k.u && f.t === k.t + Math.max(1, Math.round(k.air! / TICK)))).toBe(false);
  });

  it('only a fighter meeting it with a technique or parry stops a bound; it tramples the others in its way', () => {
    const boss = { id: 'e1' } as Unit;
    const sim = { t: 10 } as LeapSim;
    const f = (act: object | null, extra: object = {}) => ({ state: 'active', holdUntil: 0, act, ...extra }) as unknown as Unit;
    expect(braced(sim, f({ kind: 'skill', phase: 'prep', target: 'e1' }), boss)).toBe(true);
    expect(braced(sim, f({ kind: 'parry', phase: 'prep', target: 'e1' }), boss)).toBe(true);
    expect(braced(sim, f(null), boss)).toBe(false);
    expect(braced(sim, f({ kind: 'attack', phase: 'prep', target: 'e1' }), boss)).toBe(false);
    expect(braced(sim, f({ kind: 'skill', phase: 'prep', target: 'e2' }), boss)).toBe(false);
    expect(braced(sim, f({ kind: 'skill', phase: 'recover', target: 'e1' }), boss)).toBe(false);
    expect(braced(sim, f({ kind: 'skill', phase: 'prep', target: 'e1' }, { holdUntil: 20 }), boss)).toBe(false);
    const tr = r.ev.filter((e) => e.k === 'trample');
    expect(tr.length).toBeGreaterThan(0);
    for (const e of tr as Extract<CombatEvent, { k: 'trample' }>[]) expect(e.dmg).toBeGreaterThan(0);
    // none under older rules
    expect(run(bossRaid({ parties: 4, npcs: PARTY6, seed: 2, knowledge: 'observed', rules: ASSAULT_RULES_VERSION }), 1500).ev.some((e) => e.k === 'trample')).toBe(false);
  });
});

describe('combat-1.9 the hunt: a runner within its range is run down', () => {
  manyDesert();
  // The hunt is the subject, not how long the raid lasts: it keeps the boss health this fight was written with. Known
  // and unchanged by raid health: a runner already stepping through the exit when the boss turns to it (0.2–0.3 s) gets out.
  const pacing = BALANCE.combat.calibration.pacing as { bossHp: number }, live = pacing.bossHp;
  beforeAll(() => { pacing.bossHp = 1.2; });
  afterAll(() => { pacing.bossHp = live; });
  it('a hunt ends in a catch (or, rarely, is given up); runners it hunts do not get away, and it rests after one', () => {
    const C = LP.chase;
    const init = bossRaid({ parties: 8, npcs: FULL_PARTY.slice(0, 5), seed: 16, knowledge: 'verified' as never, rules: CALIBRATION_RULES_VERSION, sentinels: true, maxTicks: 3000 });
    const s = initCombat(init);
    let hunts = 0, caught = 0, escaped = 0, cur: string | null = null, lastEnd = -Infinity, restBroken = 0;
    while (s.tick < 3000 && !s.outcome) {
      const ev = stepCombat(init, s, [], s.tick + 1);
      const boss = s.units.find((u) => u.monsterId === 'koboldLord')!;
      const h = boss.flow?.hunt;
      for (const x of ev) {
        if (cur && (x.k === 'hit' || x.k === 'trample') && x.u === boss.id && x.target === cur) { caught++; cur = null; lastEnd = s.tick; }
        if (cur && x.k === 'withdrawn' && x.u === cur) { escaped++; cur = null; lastEnd = s.tick; }
      }
      if (cur && h?.id !== cur) { cur = null; lastEnd = s.tick; }
      if (!cur && h?.id) {
        // a new hunt never starts during the rest after the last one
        if (s.tick - lastEnd < Math.round(C.restMs / TICK) - 1) restBroken++;
        cur = h.id; hunts++;
      }
    }
    expect(hunts).toBeGreaterThanOrEqual(3);
    expect(caught / hunts).toBeGreaterThanOrEqual(0.75);
    expect(escaped).toBe(0);
    expect(restBroken).toBe(0);
  }, 120_000); // 48 fighters stepped tick by tick: about 38 s alone
});

describe('combat-1.9 Sword Skills: planted preparation, dash on execution', () => {
  it('a fighter does not walk while it prepares or holds a technique (only a boss landing can throw it)', () => {
    const init = bossRaid({ parties: 4, npcs: PARTY6, seed: 2, knowledge: 'observed', rules: CALIBRATION_RULES_VERSION });
    const s = initCombat(init);
    const held = new Map<string, { x: number; y: number; act: object }>();
    let checked = 0, still = 0, dashed = 0;
    while (s.tick < 2500 && !s.outcome) {
      const ev = stepCombat(init, s, [], s.tick + 1);
      const thrown = new Set(ev.filter((e) => e.k === 'knock').map((e) => (e as { u: string }).u));
      for (const u of s.units) {
        const as = u.act?.assault;
        const prev = held.get(u.id);
        if (as && (as.stage === 'preMotion' || as.stage === 'armed')) {
          if (prev && prev.act === u.act && !thrown.has(u.id)) {
            // no step of its own: at most the settling of two bodies that overlap (a walking step is ~0.45 m a tick)
            const moved = Math.hypot(u.pos.x - prev.x, u.pos.y - prev.y);
            expect(moved).toBeLessThan(SETTLE_M);
            if (moved < 1e-9) still++;
            checked++;
          }
          held.set(u.id, { x: u.pos.x, y: u.pos.y, act: u.act! });
        } else {
          if (prev && as?.stage === 'committed' && prev.act === u.act && Math.hypot(u.pos.x - prev.x, u.pos.y - prev.y) > 0.05) dashed++;
          held.delete(u.id);
        }
      }
    }
    expect(checked).toBeGreaterThan(50);
    // and almost always not even that
    expect(still / checked).toBeGreaterThan(0.97);
    // execution is the dash
    expect(dashed).toBeGreaterThan(0);
    expect(TICK).toBeGreaterThan(0);
  });
});
