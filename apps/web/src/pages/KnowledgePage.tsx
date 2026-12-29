import { Link } from 'react-router';
import { ko, type RecentKnowledgeView } from '@aincrad/shared';
import { useKnowledge } from '../api/useKnowledge.ts';
import { FragmentBadge, NewMarker } from '../components/game/Knowledge.tsx';
import { Board } from '../components/ui/Board.tsx';
import { Button } from '../components/ui/Button.tsx';
import { EmptyState, Skeleton } from '../components/ui/EmptyState.tsx';
import { Plate } from '../components/ui/Plate.tsx';
import { StatusLine } from '../components/ui/StatusLine.tsx';
import { ViewPanel, ViewTabs } from '../components/ui/ViewTabs.tsx';
import { useView } from '../lib/view.ts';

const k = ko.knowledge;
const errText = (code: string) => (ko.errors as Record<string, string>)[code] ?? ko.errors.generic;
/** Where each kind of knowledge is looked up. */
const PAGE: Record<RecentKnowledgeView['kind'], ((id: string) => string) | null> = {
  area: (id) => `/world#map-${id}`,
  town: (id) => `/world#town-${id}`,
  quest: (id) => `/quests#quest-${id}`,
  errand: (id) => `/quests#errand-${id}`,
  monster: (id) => `/bestiary#monster-${id}`,
  companion: (id) => `/party#adv-${id}`,
  other: null,
};

const VIEWS = ['recent', 'effects', 'all'] as const;
const HOME: Record<string, typeof VIEWS[number]> = { 'kn-recent': 'recent', 'kn-effects': 'effects', 'kn-maps': 'all', 'kn-stories': 'all', 'kn-monsters': 'all' };

/** 지식 보관소: the account's knowledge as fragment sets, what changed, and what it does in play. */
export function KnowledgePage() {
  const { data, error, reload } = useKnowledge();
  const [view, open] = useView(VIEWS, (id) => HOME[id], data !== null);
  if (error) {
    return (
      <Plate title={ko.nav.knowledge} headingLevel="h1">
        <StatusLine tone="danger" role="alert">{errText(error)} <Button size="sm" kind="quiet" onClick={reload}>{ko.common.retry}</Button></StatusLine>
      </Plate>
    );
  }
  if (!data) return <Skeleton rows={6} />;
  const { summary, recent } = data;
  const effects = [
    ...data.areas.map((a) => ({ id: a.id, where: a.nameKo, what: a.effects })),
    ...data.monsters.map((m) => ({ id: m.id, where: m.nameKo, what: m.slots.flatMap((s) => s.effectKo ?? []) })),
  ].filter((e) => e.what.length > 0);
  return (
    <Board className="archive" sideLabel={ko.nav.knowledge} side={
      <div className="board-card">
        <Plate id="kn-archive" title={ko.nav.knowledge} headingLevel="h1" meta={<span className="num">{k.total(summary.total)}</span>}>
          <p className="muted kn-lead">{k.archiveLead}</p>
          <h2 className="attr-group-title">{k.byState}</h2>
          <ul className="kn-counts">
            {(['observed', 'inferred', 'verified'] as const).map((s) => (
              <li key={s}>
                <FragmentBadge state={s} />
                <span className="num kn-count">{summary.byState[s]}</span>
                <span className="faint">{k.stateHint[s]}</span>
              </li>
            ))}
          </ul>
          <StatusLine tone="info">{k.survives}</StatusLine>
        </Plate>
      </div>
    }>
      <ViewTabs label={ko.nav.knowledge} value={view} onChange={open} tabs={VIEWS.map((id) => ({ id, label: k.views[id] }))} />
      <ViewPanel view={view}>
        {view === 'recent' && (
        <Plate id="kn-recent" title={k.recent} meta={recent.length > 0 ? <NewMarker /> : undefined}>
          {recent.length === 0 ? (
            <EmptyState>{k.noRecent}</EmptyState>
          ) : (
            <ul className="kn-recent kn-news">
              {recent.map((r) => {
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
          )}
        </Plate>
        )}
        {view === 'effects' && (
        <Plate id="kn-effects" title={k.effectsTitle}>
          {effects.length === 0 ? (
            <EmptyState>{k.noEffects}</EmptyState>
          ) : (
            <ul className="kn-effects">
              {effects.map((e) => <li key={e.id}><strong>{e.where}</strong> · {e.what.join(' · ')}</li>)}
            </ul>
          )}
        </Plate>
        )}
        {view === 'all' && <div className="kn-archive">
        <Plate id="kn-maps" title={k.mapsTitle} meta={<Link to="/world">{k.openMap}</Link>}>
          <ul className="kn-recent">
            {data.areas.map((a) => (
              <li key={a.id}><span>{a.nameKo}</span><span className="faint num">{k.explored(a.explored, a.total)}</span></li>
            ))}
          </ul>
        </Plate>
        <Plate id="kn-stories" title={ko.quest.story.title} meta={<Link to="/quests">{ko.quest.story.open}</Link>}>
          {data.stories.heard === 0 ? (
            <EmptyState>{ko.quest.story.none}</EmptyState>
          ) : (
            <ul className="kn-recent">
              {(['heard', 'steps', 'endings'] as const).map((key) => (
                <li key={key}><span>{ko.quest.story.counts[key]}</span><span className="faint num">{data.stories[key]}</span></li>
              ))}
            </ul>
          )}
        </Plate>
        <Plate id="kn-monsters" title={k.monstersTitle} meta={<Link to="/bestiary">{k.openBestiary}</Link>}>
          {data.monsters.length === 0 ? (
            <EmptyState>{k.noMonsters}</EmptyState>
          ) : (
            <ul className="kn-recent">
              {data.monsters.map((m) => (
                <li key={m.id}><span>{m.nameKo}</span><span className="faint num">{k.known(m.known, m.slots.length)}</span></li>
              ))}
            </ul>
          )}
        </Plate>
        </div>}
      </ViewPanel>
    </Board>
  );
}
