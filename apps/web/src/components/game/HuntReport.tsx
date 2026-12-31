import { ko, type ActivityView, type AttackStatView } from '@aincrad/shared';
import { Link } from 'react-router';
import { BALANCE } from '@aincrad/game-data/public';
import { duration, fmt } from '../../lib/format.ts';
import { useUnseen } from '../../lib/watched.ts';
import { RestReport } from './Rest.tsx';
import { WayTally } from './Ways.tsx';

const A = ko.hunting.attackStats;

const P = ko.hunting.rest.report;
/** a hunt shorter than this says little about how fast it uses up potions */
const TELLING_HOURS = 0.5;

/** How long the potions in the pack last at the rate this hunt has used them: how long one can stay away. */
export function PotionsLast({ a, potions }: { a: ActivityView; potions: number }) {
  const used = a.report?.potionsUsed ?? 0, hours = a.totals.bouts * BALANCE.hunting.boutSeconds / 3600;
  if (!used || hours < TELLING_HOURS) return null;
  const rate = used / hours;
  return <p className="hreport-loot num">{P.potions(used, rate.toFixed(1))} · {potions > 0 ? P.lasts(potions, duration(potions / rate * 3_600_000)) : P.noneLeft}</p>;
}

/** What a hunt has brought so far, as far as the scene beside it has been played, in four numbers, and what one's way of fighting did for it; at a glance only the one that did most. */
export function HuntNumbers({ a, glance }: { a: ActivityView; glance?: boolean }) {
  const r = a.report, unseen = useUnseen(a.stage), left = (n: number, less: number) => fmt(Math.max(0, n - less));
  if (!r) return null;
  // the blows still to be played bring what they bring; what stays with the hired companions is taken off as in the sum itself
  const col = a.totals.col ?? 0, unseenCol = Math.round(unseen.col * col / Math.max(1, col + r.shares));
  return <>
    <dl className="activity-stats hunt-numbers">
      <div><dt>{ko.hunting.kills}</dt><dd className="num">{left(r.kills.reduce((s, k) => s + k.count, 0), unseen.kills)}</dd></div>
      <div><dt>{ko.hunting.stats.xp}</dt><dd className="num">+{left(a.totals.xp, unseen.xp)}</dd></div>
      <div><dt>{ko.hunting.stats.col}</dt><dd className="num">+{left(col, unseenCol)}</dd></div>
      <div><dt>{ko.hunting.lowestHp}</dt><dd className="num" data-low={r.minHpFraction < 0.3 ? '' : undefined}>{Math.round(r.minHpFraction * 100)}%</dd></div>
    </dl>
    {r.ways && <WayTally ways={glance ? r.ways.slice(0, 1) : r.ways} />}
  </>;
}

