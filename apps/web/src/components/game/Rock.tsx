import { useState } from 'react';
import { DoorOpen } from 'lucide-react';
import { ko, type ActivityView, type CharacterView, type StrikeView } from '@aincrad/shared';
import { useGame } from '../../api/GameContext.tsx';
import { api } from '../../api/client.ts';
import { duration, fmt } from '../../lib/format.ts';
import { Button } from '../ui/Button.tsx';
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx';
import { RiskBadge } from '../ui/RiskBadge.tsx';
import { StatusLine } from '../ui/StatusLine.tsx';
import { SkipTime, useOrder } from './HuntStatus.tsx';
import { equippedLook } from './hunterRig.ts';
import { TrainingStage } from './TrainingStage.tsx';

const T = ko.rock;
/** how long a layer takes, and all that is left, to read */
export const rockHours = (s: StrikeView): [string, string] => [duration(s.need * s.everyMs), duration(((s.layers - s.layer + 1) * s.need - s.have) * s.everyMs)];
/** blows struck at the layer one is at by now: the last look was some time ago */
export const struckBy = (s: StrikeView, checkpointAt: string, now: number): number => Math.min(s.need, s.have + Math.max(0, Math.floor((now - Date.parse(checkpointAt)) / s.everyMs)));

/** Standing before a rock and striking it with bare hands (A69), on the overview. */
export function Striking({ c, a, s }: { c: CharacterView; a: ActivityView; s: NonNullable<ActivityView['strike']> }) {
  const { now } = useGame();
  const { busy, error, run } = useOrder();
  const [leaving, setLeaving] = useState(false);
  const have = struckBy(s, a.checkpointAt, now), left = (s.need - have) * s.everyMs;
  const stop = () => { setLeaving(false); void run('stop', () => api.stopActivity()); };
  return (
    <div className="activity" data-state="training">
      <TrainingStage weapon={null} outfit={equippedLook(c)} label={T.scene(s.layer, s.layers, Math.floor((have / s.need) * 100))}
        rock={{ layer: s.layer, share: have / s.need, everyMs: s.everyMs, sinceMs: Math.max(0, now - Date.parse(a.checkpointAt)) % s.everyMs }} />
      <div className="training-now">
        <div className="activity-head">
          <p className="activity-title"><span className="activity-pulse" aria-hidden="true" />{T.bar(s.layer, s.layers)}</p>
          <RiskBadge level={a.risk} />
        </div>
        <p className="muted">{a.locationNameKo}</p>
        {s.asideKo && <p className="rock-aside">{s.asideKo}</p>}
        <dl className="activity-stats">
          <div><dt>{T.stats.layer}</dt><dd className="num">{fmt(have)}/{fmt(s.need)}</dd></div>
          <div><dt>{T.stats.off}</dt><dd className="num">{duration(left)}</dd></div>
          <div><dt>{T.stats.every}</dt><dd className="num">{T.seconds(s.everyMs / 1000)}</dd></div>
          <div><dt>{T.stats.all}</dt><dd className="num">{duration(left + (s.layers - s.layer) * s.need * s.everyMs)}</dd></div>
        </dl>
        <p className="faint">{T.rule}</p>
      </div>
      <div className="activity-actions">
        <Button icon={<DoorOpen aria-hidden="true" strokeWidth={1.75} />} busy={busy === 'stop'} onClick={() => (have > 0 ? setLeaving(true) : stop())}>{T.stop}</Button>
        <SkipTime minutes={[60]} />
      </div>
      {error && <StatusLine tone="danger" role="alert">{error}</StatusLine>}
      <ConfirmDialog open={leaving} title={T.leave.title} confirmLabel={T.leave.yes} cancelLabel={ko.common.cancel} busy={busy === 'stop'} onCancel={() => setLeaving(false)} onConfirm={stop}>
        <p>{T.leave.body(fmt(have))}</p>
      </ConfirmDialog>
    </div>
  );
}
