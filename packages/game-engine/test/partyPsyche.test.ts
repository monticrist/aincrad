import { describe, expect, it } from 'vitest';
import { BALANCE, NPC_ADVENTURERS } from '@aincrad/game-data';
import type { FeatureId } from '@aincrad/shared';
import {
  DEFAULT_POLICY, Rng, decideIntervention, deriveSeed, leaderCoordination, npcAlly, rallyShakenMs, simulateHunting, startingAttributes,
  type HuntAlly, type InterventionInput,
} from '../src/index.ts';
import { area, liveState, makeState } from './hunting-helpers.ts';

const base: InterventionInput = {
  features: [], condition: 'composed', hp: 150, hpFrac: 0.75, victimHpFrac: 0.3, largestBlowSeen: 60,
  uncertain: false, isolatedIfLost: false, victimIsLeader: false, coordination: 0,
};
const decide = (x: Partial<InterventionInput>) => decideIntervention({ ...base, ...x });
const score = (x: Partial<InterventionInput>) => decide(x).score;

describe('deciding to protect a partner', () => {
  it('nobody intervenes in panic or in front of a blow it has seen could kill it, whatever its features or leader', () => {
    const devoted: readonly FeatureId[] = ['selfless', 'protector', 'loyal', 'helper'];
    expect(decide({ condition: 'panicked', features: devoted, coordination: 1 })).toMatchObject({ protect: false, reasons: ['panicked'] });
    expect(decide({ hp: 40, largestBlowSeen: 60, features: devoted, coordination: 1, victimIsLeader: true }))
      .toMatchObject({ protect: false, reasons: ['excessiveRisk'] });
    // A selfless member accepts a narrower margin than others, never certain death.
    expect(decide({ hp: 50, largestBlowSeen: 60 }).protect).toBe(false);
    expect(decide({ hp: 50, largestBlowSeen: 60, features: ['selfless'] }).protect).toBe(true);
    expect(decide({ hp: 40, largestBlowSeen: 60, features: ['selfless'] }).protect).toBe(false);
  });

  it('features bias the choice, and the situation can override the bias either way', () => {
    expect(score({ features: ['protector'] })).toBeGreaterThan(score({}));
    expect(score({ features: ['loneWolf'] })).toBeLessThan(score({}));
    // A selfless member that is shaken and badly hurt may still fail to step in.
    expect(decide({ features: ['selfless'], condition: 'shaken', hpFrac: 0.3, hp: 70, victimHpFrac: 0.29 }).protect).toBe(false);
    expect(decide({ features: ['selfless'] }).protect).toBe(true);
    // A survivalist holds back, unless losing the partner would leave it alone.
    expect(decide({ features: ['survivalist'], hpFrac: 0.5, hp: 100 }).protect).toBe(false);
    expect(decide({ features: ['survivalist'], hpFrac: 0.5, hp: 100, isolatedIfLost: true })).toMatchObject({ protect: true });
    expect(decide({ features: ['survivalist'], hpFrac: 0.5, hp: 100, isolatedIfLost: true }).reasons).toContain('selfInterest');
    // Uncertainty: cautious members avoid it, gamblers take it.
    expect(score({ features: ['cautious'], uncertain: true })).toBeLessThan(score({ features: ['cautious'] }));
    expect(score({ features: ['gambler'], uncertain: true })).toBeGreaterThan(score({ features: ['gambler'] }));
    // Pragmatists weigh the trade.
    expect(score({ features: ['pragmatist'], hpFrac: 0.9, victimHpFrac: 0.2 })).toBeGreaterThan(score({ features: ['pragmatist'], hpFrac: 0.5, victimHpFrac: 0.4 }) + 1);
    // Loyal members prioritise the leader.
    expect(score({ features: ['loyal'], victimIsLeader: true })).toBeGreaterThan(score({ features: ['loyal'] }));
  });

  it('a composed leader coordinates and steadies, but only while composed, and never shortens panic', () => {
    expect(leaderCoordination(0, 'composed')).toBe(0);
    expect(leaderCoordination(24, 'composed')).toBeGreaterThan(leaderCoordination(6, 'composed'));
    expect(leaderCoordination(24, 'shaken')).toBe(0);
    expect(score({ coordination: 1 })).toBeGreaterThan(score({}));
    expect(rallyShakenMs(4000, 1)).toBe(4000 * (1 - BALANCE.partyPsyche.rallyReduction));
    expect(rallyShakenMs(4000, 0)).toBe(4000);
    const hesitant = { features: ['loneWolf'] as FeatureId[], hpFrac: 0.6, hp: 120 };
    expect(decide(hesitant).protect).toBe(false);
    expect(decide({ ...hesitant, coordination: 1 }).protect).toBe(true);
  });
});

const ids = ['npc-tank-1', 'npc-support-1'];
function partyTrial(i: number, mapAlly: (a: HuntAlly) => HuntAlly = (a) => a, areaId = 'f1-labyrinth-outskirts', make = makeState) {
  const seed = deriveSeed(1313, i);
  const s = make({ level: 5, prof: 180, weapon: 'ironSword', armorDef: 4, potions: 6, crystals: 1 });
  s.attributes = startingAttributes(s.weapon.type, new Rng(deriveSeed(seed, 4)));
  s.hp = s.maxHp = makeState({ level: 5, attrs: s.attributes }).maxHp;
  const allies = ids.map((id) => mapAlly(npcAlly(NPC_ADVENTURERS.find((n) => n.id === id)!)));
  return simulateHunting({ ...s, party: { role: 'striker', leader: true, allies } }, area(areaId), DEFAULT_POLICY, 48, seed, { decisionLog: 2000 });
}

