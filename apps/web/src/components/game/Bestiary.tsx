import { MapPin } from 'lucide-react';
import { ko, type KnowledgeResponse, type MonsterKnowledgeView } from '@aincrad/shared';
import { useGame } from '../../api/GameContext.tsx';
import { floorShown, floorsOf, onFloor as livesOn } from '../../lib/floors.ts';
import { useFollow, usePick, useWide } from '../../lib/view.ts';
import { EmptyState } from '../ui/EmptyState.tsx';
import { Plate } from '../ui/Plate.tsx';
import { Split, SplitNow } from '../ui/Split.tsx';
import { FloorChips } from './FloorChips.tsx';
import { FragmentBadge, MonsterKnowledgeGrid, NewMarker } from './Knowledge.tsx';

const k = ko.knowledge;
const STATES = ['unknown', 'observed', 'inferred', 'verified'] as const;

/** How a monster fights, as far as one knows: the met ones of a floor in a list, the facts of one beside it. `seen`: the floor last looked at on this page. */
export function Bestiary({ data, seen, onFloor }: { data: KnowledgeResponse; seen: number | undefined; onFloor: (floor: number) => void }) {
  const [pick, setPick] = usePick();
  const follow = useFollow(), wide = useWide();
  const here = useGame().data?.character?.floor;
  const met = data.monsters, floors = floorsOf(met);
  const floor = floorShown(floors, seen, here, met.find((m) => `monster-${m.id}` === pick));
  const monsters = met.filter((m) => livesOn(m, floor));
  /** the entry that is open: as long as nobody has chosen, the first (`Split`) */
  const open = pick === undefined ? `monster-${monsters[0]?.id}` : pick;
  /** The grounds it was met on. One whose way one knows leads to its map; of another one has only the name. */
  const habitat = (m: MonsterKnowledgeView) => m.places.map((p) => {
    const a = data.areas.find((x) => x.id === p.id);
    return !a ? <span key={p.id}>{p.nameKo}</span> : (
      <button key={p.id} type="button" className="fact-go" aria-label={k.openGround(p.nameKo)} onClick={() => { onFloor(a.floor); follow(`monster-${m.id}`, `map-${a.id}`); }}>
        <MapPin aria-hidden="true" strokeWidth={1.75} />{p.nameKo}
      </button>
    );
  });
  return (
    <Plate id="kn-bestiary" className="split-plate" title={ko.nav.bestiary} headingLevel="h1" flush meta={<span className="num">{k.monstersKnown(met.length)}</span>}>
      <details className="attr-effects kn-legend">
        <summary>{k.legend}</summary>
        <p className="muted">{k.lead}</p>
        <ul className="kn-states">
          {STATES.map((s) => <li key={s}><FragmentBadge state={s} /><span className="faint">{k.stateHint[s]}</span></li>)}
        </ul>
        <p className="faint">{k.survives}</p>
      </details>
      <FloorChips floors={floors} value={floor} onPick={(f) => { onFloor(f); setPick(null); }} />
      {monsters.length === 0 ? <div className="fold-lead"><EmptyState>{k.noMonsters}</EmptyState></div> : (
        <Split label={k.entries} open={pick} onOpen={setPick} items={monsters.map((m) => ({
          id: `monster-${m.id}`, title: m.nameKo,
          // on a narrow page two stand side by side, but for the open one
          now: <SplitNow><span className="num">{wide || open === `monster-${m.id}` ? k.known(m.known, m.slots.length) : k.share(m.known, m.slots.length)}</span>{m.isNew && <NewMarker />}</SplitNow>,
          body: <>
            {m.id === 'ruinKoboldSentinel' && <img className="kn-portrait" src="/ruin-kobold-sentinel.png" alt={m.nameKo} />}
            <MonsterKnowledgeGrid monster={m} habitat={habitat(m)} />
          </>,
        }))} />
      )}
    </Plate>
  );
}
