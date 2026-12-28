import { getSkill } from '@aincrad/game-data';
import { describe, expect, it } from 'vitest';
import { simulateHunting, type AttackStat, type HuntingPolicy } from '../src/index.ts';
import { initCombat, runCombat } from '../src/combat.ts';
import type { Confidence } from '../src/knowledge.ts';
import { area, liveState, makeState } from './hunting-helpers.ts';
import { party } from './combat.helpers.ts';

const pol = (p: Partial<HuntingPolicy>): HuntingPolicy => ({
  potionAt: 40, disengageAt: 0, retreatAt: 0, crystalAt: null, swordSkills: 'balanced', lowHpSwordSkills: 'same', ...p,
});
const SWORD = getSkill('oneHandedSword')!.swordSkills.map(s => s.id);
const only = (id: string, all = SWORD) => ({ swordSkillWeights: Object.fromEntries(all.map((s) => [s, s === id ? 'often' : 'never'])) as HuntingPolicy['swordSkillWeights'] });

/** attack stats summed over several seeds */
function stats(weapon: string, areaId: string, policy: HuntingPolicy, opts: { prof?: number; knowledge?: Record<string, Confidence>; make?: typeof makeState } = {}) {
  const out: Record<string, AttackStat> = {};
  for (let s = 0; s < 80; s++) {
    const st = (opts.make ?? makeState)({ level: 8, potions: 20, prof: opts.prof ?? 0, weapon });
    if (opts.knowledge) st.knowledge = opts.knowledge;
    const r = simulateHunting(st, area(areaId), policy, 150, s * 31 + 7);
    for (const [k, v] of Object.entries(r.attackStats)) {
      const o = (out[k] ??= { uses: 0, landed: 0, cut: 0, countered: 0, dmg: 0, dmgTaken: 0, ms: 0 });
      for (const f of Object.keys(v) as (keyof AttackStat)[]) o[f] += v[f];
    }
  }
  return out;
}

// A weapon now has several basic attack patterns. Compare like-for-like swings.
function meanHit(weapon: string, areaId: string, pattern: 'slash' | 'strike') {
  const hits = [];
  for (let i = 1; i <= 60; i++) {
    const r = simulateHunting(makeState({ level: 8, weapon }), area(areaId), pol({ swordSkills: 'none' }), 6, i * 31, { traceBouts: 6 });
    for (const b of r.trace) for (const e of b.ev) if (e.k === 'hit' && e.pattern === pattern && !e.punish) hits.push(e.dmg);
  }
  expect(hits.length).toBeGreaterThan(20);
  return hits.reduce((a, b) => a + b, 0) / hits.length;
}

describe('attack type affinity', () => {
  it('monsters take more or less damage by attack type (slash vs strike flips between areas)', () => {
    const swordForest = meanHit('ironSword', 'f1-horunka-forest', 'slash');
    const swordKobold = meanHit('ironSword', 'f1-labyrinth-outskirts', 'slash');
    const maceForest = meanHit('ironMace', 'f1-horunka-forest', 'strike');
    const maceKobold = meanHit('ironMace', 'f1-labyrinth-outskirts', 'strike');
    // plants are weak to cuts, armoured kobolds shrug them off; blunt blows the other way round
    expect(swordForest).toBeGreaterThan(swordKobold * 1.6);
    expect(maceKobold).toBeGreaterThan(maceForest * 1.3);
  });

  it('hitting a monster records one affinity observation per attack type per fight', () => {
    const r = simulateHunting(makeState({ level: 8, weapon: 'ironSword' }), area('f1-labyrinth-outskirts'), pol({ swordSkills: 'none' }), 60, 5);
    const kills = r.kills.ruinKoboldTrooper ?? 0;
    expect(r.fragments).toContain('monster:ruinKoboldTrooper:affinity:slash');
    expect(r.observations['monster:ruinKoboldTrooper:affinity:slash']).toBeGreaterThanOrEqual(kills);
    expect(r.fragments.some((f) => f.endsWith(':affinity:strike'))).toBe(false);
  });

  it('known affinity steers the technique choice towards one that works', () => {
    const all4 = { swordSkillWeights: { slant: 'sometimes', vertical: 'sometimes', horizontal: 'sometimes', rageSpike: 'sometimes' } } as const;
    const blind = stats('ironSword', 'f1-labyrinth-outskirts', pol(all4), { prof: 160 });
    const known = stats('ironSword', 'f1-labyrinth-outskirts', pol(all4), {
      prof: 160, knowledge: { 'monster:ruinKoboldTrooper:affinity:slash': 'inferred', 'monster:ruinKoboldTrooper:affinity:sweep': 'inferred' },
    });
    const share = (s: Record<string, AttackStat>) => (s.rageSpike?.uses ?? 0) / SWORD.reduce((n, id) => n + (s[id]?.uses ?? 0), 0);
    expect(share(blind)).toBeLessThan(0.4);
    expect(share(known)).toBeGreaterThan(0.95);
    const dps = (s: Record<string, AttackStat>) => SWORD.reduce((n, id) => n + (s[id]?.dmg ?? 0), 0) / SWORD.reduce((n, id) => n + (s[id]?.ms ?? 0), 0);
    // still clearly better, though the monster reads a technique repeated alone (A31)
    expect(dps(known)).toBeGreaterThan(dps(blind) * 1.1);
  });
});

