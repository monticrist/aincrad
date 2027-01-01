import { describe, expect, it } from 'vitest';
import { HUNTING_AREAS, MONSTERS, habitsOf } from '@aincrad/game-data';
import type { KnownFact } from '../src/services/knowledge.ts';
import { areaViews, monsterMoves } from '../src/services/hunting.ts';

const known: KnownFact = { observations: 1, confidence: 'observed', changedAt: new Date(0), acquiredAt: new Date(0), source: 'exploration' } as KnownFact;
const at = (confidence: KnownFact['confidence']): KnownFact => ({ ...known, confidence });

describe('the moves of a monster one has seen', () => {
  it('are numbered among themselves: the last ability alone says nothing of those before it', () => {
    const many = Object.values(MONSTERS).filter((m) => m.abilities.length > 1);
    expect(many.length).toBeGreaterThan(0);
    for (const m of many) {
      const last = m.abilities.at(-1)!, basic = [`monster:${m.id}:attack`, known] as const;
      const keys = (ids: string[], ...more: (typeof basic)[]) => monsterMoves(m, new Map([...more, ...ids.map((id) => [`monster:${m.id}:ability:${id}`, known] as const)])).map((x) => x.key);
      expect(keys([last.id])).toEqual(['move-0']);
      expect(keys([last.id], basic)).toEqual(['basic', 'move-0']);
      expect(keys(m.abilities.map((a) => a.id), basic)).toEqual(['basic', ...m.abilities.map((_, i) => `move-${i}`)]);
    }
  });

  it('say how they want to be met only once that much is known (A86)', () => {
    const peculiar = Object.values(MONSTERS).flatMap((m) => m.abilities.filter((a) => a.manner).map((a) => ({ m, a })));
    expect(new Set(peculiar.map(({ a }) => a.manner)).size).toBe(7);
    for (const { m, a } of peculiar) {
      const seen = (c: KnownFact['confidence']) => monsterMoves(m, new Map([[`monster:${m.id}:ability:${a.id}`, at(c)]]));
      expect(seen('observed')).toHaveLength(1);
      expect(seen('observed')[0]).not.toHaveProperty('manner');
      for (const c of ['inferred', 'verified'] as const) expect(seen(c)[0]!.manner).toBe(a.manner);
    }
  });

  it('have a name once they were seen, and tell what they do from a guess on, on the page of the grounds too', () => {
    for (const area of Object.values(HUNTING_AREAS).filter((a) => a.floor === 1 && !a.trail)) for (const { monsterId } of area.spawns) {
      const m = MONSTERS[monsterId]!;
      for (const a of habitsOf(m)) {
        const view = (c: KnownFact['confidence']) => areaViews(new Map([[`monster:${m.id}:sighted`, known], [`monster:${m.id}:ability:${a.id}`, at(c)]]), 1, 1, null, new Set())
          .find((x) => x.id === area.id)!.knownMonsters.find((x) => x.id === m.id)!;
        expect(view('observed').abilities).toEqual([{ id: a.id, nameKo: a.nameKo }]);
        expect(JSON.stringify(view('observed')), a.nameKo).not.toContain(a.factKo);
        for (const c of ['inferred', 'verified'] as const) expect(view(c).abilities[0]!.factKo).toBe(a.factKo);
      }
    }
  });

  it('hint at the answer only once the habit it speaks of is verified, and a covered front is no move (A86)', () => {
    const taught = Object.values(HUNTING_AREAS).filter((a) => a.floor === 1 && !a.trail).flatMap((a) => a.spawns.map((s) => ({ area: a.id, m: MONSTERS[s.monsterId]! }))).filter(({ m }) => m.hintAt);
    expect(new Set(taught.map(({ m }) => m.id)).size).toBeGreaterThan(5);
    for (const { area, m } of taught) {
      const view = (...facts: [string, KnownFact][]) => areaViews(new Map([[`monster:${m.id}:sighted`, known], ...facts.map(([f, k]) => [`monster:${m.id}:${f}`, k] as const)]), 1, 1, null, new Set())
        .find((a) => a.id === area)!.knownMonsters.find((x) => x.id === m.id)!;
      const habit = m.hintAt!;
      for (const facts of [[], [['attack', at('verified')]], [[habit, at('observed')]], [[habit, at('inferred')]]] as [string, KnownFact][][]) expect(view(...facts)).not.toHaveProperty('roleHint');
      expect(view([habit, at('verified')]).roleHint).toContain(m.hintKo);
      if (m.front && habit === `ability:${m.front.id}`) expect(view([habit, at('verified')]).moves).toEqual([]);
    }
  });
});
