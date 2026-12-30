import { useState } from 'react';
import { ko } from '@aincrad/shared';
import { useGame } from '../api/GameContext.tsx';
import { useKnowledge } from '../api/useKnowledge.ts';
import { FloorChips } from '../components/game/FloorChips.tsx';
import { FragmentBadge, MonsterKnowledgeGrid, NewMarker } from '../components/game/Knowledge.tsx';
import { Board } from '../components/ui/Board.tsx';
import { Button } from '../components/ui/Button.tsx';
import { EmptyState, Skeleton } from '../components/ui/EmptyState.tsx';
import { Plate } from '../components/ui/Plate.tsx';
import { Split, SplitNow } from '../components/ui/Split.tsx';
import { StatusLine } from '../components/ui/StatusLine.tsx';
import { floorShown, floorsOf, onFloor } from '../lib/floors.ts';
import { usePick } from '../lib/view.ts';

const k = ko.knowledge;
const errText = (code: string) => (ko.errors as Record<string, string>)[code] ?? ko.errors.generic;
const SHOWN = ['monster'] as const;
const STATES = ['unknown', 'observed', 'inferred', 'verified'] as const;

/** How a monster fights, as far as one knows: the met ones of a floor in a list, the facts of one beside it. */
export function BestiaryPage() {
  const { data, error, reload } = useKnowledge(SHOWN);
  const [pick, setPick] = usePick(data !== null);
  const [chosen, choose] = useState<number>();
  const here = useGame().data?.character?.floor;
  const met = data?.monsters ?? [], floors = floorsOf(met);
  const floor = floorShown(floors, chosen, here, met.find((m) => `monster-${m.id}` === pick));
  const monsters = met.filter((m) => onFloor(m, floor));
  return (
    <Board className="bestiary">
      <div className="view-panel">
        <Plate id="kn-bestiary" className="split-plate" title={ko.nav.bestiary} headingLevel="h1" flush meta={data ? <span className="num">{k.monstersKnown(met.length)}</span> : undefined}>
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
          <FloorChips floors={floors} value={floor} onPick={(f) => { choose(f); setPick(null); }} />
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
