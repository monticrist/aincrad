import { ko, type MomentId, type WayId } from '@aincrad/shared';
import { BALANCE, getSkill, getWay } from '@aincrad/game-data/public';

/** What a way of fighting gives and what it takes for it (A67), in words, with the numbers the engine reckons by. */
const W = BALANCE.ways, D = ko.ways.does;
const pct = (x: number) => Math.round(Math.abs(x) * 100);
const LINES: Record<WayId, () => [gives: string, takes: string]> = {
  again: () => [D.again.gives(pct(W.again.power)), D.again.takes(pct(W.again.skill))],
  heavy: () => [D.heavy.gives(pct(W.heavy.dmg), pct(W.heavy.impact - 1)), D.heavy.takes(pct(W.heavy.interval))],
  finish: () => [D.finish.gives(pct(W.finish.below), pct(W.finish.dmg), pct(W.finish.interval)), D.finish.takes(pct(W.finish.before))],
  lead: () => [D.lead.gives(pct(W.lead.dmg)), D.lead.takes(pct(W.lead.taken))],
  riposte: () => [D.riposte.gives(), D.riposte.takes(pct(W.riposte.evade))],
  slip: () => [D.slip.gives(pct(W.slip.dmg)), D.slip.takes(pct(W.slip.guard))],
  reread: () => [D.reread.gives(pct(W.reread.perTime), pct(W.reread.most)), D.reread.takes(pct(W.reread.interval))],
  stand: () => [D.stand.gives(pct(W.stand.below), pct(W.stand.taken)), D.stand.takes(pct(W.stand.interval))],
  opening: () => [D.opening.gives(pct(W.opening.dmg)), D.opening.takes(pct(W.opening.otherwise))],
  sweep: () => [D.sweep.gives(W.sweep.wings, pct(W.sweep.share)), D.sweep.takes(pct(W.sweep.dmg))],
  rush: () => [D.rush.gives(W.rush.most, pct(W.rush.dmg), pct(W.rush.interval)), D.rush.takes(pct(W.rush.start))],
  link: () => [D.link.gives(W.link.everyMs / 1000), D.link.takes(pct(W.link.post))],
};

export const wayName = (id: MomentId): string => (id === 'martialArts' ? getSkill(id) : getWay(id))!.nameKo;
export const wayLines = (id: WayId) => { const [gives, takes] = LINES[id](); return { gives, takes }; };
/** the attributes it trains, by name */
export const wayTrains = (id: WayId): string => getWay(id)!.trains.map((k) => ko.attributes[k] as string).join('·');
