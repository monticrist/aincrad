import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { CircleCheck, Clock, Flag, Hammer, House, PawPrint, Store, TriangleAlert, Users, type LucideIcon } from 'lucide-react';
import { ko, type GroundNowView, type IncidentView, type TownNowView, type WorldNewsResponse, type WorldNewsView } from '@aincrad/shared';
import { useGame } from '../../api/GameContext.tsx';
import { api, ApiFailure } from '../../api/client.ts';
import { appointment, fmt, timeLeft } from '../../lib/format.ts';
import { EmptyState, Skeleton } from '../ui/EmptyState.tsx';
import { Plate } from '../ui/Plate.tsx';
import { StatusLine } from '../ui/StatusLine.tsx';
import { useWide } from '../../lib/view.ts';
import { BeastLine, BeastPlate } from './Beast.tsx';
import { ShareMeter } from './StoryMarks.tsx';
import { WorkLine, WorkMarks } from './Works.tsx';

const T = ko.world;
/** lines of news that fit one look, on a wide screen and on a phone, where two troubles at once are enough; the page with all of them is a press away */
const GLANCE = 3, GLANCE_NARROW = 1;

/** One trouble that everybody can lend a hand with: how far all of them together have got, and the way there. `brief`: without the story of it. */
function Incident({ i, brief }: { i: IncidentView; brief: boolean }) {
  const { data, now } = useGame();
  const a = data?.character?.activity, out = a?.type === 'hunting', there = out && a.areaId === i.areaId && !a.walk;
  // in short the own share stands beside everybody's; what it still takes for thanks keeps its line
  const joined = brief && i.mine > 0 && i.mine >= i.asked;
  return (
    <li className="incident">
      <div className="incident-head">
        <strong><Flag aria-hidden="true" strokeWidth={1.75} />{i.nameKo}</strong>
        <span className="muted num">{i.areaKo} · {T.incident.left(timeLeft(Date.parse(i.endsAt) - now))}</span>
      </div>
      {i.textKo && !brief && <p>{i.textKo}</p>}
      <ShareMeter share={i.done / i.need} label={i.nameKo} />
      <div className="incident-foot">
        <p className="muted num">{T.incident.count(fmt(i.done), fmt(i.need))}{i.done >= i.need ? ` · ${T.incident.enough}` : i.others > 0 && ` · ${T.incident.others(i.others)}`}{joined && ` · ${there ? `${T.incident.there} ` : ''}${T.incident.mine(i.mine)}`}</p>
        {!out && i.done < i.need && <Link className="btn" data-kind="secondary" data-size="sm" to={`/hunting#ground-${i.areaId}`}>{T.incident.go}</Link>}
      </div>
      {(there || i.mine > 0) && !joined && <p className="incident-mine num">{there && <span>{T.incident.there}</span>} {i.mine >= i.asked ? T.incident.mineEnough(i.mine, i.townKo) : `${T.incident.mine(i.mine)} · ${T.incident.asked(i.asked)}`}</p>}
    </li>
  );
}

const KIND: Record<WorldNewsView['kind'], LucideIcon> = { incident: Flag, ground: PawPrint, town: House, trader: Store, beast: PawPrint, work: Hammer };
/** Bad news is marked as such; everything else goes by what it is about. */
export function NewsLines({ news }: { news: WorldNewsView[] }) {
  return (
    <ul className="world-news">
      {news.map((n) => {
        const Icon = n.tone === 'bad' ? TriangleAlert : n.tone === 'good' && (n.kind === 'incident' || n.kind === 'beast' || n.kind === 'work') ? CircleCheck : KIND[n.kind];
        return <li key={n.textKo} data-tone={n.tone}><Icon aria-hidden="true" strokeWidth={1.75} /><span>{n.textKo}</span></li>;
      })}
    </ul>
  );
}

