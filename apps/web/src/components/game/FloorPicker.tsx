import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, DoorOpen, Flag, Lock, MapPin } from 'lucide-react';
import { ko, type FloorsResponse } from '@aincrad/shared';
import { BALANCE } from '@aincrad/game-data/public';
import { useGame } from '../../api/GameContext.tsx';
import { api, ApiFailure } from '../../api/client.ts';
import { Button } from '../ui/Button.tsx';
import { Skeleton } from '../ui/EmptyState.tsx';
import { StatusLine } from '../ui/StatusLine.tsx';

const K = ko.floors;
const errText = (code: string) => (ko.errors as Record<string, string>)[code] ?? ko.errors.generic;

/** Why the character cannot leave the floor right now: the gates stand in the towns. */
function useBlocked() {
  const { data } = useGame();
  return data?.battleId ? K.blocked.battle : data?.character?.activity?.type === 'hunting' ? K.blocked.hunting : null;
}

/** One way to one floor. `short`: beside the floor's name; otherwise the button names the floor itself. */
export function TravelButton({ floor, short, onDone }: { floor: number; short?: boolean; onDone?: () => void }) {
  const { mutate } = useGame();
  const blocked = useBlocked();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const go = async () => {
    setBusy(true);
    const err = await mutate(() => api.travel(floor));
    setBusy(false);
    setError(err && errText(err));
    if (!err) onDone?.();
  };
  return (
    <>
      <Button size="sm" busy={busy} disabledReason={blocked} aria-label={K.goTo(floor)} onClick={() => void go()}>{short ? K.go : K.goTo(floor)}</Button>
      {error && <StatusLine tone="danger" role="alert">{error}</StatusLine>}
    </>
  );
}

/**
 * Everything one does is done on the floor one stands on, so choosing it is always one step away (A43): a way to the open
 * floors and what tells them apart. `bar`: the floor itself is the button, for the status bar; `titled`: the floor is
 * already named beside it.
 */
export function FloorPicker({ bar, titled }: { bar?: boolean; titled?: boolean }) {
  const { data } = useGame();
  const [open, setOpen] = useState(false);
  const c = data?.character;
  if (!c) return null;
  const here = <><MapPin aria-hidden="true" strokeWidth={1.75} /><span className="num">{ko.character.floorN(c.floor)}</span></>;
  const main = document.getElementById('main');
  return (
    <>
      {!bar && !titled && <span className="gate-at">{here}</span>}
      <button type="button" className={bar ? 'gate-at gate-here' : 'chip-btn'} aria-haspopup="dialog" aria-label={`${K.here} ${ko.character.floorN(c.floor)}, ${K.choose}`} onClick={() => setOpen(true)}>
        {bar ? here : K.choose}
      </button>
      {/* in the page rather than in the bar the button may sit in: it wears the page's colours */}
      {open && main && createPortal(<FloorDialog onClose={() => setOpen(false)} />, main)}
    </>
  );
}

function FloorDialog({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const blocked = useBlocked();
  const [res, setRes] = useState<FloorsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    api.floors().then((r) => { setRes(r); setError(null); }, (e) => setError(errText(e instanceof ApiFailure ? e.code : 'generic')));
  }, []);
  useEffect(load, [load]);
  useEffect(() => { ref.current?.showModal(); }, []);
  const top = res?.floors[0];
  return (
    <dialog ref={ref} className="confirm gate-box" aria-labelledby="gate-title" onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <div className="confirm-head"><DoorOpen aria-hidden="true" strokeWidth={1.75} /><h2 id="gate-title">{K.title}</h2></div>
      <div className="confirm-body">
        <p className="muted">{K.lead}</p>
        {blocked && <StatusLine tone="caution">{blocked}</StatusLine>}
        {error && <StatusLine tone="danger" role="alert">{error} <Button size="sm" kind="quiet" onClick={load}>{ko.common.retry}</Button></StatusLine>}
        {!res && !error && <Skeleton rows={3} />}
        {res && (
          <ul className="gate-list">
            {top && !top.cleared && top.floor < BALANCE.xp.finalFloor && (
              <li className="gate-shut faint"><Lock aria-hidden="true" strokeWidth={1.75} />{K.shut(top.floor + 1)}</li>
            )}
            {res.floors.map((f) => (
              <li key={f.floor} className="gate-row" data-here={f.floor === res.here ? '' : undefined}>
                <div className="gate-main">
                  <span className="gate-name">
                    <strong className="hloc-name">{ko.character.floorN(f.floor)}</strong>
                    <span className="gate-state">
                      {f.cleared ? <Check aria-hidden="true" strokeWidth={1.75} /> : <Flag aria-hidden="true" strokeWidth={1.75} />}
                      {f.cleared ? K.state.cleared : f.hasBoss ? K.state.front : `${K.state.front} · ${K.noRaid}`}
                    </span>
                  </span>
                  <span className="hloc-facts num">
                    {f.gearLevel !== null && <span>{K.gear(f.gearLevel)}</span>}<span>{K.cap(f.levelCap)}</span><span>{K.players(f.players)}</span>
                  </span>
                </div>
                {f.floor === res.here ? <span className="chip" data-on="">{K.youAreHere}</span> : !blocked && <TravelButton floor={f.floor} short onDone={onClose} />}
              </li>
            ))}
          </ul>
        )}
        <p className="faint gate-note">{K.note}</p>
      </div>
      <div className="confirm-actions"><Button onClick={onClose}>{ko.common.close}</Button></div>
    </dialog>
  );
}
