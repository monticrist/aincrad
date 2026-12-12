import { useState } from 'react';
import { Pause, Play, FastForward } from 'lucide-react';
import { ko, type CharacterView } from '@aincrad/shared';
import { getSkill } from '@aincrad/game-data';
import { useGame } from '../../api/GameContext.tsx';
import { api } from '../../api/client.ts';
import { duration, fmt } from '../../lib/format.ts';
import { Button } from '../ui/Button.tsx';
import { RiskBadge } from '../ui/RiskBadge.tsx';
import { StatusLine } from '../ui/StatusLine.tsx';

export function ActivityPanel({ c }: { c: CharacterView }) {
  const { mutate, now, me } = useGame();
  const trainable = c.skills.filter((s) => s.slot !== null && getSkill(s.skillId)?.kind === 'weapon');
  const [skillId, setSkillId] = useState(trainable[0]?.skillId ?? '');
  const [busy, setBusy] = useState<'start' | 'stop' | 'dev' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const a = c.activity;

  const run = async (kind: 'start' | 'stop' | 'dev', fn: () => Promise<Awaited<ReturnType<typeof api.dashboard>>>) => {
    setBusy(kind);
    setError(null);
    const err = await mutate(fn);
    setBusy(null);
    if (err) setError((ko.errors as Record<string, string>)[err] ?? ko.errors.generic);
  };

  if (!a) {
    return (
      <div className="activity" data-state="idle">
        <div className="activity-head">
          <p className="activity-title">{ko.activity.none}</p>
          <RiskBadge level="safeZone" />
        </div>
        <p className="muted">{ko.activity.idleHint}</p>
        <div className="activity-start">
          <div className="field">
            <label htmlFor="train-skill">{ko.activity.practiceSkill}</label>
            <select id="train-skill" className="select" value={skillId} onChange={(e) => setSkillId(e.target.value)} disabled={trainable.length === 0}>
              {trainable.map((s) => <option key={s.skillId} value={s.skillId}>{getSkill(s.skillId)?.nameKo}</option>)}
            </select>
          </div>
          <Button
            kind="primary"
            icon={<Play aria-hidden="true" strokeWidth={1.75} />}
            onClick={() => run('start', () => api.startTraining(skillId))}
            busy={busy === 'start'}
            disabledReason={trainable.length === 0 ? ko.activity.noSlottedSkill : null}
          >
            {ko.activity.start}
          </Button>
        </div>
        <p className="faint activity-loc">{ko.activity.trainingAt} · {ko.activity.safeNote}</p>
        {error && <StatusLine tone="danger" role="alert">{error}</StatusLine>}
      </div>
    );
  }

  const elapsed = now - new Date(a.startedAt).getTime();
  return (
    <div className="activity" data-state="running">
      <div className="activity-head">
        <p className="activity-title">
          <span className="activity-pulse" aria-hidden="true" />
          {ko.activity.training} · {getSkill(a.skillId)?.nameKo}
        </p>
        <RiskBadge level={a.risk} />
      </div>
      <p className="muted">{ko.activity.trainingAt} — {ko.activity.safeNote}</p>
      <dl className="activity-stats">
        <div><dt>{ko.activity.elapsed}</dt><dd className="num">{duration(elapsed)}</dd></div>
        <div><dt>훈련 횟수</dt><dd className="num">{fmt(a.totals.bouts)}</dd></div>
        <div><dt>경험치</dt><dd className="num">+{fmt(a.totals.xp)}</dd></div>
        <div><dt>숙련도</dt><dd className="num">+{a.totals.proficiency.toFixed(1)}</dd></div>
      </dl>
      {a.xpCapped && <StatusLine tone="info">{ko.activity.xpCapped}</StatusLine>}
      <div className="activity-actions">
        <Button icon={<Pause aria-hidden="true" strokeWidth={1.75} />} onClick={() => run('stop', api.stopActivity)} busy={busy === 'stop'}>
          {ko.activity.stop}
        </Button>
        {me?.devLoginAvailable && (
          <Button kind="quiet" size="sm" icon={<FastForward aria-hidden="true" strokeWidth={1.75} />} onClick={() => run('dev', () => api.devAdvance(60))} busy={busy === 'dev'}>
            개발용: 60분 경과
          </Button>
        )}
      </div>
      {error && <StatusLine tone="danger" role="alert">{error}</StatusLine>}
    </div>
  );
}
