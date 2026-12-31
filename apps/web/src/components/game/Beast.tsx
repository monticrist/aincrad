import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Clock, Footprints, MapPin, PawPrint, Swords, TriangleAlert, TreeDeciduous, Users } from 'lucide-react';
import { ko, type BeastView } from '@aincrad/shared';
import { useGame } from '../../api/GameContext.tsx';
import { api } from '../../api/client.ts';
import { appointment, timeLeft } from '../../lib/format.ts';
import { Button } from '../ui/Button.tsx';
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx';
import { Plate } from '../ui/Plate.tsx';
import { StatusLine } from '../ui/StatusLine.tsx';
import { drawFoe, drawLandmark, fieldLayout, makeLandscape, paintSky } from './fieldScene.ts';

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
function BeastScene({ b }: { b: BeastView }) {
  const wrapRef = useRef<HTMLDivElement>(null), canvasRef = useRef<HTMLCanvasElement>(null);
  const { look, stays } = b, scene = b.area?.scene ?? 'meadow';
  useEffect(() => {
    const wrap = wrapRef.current, canvas = canvasRef.current, ctx = canvas?.getContext('2d');
    if (!wrap || !canvas || !ctx) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)'), terrain = makeLandscape(scene, false);
    let W = 0, H = 0, layout = fieldLayout(640, 300), frame = 0, visible = true;
    const draw = (now: number) => {
      const clock = motion.matches ? 0 : now, at = layout.point(0.04, 0.1);
      paintSky(ctx, W, H, scene, clock * 0.35);
      ctx.save();
      // its back is higher than anything else that stands on a ground: the ground makes room above
      ctx.translate(0, H * 0.13);
      terrain(ctx, layout, 150, 0);
      if (stays) drawLandmark(ctx, stays, at, H / 160, clock);
      else drawFoe(ctx, at, H / 125, look, clock, false, false);
      ctx.restore();
    };
    const resize = () => {
      W = wrap.clientWidth;
      if (!W) return;
      H = Math.round(Math.max(130, Math.min(220, W * 0.42, window.innerHeight * 0.26)));
      layout = fieldLayout(W, H);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      canvas.style.height = `${H}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw(performance.now());
    };
    const tick = (now: number) => { if (visible && !motion.matches) draw(now); frame = requestAnimationFrame(tick); };
    resize();
    const ro = new ResizeObserver(resize); ro.observe(wrap);
    const io = new IntersectionObserver(([entry]) => { visible = Boolean(entry?.isIntersecting); }); io.observe(wrap);
    const still = () => draw(performance.now());
    motion.addEventListener('change', still);
    frame = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(frame); ro.disconnect(); io.disconnect(); motion.removeEventListener('change', still); };
  }, [look, stays, scene]);
  return <div ref={wrapRef} className="beast-scene"><canvas ref={canvasRef} className="stage-canvas" role="img" aria-label={b.textKo} /></div>;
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

/** All that is told of the beast of the floor, on the page of the news: standing, or what stayed of it, with everybody who wounded it. */
export function BeastPlate({ b }: { b: BeastView }) {
  const { now } = useGame();
  return (
    <Plate id="beast" title={T.title} meta={<span className="num">{woundsKo(b)}</span>} flush>
      <BeastScene b={b} />
      <div className="beast">
        <h3 className="beast-name">{b.nameKo}</h3>
        <WoundMarks b={b} />
        <p>{b.textKo}</p>
        <p className="hloc-facts muted">
          {b.fallenAt ? <span className="num"><MapPin aria-hidden="true" strokeWidth={1.75} />{T.fell(b.area?.nameKo ?? null, appointment(Date.parse(b.fallenAt), now))}</span>
            : <span><Footprints aria-hidden="true" strokeWidth={1.75} />{b.area ? T.at(b.area.nameKo) : T.nowhere}</span>}
          {b.leavesAt && <span className="num"><Clock aria-hidden="true" strokeWidth={1.75} />{T.moves(timeLeft(Date.parse(b.leavesAt) - now))}</span>}
          {b.mine > 0 && <span className="num"><Swords aria-hidden="true" strokeWidth={1.75} />{T.mine(b.mine)}</span>}
        </p>
        {!b.fallenAt && <p className="muted">{b.barsKo ?? b.leadKo}</p>}
        <Moves b={b} />
        <SeekBeast b={b} />
        {!b.fallenAt && <p className="faint">{T.how}</p>}
        <h4 className="beast-names-title"><Users aria-hidden="true" strokeWidth={1.75} />{T.names}</h4>
        {b.names?.length ? <>
          <ol className="beast-names">{b.names.map((n) => (
            <li key={n.name} data-mine={n.mine ? '' : undefined}>{n.name}{n.mine && <span className="muted"> {T.me}</span>}{n.last && <span className="chip">{T.last}</span>}</li>
          ))}</ol>
          <p className="faint">{T.namesLead}</p>
        </> : <p className="muted">{T.namesNone}</p>}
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
