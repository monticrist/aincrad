import { describe, expect, it } from 'vitest';
import type { CharacterEventView } from '@aincrad/shared';
import { fewOf, latestNews } from '../src/lib/events.ts';

let id = 0;
/** the latest first, as the server sends them */
const at = (minute: number, type: string, payload: Record<string, unknown> = {}): CharacterEventView =>
  ({ id: ++id, type, payload, createdAt: new Date(Date.UTC(2026, 0, 1, 12, minute)).toISOString() });
const types = (events: CharacterEventView[]) => events.map((e) => e.type);
const out = { type: 'hunting' as const, startedAt: at(10, '').createdAt };

describe('the few latest events of a narrow dashboard', () => {
  it('tell what was found on the way, not the orders one gave', () => {
    const walk = [at(20, 'quest_lead'), at(19, 'hunt_withdrawn'), at(15, 'hunt_recall', { reason: 'player' }), at(14, 'hunt_recall', { reason: 'player' }), at(13, 'town_found'), at(10, 'activity_started')];
    expect(types(latestNews(walk, null, 4))).toEqual(['quest_lead', 'hunt_withdrawn', 'town_found']);
  });

  it('do not tell the sums of the hunt that goes on, but those of one that is over', () => {
    const events = [at(30, 'hunt_settled'), at(25, 'quest_scene'), at(10, 'activity_started'), at(5, 'hunt_settled')];
    expect(latestNews(events, out, 4)).toEqual([events[1], events[3]]);
    expect(types(latestNews(events, null, 4))).toEqual(['hunt_settled', 'quest_scene', 'hunt_settled']);
  });

  it('name one place of a walk that passed several, so that a town still has room', () => {
    const walk = [at(9, 'sight_found'), at(8, 'quest_lead'), at(7, 'sight_found'), at(6, 'sight_found'), at(5, 'town_found')];
    expect(fewOf(walk, 3)).toEqual([walk[0], walk[1], walk[4]]);
    expect(latestNews(walk, null, 4)).toEqual([walk[0], walk[1], walk[4]]);
  });

  it('keep a place for something rare of the same day', () => {
    const day = [at(60, 'quest_lead'), at(59, 'hunt_withdrawn'), at(58, 'quest_lead'), at(57, 'hunt_settled'), at(56, 'sight_found'), at(55, 'town_found')];
    expect(latestNews(day, null, 4)).toEqual([day[0], day[1], day[2], day[5]]);
    // of two the later, none in place of another, and not for ever
    expect(fewOf([at(60, 'town_found'), ...day], 3)[0]!.type).toBe('town_found');
    expect(types(fewOf([at(60, 'town_found'), ...day], 3))).toEqual(['town_found', 'quest_lead', 'hunt_withdrawn']);
    expect(types(fewOf([at(60 + 25 * 60, 'level_up'), ...day], 3))).toEqual(['level_up', 'quest_lead', 'hunt_withdrawn']);
  });

  it('keep what the server ordered', () => {
    const events = [at(30, 'hunt_recall', { reason: 'raid' }), at(29, 'activity_stopped', { reason: 'done' }), at(28, 'activity_stopped', { reason: 'replaced' })];
    expect(latestNews(events, null, 4)).toEqual(events.slice(0, 2));
  });

  it('are as many as there is room for, and never none while something happened', () => {
    expect(latestNews(Array.from({ length: 9 }, () => at(1, 'level_up')), null, 4)).toHaveLength(4);
    const own = [at(2, 'shop_buy'), at(1, 'equipped')];
    expect(latestNews(own, null, 4)).toEqual(own);
    expect(latestNews([], null, 4)).toEqual([]);
  });
});
