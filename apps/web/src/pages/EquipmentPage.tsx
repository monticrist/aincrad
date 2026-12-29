import { useState } from 'react';
import { Link } from 'react-router';
import { ko, type InventoryItemView } from '@aincrad/shared';
import { BALANCE, WEAPON_SKILLS } from '@aincrad/game-data/public';
import { useGame } from '../api/GameContext.tsx';
import { api } from '../api/client.ts';
import { Button } from '../components/ui/Button.tsx';
import { EmptyState } from '../components/ui/EmptyState.tsx';
import { Board } from '../components/ui/Board.tsx';
import { Plate } from '../components/ui/Plate.tsx';
import { StatusLine } from '../components/ui/StatusLine.tsx';
import { EquippedAvatar } from '../components/game/AvatarPreview.tsx';
import { WeaponGlyph } from '../components/game/WeaponGlyph.tsx';
import { BasicWeapon } from '../components/game/HuntStatus.tsx';
import { weaponless } from '../lib/policy.ts';

type Item = Omit<InventoryItemView, 'id' | 'quantity' | 'equippedSlot'>;

/** Why this cannot be put on yet, or null. The server decides; this says it beforehand. */
export const levelShort = (it: Item, level: number) => (it.gear && level < it.gear.level ? ko.equipment.needLevel(it.gear.level) : null);

/** `bag`: what the character owns, to compare with what is worn (weapons only with their own kind: others swing at another pace). */
export function ItemStats({ it, bag }: { it: InventoryItemView | Item; bag?: InventoryItemView[] }) {
  const worn = bag?.find((i) => i.equippedSlot === it.kind);
  const than = !worn || ('equippedSlot' in it && it.equippedSlot) ? null
    : it.weapon ? (it.weapon.type === worn.weapon?.type ? Math.round((it.weapon.atk - worn.weapon.atk) * 10) / 10 : null)
      : it.armor && worn.armor ? it.armor.def - worn.armor.def : null;
  const note = <>
    {than !== null && <> ({ko.equipment.than(than)})</>}
    {it.gear && it.gear.level > 1 && <> · {ko.equipment.needLevel(it.gear.level)}</>}
  </>;
  if (it.weapon) {
    return (
      <span className="item-stats num">
        {ko.weapons[it.weapon.type]} · {ko.equipment.atk} {Math.round(it.weapon.atk * 10) / 10}{note} · {ko.equipment.speed} {(it.weapon.intervalMs / 1000).toFixed(2)}초
        {/* what lies in a shop is new */}
        {'id' in it && <span className="weapon-condition" data-worn={!it.weapon.durability}>
          <meter min={0} max={BALANCE.weapon.maxDurability} value={it.weapon.durability} aria-label={ko.equipment.durability} />
          {ko.equipment.remaining(it.weapon.durability)}
        </span>}
        {!it.weapon.durability && <strong>{ko.equipment.worn}</strong>}
      </span>
    );
  }
  if (it.armor) return <span className="item-stats num">{ko.equipment.def} {it.armor.def}{note}</span>;
  return null;
}

export function EquipmentPage() {
  const { data, mutate } = useGame();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const c = data?.character;
  if (!c) return null;
  const locked = c.activity?.type === 'hunting' ? ko.equipment.lockedWhileHunting : data?.battleId ? ko.equipment.lockedWhileFighting : null;
  const act = async (key: string, fn: () => ReturnType<typeof api.dashboard>) => {
    setBusy(key);
    setError(null);
    const err = await mutate(fn);
    setBusy(null);
    if (err) setError((ko.errors as Record<string, string>)[err] ?? ko.errors.generic);
  };
  const slots = [['weapon', ko.equipment.weapon], ['armor', ko.equipment.armor]] as const;
  const spare = c.inventory.filter((i) => (i.kind === 'weapon' || i.kind === 'armor') && !i.equippedSlot);
  const repair = (it: InventoryItemView) => it.weapon && it.weapon.durability < BALANCE.weapon.maxDurability && (
    <Button size="sm" kind="secondary" busy={busy === 'repair-' + it.id} disabledReason={locked}
      onClick={() => act('repair-' + it.id, () => api.repair(it.id))}>{ko.equipment.repair}</Button>
  );
  const enhance = (it: InventoryItemView) => it.enhance && <Link className="btn" data-size="sm" to={`/skills?view=workshop&enhance=${it.id}`}>{ko.equipment.enhance}</Link>;
  const skillInfo = (item: InventoryItemView) => {
    if (!item.weapon) return null;
    const skill = WEAPON_SKILLS[item.weapon.type];
    const prof = c.skills.find((s) => s.skillId === skill.id)?.proficiency ?? 0;
    return <span className="item-stats num">{ko.mastery.equipment(skill.nameKo, prof)}</span>;
  };
  return (
    <Board className="equip" sideLabel={ko.equipment.owned} side={
      <div className="board-card">
      <Plate title={ko.equipment.owned} flush>
        {spare.length === 0 ? (
          <EmptyState>{ko.equipment.noOthers}</EmptyState>
        ) : (
          <ul className="item-list">
            {spare.map((it) => (
              <li key={it.id} className="item-row">
                <span className="item-main">
                  <strong>{it.nameKo}</strong>
                  <span className="faint">{ko.inventory.kinds[it.kind]}</span>
                  <ItemStats it={it} bag={c.inventory} />
                  {skillInfo(it)}
                </span>
                <div className="equip-actions">
                  {repair(it)}
                  {enhance(it)}
                  <Button size="sm" onClick={() => act(it.id, () => api.equip(it.id))} busy={busy === it.id} disabledReason={locked ?? levelShort(it, c.level)}>
                    {ko.equipment.equip}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <p className="faint item-note">{ko.equipment.newSkill}</p>
      </Plate>
      </div>
    }>
      {error && <StatusLine tone="danger" role="alert">{error}</StatusLine>}
      <div className="view-panel">
      <Plate title={ko.equipment.title} headingLevel="h1">
        {locked && <StatusLine tone="caution">{locked}</StatusLine>}
        <div className="equip-profile">
          <EquippedAvatar key={c.id} character={c} />
          <ul className="equip-slots">
            {slots.map(([slot, label]) => {
              const it = c.inventory.find((i) => i.equippedSlot === slot);
              return (
                <li key={slot} className="equip-slot">
                  <span className="equip-slot-label faint">{label}</span>
                  {it ? (
                    <>
                      <span className="equip-item">
                        {it.weapon && <WeaponGlyph weapon={it.weapon.type} size={32} />}
                        <span><strong>{it.nameKo}</strong><ItemStats it={it} />{skillInfo(it)}</span>
                      </span>
                      <div className="equip-actions">
                        {repair(it)}
                        {enhance(it)}
                        <Button size="sm" kind="quiet" onClick={() => act(slot, () => api.unequip(slot))} busy={busy === slot} disabledReason={locked}>
                          {ko.equipment.unequip}
                        </Button>
                      </div>
                    </>
                  ) : (
                    <span className="muted">{ko.equipment.none}</span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
        <p className="muted item-note">{ko.equipment.clashRule}</p>
        {weaponless(c) && !locked ? <BasicWeapon /> : !c.inventory.some((i) => i.equippedSlot === 'weapon') && <StatusLine tone="caution">{ko.hunting.noWeapon}</StatusLine>}
      </Plate>
      </div>
    </Board>
  );
}