/** The current hunt in full, for whoever wants to know why it goes as it goes: the time spent, the blows, what was learned. */
export function HuntReport({ a }: { a: ActivityView }) {
  const r = a.report;
  if (!r) return null;
  return (
    <div className="hreport">
      {r.camp && <RestReport r={r.camp} policy={a.policy} />}
      <p className="hreport-loot num">나 · 받은 피해 {fmt(r.damageTaken)} · 회복 +{fmt(r.regeneration)}</p>
      {(r.allyDamageTaken > 0 || r.allyRegeneration > 0) && <p className="hreport-loot num">동료 합계 · 받은 피해 {fmt(r.allyDamageTaken)} · 회복 +{fmt(r.allyRegeneration)}</p>}
      {r.bounty > 0 && <p className="hreport-loot num">{ko.world.ground.paid(fmt(r.bounty))}</p>}
      {r.shares > 0 && <p className="hreport-loot num">{ko.hunting.sharesKept(fmt(r.shares))}</p>}
      {r.chiefs && <p className="hreport-loot num">{ko.hunting.chiefsMet(r.chiefs.map((x) => `${x.nameKo} ${x.count}`).join(' · '))}</p>}
      {r.chests && <p className="hreport-loot">{ko.hunting.chestsOpened(r.chests.join(' · '))}</p>}
      {r.sights && <p className="hreport-loot">{ko.hunting.sightsFound(r.sights.join(' · '))}</p>}
      {r.packs > 0 && <p className="hreport-loot num">{ko.hunting.packReport(r.packs, r.largestPack)}</p>}
      {!!r.timetableAttempts && <p className="hreport-loot num">
        <Link to="/hunting#monster-rules">몬스터별 타임테이블</Link> · 공격 {fmt(r.timetableAttempts)}회 중
        {' '}실행 지연 {fmt(r.timetableLate ?? 0)}회 · 정시 판정 {Math.round(100 * (1 - (r.timetableLate ?? 0) / r.timetableAttempts))}%
      </p>}
      {r.tableUses && Object.keys(r.tableUses).length > 0 && <p className="hreport-loot num">
        시간표 사용 · {Object.entries(r.tableUses).map(([slot, count]) => slot + '번 ' + fmt(count) + '회').join(' · ')}
      </p>}
      {r.tableReads && Object.keys(r.tableReads).length > 0 && <p className="hreport-loot num">
        상황 판단 · 전환 {r.tableReads.used ?? 0}회 · 미감지 {r.tableReads.missed ?? 0}회 · 오판 {r.tableReads.wrong ?? 0}회 · 시간 부족 {r.tableReads.late ?? 0}회
      </p>}
      <p className="hreport-loot num"><Link to="/world?view=known">{ko.hunting.rules.gains(r.newFragments, r.upgradedFragments)}</Link></p>
      <div className="field-notes">
        {(['area', 'monster'] as const).map((key) => {
          const v = r.research[key];
          return <Link key={key} to={key === 'area' ? `/world#map-${a.areaId}` : '/world?view=monsters'}>
            <strong>{key === 'area' ? ko.hunting.areaNotes : ko.hunting.foeNotes}</strong>
            <span className="num">{ko.hunting.notes(v.observations, v.added, v.upgraded)}</span>
          </Link>;
        })}
      </div>
      {r.regen && <p className="hreport-loot num">
        <Link to="/character#familiarity">체력 재생 {r.regen.value.toFixed(2)}</Link>
        {' · '}비표적 {(r.regen.free * 100).toFixed(2)}%/초 · 교대 직후 {(r.regen.relieved * 100).toFixed(2)}%/초
      </p>}
      {r.practice.length > 0 && (
        <p className="hreport-loot num">
          <Link to="/character">{ko.character.practiceHunt}</Link>{' '}
          {r.practice.slice(0, 3).map(({ key, gain }) => `${ko.attributes[key]} ${ko.character.practiceGain(gain)}`).join(' · ')}
        </p>
      )}
      {r.drops.length > 0 && (
        <p className="hreport-loot"><span className="faint">{ko.hunting.drops}</span> {r.drops.map((d) => `${d.nameKo} ${d.count}`).join(' · ')}</p>
      )}
      {r.attacks.length > 0 && <p className="hreport-loot num">적의 준비 중 내 소드스킬 적중 {r.windowHits}회</p>}
      {a.companions.length > 0 && (
        <p className="hreport-loot num">{ko.hunting.party.line(Math.round(r.allyShare * 100), r.aimedAtMe === null ? null : Math.round(r.aimedAtMe * 100), r.switches)} · 스위치 연계 적중 {r.linkedHits}회</p>
      )}
      {r.attacks.length > 0 && <AttackStatsTable a={a} attacks={r.attacks} />}
    </div>
  );
}

/** Share of a technique's uses that were cut off or counter-hit (0–100). */
const riskPct = (x: AttackStatView) => (x.uses > 0 ? Math.min(100, Math.round(((x.cut + x.countered) / x.uses) * 100)) : 0);

/**
 * What each attack actually achieved, reduced to the decision: how much it deals per committed second and how often
 * it goes wrong. The summary line already names the best attack and, if any, the risky one.
 */
function AttackStatsTable({ a, attacks }: { a: ActivityView; attacks: AttackStatView[] }) {
  const r = a.report!;
  const used = attacks.filter((x) => x.uses >= 5);
  const best = [...used].sort((x, y) => y.dps - x.dps)[0];
  const risky = used.filter((x) => x.id && riskPct(x) >= 30).sort((x, y) => riskPct(y) - riskPct(x))[0];
  return (
    <details className="hreport-attacks">
      <summary>{A.title}{best && <span className="faint"> — {A.best(best.nameKo)}</span>}</summary>
      {risky && <p className="hreport-risk">{A.risky(risky.nameKo, Math.round(riskPct(risky) / 10))}</p>}
      <div className="br-table-wrap">
        <table className="br-table num">
          <thead>
            <tr>
              <th scope="col">{A.cols.name}</th><th scope="col">{A.cols.uses}</th>
              <th scope="col">{A.cols.dps}</th><th scope="col">{A.risk}</th>
            </tr>
          </thead>
          <tbody>
            {attacks.map((x) => (
              <tr key={x.id ?? 'basic'}>
                <th scope="row">{x.nameKo}</th>
                <td>{fmt(x.uses)}</td><td>{x.dps.toFixed(1)}</td>
                <td data-bad={x.id && riskPct(x) >= 30 ? '' : undefined}>{x.id ? `${riskPct(x)}%` : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="faint num">준비 중 취소 {attacks.reduce((n, a) => n + a.cut, 0)}회 · 선후딜 중 피격 피해 {fmt(attacks.reduce((n, a) => n + a.dmgTaken, 0))}</p>
      <p className="faint num">{ko.hunting.timingLine(r.breaks, r.readMisses)}</p>
      <p className="faint">{A.lead}</p>
      <p className="faint num">
        {ko.hunting.potionsUsed} {fmt(r.potionsUsed)} · {ko.familiarity.predicted(r.predictedEvades)} · <Link to="/character#familiarity">{ko.familiarity.view}</Link>
      </p>
    </details>
  );
}
