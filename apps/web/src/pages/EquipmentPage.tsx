import { useState } from 'react';
import { ko, type InventoryItemView } from '@aincrad/shared';
import { BALANCE, WEAPON_SKILLS } from '@aincrad/game-data/public';
import { useGame } from '../api/GameContext.tsx';
import { api } from '../api/client.ts';
import { Button } from '../components/ui/Button.tsx';
import { EmptyState } from '../components/ui/EmptyState.tsx';
import { Plate } from '../components/ui/Plate.tsx';
import { StatusLine } from '../components/ui/StatusLine.tsx';
import { EquippedAvatar } from '../components/game/AvatarPreview.tsx';
import { WeaponGlyph } from '../components/game/WeaponGlyph.tsx';

export function ItemStats({ it }: { it: InventoryItemView | Omit<InventoryItemView, 'id' | 'quantity' | 'equippedSlot'> }) {
  if (it.weapon) {
    return (
      <span className="item-stats num">
        {ko.weapons[it.weapon.type]} · {ko.equipment.atk} {it.weapon.atk} · {ko.equipment.speed} {(it.weapon.intervalMs / 1000).toFixed(2)}초
        <span className="weapon-condition" data-worn={!it.weapon.durability}>
          <meter min={0} max={BALANCE.weapon.maxDurability} value={it.weapon.durability} aria-label={ko.equipment.durability} />
          {ko.equipment.remaining(it.weapon.durability)}
        </span>
        {!it.weapon.durability && <strong>{ko.equipment.worn}</strong>}
      </span>
    );
  }
  if (it.armor) return <span className="item-stats num">{ko.equipment.def} {it.armor.def}</span>;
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
  const skillInfo = (item: InventoryItemView) => {
    if (!item.weapon) return null;
    const skill = WEAPON_SKILLS[item.weapon.type];
    const prof = c.skills.find((s) => s.skillId === skill.id)?.proficiency ?? 0;
    return <span className="item-stats num">{ko.mastery.equipment(skill.nameKo, prof)}</span>;
  };
  return (
    <div className="page-grid">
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
        {!c.inventory.some((i) => i.equippedSlot === 'weapon') && <StatusLine tone="caution">{ko.hunting.noWeapon}</StatusLine>}
      </Plate>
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
                  <ItemStats it={it} />
                  {skillInfo(it)}
                </span>
                <div className="equip-actions">
                  {repair(it)}
                  <Button size="sm" onClick={() => act(it.id, () => api.equip(it.id))} busy={busy === it.id} disabledReason={locked}>
                    {ko.equipment.equip}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <p className="faint item-note">{ko.equipment.newSkill}</p>
      </Plate>
      {error && <StatusLine tone="danger" role="alert">{error}</StatusLine>}
    </div>
  );
}
