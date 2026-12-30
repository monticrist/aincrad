import { useState } from 'react';
import { ko, type CharacterView } from '@aincrad/shared';
import { useGame } from '../../api/GameContext.tsx';
import { api } from '../../api/client.ts';
import { Plate } from '../ui/Plate.tsx';
import { StatusLine } from '../ui/StatusLine.tsx';
import { LevelUpChoice } from './LevelUpChoice.tsx';
import { WayChoice } from './Ways.tsx';
import { wayName } from '../../lib/ways.ts';

/** The growth that waits to be chosen, the oldest level first. The one place for it: whatever tells of it leads here. `says`: what is said to it. */
export function GrowthPanel({ c, says }: { c: CharacterView; says?: string | null }) {
  const { mutate } = useGame();
  const [busy, setBusy] = useState<number | null>(null);
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const choice = c.pendingChoices[0];

  if (!choice) return null;
  const way = choice.way;
  const choose = async (i: number) => {
    setBusy(i);
    const err = await mutate(() => api.chooseGrowth(choice.id, i));
    setBusy(null);
    setMsg(err ? { tone: 'danger', text: (ko.errors as Record<string, string>)[err] ?? ko.errors.generic } : { tone: 'success', text: way ? ko.ways.taken(wayName(way.offer[i]!)) : ko.levelUp.chosen });
  };
  return (
    <Plate
      id="growth"
      title={way ? ko.ways.title : ko.levelUp.title}
      tone="caution"
      meta={<span className="num">{ko.levelUp.pending(c.pendingChoices.length)}</span>}
    >
      {says ? <p className="story-text">{says}</p> : <p className="muted">{way ? ko.ways.explain : ko.levelUp.explain}</p>}
      {way ? <WayChoice key={choice.id} level={choice.level} now={c.level} way={way} onChoose={choose} busy={busy !== null} />
        : <LevelUpChoice choice={choice} attributes={c.attributes} onChoose={choose} busyIndex={busy} />}
      {msg && <StatusLine tone={msg.tone} role="status">{msg.text}</StatusLine>}
    </Plate>
  );
}
