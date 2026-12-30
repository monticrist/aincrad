import { describe, expect, it } from 'vitest';
import { FLOORS, ROOM_TOWNS, SOURCE_PEOPLE, roomIn } from '../src/index.ts';

/** Where one stays in a town (A74). */
describe('a room in every town', () => {
  const towns = Object.values(FLOORS).flatMap((f) => f.towns);
  it('is one of its own', () => {
    expect(towns.length).toBeGreaterThan(10);
    expect(new Set(ROOM_TOWNS)).toEqual(new Set(towns.map((t) => t.id)));
    const rooms = towns.map((t) => roomIn(t.id));
    expect(new Set(rooms.map((r) => r.nameKo)).size).toBe(rooms.length);
    expect(new Set(rooms.map((r) => r.lineKo)).size).toBe(rooms.length);
  });
  it('says no more than fits beside a picture, and names nobody of the source', () => {
    for (const id of ROOM_TOWNS) {
      const r = roomIn(id);
      expect(r.nameKo.length, id).toBeLessThanOrEqual(12);
      expect(r.lineKo.length, id).toBeLessThanOrEqual(56);
      for (const who of SOURCE_PEOPLE) expect(`${r.nameKo} ${r.lineKo}`).not.toContain(who);
    }
  });
  it('has something plain for a town nobody has written about', () => expect(roomIn('nowhere').look).toBe('inn'));
});
