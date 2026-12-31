import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Check, CircleCheck, Clock, Hammer, MapPin, TriangleAlert, Users } from 'lucide-react';
import { ko, type FieldScene, type GroundWorkView, type TownWorkView, type WorkGlanceView, type WorkGivenResponse, type WorkLook, type WorksResponse, type WorkWayView } from '@aincrad/shared';
import { useGame } from '../../api/GameContext.tsx';
import { api, ApiFailure } from '../../api/client.ts';
import { fmt, timeLeft } from '../../lib/format.ts';
import { usePick, useWide } from '../../lib/view.ts';
import { useRequest } from '../../lib/request.ts';
import { Button } from '../ui/Button.tsx';
import { EmptyState, Skeleton } from '../ui/EmptyState.tsx';
import type { Fold } from '../ui/Folds.tsx';
import { Plate } from '../ui/Plate.tsx';
import { Split, SplitNow } from '../ui/Split.tsx';
import { StatusLine } from '../ui/StatusLine.tsx';
import { FieldPicture } from './FieldPicture.tsx';
import { ShareMeter } from './StoryMarks.tsx';
import { drawWork } from './workArt.ts';

const T = ko.work;
const errText = (code: string) => (ko.errors as Record<string, string>)[code] ?? ko.errors.generic;
/** what the list knows a work by, and the address of its entry */
export const workKey = (id: string) => `work-${id}`;
const workIcon = <Hammer aria-hidden="true" strokeWidth={1.75} />;

/** the ground it stands on in its picture: a picture and no more, so it goes by what is built */
const SCENE: Record<WorkLook, FieldScene> = {
  path: 'meadow', lamps: 'meadow', hut: 'forest', bells: 'forest', bridge: 'crag', cart: 'crag', tower: 'marsh', store: 'meadow', tent: 'meadow', wall: 'crag', door: 'ruins',
};
const pictureHeight = (w: number) => Math.max(84, Math.min(w * 0.46, window.innerHeight * 0.17, 150));

function WorkPicture({ look, share, label }: { look: WorkLook; share: number; label: string }) {
  // in steps one can see, so that a few Col do not paint it anew
  const stands = Math.floor(Math.min(1, share) * 40) / 40;
  const draw = useCallback((c: CanvasRenderingContext2D, x: number, y: number, H: number) => {
    // the ground steps back, so that what is built stands out
    c.fillStyle = '#eef4ea55'; c.fillRect(-H * 6, -H, H * 16, H * 3);
    drawWork(c, look, x, y + H * 0.14, H, stands);
  }, [look, stands]);
  return <FieldPicture scene={SCENE[look]} label={label} className="twork-scene" height={pictureHeight} lift={0.1} draw={draw} />;
}

/** One of the two ways: what it would look like, how much of it is there, what it does, and how many are for it. */
function Way({ w, of, share, on, onPick }: { w: WorkWayView; of: TownWorkView; share: number; on: boolean; onPick: () => void }) {
  const wide = useWide();
  return (
    <label className="kit-card twork-way" data-on={on ? '' : undefined}>
      <input type="radio" name={`way-${of.id}`} value={w.id} checked={on} disabled={!of.open} onChange={onPick} />
      <WorkPicture look={w.look} share={share} label={w.nameKo} />
      <span className="twork-way-body">
        <span className="kit-head"><strong>{w.nameKo}</strong>
          <span className="num muted">{T.voices(w.voices)}</span>
          {w.mine && <span className="chip" data-on="">{T.chosen}</span>}
          {w.before && <span className="chip">{T.before}</span>}
        </span>
        <span className="twork-does">{w.doesKo}</span>
        {(wide || on) && <span className="faint">{w.textKo}</span>}
      </span>
    </label>
  );
}

const stateOf = (w: TownWorkView): keyof typeof T.state => (w.next ? 'next' : w.stands?.worn ? 'worn' : w.stands ? 'keep' : 'build');
/** As many names as fit a line or two; the others are counted. */
const NAMES = 12;

/** What the form asks for: at first a small part, never more than one has or than is still open to one. */
const firstAmount = (w: TownWorkView, least: number, col: number) => Math.max(1, Math.min(w.most, Math.max(least, Math.min(100, col))));