describe('party psychology in field combat', () => {
  it('companions carry their own mind from their real build', () => {
    const npc = NPC_ADVENTURERS.find((n) => n.id === 'npc-tank-1')!;
    const ally = npcAlly(npc);
    expect(ally.mind).toBeDefined();
    expect(ally.mind!.stress).toBe(0);
    expect(typeof ally.mind!.composure).toBe('number');
  });

  it('declines are recorded with who declined, whom it would have protected, and why', () => {
    const runs = Array.from({ length: 32 }, (_, i) => partyTrial(i));
    const log = runs.flatMap((r) => r.decisionLog ?? []);
    const declines = log.filter((d) => d.action === 'decline');
    expect(declines.length).toBeGreaterThan(0);
    for (const d of declines) {
      expect(d.source).toBe('party');
      expect(d.target).toBeDefined();
      expect(d.actor).not.toBe(d.target);
      expect(['panic', 'excessiveRisk', 'unwilling']).toContain(d.reasons[0]);
    }
    const total = runs.reduce((n, r) => n + r.partyPsyche.declined.unwilling + r.partyPsyche.declined.excessiveRisk + r.partyPsyche.declined.panicked, 0);
    expect(total).toBe(declines.length);
    expect(runs.reduce((n, r) => n + r.partyPsyche.protections, 0)).toBeGreaterThan(0);
    // Companions panic as individuals: recorded as their own psyche retreat, and their stress is reported.
    const allyPanics = log.filter((d) => d.source === 'psyche' && d.actor > 0);
    expect(allyPanics.length).toBe(runs.reduce((n, r) => n + r.partyPsyche.allyPanics, 0));
    expect(Object.keys(runs[0]!.allyStress).sort()).toEqual(ids.map((id) => `npc:${id}`).sort());
  });

  it('features shift behaviour without fixing it', () => {
    const withFeatures = (f: FeatureId[]) => (a: HuntAlly) => ({ ...a, mind: { ...a.mind!, features: f } });
    const guardians = Array.from({ length: 32 }, (_, i) => partyTrial(i, withFeatures(['protector', 'selfless'])));
    const loners = Array.from({ length: 32 }, (_, i) => partyTrial(i, withFeatures(['loneWolf', 'survivalist'])));
    const unwilling = (rs: typeof loners) => rs.reduce((n, r) => n + r.partyPsyche.declined.unwilling, 0);
    const protections = (rs: typeof loners) => rs.reduce((n, r) => n + r.partyPsyche.protections, 0);
    expect(unwilling(loners)).toBeGreaterThan(unwilling(guardians));
    // Loners still protect sometimes (e.g. when it is in their own interest), guardians still decline sometimes.
    expect(protections(loners)).toBeGreaterThan(0);
    expect(guardians.reduce((n, r) => n + r.partyPsyche.declined.excessiveRisk + r.partyPsyche.declined.panicked, 0)).toBeGreaterThan(0);
  });

  it("features shift behaviour without fixing it (today's rules)", () => {
    const team = (n: number, features: FeatureId[]) => {
      const sum = { unwilling: 0, unable: 0, protections: 0 };
      for (let i = 0; i < n; i++) {
        const { declined, protections } = partyTrial(i, (a) => ({ ...a, mind: { ...a.mind!, features } }), undefined, liveState).partyPsyche;
        sum.unwilling += declined.unwilling;
        sum.unable += declined.excessiveRisk + declined.panicked;
        sum.protections += protections;
      }
      return sum;
    };
    // A guardian that cannot step in is rare: one hunt in thirty, so more hunts than above.
    const guardians = team(192, ['protector', 'selfless']), loners = team(32, ['loneWolf', 'survivalist']);
    expect(loners.unwilling).toBeGreaterThan(guardians.unwilling);
    expect(loners.protections).toBeGreaterThan(0);
    expect(guardians.unable).toBeGreaterThan(0);
  });

  it('a stand-in without a mind behaves exactly as before Phase 13', () => {
    const mindless = (a: HuntAlly) => { const { mind: _m, ...rest } = a; return rest as HuntAlly; };
    const a = partyTrial(3, mindless);
    expect(a.partyPsyche).toMatchObject({ allyShocks: 0, allyPanics: 0 });
    expect(a.allyStress).toEqual({});
    BALANCE.partyPsyche.enabled = false;
    try {
      const off = partyTrial(3);
      expect(off.partyPsyche).toEqual({ protections: 0, declined: { panicked: 0, excessiveRisk: 0, unwilling: 0 }, allyPanics: 0, allyShocks: 0, rallied: 0 });
      expect((off.decisionLog ?? []).some((d) => d.action === 'decline')).toBe(false);
    } finally {
      BALANCE.partyPsyche.enabled = true;
    }
  });

  it('is deterministic', () => {
    expect(partyTrial(7)).toEqual(partyTrial(7));
  });
});
