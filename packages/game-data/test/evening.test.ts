import { describe, expect, it } from 'vitest';
import { DAY_LINES, NPC_ADVENTURERS, TALES, dayTalk, nextTeller, rememberedFrom, type DayFact, type DayTopic, type Supper } from '../src/index.ts';
import { SOURCE_PEOPLE } from '../src/canon.ts';

/** those who have a tale: everybody of the first two floors */
const tellers = NPC_ADVENTURERS.filter((n) => n.floor <= 2);
const seat = (id: string) => { const n = NPC_ADVENTURERS.find((x) => x.id === id)!; return { id: n.id, way: n.way }; };
const told = Object.entries(TALES).flatMap(([id, t]) => [
  ...t.parts.flatMap((p) => [p.titleKo, p.textKo]), ...t.answers.flatMap((a) => [a.textKo, a.replyKo, a.eveKo]), t.quietKo, t.leftKo,
].map((text) => ({ id, text })));

describe('what companions tell of themselves (A73)', () => {
  it('gives everybody one can hire on the first two floors a tale of their own, in three parts with a question at the end', () => {
    expect(Object.keys(TALES).sort()).toEqual(tellers.map((n) => n.id).sort());
    for (const t of Object.values(TALES)) {
      expect(t.parts).toHaveLength(3);
      expect(t.answers.map((a) => a.id)).toEqual(['a', 'b']);
    }
    // no two of them say the same
    const own = told.map((x) => x.text);
    expect(new Set(own).size).toBe(own.length);
  });

  it('names nobody out of the source works, and what is said by the fire is short enough for it', () => {
    const day = Object.values(DAY_LINES).flat().flatMap((l) => [l.say, l.polite]);
    for (const text of [...told.map((x) => x.text), ...day]) for (const name of SOURCE_PEOPLE) expect(text).not.toContain(name);
    for (const t of Object.values(TALES)) for (const a of t.answers) expect(a.eveKo.length, a.eveKo).toBeLessThanOrEqual(45);
  });

  it('lets two tales go side by side to their end before a third begins', () => {
    const table = ['npc-tank-1', 'npc-striker-1', 'npc-support-1'], heard = new Map<string, number>(), order: string[] = [];
    let last: string | null = null;
    for (let who = nextTeller(table, heard, last); who; who = nextTeller(table, heard, last)) { heard.set(who, (heard.get(who) ?? 0) + 1); order.push(who); last = who; }
    expect(order).toHaveLength(9);
    expect(new Set(order.slice(0, 5)).size).toBe(2);
    expect(order.slice(1).some((x, i) => x === order[i] && i < 4)).toBe(false);
    // alone at the table somebody goes on where they stopped
    expect(nextTeller(['npc-tank-1'], new Map([['npc-tank-1', 1]]), 'npc-tank-1')).toBe('npc-tank-1');
    expect(nextTeller(['npc-tank-1'], new Map([['npc-tank-1', 3]]), null)).toBeNull();
    expect(nextTeller([], new Map(), null)).toBeNull();
  });
});

describe('what is said of the day (A73)', () => {
  const table = ['npc-tank-1', 'npc-striker-1', 'npc-support-1', 'npc-b-tabi'].map(seat);
  const facts: Partial<Record<DayTopic, DayFact>> = { long: { n: 9 }, chief: { who: '프렌지 보어' }, close: { n: 12 }, switches: {}, camp: {} };

  it('is said by a different companion each, and holds what is true of that day', () => {
    for (let turn = 0; turn < 24; turn++) {
      const talk = dayTalk(facts, table, turn, 3);
      expect(talk).toHaveLength(3);
      expect(new Set(talk.map((l) => l.npc)).size).toBe(3);
      expect(new Set(talk.map((l) => l.textKo)).size).toBe(3);
      for (const l of talk) expect(l.textKo).not.toMatch(/[{}]|undefined/);
    }
  });
  it('is not the same from one evening to the next', () => {
    const say = (turn: number) => dayTalk(facts, table, turn, 3).map((l) => l.textKo);
    for (let turn = 0; turn < 12; turn++) expect(say(turn + 1).filter((x) => say(turn).includes(x)).length).toBeLessThan(3);
  });
  it('does not come back to what was spoken of the evening before while there is something else to say', () => {
    const topicOf = new Map(Object.entries(DAY_LINES).flatMap(([t, ls]) => ls.flatMap((l) => [[l.say, t], [l.polite, t]])));
    const week: Supper[] = Array.from({ length: 30 }, () => ({ table, facts: { switches: {}, camp: {}, guarded: {}, learned: {}, worn: {}, chest: {} } }));
    const said = week.map((e, t) => dayTalk(e.facts, e.table, t, 3, week.slice(rememberedFrom(t, 8), t)).map((l) => l.textKo));
    const again = (t: number) => { const before = said[t - 1]!.map((x) => topicOf.get(x)); return said[t]!.filter((x) => before.includes(topicOf.get(x))).length; };
    // where the memory begins anew it may be wrong about the evening before, once in eight evenings at most
    for (let t = 1; t < said.length; t++) if (t < 16 || t % 8) expect(again(t), `evening ${t}`).toBe(0);
    for (let t = 1; t < said.length; t++) expect(said[t]!.filter((x) => said[t - 1]!.includes(x)), `evening ${t}`).toEqual([]);
  });
  it('begins with what cannot be passed over, and only with one such thing', () => {
    const talk = dayTalk({ ...facts, crystal: {}, first: {}, panic: {} }, table, 4, 3);
    const of = (t: DayTopic) => DAY_LINES[t].flatMap((l) => [l.say, l.polite]);
    expect(of('crystal')).toContain(talk[0]!.textKo);
    for (const l of talk) expect([...of('first'), ...of('panic')]).not.toContain(l.textKo);
  });
  it('leaves a line that belongs to somebody to them', () => {
    for (let turn = 0; turn < 8; turn++) {
      const talk = dayTalk({ before: { who: '아린', npc: 'npc-support-1' } }, table, turn, 3);
      expect(talk[0]).toMatchObject({ npc: 'npc-support-1' });
      expect(talk[0]!.textKo).toContain('아린');
    }
  });
  it('finds something to say of a day on which nothing happened, and says nothing at an empty table', () => {
    expect(dayTalk({}, table, 0, 3)).toHaveLength(3);
    expect(dayTalk({}, table.slice(0, 1), 5, 3)).toHaveLength(1);
    expect(dayTalk(facts, [], 0, 3)).toEqual([]);
  });
});
