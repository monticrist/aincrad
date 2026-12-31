import { useCallback, useState } from 'react';
import { Link } from 'react-router';
import { Clock, Footprints, MapPin, PawPrint, Swords, TriangleAlert, TreeDeciduous, Users } from 'lucide-react';
import { ko, type BeastHunterView, type BeastView } from '@aincrad/shared';
import { useGame } from '../../api/GameContext.tsx';
import { api } from '../../api/client.ts';
import { appointment, timeLeft } from '../../lib/format.ts';
import { Button } from '../ui/Button.tsx';
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx';
import { Folds } from '../ui/Folds.tsx';
import { Plate } from '../ui/Plate.tsx';
import { StatusLine } from '../ui/StatusLine.tsx';
import { FieldPicture } from './FieldPicture.tsx';
import { drawFoe, drawLandmark } from './fieldScene.ts';

const T = ko.beast;

/** The wounds everybody has left it, a mark each. A gap where it changes. */
export function WoundMarks({ b }: { b: BeastView }) {
  const all = b.stages.reduce((n, s) => n + s, 0);
  let before = 0;
  return (
    <span className="wounds" role="meter" aria-label={T.woundsLabel(b.nameKo)} aria-valuemin={0} aria-valuemax={all} aria-valuenow={b.wounds} aria-valuetext={T.wounds(b.wounds, all)}>
      {b.stages.map((n, i) => {
        const from = before;
        before += n;
        return <span key={i}>{Array.from({ length: n }, (_, j) => <i key={j} data-on={from + j < b.wounds ? '' : undefined} />)}</span>;
      })}
    </span>
  );
}
const woundsKo = (b: BeastView) => T.wounds(b.wounds, b.stages.reduce((n, s) => n + s, 0));

/** The beast on its ground, or what stands where it fell. Only a picture: what is known of it stands beside it. */
const sceneHeight = (w: number) => Math.max(130, Math.min(220, w * 0.42, window.innerHeight * 0.26));
function BeastScene({ b }: { b: BeastView }) {
  const { look, stays } = b;
  const draw = useCallback((c: CanvasRenderingContext2D, x: number, y: number, H: number, clock: number) => {
    if (stays) drawLandmark(c, stays, { x, y }, H / 160, clock);
    else drawFoe(c, { x, y }, H / 125, look, clock, false, false);
  }, [look, stays]);
  // its back is higher than anything else that stands on a ground
  return <FieldPicture scene={b.area?.scene ?? 'meadow'} label={b.textKo} className="beast-scene" height={sceneHeight} lift={0.13} draw={draw} alive />;
}

/** Going after it is the player's to say, and to accept (A76); leaving it be is not asked about. */
function SeekBeast({ b }: { b: BeastView }) {
  const { mutate, now } = useGame();
  const [asking, setAsking] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  if (b.fallenAt) return null;
  const seek = async (on: boolean) => { setAsking(false); setBusy(true); setError(await mutate(() => api.seekBeast(b.id, on))); setBusy(false); };
  const again = timeLeft(Date.parse(b.againAt) - now);
  return (
    <div className="beast-seek">
      {b.met ? <p className="num">{T[b.met](again)}</p> : b.seeking && <p>{b.area ? T.seeking(b.area.nameKo) : T.seekingAway}</p>}
      {b.seeking && b.together < b.least && <p className="beast-few num"><TriangleAlert aria-hidden="true" strokeWidth={1.75} />{T.few(b.least, b.together)}</p>}
      {b.seeking ? <Button size="sm" busy={busy} onClick={() => void seek(false)}>{T.stop}</Button>
        : <Button size="sm" icon={<Swords aria-hidden="true" strokeWidth={1.75} />} busy={busy} onClick={() => setAsking(true)}>{T.go}</Button>}
      {error && <StatusLine tone="danger" role="alert">{(ko.errors as Record<string, string>)[error] ?? ko.errors.generic}</StatusLine>}
      <ConfirmDialog open={asking} title={T.confirm.title} confirmLabel={T.confirm.yes} cancelLabel={ko.common.cancel} busy={busy} onCancel={() => setAsking(false)} onConfirm={() => void seek(true)}>
        <p className="confirm-target"><strong>{b.nameKo}</strong> <span>{b.area?.nameKo ?? T.nowhere}</span></p>
        <p>{T.confirm.body(b.nameKo)}</p>
        <ul className="confirm-list">{T.confirm.tips(b.least).map((tip) => <li key={tip}>{tip}</li>)}</ul>
        <p className="confirm-note">{ko.hunting.policyNote}</p>
      </ConfirmDialog>
    </div>
  );
}

