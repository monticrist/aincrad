import { describe, expect, it } from 'vitest';
import { MONSTERS } from '@aincrad/game-data';
import type { KnownFact } from '../src/services/knowledge.ts';
import { monsterMoves } from '../src/services/hunting.ts';

const known: KnownFact = { observations: 1, confidence: 'observed', changedAt: new Date(0), acquiredAt: new Date(0), source: 'exploration' } as KnownFact;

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
});
