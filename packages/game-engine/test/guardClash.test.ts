import { describe, expect, it } from 'vitest';
import { BALANCE, ENCOUNTERS } from '@aincrad/game-data';
import { initCombat, runCombat, stepCombat, type CombatEvent, type CombatInit, type CombatState, type Unit } from '../src/combat.ts';
import { GUARD_RULES_VERSION, guardContribution, guardReadErrMs, guardWeight } from '../src/guardClash.ts';
import { weaponParry } from '../src/bossCombat.ts';
import { reachTo } from '../src/occupancy.ts';
import { bossRaid, PARTY6 } from './boss.helpers.ts';
import { party } from './combat.helpers.ts';

const TICK = BALANCE.combat.tickMs;
const enc = ENCOUNTERS.find((e) => !e.boss && e.id.includes('kobold')) ?? ENCOUNTERS.find((e) => !e.boss)!;

/**
 * A staged blow: one enemy winds up a swing at `victim` landing at tick T; the named members have techniques in
 * startup at that enemy, each landing at its own tick. Everyone else is out of the fight.
 */
function staged(members: { at: number; dist?: number; angle: number; guard?: boolean }[], victimIdx = 0) {
  const init: CombatInit = { ...party(enc.id, { seed: 1, npcs: PARTY6 }), rulesVersion: GUARD_RULES_VERSION };
  const s: CombatState = initCombat(init);
  const e = s.units.find((u) => u.side === 'enemy')!;
  for (const o of s.units) if (o.side === 'enemy' && o !== e) o.state = 'down';
  const fighters = s.units.filter((u) => u.side === 'ally' && u.role !== 'support' && weaponParry(u) >= 0.4);
  for (const o of s.units) if (o.side === 'ally' && !fighters.slice(0, members.length).includes(o)) o.state = 'withdrawn';
  const T = s.tick + 8;
  e.pos = { x: 20, y: 10 };
  e.hp = e.maxHp = 100000;
  e.act = { kind: 'attack', phase: 'prep', until: T, target: fighters[victimIdx]!.id };
  e.nextAttack = T + 100;
  members.forEach((m, i) => {
    const u = fighters[i]!;
    const r = m.dist ?? reachTo(u, e) - 0.15;
    u.pos = { x: e.pos.x + Math.cos(m.angle) * r, y: e.pos.y + Math.sin(m.angle) * r };
    u.facing = m.angle + Math.PI;
    const skill = u.skills[0]!;
    u.act = { kind: 'skill', phase: 'prep', until: T + m.at, target: e.id, skill };
    u.nextAttack = T + 100;
    if (m.guard !== false) u.flow = { ...(u.flow ?? {}), guard: { e: e.id, key: T } };
  });
  const evs: CombatEvent[] = [];
  evs.push(...stepCombat(init, s, [], T + 1));
  return { s, e, T, fighters: fighters.slice(0, members.length), evs };
}

describe('R1.6b Phase C cooperative defensive clash primitives', () => {
  it('contribution comes from weapon, body and technique; a blow weighs by its power and the body behind it', () => {
    const sword = { weaponType: 'oneHandedSword' }, rapier = { weaponType: 'rapier' };
    const sk = { id: 'slant', power: 1.3 };
    expect(guardContribution(sword, sk, 1)).toBeGreaterThan(guardContribution(rapier, sk, 1));
    expect(guardContribution(sword, sk, 1)).toBeGreaterThan(guardContribution(sword, sk, 0.5));
    expect(guardWeight({ monsterId: 'koboldLord', boss: {} }, 1)).toBeGreaterThan(guardWeight({ monsterId: 'forestWolf' }, 1));
    const base = BALANCE.creation.baseAttribute;
    expect(guardReadErrMs({ combination: base + 6, observation: base + 6 } as never)).toBeLessThan(guardReadErrMs({ combination: base, observation: base } as never));
  });
});

