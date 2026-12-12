import { Link } from 'react-router';
import { Sparkles, WifiOff } from 'lucide-react';
import { ko } from '@aincrad/shared';
import { getSkill } from '@aincrad/game-data';
import { useGame } from '../../api/GameContext.tsx';
import { duration, fmt, relativeTime } from '../../lib/format.ts';
import { RiskBadge } from '../ui/RiskBadge.tsx';
import { HealthBar } from './HealthBar.tsx';

/** Persistent across pages: who, how alive, doing what, how risky, what awaits a decision. */
export function ActivityBar() {
  const { data, connection, lastUpdated, now } = useGame();
  const c = data?.character;
  if (!c) return null;
  const a = c.activity;
  const pending = c.pendingChoices.length;
  return (
    <div className="abar" role="region" aria-label="현재 상태">
      <div className="abar-who">
        <span className="abar-name title-face">{c.name}</span>
        <span className="abar-lv num">Lv {c.level}</span>
      </div>
      <div className="abar-hp"><HealthBar hp={c.hp} maxHp={c.maxHp} compact /></div>
      <div className="abar-act">
        {a ? (
          <>
            <span className="activity-pulse" aria-hidden="true" />
            <span className="abar-act-text">{ko.activity.training} · {getSkill(a.skillId)?.nameKo}</span>
            <span className="faint num abar-elapsed">{duration(now - new Date(a.startedAt).getTime())}</span>
          </>
        ) : (
          <span className="faint">{ko.activity.none}</span>
        )}
        <RiskBadge level={a?.risk ?? 'safeZone'} />
      </div>
      {pending > 0 && (
        <Link to="/#growth" className="abar-pending">
          <Sparkles aria-hidden="true" strokeWidth={1.75} />
          <span>{ko.levelUp.pending(pending)}</span>
        </Link>
      )}
      <div className="abar-meta">
        <span className="num">{fmt(c.col)} {ko.character.col}</span>
        <span>{ko.character.floorN(c.floor)}</span>
        {connection === 'reconnecting' ? (
          <span className="abar-conn" role="status"><WifiOff aria-hidden="true" strokeWidth={1.75} />{ko.status.reconnecting}</span>
        ) : (
          lastUpdated && <span className="faint abar-age">{ko.status.updated(relativeTime(new Date(lastUpdated).toISOString(), Date.now()))}</span>
        )}
      </div>
    </div>
  );
}
