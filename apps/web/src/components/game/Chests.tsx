import { useState } from 'react';
import { ChevronDown, Lock, Package, PackageOpen } from 'lucide-react';
import { ko, type ChestView, type MapGroundView } from '@aincrad/shared';
import { api } from '../../api/client.ts';
import { useGame } from '../../api/GameContext.tsx';
import { potionsLeft } from '../../lib/policy.ts';
import { useWide } from '../../lib/view.ts';
import { Button } from '../ui/Button.tsx';
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx';
import { StatusLine } from '../ui/StatusLine.tsx';

const C = ko.knowledge.chest;

/** A chest as the map and the list show it: sealed, shut or open. */
export function ChestIcon({ c }: { c: ChestView }) {
  const Icon = c.state === 'open' ? PackageOpen : c.sealed ? Lock : Package;
  return <Icon aria-hidden="true" strokeWidth={1.75} />;
}

/**
 * The chests on the cells one knows of a ground (A68): what was written in those that are open, and what to do about a sealed
 * one. On a narrow page those that are open stand behind the heading, which says how many; one that waits for a decision never does.
 * `onDecided`: the page's own knowledge is asked for again.
 */
export function Chests({ ground, onDecided }: { ground: MapGroundView; onDecided: () => void }) {
  const { data, mutate } = useGame(), a = data?.character?.activity;
  const [asking, setAsking] = useState<ChestView | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const wide = useWide(), [unfolded, setUnfolded] = useState(false);
  if (!ground.chests.length) return null;
  const all = ground.chests.length, opened = ground.chests.filter((c) => c.state === 'open').length, folds = !wide && opened > 0;
  const shown = folds && !unfolded ? ground.chests.filter((c) => c.state !== 'open') : ground.chests;
  /** hunters on this ground now, the character with them; unknown while it is somewhere else */
  const hunters = a?.type === 'hunting' && a.areaId === ground.id ? 1 + a.companions.length : null;
  const decide = async (c: ChestView, go: boolean) => {
    setAsking(null);
    setBusy(true);
    const err = await mutate(() => api.decideChest(c.id, go));
    setBusy(false);
    setError(err);
    if (!err) onDecided();
  };
  return (
    <div className="kn-chests">
      <h3 className="attr-group-title">{folds ? (
        <button type="button" className="sight-open" aria-expanded={unfolded} onClick={() => setUnfolded(!unfolded)}>
          <span>{C.title} <span className="faint">{C.opened(opened, all)}</span></span><ChevronDown aria-hidden="true" strokeWidth={1.75} />
        </button>
      ) : C.title}</h3>
      {shown.length > 0 && <ul>{shown.map((c) => (
        <li key={c.id} data-state={c.state}>
          <ChestIcon c={c} />
          <div>
            <p><strong>{c.nameKo}</strong> <span className="faint">{c.sealed && c.state !== 'open' ? C.sealed[c.state] : C.state[c.state === 'open' ? 'open' : 'shut']}</span></p>
            {c.noteKo && <p className="muted">{c.noteKo}</p>}
            {c.sealed && c.state !== 'open' && data?.character && <>
              {c.state === 'seek' && <p className="muted">{C.seeking}</p>}
              {c.state === 'seek' && potionsLeft(data.character) === 0 && (data.character.huntingPolicy?.potionAt ?? 0) > 0 && <StatusLine tone="caution">{C.noPotions}</StatusLine>}
              <div className="kn-chest-do">
                {c.state === 'seek' ? <Button size="sm" busy={busy} onClick={() => void decide(c, false)}>{C.stop}</Button> : <>
                  <Button size="sm" busy={busy} onClick={() => setAsking(c)}>{C.go}</Button>
                  {c.state === 'shut' && <Button size="sm" kind="quiet" busy={busy} onClick={() => void decide(c, false)}>{C.leave}</Button>}
                </>}
              </div>
            </>}
          </div>
        </li>
      ))}</ul>}
      {error && <StatusLine tone="danger" role="alert">{(ko.errors as Record<string, string>)[error] ?? ko.errors.generic}</StatusLine>}
      <ConfirmDialog open={!!asking} title={C.ask.title} confirmLabel={C.ask.yes} cancelLabel={ko.common.cancel} busy={busy}
        onCancel={() => setAsking(null)} onConfirm={() => asking && void decide(asking, true)}>
        {asking && <>
          <p className="confirm-target"><strong>{asking.nameKo}</strong> <span>{ground.nameKo}</span></p>
          <p>{C.ask.alarm(asking.more ?? 0)}{hunters !== null && ` ${C.ask.now(hunters, hunters + (asking.more ?? 0))}`}</p>
          <p>{C.ask.body}</p>
          <ul className="confirm-list">{C.ask.tips.map((tip) => <li key={tip}>{tip}</li>)}</ul>
          <p className="faint">{ko.hunting.policyNote}</p>
        </>}
      </ConfirmDialog>
    </div>
  );
}
