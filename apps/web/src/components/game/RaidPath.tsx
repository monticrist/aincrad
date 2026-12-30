import { useCallback, useEffect, useState } from 'react';
import { Check, CircleDashed, CircleDot } from 'lucide-react';
import { Link } from 'react-router';
import { ko, type RaidPathResponse, type RaidPathStepId } from '@aincrad/shared';
import { useGame } from '../../api/GameContext.tsx';
import { api } from '../../api/client.ts';
import { Button } from '../ui/Button.tsx';
import { Skeleton } from '../ui/EmptyState.tsx';
import { TravelButton } from './FloorPicker.tsx';
import { Plate } from '../ui/Plate.tsx';
import { StatusLine } from '../ui/StatusLine.tsx';

const K = ko.raidPath;
const TO: Record<RaidPathStepId, string> = { hunt: '/hunting', gear: '/inventory', explore: '/hunting', growth: '/inventory', quest: '/quests', party: '/party', raid: '/raid' };

/**
 * Hunting → exploration → growth → raid as one checklist, with the one thing to do next. Everything comes from the server.
 * `brief`: that one thing, and the others by name and state alone until one asks for more.
 */
export function RaidPath({ brief = false }: { brief?: boolean }) {
  const { data } = useGame();
  const c = data?.character;
  const [path, setPath] = useState<RaidPathResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const [full, setFull] = useState(!brief);
  const load = useCallback(() => {
    api.raidPath().then((r) => { setPath(r); setFailed(false); }, () => setFailed(true));
  }, []);
  // re-read when something the path depends on has changed
  const worn = c?.inventory.map((i) => (i.equippedSlot ? i.itemId : '')).join();
  useEffect(load, [load, c?.id, c?.floor, c?.level, c?.col, worn, c?.pendingChoices.length, c?.activity?.type, data?.knowledge.fragments, data?.battleId, data?.departure?.startsAt]);

  if (!path) {
    return (
      <Plate id="raid-path" title={K.loading}>
        {failed ? <StatusLine tone="danger" role="alert">{ko.errors.generic} <Button size="sm" kind="quiet" onClick={load}>{ko.common.retry}</Button></StatusLine> : <Skeleton rows={4} />}
      </Plate>
    );
  }
  if (path.steps.length === 0) {
    return (
      <Plate id="raid-path" title={K.title(path.floor)}>
        {path.cleared ? <StatusLine tone="success">{K.cleared(path.floor, path.openFloor)}</StatusLine> : <StatusLine tone="info">{ko.raid.noBoss}</StatusLine>}
        <div className="activity-actions">
          {path.openFloor > path.floor && <TravelButton floor={path.openFloor} />}
          <Link to="/hunting">{K.goHunting}</Link>
        </div>
      </Plate>
    );
  }
  return (
    <Plate id="raid-path" title={K.title(path.floor)} meta={brief && <Button kind="quiet" size="sm" aria-expanded={full} onClick={() => setFull(!full)}>{full ? K.brief : K.details}</Button>}>
      {full && <p className="muted kn-lead">{K.lead}</p>}
      {!path.next && <StatusLine tone="success">{K.ready} <Link to="/raid">{K.go.raid}</Link></StatusLine>}
      <ol className="rp-steps" data-brief={full ? undefined : ''}>
        {path.steps.map((s) => {
          const next = s.id === path.next;
          const Icon = next ? CircleDot : s.done ? Check : CircleDashed;
          const to = s.id === 'growth' && c?.pendingChoices.length ? '/character#growth' : s.scene ? `/${s.scene}` : TO[s.id];
          if (!full && !next) return (
            <li key={s.id} className="rp-step" data-state={s.done ? 'done' : 'open'}>
              <Icon aria-hidden="true" strokeWidth={1.75} /><span>{K.step[s.id]}</span><span className="sr-only">{s.done ? K.done : K.open}</span>
            </li>
          );
          return (
            <li key={s.id} className="rp-step" data-state={next ? 'next' : s.done ? 'done' : 'open'} aria-current={next ? 'step' : undefined}>
              <Icon aria-hidden="true" strokeWidth={1.75} />
              <div className="rp-main">
                <div className="rp-head">
                  <strong>{K.step[s.id]}</strong>
                  <span className="faint">{s.required ? K.required : K.recommended}</span>
                  <span className="rp-state">{next ? K.next : s.done ? K.done : K.open}</span>
                </div>
                <span className="rp-fact num">{s.factKo}</span>
                {next && full && <span className="rp-why">{K.why[s.id]}</span>}
              </div>
              {next && <Link className="btn" data-kind="secondary" data-size="sm" to={to}>{s.scene ? ko.quest.meeting.attend : K.go[s.id]}</Link>}
            </li>
          );
        })}
      </ol>
    </Plate>
  );
}
