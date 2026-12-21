import { useState } from 'react';
import { ko } from '@aincrad/shared';
import { useKnowledge } from '../api/useKnowledge.ts';
import { FragmentBadge, MonsterKnowledgeGrid, NewMarker } from '../components/game/Knowledge.tsx';
import { Button } from '../components/ui/Button.tsx';
import { EmptyState, Skeleton } from '../components/ui/EmptyState.tsx';
import { Plate } from '../components/ui/Plate.tsx';
import { StatusLine } from '../components/ui/StatusLine.tsx';

const k = ko.knowledge;
const errText = (code: string) => (ko.errors as Record<string, string>)[code] ?? ko.errors.generic;
const STATES = ['unknown', 'observed', 'inferred', 'verified'] as const;

export function BestiaryPage() {
  const { data, error, reload } = useKnowledge();
  const [selected, setSelected] = useState<string | null>(null);
  const monsters = data?.monsters ?? [];
  const current = monsters.find((m) => m.id === selected) ?? monsters[0];

  return (
    <div className="kn-page">
      <Plate id="kn-bestiary" title={ko.nav.bestiary} headingLevel="h1" meta={data ? <span className="num">{k.monstersKnown(monsters.length)}</span> : undefined}>
        <p className="muted kn-lead">{k.lead}</p>
        <ul className="kn-states">
          {STATES.map((s) => <li key={s}><FragmentBadge state={s} /><span className="faint">{k.stateHint[s]}</span></li>)}
        </ul>
        {error && (
          <StatusLine tone="danger" role="alert">
            {errText(error)} <Button size="sm" kind="quiet" onClick={reload}>{ko.common.retry}</Button>
          </StatusLine>
        )}
      </Plate>
      {!data && !error && <Skeleton rows={6} />}
      {data && monsters.length === 0 && (
        <Plate id="kn-entries-empty" title={k.entries}><EmptyState>{k.noMonsters}</EmptyState></Plate>
      )}
      {data && current && (
        <div className="kn-bestiary">
          <Plate id="kn-entries" title={k.entries} flush>
            <ul className="kn-mlist" role="listbox" aria-label={k.entries}>
              {monsters.map((m) => (
                <li key={m.id}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={m.id === current.id}
                    className="kn-mitem"
                    onClick={() => setSelected(m.id)}
                  >
                    <span className="kn-mname">{m.nameKo}</span>
                    <span className="faint num">{k.known(m.known, m.slots.length)}</span>
                    {m.isNew && <NewMarker />}
                  </button>
                </li>
              ))}
            </ul>
          </Plate>
          <Plate id="monster-entry" title={current.nameKo} meta={<span className="num">{k.known(current.known, current.slots.length)}</span>}>
            {current.id==='ruinKoboldSentinel' && <img src="/ruin-kobold-sentinel.png" alt={current.nameKo}
              style={{display:'block', width:'min(100%, 300px)', margin:'0 auto 16px'}}/>}
            <MonsterKnowledgeGrid monster={current} />
            <p className="faint kn-survives">{k.survives}</p>
          </Plate>
        </div>
      )}
    </div>
  );
}
