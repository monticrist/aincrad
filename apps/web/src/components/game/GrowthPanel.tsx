import { useEffect, useState } from 'react';
import { useLocation } from 'react-router';
import { ko, type CharacterView } from '@aincrad/shared';
import { useGame } from '../../api/GameContext.tsx';
import { api } from '../../api/client.ts';
import { Plate } from '../ui/Plate.tsx';
import { StatusLine } from '../ui/StatusLine.tsx';
import { LevelUpChoice } from './LevelUpChoice.tsx';

/** The growth that waits to be chosen, the oldest level first. The one place for it: whatever tells of it leads here. */
export function GrowthPanel({ c }: { c: CharacterView }) {
  const { mutate } = useGame();
  const { hash, key } = useLocation();
  const [busy, setBusy] = useState<number | null>(null);
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const choice = c.pendingChoices[0];

  useEffect(() => {
    if (hash === '#growth') document.getElementById('growth')?.scrollIntoView({ block: 'start' });
  }, [hash, key]);

  if (!choice) return null;
  const choose = async (i: number) => {
    setBusy(i);
    const err = await mutate(() => api.chooseGrowth(choice.id, i));
    setBusy(null);
    setMsg(err ? { tone: 'danger', text: (ko.errors as Record<string, string>)[err] ?? ko.errors.generic } : { tone: 'success', text: ko.levelUp.chosen });
  };
  return (
    <Plate
      id="growth"
      title={ko.levelUp.title}
      tone="caution"
      meta={<span className="num">{ko.levelUp.pending(c.pendingChoices.length)}</span>}
    >
      <p className="muted">{ko.levelUp.explain}</p>
      <LevelUpChoice choice={choice} attributes={c.attributes} onChoose={choose} busyIndex={busy} />
      {msg && <StatusLine tone={msg.tone} role="status">{msg.text}</StatusLine>}
    </Plate>
  );
}
