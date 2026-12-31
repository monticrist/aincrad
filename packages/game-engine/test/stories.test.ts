import { describe, expect, it } from 'vitest';
import {
  BALANCE, FIELD_BEASTS, FLOORS, HUNTING_AREAS, ITEMS, MONSTERS, QUESTS, RECIPES, SOURCE_PEOPLE, shopStock,
  type QuestAsk, type QuestDef, type QuestGoal, type QuestReward,
} from '@aincrad/game-data';
import { factKind, getTown, isGoal, leadsTo, pathsFrom, questStep, xpForNext } from '../src/index.ts';

const STORIES = QUESTS.filter((q) => q.lead);
const steps = STORIES.flatMap((q) => q.steps.map((s) => ({ q, s, at: `${q.id}/${s.id}` })));
const here = (q: QuestDef, areaId: string) => HUNTING_AREAS[areaId]?.floor === q.floor;
const inTown = (q: QuestDef, town: string) => getTown(town) !== undefined && FLOORS[q.floor]!.towns.some((t) => t.id === town);
/** everything that walks about on a ground, also as somebody's company */
const lives = (areaId: string) => new Set(HUNTING_AREAS[areaId]!.spawns.flatMap((s) => [s.monsterId, ...(s.with ?? []).map((w) => w.monsterId)]));
/** what one can lay hands on by the time a floor is played */
const found = (floor: number) => new Set([
  ...Object.values(HUNTING_AREAS).filter((a) => a.floor <= floor).flatMap((a) => [...lives(a.id)]).flatMap((id) => MONSTERS[id]!.drops.map((d) => d.itemId)),
  ...shopStock(floor), ...RECIPES.map((r) => r.output),
]);
const rewards = (q: QuestDef): QuestReward[] => [...q.steps.flatMap((s) => [s.reward, ...(s.branches ?? []).map((b) => b.reward)]), ...q.endings!.map((e) => e.reward)].filter((r) => r !== undefined);

