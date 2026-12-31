import { ERRANDS, FLOORS, HUNTING_AREAS, MONSTERS, NPC_ADVENTURERS, QUESTS, type HuntingAreaDef } from '@aincrad/game-data';
import { errandFragment, metFragment, questFragment, townFragment } from '@aincrad/game-engine';
import { ko, type RecentKnowledgeView } from '@aincrad/shared';
import type { KnownFact } from './knowledge.ts';

type Kind = RecentKnowledgeView['kind'];

/**
 * What an account has come to know since it last looked, by what it is about. Every such fragment is counted in exactly one
 * entry, whatever kind it is of, so the entries add up to how much is new: `summary.newCount` is their sum.
 *
 * A name is given only to what the account has come upon itself: a monster it met, a story it heard of, a ground it knows the
 * way to. What it knows of anything else (from a purchase, or from others once a floor is broken through) is one entry for
 * each kind, which tells neither what that is nor how many of them there are.
 */
export function recentKnowledge(known: Map<string, KnownFact>, seenAt: Date | null, open: readonly HuntingAreaDef[]): RecentKnowledgeView[] {
  const counts = new Map<string, number>();
  let left = 0;
  for (const [id, f] of known) {
    if (seenAt && f.changedAt <= seenAt) continue;
    // a place one has stood at is part of what one knows of its ground
    const about = id.split(':', 2).join(':').replace(/^sight:/, 'map:');
    counts.set(about, (counts.get(about) ?? 0) + 1);
    left += 1;
  }
  const recent: RecentKnowledgeView[] = [];
  const add = (kind: Kind, id: string | null, nameKo: string, count: number) => { if (count) recent.push({ kind, id, nameKo, count }); };
  /** `prefix`: how the ids of fragments about these things begin */
  const list = <T extends { id: string; nameKo: string }>(kind: Kind, prefix: string, things: readonly T[], met: (x: T) => boolean) => {
    let unnamed = 0;
    for (const x of things) {
      const count = counts.get(`${prefix}:${x.id}`) ?? 0;
      left -= count;
      if (met(x)) add(kind, x.id, x.nameKo, count);
      else unnamed += count;
    }
    add(kind, null, ko.knowledge.unnamed[kind], unnamed);
  };
  list('area', 'map', Object.values(HUNTING_AREAS), (a) => open.includes(a));
  list('town', 'town', Object.values(FLOORS).flatMap((f) => f.towns), (x) => known.has(townFragment(x.id)));
  list('quest', 'quest', QUESTS, (q) => known.has(questFragment.lead(q.id)));
  list('errand', 'errand', ERRANDS, (e) => known.has(errandFragment(e.id)));
  list('monster', 'monster', Object.values(MONSTERS), (m) => known.has(`monster:${m.id}:sighted`));
  list('companion', 'npc', NPC_ADVENTURERS, (n) => known.has(metFragment(n.id)));
  // of something the game no longer has, or does not list here yet
  add('other', null, ko.knowledge.unnamed.other, left);
  return recent;
}
