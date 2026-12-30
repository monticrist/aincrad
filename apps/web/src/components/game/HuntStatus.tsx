import { useState } from 'react';
import { Link } from 'react-router';
import { FastForward, Hammer, Sword, Undo2 } from 'lucide-react';
import { ko, type ActivityView, type CharacterView, type DashboardResponse, type TownDistance } from '@aincrad/shared';
import { BALANCE } from '@aincrad/game-data/public';
import { breaksAt } from '@aincrad/game-engine/public';
import { useGame } from '../../api/GameContext.tsx';
import { api } from '../../api/client.ts';
import { duration, fieldLabel, timeLeft, walkMinutes } from '../../lib/format.ts';
import { hpMarks, potionsLeft } from '../../lib/policy.ts';
import { Button } from '../ui/Button.tsx';
import { RiskBadge } from '../ui/RiskBadge.tsx';
import { StatusLine } from '../ui/StatusLine.tsx';
import { attitudeName } from './Attitude.tsx';
import { HealthBar } from './HealthBar.tsx';
import { HuntNumbers, PotionsLast } from './HuntReport.tsx';
import { CampStatus } from './Rest.tsx';
import { StressMeter } from './StressMeter.tsx';

type Kind = 'start' | 'stop' | 'dev' | 'repair';

/** Sends one thing the character is told to do, and keeps what came of it: which of them is under way, and what was refused. */
export function useOrder() {
  const { mutate } = useGame();
  const [busy, setBusy] = useState<Kind | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = async (kind: Kind, fn: () => Promise<DashboardResponse>) => {
    setBusy(kind);
    setError(null);
    const err = await mutate(fn);
    setBusy(null);
    if (err) setError((ko.errors as Record<string, string>)[err] ?? ko.errors.generic);
  };
  return { busy, error, run };
}

/** In the place of the button that sets out while the weapon is too worn for it (A58): one press, and the way is open. */
export function RepairFirst({ weapon }: { weapon: CharacterView['inventory'][number] }) {
  const { busy, error, run } = useOrder(), R = ko.hunting.repair;
  return (<>
    <StatusLine tone="caution">{R.first(weapon.weapon!.durability)}</StatusLine>
    <Button kind="primary" icon={<Hammer aria-hidden="true" strokeWidth={1.75} />} busy={busy === 'repair'} onClick={() => void run('repair', () => api.repair(weapon.id))}>{R.now}</Button>
    {error && <StatusLine tone="danger" role="alert">{error}</StatusLine>}
  </>);
}

/** For whoever lost the last weapon and cannot pay for another. */
export function BasicWeapon() {
  const { busy, error, run } = useOrder(), R = ko.hunting.repair;
  return (<>
    <StatusLine tone="caution">{R.none}</StatusLine>
    <Button kind="primary" icon={<Sword aria-hidden="true" strokeWidth={1.75} />} busy={busy === 'repair'} onClick={() => void run('repair', () => api.basicWeapon())}>{R.give}</Button>
    {error && <StatusLine tone="danger" role="alert">{error}</StatusLine>}
  </>);
}

/** What a hunt comes down to in a few seconds: where and how risky, how whole one is, what is to be feared, and what it has brought. */
export function HuntStatus({ c, a, glance }: { c: CharacterView; a: ActivityView; /** among other things on a narrow screen */ glance?: boolean }) {
  const { now } = useGame();
  const pct = c.maxHp > 0 ? (c.hp / c.maxHp) * 100 : 0;
  const p = a.policy, potions = potionsLeft(c);
  return (
    <div className="hunt-status">
      <div className="activity-head">
        <p className="activity-title">
          <span className="activity-pulse" data-tone={a.risk} aria-hidden="true" />
          {fieldLabel(a)}
        </p>
        <RiskBadge level={a.risk} />
      </div>
      <p className="muted num">
        {a.walk
          ? `${ko.hunting.walk.left(timeLeft(a.walk.bouts * BALANCE.hunting.boutSeconds * 1000 - (now - Date.parse(a.checkpointAt))))} · ${ko.hunting.walk.then[a.walk.kind]}`
          : `${ko.hunting.outFor(duration(now - Date.parse(a.startedAt)))}${p ? ` · ${attitudeName(p)}` : ''}`}
      </p>
      {a.camp && <CampStatus camp={a.camp} policy={p} hp={pct / 100} companions={a.companions} glance={glance} />}
      <div className="vitals">
        <HealthBar hp={c.hp} maxHp={c.maxHp} thresholds={p ? hpMarks(p, potions) : undefined} />
        {c.stress !== undefined && <StressMeter value={c.stress} breakAt={p && breaksAt(p)} />}
      </div>
      {p && pct <= p.retreatAt && <StatusLine tone="danger" role="alert">{ko.hunting.belowRetreat}</StatusLine>}
      {p && pct > p.retreatAt && pct <= p.disengageAt && a.phase !== 'returning' && !a.camp
        && <StatusLine tone="caution">{ko.hunting.belowDisengage[a.walk ? 'town' : p.recoverIn ?? 'field']}</StatusLine>}
      {a.weaponCall && <StatusLine tone={a.weaponCall === 'unarmed' ? 'danger' : 'caution'}>{ko.hunting.repair[({ unarmed: 'bare', fists: 'fists', worn: 'onWay' } as const)[a.weaponCall]]}</StatusLine>}
      <HuntNumbers a={a} glance={glance} />
      <PotionsLast a={a} potions={potions} />
    </div>
  );
}

