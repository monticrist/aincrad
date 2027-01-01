import { QUESTS, getMonster, getSight, habitsOf, sightId, sightsOn, type SightDef } from '@aincrad/game-data';
import { getTown, questFragment, sightFragment, type HuntSight } from '@aincrad/game-engine';
import { ko, type SightView } from '@aincrad/shared';
import type { Tx } from '../db/client.ts';
import type { CharacterRow } from './characters.ts';
import { addEvent } from './events.ts';
import type { Facts } from './knowledge.ts';

/**
 * The places an account has stood at (A77). That it has is a piece of knowledge like any other (`sight:<place>`), so nothing else is
 * kept: it stays when a character dies, and is told to nobody else, not by a map, a purchase or a floor that has been broken through.
 */
const G = ko.knowledge.sight.gave;
const fact = (s: SightDef) => sightFragment(sightId(s));

/** What a hunt on this ground can still come upon. */
export const sightsAhead = (areaId: string, known: Record<string, unknown>): HuntSight[] =>
  sightsOn(areaId).filter((s) => !known[fact(s)]).map(({ x, y, view, teaches, town, ...s }) => ({ id: sightId({ x, y, ...s }), x, y, ...(view && { view }), ...(teaches && { teaches }), ...(town && { town }) }));

/** What one knows from having stood there. A creature one has not met is not named. */
function gaveKo(s: SightDef, known: Facts): string[] {
  const moves = new Map<string, string[]>();
  for (const f of s.teaches ?? []) {
    const [kind, id, what, which] = f.split(':') as [string, string, string, string?];
    if (kind !== 'monster') continue;
    const mon = getMonster(id)!, who = known.has(`monster:${id}:sighted`) ? mon.nameKo : G.stranger;
    const what1 = what === 'ability' ? habitsOf(mon).find((a) => a.id === which)?.nameKo ?? G.fruit : G.facts[what as keyof typeof G.facts];
    moves.set(who, [...moves.get(who) ?? [], what1]);
  }
  return [
    ...(s.view ? [G.view] : []),
    ...[...moves].map(([who, what]) => G.moves(who, [...new Set(what)].join(', '))),
    ...(s.teaches?.some((f) => f.startsWith('map:')) ? [G.camp] : []),
    ...(s.town ? [G.town(getTown(s.town)!.nameKo)] : []),
  ];
}

/** Tells of the places a stretch of hunting came upon; what they show the engine has learnt already. */
export async function noteSights(tx: Tx, ch: Pick<CharacterRow, 'id'>, found: readonly string[], known: Facts, at: Date) {
  for (const id of found) {
    const s = getSight(id)!;
    await addEvent(tx, ch.id, 'sight_found', { sight: id, name: s.nameKo, areaId: s.areaId, got: gaveKo(s, known).join(' · ') }, at);
  }
}

export const sightNames = (ids: readonly string[]) => ids.flatMap((id) => getSight(id)?.nameKo ?? []);

/** The places of a ground the account has stood at. Of the others nothing is said, not that there are any. */
export const sightViews = (areaId: string, known: Facts): SightView[] => sightsOn(areaId).filter((s) => known.has(fact(s))).map((s) => {
  const story = QUESTS.find((q) => q.lead?.knows === fact(s) && known.has(questFragment.lead(q.id)));
  return { id: sightId(s), x: s.x, y: s.y, look: s.look, nameKo: s.nameKo, noteKo: s.noteKo, gaveKo: gaveKo(s, known), ...(story && { story: { id: story.id, nameKo: story.nameKo } }) };
});
