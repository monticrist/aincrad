import { ko } from '@aincrad/shared';
import { useKnowledge } from '../api/useKnowledge.ts';
import { FragmentBadge, MonsterKnowledgeGrid, NewMarker } from '../components/game/Knowledge.tsx';
import { Board } from '../components/ui/Board.tsx';
import { Button } from '../components/ui/Button.tsx';
import { EmptyState, Skeleton } from '../components/ui/EmptyState.tsx';
import { Plate } from '../components/ui/Plate.tsx';
import { Split, SplitNow } from '../components/ui/Split.tsx';
import { StatusLine } from '../components/ui/StatusLine.tsx';
import { usePick } from '../lib/view.ts';

const k = ko.knowledge;
const errText = (code: string) => (ko.errors as Record<string, string>)[code] ?? ko.errors.generic;
const SHOWN = ['monster'] as const;
const STATES = ['unknown', 'observed', 'inferred', 'verified'] as const;

/** How a monster fights, as far as one knows: the met ones in a list, the facts of one beside it. */
export function BestiaryPage() {
  const { data, error, reload } = useKnowledge(SHOWN);
  const [pick, setPick] = usePick(data !== null);
  const monsters = data?.monsters ?? [];
  return (
    <Board className="bestiary">
      <div className="view-panel">
        <Plate id="kn-bestiary" className="split-plate" title={ko.nav.bestiary} headingLevel="h1" flush meta={data ? <span className="num">{k.monstersKnown(monsters.length)}</span> : undefined}>
          <p className="fold-lead muted">{k.lead}</p>
          <details className="attr-effects kn-legend">
            <summary>{k.legend}</summary>
            <ul className="kn-states">
              {STATES.map((s) => <li key={s}><FragmentBadge state={s} /><span className="faint">{k.stateHint[s]}</span></li>)}
            </ul>
            <p className="faint">{k.survives}</p>
          </details>
          {error && (
            <StatusLine tone="danger" role="alert">
              {errText(error)} <Button size="sm" kind="quiet" onClick={reload}>{ko.common.retry}</Button>
            </StatusLine>
          )}
          {!data && !error && <Skeleton rows={6} />}
          {data && monsters.length === 0 && <div className="fold-lead"><EmptyState>{k.noMonsters}</EmptyState></div>}
          {data && monsters.length > 0 && (
            <Split label={k.entries} open={pick} onOpen={setPick} items={monsters.map((m) => ({
              id: `monster-${m.id}`, title: m.nameKo,
              now: <SplitNow><span className="num">{k.known(m.known, m.slots.length)}</span>{m.isNew && <NewMarker />}</SplitNow>,
              body: <>
                {m.id === 'ruinKoboldSentinel' && <img className="kn-portrait" src="/ruin-kobold-sentinel.png" alt={m.nameKo} />}
                <MonsterKnowledgeGrid monster={m} />
              </>,
            }))} />
          )}
        </Plate>
      </div>
    </Board>
  );
}
