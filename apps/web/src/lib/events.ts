import type { ActivityView, CharacterEventView } from '@aincrad/shared';

/** What one does oneself and sees happen there and then: an order, a purchase, a choice. */
const OWN_DEEDS = new Set([
  'activity_started', 'activity_stopped', 'hunt_recall', 'hunt_policy_changed', 'shop_buy', 'shop_sell', 'equipped', 'growth_chosen',
  'errand_taken', 'quest_accepted', 'garden_sown', 'life_started', 'work_given',
]);
/** the server gives such orders as well: a raid that sets out calls everybody home, a training may end by itself */
const ownDeed = ({ type, payload: { reason } }: CharacterEventView) =>
  OWN_DEEDS.has(type) && (type === 'hunt_recall' ? reason !== 'raid' : type === 'activity_stopped' ? reason === 'player' || reason === 'replaced' : true);

/**
 * The latest events where there is room for a few only: what was found, met, learnt or lost. Left out is what one did oneself, and
 * the sums of a hunt that still goes on, which stand above. If there is nothing else, those after all.
 */
export function latestNews(events: CharacterEventView[], a: Pick<ActivityView, 'type' | 'startedAt'> | null, most: number): CharacterEventView[] {
  const news = events.filter((e) => !ownDeed(e) && !(e.type === 'hunt_settled' && a?.type === 'hunting' && e.createdAt >= a.startedAt));
  return fewOf(news.length ? news : events, most);
}

/** What happens to somebody a few times in a life. For a day it is not crowded out by what happens on every walk. */
const RARE = new Set(['town_found', 'incident_won', 'quest_ended', 'battle_end', 'work_paid']), RARE_FOR_MS = 24 * 3_600_000;

/**
 * The first few. One walk can pass several places (A77): the last of them stands for all. If something rare of the same day would
 * fall off the end, it has the last place.
 */
export function fewOf(events: CharacterEventView[], most: number): CharacterEventView[] {
  const place = events.find((e) => e.type === 'sight_found'), rows = events.filter((e) => e.type !== 'sight_found' || e === place), few = rows.slice(0, most);
  const rare = few.some((e) => RARE.has(e.type)) ? undefined
    : rows.slice(most).find((e) => RARE.has(e.type) && Date.parse(rows[0]!.createdAt) - Date.parse(e.createdAt) <= RARE_FOR_MS);
  return rare ? [...few.slice(0, -1), rare] : few;
}
