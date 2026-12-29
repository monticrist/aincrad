import { describe, expect, it } from 'vitest';
import { CHART, FLOORS, HUNTING_AREAS, ITEMS, MAP_TERRAIN, MONSTERS, getHuntingArea } from '../src/index.ts';

const areas = Object.values(HUNTING_AREAS);
const cells = (map: readonly string[]) => map.join('').length;

describe('towns and hunting grounds (A44, A45)', () => {
  it('lists the gate town first, and gives every other town a map that leads to it', () => {
    for (const floor of Object.values(FLOORS)) {
      expect(floor.towns.length, floor.nameKo).toBeGreaterThan(0);
      expect(floor.towns[0]!.safeZone).toBe(true);
      for (const [i, town] of floor.towns.entries()) {
        expect(town.id).toMatch(new RegExp(`^f${floor.floor}-[a-z-]+$`));
        expect(town.noteKo.length, town.id).toBeGreaterThan(5);
        const roads = areas.flatMap((a) => a.roads.filter((r) => r.town === town.id));
        if (i > 0) expect(roads.some((r) => r.cells > 0), town.id).toBe(true);
      }
    }
    expect(new Set(Object.values(FLOORS).flatMap((f) => f.towns.map((t) => t.id))).size)
      .toBe(Object.values(FLOORS).reduce((n, f) => n + f.towns.length, 0));
  });

  it('what everybody can read names no town that is still to be found, and no town talks of a ground past the ways to it', () => {
    for (const area of areas) {
      const [, ...hidden] = FLOORS[area.floor]!.towns;
      for (const town of hidden) {
        expect(area.nameKo + area.publicNoteKo, area.id).not.toContain(town.nameKo);
        expect(area.publicNoteKo, area.id).not.toContain(town.nameKo.split(' ')[0] + ' 마을');
      }
    }
    for (const floor of Object.values(FLOORS)) for (const town of floor.towns) {
      for (const area of areas.filter((a) => a.floor === floor.floor && a.trail)) expect(town.noteKo, town.id).not.toContain(area.nameKo);
    }
  });

  it('gives the first floor seven towns and fourteen grounds with something different on nearly every one', () => {
    const first = areas.filter((a) => a.floor === 1);
    expect(FLOORS[1]!.towns.map((t) => t.nameKo)).toEqual(['시작의 도시', '호른카 마을', '라젤 마을', '메다이 마을', '톨바나', '갈밭나루', '등잔골']);
    expect(first).toHaveLength(14);
    expect(new Set(first.flatMap((a) => a.spawns.map((s) => s.monsterId))).size).toBeGreaterThanOrEqual(22);
    // two kinds or more on every ground
    for (const a of first) expect(a.spawns.length, a.id).toBeGreaterThanOrEqual(2);
  });

  it.each(areas.map((a) => [a.id, a] as const))('%s: map, roads and encounter table hold together', (_, area) => {
    const width = area.map[0]!.length;
    const all = area.map.join('');
    expect(area.map.every((row) => row.length === width)).toBe(true);
    expect([...all].every((c) => (MAP_TERRAIN as readonly string[]).includes(c))).toBe(true);
    expect(area.map.filter((row) => row[0] === 'E')).toHaveLength(1);
    expect([...all].filter((c) => c === 'E')).toHaveLength(1);
    expect([...all].filter((c) => c === 'C')).toHaveLength(1);
    const dens = [...all].filter((c) => c === 'D').length;
    expect(dens).toBeGreaterThanOrEqual(1);
    expect(dens).toBeLessThanOrEqual(4);

    const towns = FLOORS[area.floor]!.towns.map((t) => t.id);
    expect(area.roads.every((r) => towns.includes(r.town) && r.bouts > 0 && r.cells <= cells(area.map))).toBe(true);
    // the gate town is always known, so its road never waits for a map; every other town has to be found
    expect(area.roads.find((r) => r.town === towns[0])?.cells).toBe(0);
    for (const r of area.roads) if (r.town !== towns[0]) expect(r.cells, r.town).toBeGreaterThan(0);
    expect(new Set(area.roads.map((r) => r.town)).size).toBe(area.roads.length);
    expect(area.roads.map((r) => r.bouts)).toEqual(area.roads.map((r) => r.bouts).sort((a, b) => a - b));

    expect(area.spawns.reduce((s, x) => s + x.weight, 0)).toBeCloseTo(area.spawns[0]!.weight > 1 ? 100 : 1, 5);
    const here = new Set(area.spawns.map((s) => s.monsterId));
    expect(here.size).toBe(area.spawns.length);
    for (const s of area.spawns) {
      const m = MONSTERS[s.monsterId];
      expect(m, s.monsterId).toBeDefined();
      for (const d of m!.drops) expect(ITEMS[d.itemId], d.itemId).toBeDefined();
      // whoever comes along is met on its own here too, so its habitat is never a surprise the encyclopedia cannot explain
      for (const w of s.with ?? []) {
        expect(here.has(w.monsterId), `${s.monsterId} with ${w.monsterId}`).toBe(true);
        expect(w.monsterId).not.toBe(s.monsterId);
        expect(w.chance).toBeGreaterThan(0);
      }
      expect((s.with ?? []).reduce((n, w) => n + w.chance, 0)).toBeLessThanOrEqual(1);
    }
    if (area.trail) {
      const from = getHuntingArea(area.trail.from);
      expect(from?.floor).toBe(area.floor);
      expect(area.trail.cells).toBeLessThanOrEqual(cells(from!.map));
    }
    expect(area.canon || area.canonRef === undefined || area.canonRef.length > 0).toBe(true);
  });
});

describe('the chart of a floor', () => {
  it('has a place for every town and ground, and for nothing else', () => {
    const places = [...Object.values(FLOORS).flatMap((f) => f.towns.map((t) => t.id)), ...areas.map((a) => a.id)];
    expect(Object.keys(CHART).sort()).toEqual(places.sort());
  });

  // that the names fit as well is measured in the browser (tests/e2e/world-map.spec.ts)
  it('keeps every place on the paper and apart from the others', () => {
    for (const { floor } of Object.values(FLOORS)) {
      const here = Object.entries(CHART).filter(([id]) => id.startsWith(`f${floor}-`));
      for (const [id, a] of here) {
        expect(Math.min(a.x - 8, 95 - a.x, a.y - 3, 90 - a.y), id).toBeGreaterThanOrEqual(0);
        for (const [other, b] of here) if (id < other) expect(Math.abs(a.x - b.x) >= 20 || Math.abs(a.y - b.y) >= 12 || Math.abs(a.x - b.x) + Math.abs(a.y - b.y) >= 17, `${id} and ${other}`).toBe(true);
      }
    }
  });
});
