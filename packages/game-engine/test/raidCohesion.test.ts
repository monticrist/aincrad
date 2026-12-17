// combat-1.9 raid behaviour (A36): a raid that does not move as one body, boss blows that rock and push, the boss's
// wide basic swing, where each group waits, and the nerve check when a teammate falls.
import { beforeAll, describe, expect, it } from 'vitest';
import { BALANCE, BOSS_BASICS } from '@aincrad/game-data';
import {
  ASSAULT_RULES_VERSION, CALIBRATION_RULES_VERSION, PARTY6, bandRadii, bossRaid, commandOf, distanceFactor, initCombat, isDefender, leaderOf, nerveOf, reachTo,
  stepCombat, type CombatEvent, type CombatInit, type CombatState, type FrontSim,
} from '../src/index.ts';

const C = BALANCE.combat.calibration;

function run(init: CombatInit, until: number) {
  const s = initCombat(init);
  const ev: CombatEvent[] = [];
  while (s.tick < until && !s.outcome) ev.push(...stepCombat(init, s, [], Math.min(until, s.tick + 50)));
  return { s, ev };
}

const raid = (rules: string, seed = 2, parties = 4) => bossRaid({ parties, npcs: PARTY6, seed, knowledge: 'observed', rules });
const bossOf = (s: CombatState) => s.units.find((u) => u.monsterId === 'koboldLord')!;

describe('combat-1.9: boss blows, the basic swing and where each group waits', () => {
  let r19: { s: CombatState; ev: CombatEvent[] };
  let r18: { s: CombatState; ev: CombatEvent[] };
  beforeAll(() => {
    r19 = run(raid(CALIBRATION_RULES_VERSION), 2400);
    r18 = run(raid(ASSAULT_RULES_VERSION), 2400);
  }, 240_000);

  it('a boss blow that lands knocks its victim back and rocks it, within the authored bounds; older rules never do', () => {
    const knocks = r19.ev.filter((e) => e.k === 'knock') as Extract<CombatEvent, { k: 'knock' }>[];
    expect(knocks.length).toBeGreaterThan(20);
    for (const k of knocks) {
      // (a throw the field's edge cut short is shorter)
      if (!k.cut) expect(k.m).toBeGreaterThanOrEqual(Math.round(C.hitReact.knockM * C.hitReact.metKnock * 100) / 100 - 0.01);
      expect(k.m).toBeLessThanOrEqual(C.hitReact.knockMax);
      // a wall it slams into rocks it longer
      expect(k.ms).toBeLessThanOrEqual(C.hitReact.stunMax + (k.wall ? C.fling.wallStunMs : 0));
      expect(k.ms).toBeGreaterThanOrEqual(C.hitReact.stunMs);
    }
    expect(r18.ev.some((e) => e.k === 'knock')).toBe(false);
  });

  it('the boss swings its wide basic every one to two seconds between its patterns (seen as a telegraph)', () => {
    const basic = BOSS_BASICS.koboldLord!;
    const boss = bossOf(r19.s);
    const tele = r19.ev.filter((e) => e.k === 'telegraph' && e.u === boss.id && e.ability === basic.id) as Extract<CombatEvent, { k: 'telegraph' }>[];
    expect(tele.length).toBeGreaterThan(20);
    for (const t of tele) expect(t.area).toMatchObject({ shape: 'cone', radius: basic.shape.radius, angle: basic.shape.angle });
    // consecutive basics with no pattern between them are spaced by wind-up + recovery + the authored gap
    const patterns = new Set(r19.ev.filter((e) => e.k === 'telegraph' && e.u === boss.id && e.ability !== basic.id).map((e) => e.t));
    const tick = BALANCE.combat.tickMs;
    const gaps: number[] = [];
    for (let i = 1; i < tele.length; i++) {
      const a = tele[i - 1]!.t, b = tele[i]!.t;
      if ([...patterns].some((p) => p > a && p < b)) continue;
      gaps.push((b - a) * tick);
    }
    expect(gaps.length).toBeGreaterThan(5);
    const min = basic.shape.windupMs + basic.shape.recoverMs + basic.gapMs[0];
    for (const g of gaps) expect(g).toBeGreaterThanOrEqual(min - tick);
    gaps.sort((x, y) => x - y);
    expect(gaps[Math.floor(gaps.length / 2)]!).toBeLessThanOrEqual(2600);
    // never under older rules (production patterns are untouched)
    expect(r18.ev.some((e) => e.k === 'telegraph' && e.ability === basic.id)).toBe(false);
  });

  it('attackers wait at twice the defenders\' distance and the waiting group three times further out than before', () => {
    const s = r19.s;
    const boss = bossOf(s);
    const fake = (v19: boolean) => ({ init: raid(CALIBRATION_RULES_VERSION), s, t: s.tick, allies: () => [], solid: () => [], tac: () => ({}), known: () => undefined, v17: true, v18: true, v19 }) as unknown as FrontSim;
    const allies = s.units.filter((u) => u.side === 'ally');
    const defenders = allies.filter(isDefender);
    const strikers = allies.filter((u) => !isDefender(u));
    expect(defenders.length).toBeGreaterThan(0);
    const defendAt = Math.max(...defenders.map((u) => bandRadii(fake(true), u, boss).attack));
    for (const u of strikers) {
      const now = bandRadii(fake(true), u, boss);
      const before = bandRadii(fake(false), u, boss);
      // each fighter's own draw (N(1, σ), pushed out by wounds: rout.ts) scales its bands around the rule
      const k = distanceFactor(u);
      expect(now.ready).toBeGreaterThanOrEqual(2 * defendAt * Math.min(1, k));
      expect(now.observe).toBeGreaterThanOrEqual(3 * before.observe * k);
      // stepping in for a technique still goes to its reach
      expect(now.attack).toBe(before.attack);
    }
    // a defender standing by stays near enough to body-block: only its own draw and its wounds move it (rout.ts)
    for (const u of defenders) {
      const near = bandRadii(fake(false), u, boss).ready;
      expect(bandRadii(fake(true), u, boss).ready).toBeLessThanOrEqual(Math.max(near * distanceFactor(u), reachTo(boss, u) + 2) + 1e-9);
    }
  });
});

