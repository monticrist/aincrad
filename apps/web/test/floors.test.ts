import { describe, expect, it } from 'vitest';
import { NO_FLOOR, floorShown, floorsOf, onFloor } from '../src/lib/floors.ts';

/** A list that shows a floor at a time: which floors there are to choose from, and which one it opens on. */
const boar = { floors: [1] }, cow = { floors: [2] }, wanderer = { floors: [1, 3] }, heardOf = { floors: [] };

describe('a list by floors', () => {
  it('has the floors of what one knows, lowest first, and last what no floor is known of', () => {
    expect(floorsOf([cow, wanderer, heardOf, boar])).toEqual([1, 2, 3, NO_FLOOR]);
    expect(floorsOf([boar])).toEqual([1]);
    expect(floorsOf([])).toEqual([]);
    expect([boar, cow, wanderer, heardOf].filter((x) => onFloor(x, 1))).toEqual([boar, wanderer]);
    expect([boar, cow, wanderer, heardOf].filter((x) => onFloor(x, NO_FLOOR))).toEqual([heardOf]);
  });

  it('opens on the floor one stands on, or on the lowest where one knows nothing of that', () => {
    expect(floorShown([1, 2], undefined, 2)).toBe(2);
    expect(floorShown([1, 2], undefined, 4)).toBe(1);
    expect(floorShown([1, 2], undefined, undefined)).toBe(1);
    expect(floorShown([NO_FLOOR], undefined, 1)).toBe(NO_FLOOR);
    expect(floorShown([], undefined, 1)).toBe(NO_FLOOR);
  });

  it('stays on the chosen floor, unless what is open in it lies on another', () => {
    expect(floorShown([1, 2], 2, 1)).toBe(2);
    expect(floorShown([1, 2, NO_FLOOR], NO_FLOOR, 1)).toBe(NO_FLOOR);
    expect(floorShown([1, 2], 1, 1, cow)).toBe(2);
    expect(floorShown([1, 2, 3], undefined, 3, wanderer)).toBe(3);
    expect(floorShown([1, NO_FLOOR], 1, 1, heardOf)).toBe(NO_FLOOR);
  });
});