/**
 * The way home. Without a choice it is the nearest known town, as when low HP turns the hunter round; any other town with a
 * road from here can be named, and a walk that is under way can be sent elsewhere (A44).
 */
export function Recall({ a, glance }: { a: ActivityView; /** where every line counts: the list says itself that it is about towns */ glance?: boolean }) {
  const K = ko.hunting.towns;
  const { data } = useGame(), { busy, error, run } = useOrder();
  const [pick, setPick] = useState('');
  const heading = a.walk && a.walk.kind !== 'out' ? a.walk.town : null;
  const towns = a.recall.filter((t) => t.id !== heading);
  const town = towns.find((t) => t.id === pick);
  /** on its way to come back again: it can be told to stay */
  const stay = a.weaponCall === 'worn' && !town;
  const line = (t: TownDistance) => ko.hunting.walk.town(t.nameKo, walkMinutes(t.bouts));
  return (
    <>
      <div className="recall">
        {towns.length > (heading ? 0 : 1) && (
          <label className="recall-to"><span className={glance && !heading ? 'sr-only' : undefined}>{heading ? K.other : K.backTo}</span>
            <select className="select" value={town?.id ?? ''} disabled={busy !== null} onChange={(e) => setPick(e.target.value)}>
              <option value="">{heading ? K.keep : K.nearest(line(towns[0]!))}</option>
              {towns.map((t) => <option key={t.id} value={t.id}>{line(t)}</option>)}
            </select>
          </label>
        )}
        <Button
          icon={<Undo2 aria-hidden="true" strokeWidth={1.75} />} busy={busy === 'stop'}
          disabledReason={!heading || town || stay ? null : towns.length ? K.changeWhy : ko.hunting.walk.heading.home}
          onClick={() => { void run('stop', () => api.stopActivity(town?.id)); setPick(''); }}
        >
          {stay ? ko.hunting.repair.stay : heading && towns.length ? K.change : ko.hunting.recall}
        </Button>
      </div>
      {error && <StatusLine tone="danger" role="alert">{error}</StatusLine>}
      {!heading && data?.evening?.at === 'road' && <p className="recall-evening muted">{ko.evening.road(data.evening.whoKo)}</p>}
    </>
  );
}

/** Development only: lets the current activity run ahead. `minutes`: the steps offered. */
export function SkipTime({ minutes }: { minutes: readonly number[] }) {
  const { me } = useGame();
  const { busy, error, run } = useOrder();
  if (!me?.devLoginAvailable) return null;
  return (
    <div className="activity-actions">
      {minutes.map((n) => (
        <Button key={n} kind="quiet" size="sm" icon={<FastForward aria-hidden="true" strokeWidth={1.75} />} busy={busy === 'dev'} onClick={() => run('dev', () => api.devAdvance(n))}>
          {ko.activity.devSkip(n)}
        </Button>
      ))}
      {error && <StatusLine tone="danger" role="alert">{error}</StatusLine>}
    </div>
  );
}

/** The link from a glance at the hunt to the page it is watched and led on. */
export const HuntLink = () => <Link className="btn" data-kind="secondary" data-size="md" to="/hunting">{ko.hunting.watch}</Link>;