describe('Sword Skill startup and post-motion', () => {
  it('enemy techniques interrupt preparation and waiting for an opening lowers exposure (rules before combat-1.4)', () => {
    const forced = stats('ironSword', 'f1-labyrinth-outskirts', pol({ swordSkills: 'aggressive', ...only('slant') }), { prof: 700 }).slant!;
    const careful = stats('ironSword', 'f1-labyrinth-outskirts', pol({ swordSkills: 'opportunistic', ...only('slant') }), { prof: 700 }).slant!;
    expect(forced.cut).toBeGreaterThan(0);
    expect(forced.countered).toBeGreaterThan(0);
    expect(careful.uses).toBeGreaterThan(0);
    expect(careful.cut).toBe(0);
    // A gap in the lead opponent's rhythm cannot guarantee cover against both flanks.
    expect(careful.countered / careful.uses).toBeLessThan(forced.countered / forced.uses);
  });

  it('long techniques never fit an opening, and a long startup is cut off far more often (rules before combat-1.4)', () => {
    const careful = stats('ironSword', 'f1-labyrinth-outskirts', pol({ swordSkills: 'opportunistic', ...only('vorpalStrike') }), { prof: 700 });
    expect(careful.vorpalStrike).toBeUndefined();
    const slant = stats('ironSword', 'f1-labyrinth-outskirts', pol({ swordSkills: 'balanced', ...only('slant') }), { prof: 700 }).slant!;
    const vorpal = stats('ironSword', 'f1-labyrinth-outskirts', pol({ swordSkills: 'balanced', ...only('vorpalStrike') }), { prof: 700 }).vorpalStrike!;
    expect(vorpal.cut / vorpal.uses).toBeGreaterThan((slant.cut / slant.uses) * 2);
  });

  it('many light hits are worn down by armour; one heavy hit is not', () => {
    // Different startups now produce different clash rates. Isolate armour on non-clashing hits.
    const avg = (id: string) => {
      const policy = pol({ swordSkills: 'aggressive', ...only(id) });
      const hunter = makeState({ level: 8, potions: 20, prof: 700, weapon: 'ironSword' });
      let damage = 0, hits = 0;
      for (let s = 0; s < 80; s++) {
        const r = simulateHunting(hunter, area('f1-labyrinth-outskirts'), policy, 150, s * 31 + 7, { traceBouts: 150 });
        for (const { ev } of r.trace) for (const [i, hit] of ev.entries()) {
          if (hit.k !== 'hit' || hit.ss !== id || ev[i + 1]?.k === 'clash') continue;
          damage += hit.dmg;
          hits++;
        }
      }
      expect(hits).toBeGreaterThan(50);
      return damage / hits;
    };
    // listed power 4.2 vs 4.6, yet against armour the single thrust lands for about twice as much
    expect(avg('vorpalStrike')).toBeGreaterThan(avg('horizontalSquare') * 1.8);
  });
});

/**
 * The same questions with the same numbers, on the rules of a hunt that starts now. Field monsters strike far more often there: the next
 * blow of a kobold comes 1.3 s after the last one, not 2.2 to 2.6 s. `it.fails` ("broken today") is a promise the game does not keep at
 * present. It turns red on the day it does: then drop the `.fails`.
 */