function Give({ w, res, way, children, onSaid, onDone }: {
  w: TownWorkView; res: WorksResponse; way: string | null; children: ReactNode;
  onSaid: (s: { tone: 'success' | 'danger'; text: string } | null) => void; onDone: (r: WorkGivenResponse) => void;
}) {
  const { data, mutate, lastUpdated } = useGame(), col = data?.character?.col ?? 0, request = useRequest(lastUpdated);
  const least = Math.min(res.least, w.need - w.have);
  const [typed, setTyped] = useState<number | null>(null), [busy, setBusy] = useState(false);
  const amount = typed ?? firstAmount(w, least, col);
  const why = !res.inTown ? T.stop.field : w.most <= 0 ? T.stop.most : !way ? T.stop.way : amount < least ? T.stop.least(least) : amount > w.most ? T.stop.more(fmt(w.most)) : amount > col ? T.stop.poor : null;
  const give = async () => {
    setBusy(true); onSaid(null);
    let got: WorkGivenResponse | undefined;
    const err = await mutate(async () => { got = await api.giveToWork(w.id, { amount, ...(way && { way }), request: request.name(`${w.id}-${amount}-${way}`) }); return got.dashboard; });
    request.done(err); setBusy(false);
    if (got) { onDone(got); setTyped(null); }
    onSaid(err ? { tone: 'danger', text: err === 'network' ? ko.inventory.unanswered : errText(err) } : { tone: 'success', text: got!.paid ? T.paid(w.nameKo) : T.gave(fmt(got!.given), w.nameKo) });
  };
  return (
    <div className="twork-give">
      {w.most > 0 && <label className="mk-bid">
        <span className="faint">{T.amount}</span>
        <input className="input num" type="number" inputMode="numeric" min={least} max={w.most} step={1} value={amount || ''} onChange={(e) => setTyped(Math.max(0, Math.floor(Number(e.target.value) || 0)))} />
      </label>}
      <Button kind="primary" busy={busy} disabledReason={why} onClick={() => void give()}>{w.most > 0 ? T.give(fmt(amount)) : T.giveNone}</Button>
      {w.most > 0 && <div className="twork-quick">
        {[100, 1000].filter((n) => n < w.most).map((n) => <button key={n} type="button" className="chip-btn num" onClick={() => setTyped(Math.min(w.most, (typed ?? 0) + n))}>+{fmt(n)}</button>)}
        <button type="button" className="chip-btn" onClick={() => setTyped(w.most)}>{w.most < w.need - w.have ? T.allMine : T.all}</button>
      </div>}
      {children}
    </div>
  );
}

function WorkEntry({ w, res, onRes }: { w: TownWorkView; res: WorksResponse; onRes: (r: WorksResponse) => void }) {
  const { now, mutate } = useGame();
  const mine = w.ways.find((x) => x.mine)?.id ?? null;
  const [picked, setPicked] = useState<string | null>(null), [said, setSaid] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const way = picked ?? mine, share = w.have / w.need, st = w.stands;
  const pick = async (x: WorkWayView) => {
    setPicked(x.id); setSaid(null);
    // whoever has given already gives their voice another way there and then
    if (!w.mine || x.id === mine) return;
    let got: WorkGivenResponse | undefined;
    const err = await mutate(async () => { got = await api.giveToWork(w.id, { way: x.id }); return got.dashboard; });
    if (got) onRes(got.works);
    setSaid(err ? { tone: 'danger', text: errText(err) } : { tone: 'success', text: T.changed(x.nameKo) });
    if (err) setPicked(null);
  };
  // while something stands its upkeep is collected: what stands is there whole, the other way is a plan
  const built = (x: WorkWayView) => (st && !st.worn && st.look === x.look ? 1 : w.next ? (x.nameKo === w.next.wayKo ? 1 : 0) : share);
  const answer = said && <StatusLine tone={said.tone} role={said.tone === 'danger' ? 'alert' : 'status'}>{said.text}</StatusLine>;
  return (
    <div className="qs-entry twork">
      <p className="story-facts muted">
        <span><MapPin aria-hidden="true" strokeWidth={1.75} />{w.townKo}{w.here && ` · ${T.here}`}</span>
        <span>{T.level(w.level)}</span>
      </p>
      <p className="story-text">{w.textKo}</p>
      {st && <StatusLine tone={st.worn ? 'caution' : 'success'}>
        <strong>{st.wayKo}</strong> · {st.worn ? T.worn : <>{st.doesKo} · <span className="num">{T.until(timeLeft(Date.parse(st.until) - now))}</span></>}
      </StatusLine>}
      {w.next && <StatusLine tone="info">{T.next(w.next.wayKo, timeLeft(Date.parse(w.next.from) - now))}</StatusLine>}
      {w.open && <div className="twork-have">
        <p className="num"><strong>{T.have(fmt(w.have), fmt(w.need))}</strong>{w.mine > 0 && <span className="muted"> · {T.mine(fmt(w.mine))}</span>}</p>
        <ShareMeter share={share} label={T.haveLabel(w.nameKo)} />
      </div>}
      <fieldset className="twork-ways">
        <legend>{T.ways}</legend>
        <div>{w.ways.map((x) => <Way key={x.id} w={x} of={w} share={built(x)} on={w.open ? way === x.id : x.nameKo === w.next?.wayKo} onPick={() => void pick(x)} />)}</div>
      </fieldset>
      {w.open ? <Give key={`${w.id}-${w.round}`} w={w} res={res} way={way} onSaid={setSaid} onDone={(r) => { onRes(r.works); setPicked(null); }}>{answer}</Give> : answer}
      <div className="twork-names">
        <h4 className="beast-names-title"><Users aria-hidden="true" strokeWidth={1.75} />{T.names}</h4>
        {w.names.length ? <ol className="beast-names">
          {w.names.slice(0, NAMES).map((n, i) => <li key={i} data-mine={n.mine ? '' : undefined}>{n.name}{n.mine && <span className="muted"> {T.me}</span>}</li>)}
          {w.names.length > NAMES && <li className="muted num">{T.more(w.names.length - NAMES)}</li>}
        </ol> : <p className="muted">{T.namesNone}</p>}
      </div>
      <p className="faint">{T.waysLead} {T.lasts(res.days)} {T.own}</p>
    </div>
  );
}

