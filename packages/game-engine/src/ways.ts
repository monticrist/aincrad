import { BALANCE, WAYS, getWay } from '@aincrad/game-data/public';
import type { AttributeKey, Attributes, LearntWay, MomentId, WayId } from '@aincrad/shared';

/**
 * Ways of fighting (A67): what the hunting and the raid engine share. A fighter without a way passes through all of this
 * unchanged and draws no randomness here, so whatever ran before ways existed runs as it did.
 */
const W = BALANCE.ways;

/* ---------------------------------------------------------------- learning */

/** The level at which the way was, or will be, chosen that this level falls under; null: this level brings no way. */
export function wayLevelOf(level: number): number | null {
  if (level < W.first || level >= W.first + W.every * W.most) return null;
  return level - ((level - W.first) % W.every);
}
export const isWayLevel = (level: number): boolean => wayLevelOf(level) === level;
/** The next level at which a way is chosen; null: there is none any more. */
export function nextWayLevel(level: number): number | null {
  const next = level < W.first ? W.first : (wayLevelOf(level) ?? Infinity) + W.every;
  return isWayLevel(next) ? next : null;
}

/** What is offered to whoever has these ways: the first of each kind in this person's own order, then whatever comes next. */
export function wayOffer(order: readonly WayId[], owned: readonly WayId[]): WayId[] {
  const open = order.filter((id) => !owned.includes(id) && !owned.some((o) => getWay(o)?.against === id));
  const kinds = new Set<string>();
  const first = open.filter((id) => { const { kind } = getWay(id)!; return !kinds.has(kind) && !!kinds.add(kind); });
  return [...first, ...open.filter((id) => !first.includes(id))].slice(0, W.offer);
}

/** The way being trained: levels below `below` bring its two attributes by themselves. */
export interface Learning { below: number; trains: readonly AttributeKey[] }
export function learningOf(way: WayId, chosenAt: number): Learning {
  return { below: chosenAt + W.every, trains: getWay(way)!.trains };
}
/** What somebody with these ways is training: the last one chosen. */
export const learningBy = (ways: readonly LearntWay[]): Learning | undefined => {
  const last = ways.at(-1);
  return last && learningOf(last.id, last.level);
};
/** The attributes after these levels were gained. */
export function grownBy(attributes: Attributes, levels: readonly number[], learning: Learning | undefined): Attributes {
  const n = learning ? levels.filter((lv) => lv < learning.below).length : 0;
  if (!n) return attributes;
  const next = { ...attributes };
  for (const key of learning!.trains) next[key] += n * W.perLevel;
  return next;
}

/* ---------------------------------------------------------------- fighting */

/** What a fighter's ways remember during a fight. */
export interface WayRun {
  /** got out of a blow: the next one struck back finds its mark */
  sure: boolean;
  /** blows landed since it was last hurt */
  streak: number;
  linkAt: number;
  /** blows faced, by enemy and move */
  faced: Record<string, number>;
  /** enemies already struck */
  met: Record<string, true>;
}
export const freshWays = (): WayRun => ({ sure: false, streak: 0, linkAt: 0, faced: {}, met: {} });

type Ways = readonly WayId[] | undefined;
const has = (ways: Ways, id: WayId) => !!ways?.includes(id);

export interface WayBlow {
  mult: number;
  /** the share of the blow that is owed to `by` */
  extra: number;
  /** the way whose moment this was */
  by: WayId | null;
}
const PLAIN: WayBlow = { mult: 1, extra: 0, by: null };

/** What a blow that finds its mark comes to. `foe`: the enemy's HP fraction before it; `open`: it catches the enemy winding up or recovering. */
export function wayBlow(ways: Ways, run: WayRun, b: { skill: boolean; foe: number; open: boolean; /** other enemies stand beside it */ beside: boolean; target: string }): WayBlow {
  if (!ways?.length) return PLAIN;
  let sum = 0;
  let by: WayId | null = null, extra = 0;
  const moment = (id: WayId, gain: number) => { sum += gain; if (gain > extra) { extra = gain; by = id; } };
  if (has(ways, 'lead') && !run.met[b.target]) moment('lead', W.lead.dmg);
  if (has(ways, 'slip') && run.sure) moment('slip', W.slip.dmg);
  if (has(ways, 'finish')) { if (b.foe <= W.finish.below) moment('finish', W.finish.dmg); else sum += W.finish.before; }
  if (has(ways, 'opening')) { if (b.open) moment('opening', W.opening.dmg); else sum += W.opening.otherwise; }
  if (has(ways, 'rush')) { if (run.streak >= W.rush.most) moment('rush', run.streak * W.rush.dmg); else sum += run.streak * W.rush.dmg; }
  if (has(ways, 'heavy')) sum += W.heavy.dmg;
  if (has(ways, 'sweep') && b.beside) sum += W.sweep.dmg;
  if (has(ways, 'again') && b.skill) sum += W.again.skill;
  const mult = Math.max(0.1, 1 + sum);
  return { mult, extra: extra / mult, by };
}
/** The blow has landed: moments that come once are over. */
export function wayStruck(run: WayRun, target: string) {
  run.sure = false;
  run.met[target] = true;
  run.streak = Math.min(W.rush.most, run.streak + 1);
}
/** A blow has got through to it. */
export const wayHurt = (run: WayRun) => { run.streak = 0; };

