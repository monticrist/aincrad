import { describe, expect, it } from 'vitest';
import { BALANCE, COMPANY_TOWNS, ENCOUNTERS, EVE_LINES, EVE_WORDS, NPC_ADVENTURERS, eveLine } from '../src/index.ts';
import { SOURCE_PEOPLE } from '../src/canon.ts';

describe('the night before a raid (A71)', () => {
  it('gives everybody something to say, and more to those of whom more is true', () => {
    expect(new Set(EVE_LINES.map((l) => l.id)).size).toBe(EVE_LINES.length);
    expect(EVE_LINES.filter((l) => !l.when).length).toBeGreaterThanOrEqual(4);
    const own = EVE_LINES.flatMap((l) => l.when ?? []);
    expect(new Set(own).size).toBe(own.length);
    expect(own.length).toBeGreaterThan(BALANCE.raid.eve.own);
    // what is their own comes before what anybody may say
    expect(EVE_LINES.findIndex((l) => !l.when)).toBe(own.length);
    expect(eveLine('back')?.id).toBe('back');
    expect(eveLine(null)).toBeUndefined();
  });

  it('has a line for every adventurer who can be hired for a boss that stands, and for nobody who does not exist', () => {
    const floors = new Set(ENCOUNTERS.filter((e) => e.boss).map((e) => e.floor));
    for (const n of NPC_ADVENTURERS.filter((x) => floors.has(x.floor))) expect(EVE_WORDS[n.id], n.nameKo).toBeTruthy();
    for (const id of Object.keys(EVE_WORDS)) expect(NPC_ADVENTURERS.some((n) => n.id === id), id).toBe(true);
    expect(new Set(Object.values(EVE_WORDS)).size).toBe(Object.keys(EVE_WORDS).length);
    expect(COMPANY_TOWNS.length).toBeGreaterThan(0);
  });

  it('names nobody out of the source works, and is short enough to be said', () => {
    for (const text of [...EVE_LINES.map((l) => l.textKo), ...Object.values(EVE_WORDS)]) {
      expect(text.length).toBeLessThanOrEqual(40);
      for (const name of SOURCE_PEOPLE) expect(text).not.toContain(name);
    }
  });
});