describe('combat-1.9: leaders, calls and the nerve check', () => {
  it('members do not see the boss move at the same moment: leaders call it, and some calls are not heeded', () => {
    const init = raid(CALIBRATION_RULES_VERSION, 1);
    const s = initCombat(init);
    let spread = 0;
    while (s.tick < 1500 && !s.outcome) {
      stepCombat(init, s, [], s.tick + 5);
      // what each member believes about where the boss stands differs from member to member while it moves
      const seen = new Set(s.units.filter((u) => u.side === 'ally' && u.state === 'active' && u.flow?.coh?.seen)
        .map((u) => `${u.flow!.coh!.seen!.x.toFixed(1)},${u.flow!.coh!.seen!.y.toFixed(1)}`));
      spread = Math.max(spread, seen.size);
    }
    expect(spread).toBeGreaterThan(3);
    const allies = s.units.filter((u) => u.side === 'ally');
    expect(allies.reduce((n, u) => n + (u.stats.callsHeeded ?? 0), 0)).toBeGreaterThan(0);
    expect(allies.reduce((n, u) => n + (u.stats.callsIgnored ?? 0), 0)).toBeGreaterThan(0);
    // paces differ too
    expect(new Set(allies.map((u) => u.flow?.coh?.pace?.toFixed(3))).size).toBeGreaterThan(5);
  });

  it('the party leader leads while standing; after it, the member with the best command takes over', () => {
    const init = raid(CALIBRATION_RULES_VERSION, 1, 2);
    const s = initCombat(init);
    const sim = { init, s, t: 0, allies: () => s.units.filter((u) => u.side === 'ally' && u.state === 'active') };
    const pid = s.units.find((u) => u.side === 'ally')!.partyId!;
    expect(leaderOf(sim, pid)!.id).toBe(init.partyLeaders![pid]);
    s.units.find((u) => u.id === init.partyLeaders![pid])!.state = 'down';
    const next = leaderOf(sim, pid)!;
    const best = Math.max(...sim.allies().filter((u) => u.partyId === pid).map(commandOf));
    expect(commandOf(next)).toBe(best);
  });

  it('a teammate falls: everyone in its party makes its own nerve check; the panicked back away, the others keep fighting', () => {
    const init = raid(CALIBRATION_RULES_VERSION, 3, 4);
    const s = initCombat(init);
    stepCombat(init, s, [], 600);
    const outcomes: Record<string, number> = { held: 0, shaken: 0, panicked: 0 };
    let checks = 0;
    // fell one member of each party in turn and look at what its party does
    for (const pid of [...new Set(s.units.filter((u) => u.side === 'ally').map((u) => u.partyId!))]) {
      const party = s.units.filter((u) => u.partyId === pid && u.state === 'active');
      const fallen = party.find((u) => !isDefender(u)) ?? party[0]!;
      fallen.hp = 0;
      fallen.state = 'down';
      const ev = stepCombat(init, s, [], s.tick + 2);
      const nerve = ev.filter((e) => e.k === 'nerve') as Extract<CombatEvent, { k: 'nerve' }>[];
      const standing = party.filter((u) => u !== fallen && u.state === 'active');
      expect(new Set(nerve.map((e) => e.u))).toEqual(new Set(standing.map((u) => u.id)));
      for (const e of nerve) { expect(e.cause).toBe(fallen.id); outcomes[e.res]!++; checks++; }
      for (const u of standing) {
        const e = nerve.find((x) => x.u === u.id)!;
        expect(nerveOf(u, s.tick)).toBe(e.res === 'held' ? null : e.res);
      }
    }
    expect(checks).toBeGreaterThan(10);
    // a roll, not a rule: some hold and some do not
    expect(outcomes.held).toBeGreaterThan(0);
    expect(outcomes.shaken + outcomes.panicked).toBeGreaterThan(0);
  });

  it('the same seed gives the same raid (the cohesion stream is seeded)', () => {
    const a = run(raid(CALIBRATION_RULES_VERSION, 5, 2), 900);
    const b = run(raid(CALIBRATION_RULES_VERSION, 5, 2), 900);
    expect(JSON.stringify(a.ev)).toBe(JSON.stringify(b.ev));
  });
});