/** What goes on around the character by itself (A55): the troubles one can help with, the latest news, and when there will be more. */
export function WorldGlance() {
  const { data, now } = useGame();
  const w = data?.around, wide = useWide();
  if (!w) return null;
  const crowded = !wide && w.incidents.length > 1;
  // where it was seen is said of the beast itself
  const news = w.news.filter((n) => n.kind !== 'trader' && !(n.kind === 'beast' && n.where)).slice(0, wide ? GLANCE : crowded ? 0 : GLANCE_NARROW);
  return (
    <Plate id="world-news" title={T.title} meta={<Link to="/world?view=news">{T.all}</Link>}>
      {w.incidents.length > 0 && <ul className="incidents">{w.incidents.map((i) => <Incident key={i.id} i={i} brief={crowded} />)}</ul>}
      {w.beast && <BeastLine b={w.beast} />}
      {w.work && <WorkLine w={w.work} />}
      {news.length > 0 && <NewsLines news={news} />}
      {w.trader && (
        <p className="world-trader">
          <Store aria-hidden="true" strokeWidth={1.75} />
          <span>{w.trader.here ? T.trader.here : T.trader.at(w.trader.townKo)}{w.trader.late && ` ${T.trader.late}`}</span>
          {w.trader.here && <Link to="/inventory?view=shop#shop-road">{T.trader.go}</Link>}
        </p>
      )}
      {!w.incidents.length && !news.length && !w.trader && !w.beast && !w.work && <p className="muted">{T.none}</p>}
      {/* on a phone the hours left of a trouble say as much */}
      {(wide || !w.incidents.length) && <p className="world-next faint num"><Clock aria-hidden="true" strokeWidth={1.75} />{T.next(timeLeft(Date.parse(w.nextAt) - now))}</p>}
    </Plate>
  );
}

/** The news of the last steps, the latest first. */
export function WorldNewsPage() {
  const { data, now } = useGame();
  const [res, setRes] = useState<WorldNewsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const floor = data?.character?.floor, step = data?.around?.nextAt;
  useEffect(() => {
    let live = true;
    api.worldNews().then((r) => { if (live) { setRes(r); setError(null); } }, (e) => { if (live) setError(e instanceof ApiFailure ? e.code : 'generic'); });
    return () => { live = false; };
    // and whenever there is one more wound, or the player has decided about it
  }, [floor, step, data?.around?.beast?.wounds, data?.around?.beast?.seeking]);
  const told = (
    <Plate id="world-told" title={T.title} headingLevel="h1" flush>
      <p className="fold-lead muted">{T.pageLead}</p>
      {error ? <StatusLine tone="danger" role="alert">{(ko.errors as Record<string, string>)[error] ?? ko.errors.generic}</StatusLine>
        : !res ? <Skeleton rows={5} />
        : !res.steps.length ? <EmptyState>{T.pageNone}</EmptyState>
        : <ol className="world-steps">{res.steps.map((s) => (
          <li key={s.at}><h2 className="num">{appointment(Date.parse(s.at), now)}</h2><NewsLines news={s.news} /></li>
        ))}</ol>}
    </Plate>
  );
  return res?.beast ? <div className="news-board"><BeastPlate b={res.beast} />{told}</div> : told;
}

/** How a ground is now, as facts of its row. A quiet one with nobody on it says nothing. */
export function GroundNow({ at }: { at: GroundNowView | undefined }) {
  if (!at) return null;
  return <>
    {at.mood !== 'calm' && <span className="mood num" data-mood={at.mood}><PawPrint aria-hidden="true" strokeWidth={1.75} />{T.ground.mood[at.mood]}{at.bounty > 0 && ` · ${T.ground.bounty(at.bounty)}`}</span>}
    {at.others > 0 && <span className="num"><Users aria-hidden="true" strokeWidth={1.75} />{T.ground.others(at.others)}</span>}
    <WorkMarks of={at.works} />
  </>;
}
export function GroundTrouble({ at }: { at: GroundNowView | undefined }) {
  return at?.trouble ? <span className="story-mark"><Flag aria-hidden="true" strokeWidth={1.75} /><span>{T.ground.trouble(at.trouble)}</span></span> : null;
}

/** What is going on there and how far everybody has got with it, for the page of one ground. */
export function GroundIncident({ areaId }: { areaId: string }) {
  const { data, now } = useGame(), i = data?.around?.incidents.find((x) => x.areaId === areaId);
  if (!i) return null;
  return (
    <div className="incident">
      <p><strong>{i.nameKo}</strong> <span className="muted num">{T.incident.left(timeLeft(Date.parse(i.endsAt) - now))}</span></p>
      {i.textKo && <p>{i.textKo}</p>}
      <ShareMeter share={i.done / i.need} label={i.nameKo} />
      <p className="muted num">{T.incident.count(fmt(i.done), fmt(i.need))}</p>
    </div>
  );
}

/** How a town fares, what that does to the price of supplies, and whether the trader is there. `brief`: without the figures. */
export function TownNow({ at, brief }: { at: TownNowView | null | undefined; brief?: boolean }) {
  if (!at) return null;
  return <>
    <span className="mood num" data-mood={at.mood}><House aria-hidden="true" strokeWidth={1.75} />{T.town.mood[at.mood]}{at.supplies !== 0 && !brief && ` · ${T.town.supplies(at.supplies)}`}</span>
    {at.trader && <span><Store aria-hidden="true" strokeWidth={1.75} />{T.trader.mark}</span>}
    {at.work && <WorkMarks of={[at.work]} />}
  </>;
}
