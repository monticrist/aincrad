import type { Attributes } from '@aincrad/shared';
import { BALANCE, getNpc, type QuestDef, type QuestGoal, type QuestRequirement, type QuestStepDef } from '@aincrad/game-data';
import type { HuntDeed } from './hunting.ts';

/**
 * How a quest moves on by itself (A46, docs/QUESTS.md). What an ordinary hunt can fill is counted bout by bout, so an
 * absence of hours comes out the same whether it is settled at once or a bout at a time. A step that asks for the player
 * is where a quest stops and waits: rewards are only ever handed out there.
 */

/** Where a character is in a quest. Times are in milliseconds. */
export interface QuestRun {
  step: string;
  startedAt: number;
  /** when the step opened */
  stepAt: number;
  /** how far its goal has come: bouts of looking, or kills */
  have: number;
  /** the steps that have opened, in order, and what was chosen there; the first says which companion one goes through it with */
  opened: { step: string; at: number; choice?: string; by?: string }[];
}

/** how many cells of a ground the account has mapped */
export type CellsOf = (areaId: string) => number;

/** One hunt, or a part of one, as its quests see it. */
export interface HuntAccount {
  areaId: string;
  deeds: readonly HuntDeed[];
  /** when bout 0 began, how long a bout is, and when the hunt was last looked at */
  from: number;
  boutMs: number;
  until: number;
  /** out to look rather than to fight */
  scouting: boolean;
  /** cells mapped before it, by ground */
  cells: Record<string, number>;
}

const MINUTE = 60_000, HOUR = 60 * MINUTE;
const BOUTS_PER_MINUTE = 60 / BALANCE.hunting.boutSeconds;
const GOALS = new Set<QuestRequirement['kind']>(['search', 'map', 'slay', 'quarry', 'wait', 'strike'] satisfies QuestGoal['kind'][]);

/** whether this fills by itself, or waits for the player */
export const isGoal = (req: QuestRequirement | undefined): req is QuestGoal => !!req && GOALS.has(req.kind);
export const questStep = (q: QuestDef, id: string): QuestStepDef | undefined => q.steps.find((s) => s.id === id);
/** the goal of the open step, if it is one that fills by itself */
export const goalOf = (q: QuestDef, run: Pick<QuestRun, 'step'>): QuestGoal | undefined => {
  const req = questStep(q, run.step)?.requirement;
  return isGoal(req) ? req : undefined;
};

const toldBeside = new Map<string, QuestDef>();
/** The story as it is with one of its companions at one's side (A61): the same steps and ways, told and given differently. */
export function besideOf(q: QuestDef, by: string): QuestDef {
  const { beside } = q, who = beside?.who.includes(by) ? getNpc(by) : undefined, key = `${q.id}:${by}`;
  if (!beside || !who) return q;
  let told = toldBeside.get(key);
  if (!told) {
    const written: QuestDef = {
      ...q,
      steps: q.steps.map((s) => {
        const { branches, ...over } = beside.steps[s.id] ?? {};
        return { ...s, ...over, ...(s.branches && { branches: s.branches.map((b) => ({ ...b, ...branches?.[b.id] })) }) };
      }),
      ...(q.endings && { endings: q.endings.map((e) => ({ ...e, ...beside.endings[e.id] })) }),
    };
    // whoever steps in for the one it was written for goes by their own name in it
    told = JSON.parse(JSON.stringify(written).replaceAll(getNpc(beside.who[0]!)!.nameKo, who.nameKo)) as QuestDef;
    toldBeside.set(key, told);
  }
  return told;
}
/** The story as this character goes through it. */
export const asLived = (q: QuestDef, run?: Pick<QuestRun, 'opened'>): QuestDef => {
  const by = run?.opened[0]?.by;
  return by ? besideOf(q, by) : q;
};

/** Where a step (or a choice made in it) leads: another step, an ending, or neither when the quest simply ends. */
export function leadsTo(q: QuestDef, stepId: string, choice?: string): { step: string } | { ending: string } | null {
  const i = q.steps.findIndex((s) => s.id === stepId);
  const next = q.steps[i]?.branches?.find((b) => b.id === choice)?.next ?? q.steps[i]?.answers?.find((a) => a.id === choice)?.next ?? q.steps[i]?.next ?? q.steps[i + 1]?.id;
  if (next === undefined) return null;
  return next.startsWith('end:') ? { ending: next.slice(4) } : { step: next };
}

export function beginQuest(q: QuestDef, at: number, by?: string): QuestRun {
  const step = q.steps[0]!.id;
  return { step, startedAt: at, stepAt: at, have: 0, opened: [{ step, at, ...(by && { by }) }] };
}
export const openStep = (run: QuestRun, step: string, at: number): QuestRun =>
  ({ ...run, step, stepAt: at, have: 0, opened: [...run.opened, { step, at }] });

/** when the story turns if nobody has got further by then */
export const deadlineOf = (q: QuestDef, run: QuestRun): number | null =>
  (q.limit?.steps.includes(run.step) ? run.startedAt + q.limit.hours * HOUR : null);

