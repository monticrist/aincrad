import { describe, expect, it } from 'vitest';
import { planTelegraphResponse, responseLatency } from '../src/telegraphResponse.ts';
import { DEFAULT_POLICY, simulateHunting } from '../src/index.ts';
import { area, makeState } from './hunting-helpers.ts';

const memory = { memory: { value: 50, encounters: 100 } };
const base = {
  now: 250, windupAt: 0, deadline: 1250, tickMs: 250,
  reaction: 8, judgment: 8, knownBreakable: null,
  candidates: [{ skill: 'long', startupMs: 900 }, { skill: 'short', startupMs: 450 }],
};

describe('perception, memory, judgment and reactive Sword Skills', () => {
  it('changes independent stages and never recalls an unobserved technique', () => {
    const novice = responseLatency(8, 8, undefined);
    expect(responseLatency(8, 8, undefined, memory)).toEqual(novice);
    const fast = responseLatency(25, 8, undefined);
    expect(fast.reactionMs).toBeLessThan(novice.reactionMs);
    expect(fast.judgmentMs).toBe(novice.judgmentMs);
    const thoughtful = responseLatency(8, 25, undefined);
    expect(thoughtful.judgmentMs).toBeLessThan(novice.judgmentMs);
    expect(thoughtful.reactionMs).toBe(novice.reactionMs);
    const known = responseLatency(8, 8, 'inferred');
    const recalled = responseLatency(8, 8, 'inferred', memory);
    expect(recalled.recallMs).toBeLessThan(known.recallMs);
    expect(recalled.reactionMs).toBe(known.reactionMs);
    expect(recalled.judgmentMs).toBe(known.judgmentMs);
  });
  it('finds a short learned technique after decision latency, not an impossible same-tick interrupt', () => {
    expect(planTelegraphResponse(base).skill).toBeUndefined();
    const experienced = planTelegraphResponse({ ...base, reaction: 25, judgment: 25, confidence: 'verified', practice: memory });
    expect(experienced.skill).toBe('short');
    expect(experienced.startAt).toBe(250);
    expect(experienced.impactAt).toBe(750);
    expect(planTelegraphResponse({ ...base, now: 0, reaction: 25, judgment: 25, confidence: 'verified', practice: memory }).waiting).toBe(true);
    expect(planTelegraphResponse({ ...base, now: 750, reaction: 25, judgment: 25, confidence: 'verified', practice: memory }).skill).toBeUndefined();
  });
  it('rejects known unbreakable moves and respects the actual available technique pool', () => {
    const trained = { ...base, reaction: 25, judgment: 25, confidence: 'verified' as const, practice: memory };
    expect(planTelegraphResponse({ ...trained, knownBreakable: false }).skill).toBeUndefined();
    expect(planTelegraphResponse({ ...trained, knownBreakable: false, candidates: [{ skill: 'crush', startupMs: 450, canBreakKnownUnbreakable: true }] }).skill).toBe('crush');
    expect(planTelegraphResponse({ ...trained, candidates: [] }).skill).toBeUndefined();
    expect(planTelegraphResponse({ ...trained, candidates: [{ skill: 'pinned-long', startupMs: 1000 }] }).skill).toBeUndefined();
  });
  it('only trains memory on real decisions about previously seen telegraphs, independently of trace', () => {
    const field = { ...area('f1-west-field'), encounterChance: 1, surroundChance: 0,
      spawns: [{ monsterId: 'ruinKoboldTrooper', weight: 1 }] };
    const initial = makeState({ attrs: { reaction: 25, judgment: 25, endurance: 25, strength: 3 }, prof: 220, armorDef: 30 });
    initial.knowledge = { 'monster:ruinKoboldTrooper:ability:arcCut': 'verified' };
    const policy = { ...DEFAULT_POLICY, interrupt: true };
    let practiced = false;
    for (let seed = 1; seed <= 64 && !practiced; seed++) {
      const result = simulateHunting(initial, field, policy, 2, seed);
      if (!result.state.familiarity.abilityPractice?.memory?.value) continue;
      practiced = true;
      const traced = simulateHunting(initial, field, policy, 2, seed, { traceBouts: 2 });
      expect(traced.state.familiarity.abilityPractice).toEqual(result.state.familiarity.abilityPractice);
      const unknown = simulateHunting({ ...initial, knowledge: {} }, field, policy, 2, seed);
      expect(unknown.state.familiarity.abilityPractice?.memory).toBeUndefined();
      const disabled = simulateHunting(initial, field, { ...policy, interrupt: false }, 2, seed);
      expect(disabled.state.familiarity.abilityPractice?.memory).toBeUndefined();
    }
    expect(practiced).toBe(true);
    expect(initial.familiarity.abilityPractice?.memory).toBeUndefined();
  });
});
