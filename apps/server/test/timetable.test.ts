import { expect, it } from 'vitest';
import { getMonster } from '@aincrad/game-data';
import { areaViews } from '../src/services/hunting.ts';
import type { KnownFact } from '../src/services/knowledge.ts';

it('discloses only sampled actions and narrows stat and timing bands with confidence', () => {
  const boar = getMonster('frenzyBoar')!;
  const inspect = (confidence: KnownFact['confidence'], keys = ['sighted', 'attack', 'interval']) => {
    const fact = { observations: 1, changedAt: new Date(0), acquiredAt: new Date(0), source: 'hunt', confidence };
    const facts = new Map(keys.map(key => ['monster:frenzyBoar:' + key, fact]));
    return areaViews(facts, 1, 1, null, new Set()).find(area => area.id === 'f1-west-field')!.knownMonsters[0]!;
  };
  const sighted = inspect('observed', ['sighted']);
  expect(sighted.moves).toHaveLength(0);
  expect(sighted.interval).toBeUndefined();
  expect(sighted.ratings).toHaveLength(1);
  const views = (['observed', 'inferred', 'verified'] as const).map(c => inspect(c));
  expect(views.map(m => m.interval!.high - m.interval!.low)).toEqual([500, 100, 0]);
  expect(views[2]!.intervalMs).toEqual(boar.field!.intervalMs);
  expect(views[2]!.interval!.low).toEqual(boar.field!.intervalMs);
  expect(views.map(m => m.ratings![0]!.band.high - m.ratings![0]!.band.low)).toEqual([4, 1, 0]);
  expect(views.map(m => m.moves[0]!.windup!.high - m.moves[0]!.windup!.low)).toEqual([500, 100, 0]);
  expect(views[2]!.ratings).toHaveLength(6);
  expect(views[2]!.moves.map(m => m.key)).toEqual(['basic']);
  expect(views[2]!.moves[0]!.windup!.low).toBe(boar.timing.windupMs);
  expect(inspect('observed', ['sighted', 'ability:charge']).moves[0]!.nameKo).toBe('돌진');
});