describe('the stories (A46)', () => {
  it('are many, on the floor they say, and each is come upon rather than listed', () => {
    expect(STORIES.length).toBeGreaterThanOrEqual(25);
    expect(new Set(QUESTS.map((q) => q.id)).size).toBe(QUESTS.length);
    // the floor's main quest is the only one everybody knows, and it stays first
    expect(QUESTS.filter((q) => !q.lead).map((q) => q.id)).toEqual(['f1-strategy']);
    expect(QUESTS[0]!.id).toBe('f1-strategy');
    for (const q of STORIES) {
      expect(q.id.startsWith(`f${q.floor}-`), q.id).toBe(true);
      const { town, map, itemId, knows, after, level } = q.lead!;
      expect(Boolean(town || map || itemId || knows || after), q.id).toBe(true);
      if (town) expect(inTown(q, town), q.id).toBe(true);
      if (map) { expect(here(q, map.areaId), q.id).toBe(true); expect(map.cells).toBeLessThanOrEqual(12); }
      if (itemId) expect(found(q.floor).has(itemId), q.id).toBe(true);
      if (knows) expect(factKind(knows), q.id).not.toBeNull();
      if (level) expect(level).toBeLessThanOrEqual(q.level!);
      if (q.party !== undefined) { expect(q.party, q.id).toBeGreaterThan(1); expect(q.party, q.id).toBeLessThanOrEqual(BALANCE.capacity.partyMembers); }
      for (const id of after ?? []) {
        const before = QUESTS.find((x) => x.id === id);
        expect(before?.lead, `${q.id} after ${id}`).toBeDefined();
        expect(before!.level!, `${q.id} after ${id}`).toBeLessThanOrEqual(q.level!);
      }
      if (q.giver) expect(inTown(q, q.giver.town), q.id).toBe(true);
      // what is told in a town is told where the one who asks for help is, unless it is heard of from afar
      if (town && q.giver) expect(q.giver.town, q.id).toBe(town);
    }
  });

  it('fill by themselves or wait for the player, and hand out rewards only where the player acts', () => {
    for (const { q, s, at } of steps) {
      expect(Boolean(s.requirement) !== Boolean(s.branches), at).toBe(true);
      if (s.requirement) {
        expect(s.requirementKo, at).toBeTruthy();
        const to = leadsTo(q, s.id);
        expect(to, at).not.toBeNull();
        if (isGoal(s.requirement)) {
          expect('step' in to!, at).toBe(true);
          expect(s.reward, at).toBeUndefined();
          expect(s.actionKo, at).toBeUndefined();
        } else expect(s.actionKo, at).toBeTruthy();
      }
      if (s.branches) {
        expect(s.branches.length, at).toBeGreaterThanOrEqual(2);
        for (const b of s.branches) expect(leadsTo(q, s.id, b.id), `${at}/${b.id}`).not.toBeNull();
        // the ways lead to different things
        expect(new Set(s.branches.map((b) => b.next)).size, at).toBe(s.branches.length);
      }
    }
  });

  it('can be followed from the first step to every ending, and never go in a circle', () => {
    for (const q of STORIES) {
      const { steps: on, endings } = pathsFrom(q, q.steps[0]!.id);
      expect([...on, q.steps[0]!.id].sort(), q.id).toEqual(q.steps.map((s) => s.id).sort());
      expect([...endings].sort(), q.id).toEqual(q.endings!.map((e) => e.id).sort());
      for (const s of q.steps) expect(pathsFrom(q, s.id).steps.has(s.id), `${q.id}/${s.id}`).toBe(false);
      if (q.limit) for (const id of [...q.limit.steps, q.limit.late]) expect(questStep(q, id), `${q.id}/${id}`).toBeDefined();
      if (q.limit) expect(q.limit.steps, q.id).not.toContain(q.limit.late);
    }
  });

  it('ask for what the floor has', () => {
    const goal: Record<QuestGoal['kind'], (q: QuestDef, g: never) => void> = {
      search: (q, g: Extract<QuestGoal, { kind: 'search' }>) => { expect(here(q, g.areaId)).toBe(true); if (g.spare) expect(lives(g.areaId).has(g.spare)).toBe(true); },
      map: (q, g: Extract<QuestGoal, { kind: 'map' }>) => { expect(here(q, g.areaId)).toBe(true); expect(g.cells).toBeLessThanOrEqual(HUNTING_AREAS[g.areaId]!.map.join('').length / 2); },
      slay: (q, g: Extract<QuestGoal, { kind: 'slay' }>) => { if (g.areaId) expect(here(q, g.areaId)).toBe(true); if (g.monsterId) expect(lives(g.areaId!).has(g.monsterId)).toBe(true); },
      quarry: (q, g: Extract<QuestGoal, { kind: 'quarry' }>) => {
        const m = MONSTERS[g.monsterId]!;
        expect(here(q, g.areaId)).toBe(true);
        expect(m.named).toBeDefined();
        if (m.named!.company) expect(lives(g.areaId).has(m.named!.company)).toBe(true);
      },
      wait: (_q, g: Extract<QuestGoal, { kind: 'wait' }>) => { expect(g.minutes).toBeGreaterThan(0); expect(g.minutes).toBeLessThanOrEqual(12 * 60); },
      // a night's work at most for somebody of middling build (A69)
      strike: (q, g: Extract<QuestGoal, { kind: 'strike' }>) => { expect(inTown(q, g.town)).toBe(true); expect(g.layers * g.minutes).toBeLessThanOrEqual(12 * 60); },
    };
    const asked = (q: QuestDef, a: QuestAsk) => {
      if (a.kind === 'deliver') { expect(found(q.floor).has(a.itemId), a.itemId).toBe(true); expect(ITEMS[a.itemId]!.stackable).toBe(true); }
      if ((a.kind === 'deliver' || a.kind === 'meet') && a.town) expect(inTown(q, a.town)).toBe(true);
      if (a.kind === 'kills') throw new Error('a story counts kills with slay');
    };
    for (const { q, s } of steps) {
      if (s.requirement) { if (isGoal(s.requirement)) goal[s.requirement.kind](q, s.requirement as never); else asked(q, s.requirement); }
      for (const b of s.branches ?? []) if (b.requirement) asked(q, b.requirement);
    }
    for (const q of STORIES) for (const e of q.endings!) expect(inTown(q, e.trace.town), q.id).toBe(true);
  });

  it('teach only facts that exist', () => {
    const facts = STORIES.flatMap((q) => [...q.steps.map((s) => s.tells), ...rewards(q).map((r) => r.knowledge)].flatMap((k) => Object.keys(k ?? {})));
    expect(facts.length).toBeGreaterThan(10);
    for (const id of facts) {
      const [kind, subject, what, name] = id.split(':') as [string, string, string, string?];
      if (kind === 'map') { const [x, y] = what.split('.').map(Number); expect(HUNTING_AREAS[subject]!.map[y!]?.[x!], id).toBeDefined(); }
      else if (kind === 'town') expect(getTown(subject), id).toBeDefined();
      else {
        const m = MONSTERS[subject]!;
        const real = what === 'sighted' || (what === 'phase' && m.phases?.some((p) => p.id === name))
          || (what === 'ability' && (['fruit', 'flower'].includes(name!) || [...m.abilities, ...(m.phases ?? []).flatMap((p) => p.abilities ?? [])].some((a) => a.id === name)));
        expect(real, id).toBe(true);
      }
    }
  });

  it('are worth about the same whichever way they end', () => {
    for (const q of STORIES) {
      const late = new Set(q.limit ? [...pathsFrom(q, q.limit.late).endings] : []);
      const worth = q.endings!.filter((e) => !late.has(e.id)).map((e) => ({ xp: e.reward.xp ?? 0, col: e.reward.col ?? 0 }));
      for (const key of ['xp', 'col'] as const) expect(Math.max(...worth.map((w) => w[key])), `${q.id} ${key}`).toBeLessThanOrEqual(1.2 * Math.min(...worth.map((w) => w[key])));
      for (const r of rewards(q)) for (const id of Object.keys(r.items ?? {})) expect(ITEMS[id], id).toBeDefined();
    }
  });

  it('carry a character about a third of the way up the floor: hunting stays the main road', () => {
    const all = STORIES.filter((q) => q.floor === 1).reduce((n, q) => n + Math.max(...q.endings!.map((e) => e.reward.xp ?? 0)), 0);
    const climb = [1, 2, 3, 4, 5, 6, 7].reduce((n, level) => n + xpForNext(level), 0);
    expect(all / climb).toBeGreaterThan(0.25);
    expect(all / climb).toBeLessThan(0.4);
  });

  it('name nobody of the source works, and no creature the reader may not have met', () => {
    const species = Object.values(MONSTERS).filter((m) => !m.named).map((m) => m.nameKo);
    const named = Object.values(MONSTERS).filter((m) => m.named).map((m) => m.nameKo);
    for (const q of STORIES) {
      const before = [q.nameKo, q.summaryKo, q.lead!.textKo, q.giver?.nameKo ?? '', ...q.steps.flatMap((s) => [s.nameKo, s.requirementKo ?? '', ...(s.branches ?? []).flatMap((b) => [b.nameKo, b.textKo])])];
      const all = [...before, ...q.steps.map((s) => s.textKo), ...q.endings!.flatMap((e) => [e.nameKo, e.textKo, e.trace.textKo])];
      for (const text of all) {
        for (const who of SOURCE_PEOPLE) if (who.length > 2) expect(text.includes(who), `${q.id}: ${who}`).toBe(false);
        for (const name of species) expect(text.includes(name), `${q.id}: ${name}`).toBe(false);
        // particles are written for the word before them
        expect(/[가-힣](이\(가\)|을\(를\)|은\(는\)|와\(과\))/.test(text), text).toBe(false);
      }
      expect(SOURCE_PEOPLE).not.toContain(q.giver?.nameKo);
      // a named monster is spoken of from the step in which one learns of it, not in the way there
      const known = new Set(q.steps.filter((s) => s.requirement?.kind === 'quarry').map((s) => s.requirementKo));
      for (const text of before) if (!known.has(text)) for (const name of named) if (name !== q.nameKo) expect(text.includes(name) && text !== q.summaryKo, `${q.id}: ${text}`).toBe(false);
      expect(q.canon === false || q.canonRef!.length > 0, q.id).toBe(true);
    }
  });

  it('are short enough to be read on a phone', () => {
    for (const { q, s, at } of steps) {
      expect(s.textKo.length, at).toBeGreaterThan(25);
      expect(s.textKo.length, at).toBeLessThanOrEqual(330);
      expect(s.nameKo.length, at).toBeLessThanOrEqual(14);
      if (s.requirementKo) expect(s.requirementKo.length, at).toBeLessThanOrEqual(40);
      for (const b of s.branches ?? []) { expect(b.nameKo.length, at).toBeLessThanOrEqual(20); expect(b.textKo.length, at).toBeLessThanOrEqual(60); }
      expect(q.summaryKo.length, q.id).toBeLessThanOrEqual(80);
      expect(q.lead!.textKo.length, q.id).toBeLessThanOrEqual(110);
    }
  });

  it('meet named monsters nowhere else', () => {
    const named = Object.values(MONSTERS).filter((m) => m.named);
    expect(named.length).toBeGreaterThanOrEqual(3);
    for (const m of named) {
      for (const a of Object.values(HUNTING_AREAS)) expect(lives(a.id).has(m.id), `${m.id} in ${a.id}`).toBe(false);
      // a great beast belongs to the whole floor instead of to a story (A76, beasts.test.ts)
      if (m.named!.great) expect(FIELD_BEASTS.filter((b) => b.stages.some((s) => s.monsterId === m.id)), m.id).toHaveLength(1);
      else expect(steps.some(({ s }) => s.requirement?.kind === 'quarry' && s.requirement.monsterId === m.id), m.id).toBe(true);
      // one that calls for company would call itself
      expect(m.abilities.some((a) => a.kind === 'packHowl'), m.id).toBe(false);
    }
  });
});