const Moves = ({ b }: { b: BeastView }) => (b.moves.length === 0 ? null : (
  <ul className="hloc-abilities" aria-label={T.knows}>{b.moves.map((m) => <li key={m.nameKo}><strong>{m.nameKo}</strong> — {m.factKo}</li>)}</ul>
));

const Names = ({ of }: { of: BeastHunterView[] }) => (
  <ol className="beast-names">{of.map((n) => (
    <li key={n.name} data-mine={n.mine ? '' : undefined}>{n.name}{n.mine && <span className="muted"> {T.me}</span>}{n.last && <span className="chip">{T.last}</span>}</li>
  ))}</ol>
);

/** All that is told of the beast of the floor, on the page of the news: standing, or what stayed of it, with everybody who wounded it. */
export function BeastPlate({ b }: { b: BeastView }) {
  const { now } = useGame(), [open, setOpen] = useState<string | null>(null);
  return (
    <Plate id="beast" title={T.title} meta={<span className="num">{woundsKo(b)}</span>} flush>
      <BeastScene b={b} />
      <div className="beast">
        <h3 className="beast-name">{b.nameKo}{b.round > 1 && <span className="beast-nth"> {T.nth(b.round)}</span>}</h3>
        <WoundMarks b={b} />
        <p>{b.textKo}</p>
        <p className="hloc-facts muted">
          {b.fallenAt ? <span className="num"><MapPin aria-hidden="true" strokeWidth={1.75} />{T.fell(b.area?.nameKo ?? null, appointment(Date.parse(b.fallenAt), now))}</span>
            : <span><Footprints aria-hidden="true" strokeWidth={1.75} />{b.area ? T.at(b.area.nameKo) : T.nowhere}</span>}
          {b.leavesAt && <span className="num"><Clock aria-hidden="true" strokeWidth={1.75} />{T.moves(timeLeft(Date.parse(b.leavesAt) - now))}</span>}
          {b.mine > 0 && <span className="num"><Swords aria-hidden="true" strokeWidth={1.75} />{T.mine(b.mine)}</span>}
        </p>
        <p className="muted">{b.barsKo ?? b.leadKo}</p>
        <Moves b={b} />
        <SeekBeast b={b} />
        {!b.fallenAt && <p className="faint">{T.how}</p>}
        <h4 className="beast-names-title"><Users aria-hidden="true" strokeWidth={1.75} />{T.names}</h4>
        {b.names?.length ? <>
          <Names of={b.names} />
          <p className="faint">{T.namesLead}</p>
        </> : <p className="muted">{T.namesNone}</p>}
        {b.before && <Folds label={T.names} level="h4" open={open} onOpen={setOpen} items={b.before.map((r) => ({
          id: `beast-${r.round}`, title: T.before(T.nth(r.round), appointment(Date.parse(r.fallenAt), now)), body: <Names of={r.names} />,
        }))} />}
      </div>
    </Plate>
  );
}

/** One line of it on the dashboard: where it is, how it stands, and the way to the rest. */
export function BeastLine({ b }: { b: BeastView }) {
  return (
    <p className="beast-line">
      <PawPrint aria-hidden="true" strokeWidth={1.75} />
      <span><strong>{b.nameKo}</strong> <span className="muted num">{woundsKo(b)} · {b.area ? T.at(b.area.nameKo) : T.nowhere}</span></span>
      <Link to="/world?view=news#beast">{T.look}</Link>
    </p>
  );
}

/** On the page of the ground it is on just now. */
export function GroundBeast({ areaId }: { areaId: string }) {
  const { data, now } = useGame(), b = data?.around?.beast;
  if (!b || b.area?.id !== areaId) return null;
  return (
    <div className="beast ground-beast">
      <p><strong className="beast-name">{b.nameKo}</strong> <span className="muted num">{woundsKo(b)}{b.leavesAt && ` · ${T.moves(timeLeft(Date.parse(b.leavesAt) - now))}`}</span></p>
      <WoundMarks b={b} />
      <p>{b.textKo}</p>
      {b.barsKo && <p className="muted">{b.barsKo}</p>}
      <Moves b={b} />
      <SeekBeast b={b} />
    </div>
  );
}
/** That it is there, on the ground's row. */
export function BeastMark({ areaId }: { areaId: string }) {
  const { data } = useGame(), b = data?.around?.beast;
  return b?.area?.id === areaId ? <span className="story-mark"><PawPrint aria-hidden="true" strokeWidth={1.75} /><span>{T.here(b.nameKo)}</span></span> : null;
}
/** What a beast left standing on a ground. */
export const GroundStays = ({ at }: { at: { nameKo: string; textKo: string } | undefined }) =>
  (at ? <p className="ground-stays"><TreeDeciduous aria-hidden="true" strokeWidth={1.75} /><span><strong>{at.nameKo}</strong> {at.textKo}</span></p> : null);
