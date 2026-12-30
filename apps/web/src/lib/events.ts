import type { ActivityView, CharacterEventView } from '@aincrad/shared';

/** What one does oneself and sees happen there and then: an order, a purchase, a choice. */
const OWN_DEEDS = new Set([
  'activity_started', 'activity_stopped', 'hunt_recall', 'hunt_policy_changed', 'shop_buy', 'shop_sell', 'equipped', 'growth_chosen',
  'errand_taken', 'quest_accepted', 'garden_sown', 'life_started',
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
  return (news.length ? news : events).slice(0, most);
}