/** What has come to pass by `now` without a hunt: a wait that is over, a deadline missed, a map that was drawn already. */
export function passTime(q: QuestDef, run: QuestRun, cells: CellsOf, now: number): QuestRun {
  for (;;) {
    const goal = goalOf(q, run), due = deadlineOf(q, run) ?? Infinity;
    const done = goal?.kind === 'wait' ? run.stepAt + goal.minutes * MINUTE
      : goal?.kind === 'map' && cells(goal.areaId) >= goal.cells ? now : Infinity;
    const next = done <= due ? leadsTo(q, run.step) : { step: q.limit!.late };
    if (Math.min(done, due) > now || !next || !('step' in next)) return run;
    run = openStep(run, next.step, Math.min(done, due));
  }
}

/** what one bout adds to the open step */
function counted(goal: QuestGoal | undefined, have: number, hunt: HuntAccount, deed: HuntDeed): number {
  switch (goal?.kind) {
    case 'search':
      if (goal.areaId !== hunt.areaId) return have;
      if (goal.spare && deed.kills?.[goal.spare]) return 0;
      return have + (deed.ground ? (hunt.scouting ? BALANCE.quest.scoutSearch : 1) : 0);
    case 'slay':
      if (goal.areaId && goal.areaId !== hunt.areaId) return have;
      return Object.entries(deed.kills ?? {}).reduce((n, [id, k]) => n + (!goal.monsterId || goal.monsterId === id ? k : 0), have);
    case 'quarry':
      return deed.kills?.[goal.monsterId] ? 1 : have;
    default:
      return have;
  }
}

/** how much of `have` finishes a goal; null: it is not counted in bouts or kills */
function needed(goal: QuestGoal | undefined): number | null {
  switch (goal?.kind) {
    case 'search': return goal.minutes * BOUTS_PER_MINUTE;
    case 'slay': return goal.count;
    case 'quarry': return 1;
    default: return null;
  }
}

/** Carries a quest through a hunt, bout by bout. What a bout did goes to the step that was open when it began. */
export function throughHunt(q: QuestDef, run: QuestRun, hunt: HuntAccount): QuestRun {
  const mapped = { ...hunt.cells };
  const cells: CellsOf = (areaId) => mapped[areaId] ?? 0;
  for (const deed of hunt.deeds) {
    const began = hunt.from + deed.bout * hunt.boutMs, ended = began + hunt.boutMs;
    run = passTime(q, run, cells, began);
    mapped[hunt.areaId] = cells(hunt.areaId) + (deed.cells ?? 0);
    const goal = goalOf(q, run), have = counted(goal, run.have, hunt, deed);
    if (have !== run.have) run = { ...run, have };
    const next = have >= (needed(goal) ?? Infinity) ? leadsTo(q, run.step) : null;
    run = next && 'step' in next ? openStep(run, next.step, ended) : passTime(q, run, cells, ended);
  }
  return passTime(q, run, cells, hunt.until);
}

/** How far the open step has come, in what its goal is counted in: minutes, kills or cells. */
export function goalProgress(goal: QuestGoal, run: QuestRun, cells: CellsOf, now: number): { have: number; need: number } {
  switch (goal.kind) {
    case 'search': return { have: Math.min(goal.minutes, Math.floor(run.have / BOUTS_PER_MINUTE)), need: goal.minutes };
    case 'slay': return { have: Math.min(goal.count, run.have), need: goal.count };
    case 'quarry': return { have: Math.min(1, run.have), need: 1 };
    case 'map': return { have: Math.min(goal.cells, cells(goal.areaId)), need: goal.cells };
    case 'strike': return { have: Math.min(rockBlows(goal), run.have), need: rockBlows(goal) };
    case 'wait': return { have: Math.min(goal.minutes, Math.max(0, Math.floor((now - run.stepAt) / MINUTE))), need: goal.minutes };
  }
}

/* ------------------------------------------------------------ a rock and bare hands (A69) */

export type StrikeGoal = Extract<QuestGoal, { kind: 'strike' }>;
const ROCK = BALANCE.quest.strike, AVERAGE = BALANCE.creation.baseAttribute;
/** blows that take a layer off, and the whole of it apart */
export const layerBlows = (g: StrikeGoal): number => (g.minutes * 60) / ROCK.blowSeconds;
export const rockBlows = (g: StrikeGoal): number => g.layers * layerBlows(g);
/** how long one blow takes somebody of this build */
export const blowMs = (a: Attributes): number => Math.round(ROCK.blowSeconds * 1000
  / Math.min(ROCK.max, Math.max(ROCK.min, 1 + ROCK.perStrength * (a.strength - AVERAGE) + ROCK.perEndurance * (a.endurance - AVERAGE))));
/** What is left of the work once one has gone: layers that came off stay off, the cracks of the one begun have closed. */
export const whenLeft = (g: StrikeGoal, have: number): number => have - (have % layerBlows(g));

/** Every step and ending that can still be reached from a step, itself left out; from a choice, only by way of it. */
export function pathsFrom(q: QuestDef, stepId: string, choice?: string): { steps: Set<string>; endings: Set<string> } {
  const steps = new Set<string>(), endings = new Set<string>();
  const walk = (id: string, picked?: string) => {
    const branches = questStep(q, id)?.branches;
    for (const via of picked ? [picked] : branches?.map((b) => b.id) ?? [undefined]) {
      const next = leadsTo(q, id, via);
      if (!next) continue;
      if ('ending' in next) endings.add(next.ending);
      else if (!steps.has(next.step)) { steps.add(next.step); walk(next.step); }
    }
    const { limit } = q;
    if (!picked && limit?.steps.includes(id) && !steps.has(limit.late)) { steps.add(limit.late); walk(limit.late); }
  };
  walk(stepId, choice);
  return { steps, endings };
}
