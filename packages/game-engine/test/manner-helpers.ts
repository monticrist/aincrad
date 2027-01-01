import { BALANCE, HUNTING_AREAS, MONSTERS, NPC_ADVENTURERS, habitsOf, type HuntingAreaDef } from '@aincrad/game-data';
import type { MoveManner } from '@aincrad/shared';
import { DEFAULT_POLICY, npcAlly, simulateHunting, type HuntAlly, type HuntState, type HuntingPolicy, type TraceEvent } from '../src/index.ts';
import { liveState } from './hunting-helpers.ts';

/** What the tests of the manners of moves have in common (A86, A89): one kind of creature on its own ground, and what is read from its fights. */
const M = BALANCE.hunting.manner;
export const home = (id: string) => Object.values(HUNTING_AREAS).find((a) => a.spawns.some((s) => s.monsterId === id))!;
/** its own ground with nothing else on it, and a fight in every bout */
export const only = (id: string): HuntingAreaDef => ({ ...home(id), encounterChance: 1, surroundChance: 0, spawns: [{ monsterId: id, weight: 1 }] });
export const move = (id: string, manner?: MoveManner) => MONSTERS[id]!.abilities.find((a) => !manner || a.manner === manner)!;
export const known = (id: string, level: 'inferred' | 'verified' = 'verified') => ({ knowledge: Object.fromEntries(habitsOf(MONSTERS[id]!).map((a) => [`monster:${id}:ability:${a.id}`, level])) });
export const hunter = (id: string, more: Partial<HuntState> = {}): HuntState => ({ ...liveState({ level: Math.max(3, MONSTERS[id]!.level), prof: 90, armorDef: 3, potions: 0 }), ...more });
export const ally = (id: string): HuntAlly => npcAlly(NPC_ADVENTURERS.find((n) => n.id === id)!);
export const KIND: Partial<HuntingPolicy> = { potionAt: 0, disengageAt: 0, retreatAt: 0, crystalAt: null };

/** every fight of `n` hunts of one fight each, as what happened in it */
export function fights(id: string, state: HuntState, policy: Partial<HuntingPolicy> = {}, n = 160, field = only(id)): TraceEvent[][] {
  return Array.from({ length: n }, (_, i) => simulateHunting(state, field, { ...DEFAULT_POLICY, ...KIND, ...policy }, 1, (i + 1) * 7919, { traceBouts: 1 }).trace.flatMap((b) => b.ev));
}
/** what comes of one move, blow by blow: each use as the list of its blows */
export function uses(ev: TraceEvent[], ability: string) {
  const out: { at: number; blows: { t: number; res: string; dmg: number }[]; cut: boolean }[] = [];
  let open: (typeof out)[number] | null = null;
  for (const e of ev) {
    if (e.k === 'wind') {
      if (e.ab !== ability) open = null;
      else if (!open || e.w !== M.blowGapMs) out.push(open = { at: e.t, blows: [], cut: false });
    } else if (e.k === 'mon' && e.ab === ability && !e.tgt) open?.blows.push({ t: e.t, res: e.res, dmg: e.dmg });
    else if (e.k === 'break' && open) { open.cut = true; open = null; }
  }
  return out;
}
export const share = <T,>(xs: T[], f: (x: T) => boolean) => xs.filter(f).length / Math.max(1, xs.length);
export const outOfTheWay = (r: string) => r === 'evade' || r === 'dodge';
export const met = (r: string) => r === 'guard' || r === 'parry';

/** the stretches of a fight in which this move is being prepared, or any: until it lands, or is broken off */
export const windups = (ev: TraceEvent[], ability?: string) => ev.flatMap((e, k) => {
  if (e.k !== 'wind' || (ability !== undefined && e.ab !== ability)) return [];
  const end = ev.slice(k + 1).find((x) => x.t > e.t && (x.k === 'break' || x.k === 'stagger' || x.k === 'kill'));
  return [{ from: e.t, to: Math.min(e.t + e.w, end?.t ?? Infinity) }];
});
export const during = (w: { from: number; to: number }[], t: number) => w.some((x) => t > x.from && t < x.to);