describe("Sword Skill startup and post-motion, today's rules", () => {
  const DAGGER = getSkill('dagger')!.swordSkills.map((s) => s.id);
  const today = (weapon: 'ironSword' | 'ironDagger', id: string, swordSkills: HuntingPolicy['swordSkills']) =>
    stats(weapon, 'f1-labyrinth-outskirts', pol({ swordSkills, ...only(id, weapon === 'ironSword' ? SWORD : DAGGER) }), { prof: 700, make: liveState })[id];

  it('enemy techniques interrupt preparation and waiting for an opening lowers exposure', () => {
    const forced = today('ironDagger', 'daggerVitalThrust', 'aggressive')!;
    for (const bold of [forced, today('ironSword', 'slant', 'aggressive')!]) {
      expect(bold.cut).toBeGreaterThan(0);
      expect(bold.countered).toBeGreaterThan(0);
    }
    const careful = today('ironDagger', 'daggerVitalThrust', 'opportunistic')!;
    expect(careful.uses).toBeGreaterThan(0);
    expect(careful.cut).toBe(0);
    expect(careful.countered / careful.uses).toBeLessThan(forced.countered / forced.uses);
  });

  // Slant takes 1.5 s, and 0.4 s of margin where the enemy's rhythm is not known yet: that fits nowhere, but the cut lands in a wind-up.
  it('a swordsman finds openings for the quickest cut as well', () => {
    expect(today('ironSword', 'slant', 'opportunistic')?.uses ?? 0).toBeGreaterThan(0);
  });

  it('long techniques never fit an opening', () => {
    expect(today('ironSword', 'vorpalStrike', 'opportunistic')).toBeUndefined();
    expect(today('ironDagger', 'daggerEclipse', 'opportunistic')).toBeUndefined();
  });

  it('a long technique costs far more health for each use', () => {
    const slant = today('ironSword', 'slant', 'balanced')!, vorpal = today('ironSword', 'vorpalStrike', 'balanced')!;
    expect(vorpal.dmgTaken / vorpal.uses).toBeGreaterThan((slant.dmgTaken / slant.uses) * 1.5);
    expect(vorpal.countered / vorpal.uses).toBeGreaterThan((slant.countered / slant.uses) * 1.3);
  });

  // Over 400 hunts 11.9 % of the Slants and 14.2 % of the Vorpal Strikes are cut off; it was 4.5 % and 13.3 %. A short startup is hardly
  // safer: only an enemy Sword Skill cuts, and those are seldom. Letting any blow cut a startup of 0.9 s or more was tried for hunt-2:
  // two of three Vorpal Strikes are lost then. What a long technique costs is the damage above.
  it.fails('broken today: a long startup is cut off far more often', () => {
    const slant = today('ironSword', 'slant', 'balanced')!, vorpal = today('ironSword', 'vorpalStrike', 'balanced')!;
    expect(vorpal.cut / vorpal.uses).toBeGreaterThan((slant.cut / slant.uses) * 2);
  });

  it('many light hits are worn down by armour; one heavy hit is not', () => {
    // A hit in a wind-up does 2.35 times the damage before the armour takes its share. Leave those out as well as the clashes.
    const avg = (id: string) => {
      const damage: number[] = [];
      for (let s = 0; s < 80; s++) {
        const r = simulateHunting(liveState({ level: 8, potions: 20, prof: 700, weapon: 'ironSword' }), area('f1-labyrinth-outskirts'),
          pol({ swordSkills: 'aggressive', ...only(id) }), 150, s * 31 + 7, { traceBouts: 150 });
        for (const { ev } of r.trace) for (const [i, hit] of ev.entries())
          if (hit.k === 'hit' && hit.ss === id && !hit.punish && ev[i + 1]?.k !== 'clash') damage.push(hit.dmg);
      }
      expect(damage.length).toBeGreaterThan(50);
      return damage.reduce((a, b) => a + b, 0) / damage.length;
    };
    expect(avg('vorpalStrike')).toBeGreaterThan(avg('horizontalSquare') * 1.8);
  });
});

describe('party combat (combat-0.2)', () => {
  it('records affinity observations and can break off a technique in startup', () => {
    let cuts = 0;
    let observed = false;
    for (let seed = 1; seed <= 8; seed++) {
      const r = runCombat(party('f1-e3', { seed, tactics: { swordSkill: 'aggressive' } }), [], 1800);
      cuts += r.events.filter((e) => e.k === 'cut').length;
      observed ||= Object.keys(r.state.observations).some((k) => k.startsWith('monster:ruinKoboldTrooper:affinity:'));
    }
    expect(observed).toBe(true);
    expect(cuts).toBeGreaterThan(0);
  });

  it('battles stored under combat-0.1 replay without the new rules', () => {
    const init = { ...party('f1-e3', { seed: 3, tactics: { swordSkill: 'aggressive' } }), rulesVersion: 'combat-0.1' };
    const r = runCombat(init, [], 1800);
    expect(r.events.some((e) => e.k === 'cut')).toBe(false);
    expect(Object.keys(r.state.observations).some((k) => k.includes(':affinity:'))).toBe(false);
    expect(initCombat(init).units.length).toBeGreaterThan(0);
  });
});