const STATE_ICON = { build: Hammer, keep: CircleCheck, next: Clock, done: Check, worn: TriangleAlert, stands: CircleCheck } as const;
const entry = (w: TownWorkView, res: WorksResponse, onRes: (r: WorksResponse) => void): Fold => {
  const state = stateOf(w), Icon = STATE_ICON[state];
  return {
    id: workKey(w.id), title: w.nameKo, set: w.mine > 0,
    now: <SplitNow><span className="twork-state" data-state={state}><Icon aria-hidden="true" strokeWidth={1.75} /><span>{T.state[state === 'keep' ? 'stands' : state]}</span></span><span>{w.townKo}</span>{w.open && <span className="num">{Math.floor(100 * w.have / w.need)}%</span>}</SplitNow>,
    body: <WorkEntry key={w.id} w={w} res={res} onRes={onRes} />,
  };
};

/**
 * The works of the towns one knows on this floor (A85): what is being collected for, which way, and what stands. On a phone the list
 * comes first, and an entry has the screen to itself.
 */
export function WorksPage() {
  const { data } = useGame();
  const [res, setRes] = useState<WorksResponse | null>(null), [error, setError] = useState<string | null>(null), [asked, ask] = useState(0);
  const wide = useWide(), [open, setOpen] = usePick(!!res);
  const c = data?.character, floor = c?.floor, step = data?.around?.nextAt, town = c?.town.id, out = c?.activity?.type === 'hunting', glance = data?.around?.work?.have;
  useEffect(() => {
    let live = true;
    api.works().then((r) => { if (live) { setRes(r); setError(null); } }, (e) => { if (live) setError(e instanceof ApiFailure ? e.code : 'generic'); });
    return () => { live = false; };
    // and whenever others have given, or one has come to another town
  }, [floor, step, town, out, glance, asked]);
  return (
    <Plate id="works" className="split-plate" title={T.title} headingLevel="h1" flush meta={res && res.works.length > 0 && <span className="num">{res.works.length}</span>}>
      <p className="fold-lead muted">{T.lead}</p>
      {error && !res ? <div className="fold-lead"><StatusLine tone="danger" role="alert">{errText(error)} <Button size="sm" kind="quiet" onClick={() => ask((n) => n + 1)}>{ko.common.retry}</Button></StatusLine></div>
        : !res ? <Skeleton rows={5} />
        : !res.works.length ? <div className="fold-lead"><EmptyState action={<Link to="/hunting">{T.goOut}</Link>}>{T.none}</EmptyState></div>
        : <Split label={T.title} level="h2" items={res.works.map((w) => entry(w, res, setRes))} open={open === undefined && !wide ? null : open} onOpen={setOpen} />}
    </Plate>
  );
}

/** One line of it on the dashboard: what is being collected for nearby, and the way there. */
export function WorkLine({ w }: { w: WorkGlanceView }) {
  return (
    <p className="beast-line">
      {workIcon}
      <span><strong>{T.glance(w.nameKo, w.townKo)}</strong> <span className="muted num">{T.have(fmt(w.have), fmt(w.need))}{w.mine > 0 && ` · ${T.mine(fmt(w.mine))}`}</span></span>
      <Link to={`/world?view=works#${workKey(w.id)}`}>{T.go}</Link>
    </p>
  );
}

/** What stands on a ground or in a town, on its row. */
export const WorkMarks = ({ of }: { of: readonly GroundWorkView[] | undefined }) => <>{of?.map((w) => <span key={w.nameKo}>{workIcon}{w.nameKo} · {w.doesKo}</span>)}</>;