/** How long its swings take, against without a way; `foe`: the enemy's HP fraction. */
export function wayInterval(ways: Ways, run: WayRun, foe: number): number {
  if (!ways?.length) return 1;
  let m = 1;
  if (has(ways, 'heavy')) m += W.heavy.interval;
  if (has(ways, 'reread')) m += W.reread.interval;
  if (has(ways, 'stand')) m += W.stand.interval;
  if (has(ways, 'finish') && foe <= W.finish.below) m += W.finish.interval;
  if (has(ways, 'rush')) m += W.rush.start + run.streak * W.rush.interval;
  return Math.max(0.4, m);
}
/** What the ways add to the chance of evading and of guarding; `move`: the enemy's kind and what it does. */
export function wayDefence(ways: Ways, run: WayRun, move: string): { evade: number; known: number; guard: number } {
  return {
    evade: has(ways, 'riposte') ? W.riposte.evade : 0,
    known: has(ways, 'reread') ? Math.min(W.reread.most, W.reread.perTime * (run.faced[move] ?? 0)) : 0,
    guard: has(ways, 'slip') ? W.slip.guard : 0,
  };
}
export function wayFaced(ways: Ways, run: WayRun, move: string) {
  if (has(ways, 'reread')) run.faced[move] = (run.faced[move] ?? 0) + 1;
}
/** What reaches the body of a blow; `hp`: the HP fraction before it. */
export function wayTaken(ways: Ways, hp: number): number {
  return 1 + (has(ways, 'lead') ? W.lead.taken : 0) + (has(ways, 'stand') && hp < W.stand.below ? W.stand.taken : 0);
}
/** A Sword Skill, one's own or a companion's, has just landed: whether this fighter follows it with a blow of its own. */
export function wayLinks(ways: Ways, run: WayRun, t: number): boolean {
  if (!has(ways, 'link') || t < run.linkAt) return false;
  run.linkAt = t + W.link.everyMs;
  return true;
}
/** The same for a fighter of a raid, whose record counts what standing firm kept off. */
export function waySoftened(u: { ways?: readonly WayId[]; hp: number; maxHp: number; stats: { ways?: WayReport } }, dmg: number): number {
  if (!u.ways?.length) return dmg;
  const hp = u.hp / u.maxHp, share = wayTaken(u.ways, hp), n = Math.max(1, Math.round(dmg * share));
  if (hp < W.stand.below && has(u.ways, 'stand')) noteWay(u.stats.ways ??= {}, 'stand', Math.max(0, dmg - n));
  return n;
}
/** A blow to come outside the usual order of attacks. */
export interface WayEcho { at: number; target: string; power: number; way: MomentId; /** what it does, where it follows from a blow already struck */ dmg?: number }
export const wayImpact = (ways: Ways): number => (has(ways, 'heavy') ? W.heavy.impact : 1);
/** Post-motion of one's own Sword Skills. */
export const wayPost = (ways: Ways): number => (has(ways, 'link') ? 1 + W.link.post : 1);
export const hasWay = has;

/** How often each way had its moment, and the damage owed to it (dealt, or for some kept off). */
export type WayReport = Partial<Record<MomentId, { n: number; dmg: number }>>;
export function noteWay(r: WayReport, id: MomentId, dmg = 0) {
  const x = (r[id] ??= { n: 0, dmg: 0 });
  x.n++;
  x.dmg += dmg;
}
export function addWays(a: WayReport | undefined, b: WayReport | undefined): WayReport {
  const out: WayReport = {};
  for (const id of [...WAYS.map((w) => w.id), 'martialArts' as const]) {
    const n = (a?.[id]?.n ?? 0) + (b?.[id]?.n ?? 0);
    if (n) out[id] = { n, dmg: (a?.[id]?.dmg ?? 0) + (b?.[id]?.dmg ?? 0) };
  }
  return out;
}
