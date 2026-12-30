import { Link, useLocation } from 'react-router';
import { CalendarClock, History, Menu, PackageCheck, ScrollText, Sparkles, Swords, WifiOff } from 'lucide-react';
import { ko } from '@aincrad/shared';
import { BALANCE, getSkill, getSwordSkill } from '@aincrad/game-data/public';
import { useGame } from '../../api/GameContext.tsx';
import { appointment, duration, fieldLabel, fmt, relativeTime, timeLeft } from '../../lib/format.ts';
import { hpMarks, potionsLeft } from '../../lib/policy.ts';
import { tellHeightAs } from '../../lib/view.ts';
import { RiskBadge } from '../ui/RiskBadge.tsx';
import { FloorPicker } from './FloorPicker.tsx';
import { HealthBar } from './HealthBar.tsx';
import { StressMeter, stressBand } from './StressMeter.tsx';

/** Persistent across pages: who, how alive, doing what, how risky, what awaits a decision. */
const tellHeight = tellHeightAs('--abar-h');

export function ActivityBar() {
  const { data, connection, lastUpdated, now } = useGame();
  const { pathname } = useLocation();
  const c = data?.character;
  if (!c) return null;
  const a = c.activity;
  const moveName = a?.swordSkillId ? getSwordSkill(a.swordSkillId)?.nameKo : undefined;
  const pending = c.pendingChoices.length;
  const stories = data.quests?.going.filter((m) => m.ready).length ?? 0;
  const errands = data.quests?.errands.filter((m) => m.ready).length ?? 0;
  const out = data.departure && { at: Date.parse(data.departure.startsAt), name: data.departure.raidName };
  const soon = out && out.at - now <= BALANCE.raid.booking.noticeMinutes * 60_000;
  return (
    <div className="abar" ref={tellHeight} role="region" aria-label="현재 상태">
      <div className="abar-who">
        <span className="abar-name title-face">{c.name}</span>
        <span className="abar-lv num">Lv {c.level}</span>
      </div>
      <div className="abar-hp">
        <HealthBar
          hp={c.hp} maxHp={c.maxHp} compact
          thresholds={a?.policy ? hpMarks(a.policy, potionsLeft(c)) : undefined}
        />
        {/* a calm mind is no news: the number itself is on the hunting page and the dashboard */}
        {c.stress !== undefined && stressBand(c.stress) !== 'calm' && <StressMeter value={c.stress} compact />}
      </div>
      <div className="abar-act">
        {a ? (
          <>
            <span className="activity-pulse" data-tone={a.risk} aria-hidden="true" />
            <Link className="abar-act-text" to={a.type === 'hunting' ? '/hunting' : '/'}>
              {a.type === 'hunting'
                ? fieldLabel(a)
                : a.strike ? ko.rock.bar(a.strike.layer, a.strike.layers)
                : [ko.activity.training, getSkill(a.skillId ?? '')?.nameKo, moveName].filter(Boolean).join(' · ')}
            </Link>
            <span className="faint num abar-elapsed">{duration(now - new Date(a.startedAt).getTime())}</span>
          </>
        ) : (
          <span className="faint">{ko.activity.none}</span>
        )}
        <RiskBadge level={a?.risk ?? (c.town.safeZone ? 'safeZone' : 'low')} />
      </div>
      {data.battleId ? (
        <Link to={`/battle/${data.battleId}`} className="abar-raid" data-soon=""><Swords aria-hidden="true" strokeWidth={1.75} /><span>{ko.party.viewBattle}</span></Link>
      ) : out && (
        <Link to="/raid" className="abar-raid" data-soon={soon ? '' : undefined} title={out.name}>
          <CalendarClock aria-hidden="true" strokeWidth={1.75} />
          <span className="num">{out.at > now ? ko.raid.booking.bar(appointment(out.at, now), timeLeft(out.at - now)) : ko.raid.booking.barSoon}</span>
        </Link>
      )}
      {data.away && !data.opening && pathname !== '/' && (
        <Link to="/" className="abar-pending">
          <History aria-hidden="true" strokeWidth={1.75} />
          <span>{ko.away.bar}</span>
        </Link>
      )}
      {pending > 0 && (
        <Link to="/character#growth" className="abar-pending">
          <Sparkles aria-hidden="true" strokeWidth={1.75} />
          <span>{ko.levelUp.pending(pending)}</span>
        </Link>
      )}
      {stories > 0 && (
        <Link to="/quests" className="abar-pending">
          <ScrollText aria-hidden="true" strokeWidth={1.75} />
          <span>{ko.quest.story.bar(stories)}</span>
        </Link>
      )}
      {errands > 0 && (
        <Link to="/quests#quests-errands" className="abar-pending">
          <PackageCheck aria-hidden="true" strokeWidth={1.75} />
          <span>{ko.errand.bar(errands)}</span>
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
        <Link to="/more" className="abar-more" aria-label={ko.nav.more} title={ko.nav.more}><Menu aria-hidden="true" strokeWidth={1.75} /></Link>
      </div>
    </div>
  );
}
