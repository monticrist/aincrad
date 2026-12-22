import { Link } from 'react-router';
import { CalendarClock, Sparkles, Swords, WifiOff } from 'lucide-react';
import { ko } from '@aincrad/shared';
import { BALANCE, getSkill, getSwordSkill } from '@aincrad/game-data/public';
import { useGame } from '../../api/GameContext.tsx';
import { appointment, duration, fmt, relativeTime, timeLeft } from '../../lib/format.ts';
import { RiskBadge } from '../ui/RiskBadge.tsx';
import { FloorPicker } from './FloorPicker.tsx';
import { HealthBar } from './HealthBar.tsx';

/** Persistent across pages: who, how alive, doing what, how risky, what awaits a decision. */
export function ActivityBar() {
  const { data, connection, lastUpdated, now } = useGame();
  const c = data?.character;
  if (!c) return null;
  const a = c.activity;
  const moveName = a?.swordSkillId ? getSwordSkill(a.swordSkillId)?.nameKo : undefined;
  const pending = c.pendingChoices.length;
  const out = data.departure && { at: Date.parse(data.departure.startsAt), name: data.departure.raidName };
  const soon = out && out.at - now <= BALANCE.raid.booking.noticeMinutes * 60_000;
  return (
    <div className="abar" role="region" aria-label="현재 상태">
      <div className="abar-who">
        <span className="abar-name title-face">{c.name}</span>
        <span className="abar-lv num">Lv {c.level}</span>
      </div>
      <div className="abar-hp">
        <HealthBar
          hp={c.hp} maxHp={c.maxHp} compact
          thresholds={a?.policy ? { potion: a.policy.potionAt, disengage: a.policy.disengageAt, retreat: a.policy.retreatAt } : undefined}
        />
      </div>
      <div className="abar-act">
        {a ? (
          <>
            <span className="activity-pulse" data-tone={a.risk} aria-hidden="true" />
            <span className="abar-act-text">
              {a.type === 'hunting'
                ? `${a.phase === 'returning' ? ko.hunting.returning : a.policy?.engage === 'scout' ? ko.hunting.scoutingIn : ko.hunting.huntingIn} · ${a.locationNameKo ?? ''}`
                : [ko.activity.training, getSkill(a.skillId ?? '')?.nameKo, moveName].filter(Boolean).join(' · ')}
            </span>
            <span className="faint num abar-elapsed">{duration(now - new Date(a.startedAt).getTime())}</span>
          </>
        ) : (
          <span className="faint">{ko.activity.none}</span>
        )}
        <RiskBadge level={a?.risk ?? 'safeZone'} />
      </div>
      {data.battleId ? (
        <Link to={`/battle/${data.battleId}`} className="abar-raid" data-soon=""><Swords aria-hidden="true" strokeWidth={1.75} /><span>{ko.party.viewBattle}</span></Link>
      ) : out && (
        <Link to="/raid" className="abar-raid" data-soon={soon ? '' : undefined} title={out.name}>
          <CalendarClock aria-hidden="true" strokeWidth={1.75} />
          <span className="num">{out.at > now ? ko.raid.booking.bar(appointment(out.at, now), timeLeft(out.at - now)) : ko.raid.booking.barSoon}</span>
        </Link>
      )}
      {pending > 0 && (
        <Link to="/#growth" className="abar-pending">
          <Sparkles aria-hidden="true" strokeWidth={1.75} />
          <span>{ko.levelUp.pending(pending)}</span>
        </Link>
      )}
      <div className="abar-meta">
        <span className="num">{fmt(c.col)} {ko.character.col}</span>
        <FloorPicker bar />
        {connection === 'reconnecting' ? (
          <span className="abar-conn" role="status"><WifiOff aria-hidden="true" strokeWidth={1.75} />{ko.status.reconnecting}</span>
        ) : (
          lastUpdated && <span className="faint abar-age">{ko.status.updated(relativeTime(new Date(lastUpdated).toISOString(), Date.now()))}</span>
        )}
      </div>
    </div>
  );
}
