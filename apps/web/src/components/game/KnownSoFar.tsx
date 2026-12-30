import { Link } from 'react-router';
import { ko, type KnowledgeResponse, type RecentKnowledgeView } from '@aincrad/shared';
import { useGame } from '../../api/GameContext.tsx';
import { floorShown, floorsOf, onFloor as heldOn } from '../../lib/floors.ts';
import { EmptyState } from '../ui/EmptyState.tsx';
import { MoreButton, useFew } from '../ui/MoreList.tsx';
import { Plate } from '../ui/Plate.tsx';
import { StatusLine } from '../ui/StatusLine.tsx';
import { FloorChips } from './FloorChips.tsx';
import { FragmentBadge, NewMarker } from './Knowledge.tsx';

const k = ko.knowledge;
/** Where each kind of knowledge is looked up. */
const PAGE: Record<RecentKnowledgeView['kind'], ((id: string) => string) | null> = {
  area: (id) => `/world#map-${id}`,
  town: (id) => `/world#town-${id}`,
  quest: (id) => `/quests#quest-${id}`,
  errand: (id) => `/quests#errand-${id}`,
  monster: (id) => `/world#monster-${id}`,
  companion: (id) => `/party#adv-${id}`,
  other: null,
};
/** how many lines of each stand in one column before one asks for the rest */
const NEWS = 8, EFFECTS = 5;

/**
 * The account's knowledge as a whole: what changed since one last looked, how much there is, and what it does in play on a floor.
 * The things themselves are on the map and among the monsters. `seen`: the floor last looked at on this page.
 */
export function KnownSoFar({ data, seen, onFloor }: { data: KnowledgeResponse; seen: number | undefined; onFloor: (floor: number) => void }) {
  const { summary, recent, stories } = data;
  const here = useGame().data?.character?.floor;
  const good = [
    ...data.areas.map((a) => ({ id: a.id, floors: [a.floor], where: a.nameKo, what: a.effects })),
    ...data.monsters.map((m) => ({ id: m.id, floors: m.floors, where: m.nameKo, what: m.slots.flatMap((s) => s.effectKo ?? []) })),
  ].filter((e) => e.what.length > 0);
  const floors = floorsOf(good), floor = floorShown(floors, seen, here), effects = good.filter((e) => heldOn(e, floor));
  const news = useFew(recent.length, NEWS), used = useFew(effects.length, EFFECTS);
  return (
    <div className="kn-known">
      <Plate id="kn-recent" title={k.recent} headingLevel="h1" meta={recent.length > 0 ? <NewMarker /> : undefined}>
        {recent.length === 0 ? <EmptyState>{k.noRecent}</EmptyState> : <>
          <ul className="kn-recent kn-news">
            {(news.cut ? recent.slice(0, NEWS) : recent).map((r) => {
              const to = r.id && PAGE[r.kind]?.(r.id);
              return (
                <li key={`${r.kind} ${r.id}`}>
                  <span className="faint">{k.subject[r.kind]}</span>
                  {to ? <Link to={to}>{r.nameKo}</Link> : <span>{r.nameKo}</span>}
                  <span className="faint num">{k.newCount(r.count)}</span>
                </li>
              );
            })}
          </ul>
          <MoreButton of={news}>{ko.common.more(recent.length - NEWS)}</MoreButton>
        </>}
      </Plate>
      <Plate id="kn-effects" title={k.effectsTitle} flush>
        <FloorChips floors={floors} value={floor} onPick={onFloor} />
        <div className="kn-pad">{effects.length === 0 ? <EmptyState>{k.noEffects}</EmptyState> : <>
          <ul className="kn-effects">
            {(used.cut ? effects.slice(0, EFFECTS) : effects).map((e) => <li key={e.id}><strong>{e.where}</strong> · {e.what.join(' · ')}</li>)}
          </ul>
          <MoreButton of={used}>{ko.common.more(effects.length - EFFECTS)}</MoreButton>
        </>}</div>
      </Plate>
      <Plate id="kn-sum" title={k.sum} meta={<span className="num">{k.total(summary.total)}</span>}>
        <ul className="kn-counts">
          {(['observed', 'inferred', 'verified'] as const).map((s) => (
            <li key={s}>
              <FragmentBadge state={s} />
              <span className="num kn-count">{summary.byState[s]}</span>
              <span className="faint">{k.stateHint[s]}</span>
            </li>
          ))}
        </ul>
        {stories.heard > 0 && (
          <p className="kn-told">
            {(['heard', 'steps', 'endings'] as const).map((key) => <span key={key}>{ko.quest.story.counts[key]} <strong className="num">{stories[key]}</strong></span>)}
            <Link to="/quests">{ko.quest.story.open}</Link>
          </p>
        )}
        <StatusLine tone="info">{k.survives}</StatusLine>
      </Plate>
    </div>
  );
}
