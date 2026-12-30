import { useState, type ReactNode } from 'react';
import { CakeSlice } from 'lucide-react';
import { activeSkill, BALANCE, enhanceGrowth, enhancePlan, enhanceTries, luckHelps, MATERIAL_LABELS } from '@aincrad/game-data/public';
import { ko, type CharacterView, type InventoryItemView, type LifeAction } from '@aincrad/shared';
import { Button } from '../ui/Button.tsx';
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx';
import { StatusLine } from '../ui/StatusLine.tsx';
import { WeaponGlyph } from './WeaponGlyph.tsx';
import { fmt } from '../../lib/format.ts';

const T = ko.workshop.enhance;
const E = BALANCE.enhance;
const pct = (share: number) => Math.round(share * 100);
/** attack as it is shown everywhere: a tenth is as fine as it gets */
const atk = (n: number) => Math.round(n * 10) / 10;

/** what came of a blow is told under the button: on a phone that is where the tab bar would cover it */
const intoView = (el: HTMLElement | null) => el?.scrollIntoView({ block: 'nearest' });

/**
 * Enhancing a weapon (A51): one weapon, the next level, and all that it costs and risks before the blow falls.
 * Everything here is a rule the player may know; what comes of it only the server says.
 */
export function Anvil({ c, first, away, busy, onStrike, children }: {
  c: CharacterView; first: string | null; away: string | null; busy: boolean; onStrike: (action: LifeAction) => Promise<boolean>;
  /** learning the trade: only for whoever means to do it alone */
  children?: ReactNode;
}) {
  const weapons = c.inventory.filter((i) => i.enhance && i.weapon).sort((a, b) => Number(!!b.equippedSlot) - Number(!!a.equippedSlot));
  const [pick, setPick] = useState(first);
  const smith = c.skills.find((s) => s.skillId === 'smithing');
  const able = !!smith && activeSkill(smith);
  const [by, setBy] = useState<'self' | 'town'>(able ? 'self' : 'town');
  const [extra, setExtra] = useState(false);
  const [asking, ask] = useState(false);
  /** the weapon as it was when the last blow fell: what it is now tells how it went */
  const [struck, setStruck] = useState<InventoryItemView | null>(null);
  const it = weapons.find((w) => w.id === pick) ?? weapons[0];
  if (!it) return <><p className="muted">{T.none}</p>{children}</>;
  const w = it.enhance!, tries = enhanceTries(w.line), left = tries - w.used;
  const prof = smith?.proficiency ?? 0;
  const plan = enhancePlan(w, by === 'self' ? prof : null, extra, c.luck > 0);
  const plain = enhancePlan(w, by === 'self' ? prof : null, extra);
  const stock = (id: string) => c.inventory.find((i) => i.itemId === id)?.quantity ?? 0;
  const missing = plan && Object.entries(plan.inputs).some(([id, n]) => stock(id) < n);
  const reason = away
    ?? (left <= 0 ? T.spent : by === 'self' && !able ? T.notSmith : !plan ? T.beyondTown(E.town.upTo)
      : by === 'self' && prof < plan.need ? T.need(plan.need) : c.col < plan.col ? ko.inventory.notEnoughCol : missing ? T.short : null);
  const strike = async () => {
    ask(false);
    setStruck(null);
    if (await onStrike({ kind: 'enhance', id: it.id, by, extra, used: w.used })) setStruck(it);
  };
  const was = struck?.id === it.id && w.used === struck.enhance!.used + 1 ? struck.enhance!.level : null;
  const now = it.weapon!.atk;
  return <div className="anvil">
    <label className="work-line"><span>{T.weapon}</span>
      <select className="select" value={it.id} onChange={(e) => { setPick(e.target.value); setStruck(null); }}>
        {weapons.map((x) => <option key={x.id} value={x.id}>{x.nameKo}{x.equippedSlot ? ` · ${T.worn}` : ''}</option>)}
      </select>
    </label>
    <div className="anvil-piece">
      <WeaponGlyph weapon={it.weapon!.type} size={56} />
      <div>
        <strong>{it.nameKo}</strong>
        <p className="num">{ko.equipment.atk} {atk(now)}{plan && <> → <b>{atk(now + w.perLevel)}</b> (+{plan.step})</>}</p>
        <div className="anvil-tries" role="img" aria-label={T.tries(left, tries)}>
          {Array.from({ length: tries }, (_, i) => <i key={i} data-state={i < w.level ? 'took' : i < w.used ? 'lost' : 'left'} />)}
        </div>
        <p className="muted num">{T.tries(left, tries)}</p>
      </div>
      {plan && <p className="anvil-chance num" data-risk={plan.drops ? '' : undefined}><span>{T.chance}</span><strong>{pct(plan.chance)}%</strong></p>}
    </div>
    <div className="work-line" role="group" aria-label={T.by}>
      {(['self', 'town'] as const).map((id) => <button key={id} type="button" className="chip-btn" aria-pressed={by === id} onClick={() => setBy(id)}>
        {T.smith[id]}</button>)}
      <label><input type="checkbox" checked={extra} onChange={(e) => setExtra(e.target.checked)} /> {T.extra(pct(E.extra))}</label>
    </div>
    {c.luck > 0 && <StatusLine tone="success">{T.cake.luck(c.luck, pct(E.cake.luck))}{plain && !luckHelps(plain) && `. ${T.cake.full(pct(E.maxChance))}`}</StatusLine>}
    {plan && <dl className="anvil-cost">
      <div><dt>{T.cost}</dt><dd className="num" data-short={c.col < plan.col ? '' : undefined}>{fmt(plan.col)} / {fmt(c.col)} {ko.character.col}</dd></div>
      {Object.entries(plan.inputs).map(([id, n]) => <div key={id}><dt>{MATERIAL_LABELS[id]}</dt>
        <dd className="num" data-short={stock(id) < n ? '' : undefined}>{n} / {fmt(stock(id))}</dd></div>)}
      {by === 'self' && <div><dt>{T.skill}</dt><dd className="num" data-short={prof < plan.need ? '' : undefined}>{plan.need} / {prof.toFixed(1)}
        {able && prof >= plan.need && <> (+{(enhanceGrowth(prof, plan) - prof).toFixed(1)})</>}</dd></div>}
    </dl>}
    {plan && <p className={plan.drops ? 'anvil-risk' : 'muted'}>{plan.drops ? T.missDrops(w.level - 1) : T.miss}</p>}
    <div className="anvil-go">
      <Button kind="primary" busy={busy} disabledReason={reason} onClick={() => (plan?.drops ? ask(true) : void strike())}>
        {plan ? T.strike(plan.step) : T.title}</Button>
    </div>
    {was !== null && <div className="anvil-told" ref={intoView}><StatusLine tone={w.level > was ? 'success' : 'caution'} role="status">
      {w.level > was ? T.took(w.level) : w.level < was ? T.dropped(w.level) : T.missed}</StatusLine></div>}
    {c.luck === 0 && c.town.cake && !away && <div className="anvil-cake">
      <div><strong><CakeSlice aria-hidden="true" strokeWidth={1.75} />{T.cake.title}</strong>
        <p className="muted">{T.cake.does(c.town.nameKo, E.cake.tries, pct(E.cake.luck))}{plain && !luckHelps(plain) && ` ${T.cake.full(pct(E.maxChance))}`}</p></div>
      <Button size="sm" busy={busy} disabledReason={c.col < E.cake.col ? ko.inventory.notEnoughCol : null} onClick={() => void onStrike({ kind: 'cake' })}>{T.cake.order(fmt(E.cake.col))}</Button>
    </div>}
    {by === 'self' && children}
    <p className="muted">{T.rule}</p>
    {plan && <ConfirmDialog open={asking} title={T.confirmTitle(it.nameKo, plan.step)} confirmLabel={T.strike(plan.step)} cancelLabel={ko.common.cancel}
      busy={busy} onConfirm={() => void strike()} onCancel={() => ask(false)}>
      <p>{T.confirm(100 - pct(plan.chance), w.level - 1, left - 1)}</p>
    </ConfirmDialog>}
  </div>;
}
