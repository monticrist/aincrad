import { describe, expect, it } from 'vitest';
import { HUNTING_AREAS, MONSTERS, habitsOf, type HuntingAreaDef, type MonsterDef } from '@aincrad/game-data';
import type { TraceBout } from '@aincrad/game-engine';
import type { KnownFact } from '../src/services/knowledge.ts';
import { stageBout } from '../src/services/characters.ts';
import { areaViews, monsterMoves } from '../src/services/hunting.ts';

const known: KnownFact = { observations: 1, confidence: 'observed', changedAt: new Date(0), acquiredAt: new Date(0), source: 'exploration' } as KnownFact;
const at = (confidence: KnownFact['confidence']): KnownFact => ({ ...known, confidence });
/** every ground of the first two floors, and how somebody sees a monster there who has been on it and knows so much of it */
const GROUNDS = Object.values(HUNTING_AREAS).filter((a) => a.floor <= 2);
const seenOn = (area: HuntingAreaDef, m: MonsterDef, ...facts: [string, KnownFact][]) =>
  areaViews(new Map([[`map:${area.id}:visited`, known], [`monster:${m.id}:sighted`, known], ...facts.map(([f, k]) => [`monster:${m.id}:${f}`, k] as const)]), 1, area.floor, null, new Set())
    .find((x) => x.id === area.id)!.knownMonsters.find((x) => x.id === m.id)!;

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
    const peculiar = Object.values(MONSTERS).flatMap((m) => m.abilities.filter((a) => a.manner && a.manner !== 'feign').map((a) => ({ m, a })));
    expect(new Set(peculiar.map(({ a }) => a.manner)).size).toBe(11);
    for (const { m, a } of peculiar) {
      const seen = (c: KnownFact['confidence']) => monsterMoves(m, new Map([[`monster:${m.id}:ability:${a.id}`, at(c)]]));
      expect(seen('observed')).toHaveLength(1);
      expect(seen('observed')[0]).not.toHaveProperty('manner');
      for (const c of ['inferred', 'verified'] as const) expect(seen(c)[0]!.manner).toBe(a.manner);
    }
  });

  it('do not count playing dead among them, which nobody has to time (A89)', () => {
    const sly = Object.values(MONSTERS).filter((m) => m.abilities.some((a) => a.manner === 'feign'));
    expect(sly.length).toBeGreaterThan(0);
    for (const m of sly) expect(monsterMoves(m, new Map(m.abilities.map((a) => [`monster:${m.id}:ability:${a.id}`, at('verified')])))).toHaveLength(m.abilities.length - 1);
  });

  it('have a name once they were seen, and tell what they do from a guess on, on the page of the grounds too', () => {
    for (const area of GROUNDS) for (const { monsterId } of area.spawns) {
      const m = MONSTERS[monsterId]!;
      for (const a of habitsOf(m)) {
        const view = (c: KnownFact['confidence']) => seenOn(area, m, [`ability:${a.id}`, at(c)]);
        expect(view('observed').abilities).toEqual([{ id: a.id, nameKo: a.nameKo }]);
        expect(JSON.stringify(view('observed')), a.nameKo).not.toContain(a.factKo);
        for (const c of ['inferred', 'verified'] as const) expect(view(c).abilities[0]!.factKo).toBe(a.factKo);
      }
    }
  });

  it('hint at the answer only once the habit it speaks of is verified, and a covered front is no move (A86)', () => {
    const taught = GROUNDS.flatMap((a) => a.spawns.map((s) => ({ area: a, m: MONSTERS[s.monsterId]! }))).filter(({ m }) => m.hintAt);
    expect(new Set(taught.map(({ m }) => m.id)).size).toBeGreaterThan(20);
    for (const { area, m } of taught) {
      const view = (...facts: [string, KnownFact][]) => seenOn(area, m, ...facts), habit = m.hintAt!;
      for (const facts of [[], [['attack', at('verified')]], [[habit, at('observed')]], [[habit, at('inferred')]]] as [string, KnownFact][][]) expect(view(...facts)).not.toHaveProperty('roleHint');
      expect(view([habit, at('verified')]).roleHint).toContain(m.hintKo);
      if ([m.front, m.keen].some((h) => h && habit === `ability:${h.id}`)) expect(view([habit, at('verified')]).moves).toEqual([]);
    }
  });
});

describe('a fight as it is sent to whoever watches it', () => {
  const fight = (id: string, ability: string): TraceBout & { at: number } => ({ at: 0, phase: 'hunting', dur: 9000, h0: 100, maxHp: 100, ev: [
    { t: 0, k: 'enc', mon: id, amb: false, pack: 1, level: 2 }, { t: 1000, k: 'wind', ab: ability, w: 1700, grown: 2 }, { t: 1500, k: 'wind', ab: ability, w: 300, sprung: 1 },
    { t: 2000, k: 'mon', res: 'counter', dmg: 9, ab: ability, h: 91 }, { t: 5000, k: 'gone' },
  ] } as TraceBout & { at: number });
  it('has what one sees of a move, and its name only once that is known (A86, A89)', () => {
    for (const m of Object.values(MONSTERS)) for (const a of m.abilities.filter((x) => x.manner)) {
      const strange = stageBout(fight(m.id, a.id), new Set(), 'me').ev, familiar = stageBout(fight(m.id, a.id), new Set([`monster:${m.id}:ability:${a.id}`]), 'me').ev;
      expect(strange.map((e) => e.k)).toEqual(['enc', 'wind', 'wind', 'mon', 'gone']);
      expect(strange[1], m.id).toMatchObject({ w: 1700, grown: 2, ability: '특수 공격' });
      expect(strange[2], m.id).toMatchObject({ w: 300, sprung: 1, ability: '특수 공격' });
      expect(strange[1]).not.toHaveProperty('sprung');
      expect(strange[2]).not.toHaveProperty('grown');
      // the name of the creature itself is known by now, and may have the word in it
      for (const word of [a.id, a.nameKo, a.factKo]) expect(JSON.stringify(strange.slice(1)), `${m.id} ${word}`).not.toContain(word);
      expect(familiar[1]).toMatchObject({ ability: a.nameKo });
      expect(JSON.stringify(familiar)).not.toContain(a.id);
    }
  });
});