describe('R1.6b Phase C cooperative defensive clash in the spatial engine (combat-1.4)', () => {
  it('two members meeting one swing on time deflect it together; what is left falls on them by contribution', () => {
    const { evs, fighters, e } = staged([{ at: 0, angle: Math.PI }, { at: 0, angle: Math.PI * 0.6 }], 0);
    const clash = evs.find((x) => x.k === 'guardClash')!;
    expect(clash).toBeDefined();
    expect(clash.k === 'guardClash' && clash.participants.length).toBe(2);
    const joins = evs.filter((x) => x.k === 'guardJoin');
    expect(joins.every((j) => j.k === 'guardJoin' && j.res === 'success')).toBe(true);
    // nobody took the swing as an ordinary hit; residual shares only as deflections
    const onAllies = evs.filter((x) => x.k === 'hit' && x.u === e.id);
    expect(onAllies.every((h) => h.k === 'hit' && h.res === 'deflect')).toBe(true);
    expect(fighters.every((u) => evs.some((x) => x.k === 'hit' && x.u === u.id && x.res === 'clash'))).toBe(true);
    // the enemy's swing is spent: it recovers
    expect(e.act?.phase === 'recover' || e.staggerUntil > 0).toBe(true);
  });

  it('a late member adds nothing; the other meets the blow alone (partial)', () => {
    const { evs } = staged([{ at: 0, angle: Math.PI }, { at: 3, angle: Math.PI * 0.6 }], 0);
    const joins = evs.filter((x) => x.k === 'guardJoin');
    expect(joins.some((j) => j.k === 'guardJoin' && j.res === 'late' && j.contribution === undefined)).toBe(true);
    const clash = evs.find((x) => x.k === 'guardClash');
    expect(clash && clash.k === 'guardClash' && clash.participants.length).toBe(1);
  });

  it('a member out of reach is judged on its own and contributes nothing', () => {
    const { evs } = staged([{ at: 0, angle: Math.PI }, { at: 0, angle: Math.PI * 0.6, dist: 4 }], 0);
    expect(evs.some((x) => x.k === 'guardJoin' && x.res === 'outOfReach')).toBe(true);
    const clash = evs.find((x) => x.k === 'guardClash');
    expect(clash && clash.k === 'guardClash' && clash.participants.length).toBe(1);
  });

  it('a member a little early holds its blade into the bind (inside its timing window)', () => {
    const { evs } = staged([{ at: 0, angle: Math.PI }, { at: -1, angle: Math.PI * 0.6 }], 0);
    const early = evs.find((x) => x.k === 'guardJoin' && x.errMs !== undefined && x.errMs < 0);
    expect(early && early.k === 'guardJoin' && early.res).toBe('success');
    expect(early && early.k === 'guardJoin' && early.errMs).toBe(-TICK);
  });

  it('a lone member meeting a swing aimed at itself is a group of one: mitigated, not a free block', () => {
    const { evs } = staged([{ at: 0, angle: Math.PI }], 0);
    const clash = evs.find((x) => x.k === 'guardClash');
    expect(clash && clash.k === 'guardClash' && clash.res).toBe('partial');
  });

  it('stays apart from the boss signature parry: authored patterns are never met this way, and no counter window opens', () => {
    const init = bossRaid({ parties: 2, npcs: PARTY6, seed: 2, rules: GUARD_RULES_VERSION });
    const r = runCombat(init, [], init.maxTicks, 1);
    const boss = r.state.units.find((u: Unit) => u.boss)!;
    const patternTicks = new Set(r.events.filter((x) => x.k === 'telegraph' && x.u === boss.id).map((x) => x.t));
    for (const c of r.events.filter((x) => x.k === 'guardClash')) {
      expect(r.events.some((x) => x.k === 'counterWindow' && x.t === c.t && c.u === boss.id)).toBe(false);
      expect(patternTicks.has(c.t)).toBe(false);
    }
  });

  it('is deterministic', () => {
    const i = { ...party(enc.id, { seed: 3, npcs: PARTY6 }), rulesVersion: GUARD_RULES_VERSION };
    expect(JSON.stringify(runCombat(i, [], i.maxTicks, 1).events)).toBe(JSON.stringify(runCombat(i, [], i.maxTicks, 1).events));
  });
});
