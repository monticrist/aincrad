import { MEALS } from '@aincrad/game-data/public';
import { useEffect, useState } from 'react';
import { ko, type ShopItemView } from '@aincrad/shared';
import { useGame } from '../api/GameContext.tsx';
import { api, ApiFailure } from '../api/client.ts';
import { Button } from '../components/ui/Button.tsx';
import { EmptyState, Skeleton } from '../components/ui/EmptyState.tsx';
import { Plate } from '../components/ui/Plate.tsx';
import { StatusLine } from '../components/ui/StatusLine.tsx';
import { fmt } from '../lib/format.ts';
import { ItemStats } from './EquipmentPage.tsx';

const errText = (code: string) => (ko.errors as Record<string, string>)[code] ?? ko.errors.generic;
const KIND_ORDER = { consumable: 0, weapon: 1, armor: 2, material: 3 } as const;

export function InventoryPage() {
  const { data, mutate } = useGame();
  const [shop, setShop] = useState<ShopItemView[] | null>(null);
  const [shopError, setShopError] = useState<string | null>(null);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const c = data?.character;

  useEffect(() => {
    api.shop().then((r) => setShop(r.items), (e) => setShopError(errText(e instanceof ApiFailure ? e.code : 'generic')));
  }, []);

  if (!c) return null;
  const away = c.activity?.type === 'hunting' ? ko.inventory.shopClosed : null;
  const act = async (key: string, fn: () => ReturnType<typeof api.dashboard>, ok: string) => {
    setBusy(key);
    setMsg(null);
    const err = await mutate(fn);
    setBusy(null);
    setMsg(err ? { tone: 'danger', text: errText(err) } : { tone: 'success', text: ok });
  };
  const items = [...c.inventory].sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.nameKo.localeCompare(b.nameKo, 'ko'));

  return (
    <div className="inv">
      <Plate title={ko.inventory.title} headingLevel="h1" meta={<span className="num">{fmt(c.col)} {ko.character.col}</span>} flush>
        {items.length === 0 ? (
          <EmptyState>{ko.inventory.empty}</EmptyState>
        ) : (
          <ul className="item-list">
            {items.map((it) => (
              <li key={it.id} className="item-row">
                <span className="item-main">
                  <strong>{it.nameKo}</strong>
                  {it.quantity > 1 && <span className="num item-qty">×{fmt(it.quantity)}</span>}
                  <span className="faint">{ko.inventory.kinds[it.kind]}</span>
                  {it.equippedSlot && <span className="chip" data-on="">{ko.inventory.equipped}</span>}
                  <ItemStats it={it} />
                  <span className="item-desc muted">{it.descKo}</span>
                </span>
                <span className="item-side">
                  <span className="faint num">{ko.inventory.sellPrice(it.sell)}</span>
                  {MEALS.some(m => m.id === it.itemId) && (
                    <Button size="sm" busy={busy === 'eat-' + it.id}
                      disabledReason={away ?? ((c.stress ?? 0) <= 0 ? '스트레스가 없습니다.' : null)}
                      onClick={() => act('eat-' + it.id, () => api.life({ kind: 'eat', id: it.itemId }), it.nameKo + ' 한 끼를 먹었습니다.')}>
                      먹기 · 스트레스 {c.stress ?? 0}
                    </Button>
                  )}
                  {!it.equippedSlot && it.sell > 0 && (
                    <Button
                      size="sm" kind="quiet" busy={busy === `s-${it.id}`} disabledReason={away}
                      onClick={() => act(`s-${it.id}`, () => api.sell(it.id, it.quantity), ko.inventory.sold(it.nameKo, it.quantity))}
                    >
                      {it.quantity > 1 ? ko.inventory.sellAll : ko.inventory.sell}
                    </Button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Plate>
      <Plate title={ko.inventory.shop} flush>
        <p className="muted item-note">{ko.inventory.shopNote}</p>
        {away && <div className="item-note"><StatusLine tone="caution">{away}</StatusLine></div>}
        {shopError ? (
          <div className="item-note"><StatusLine tone="danger" role="alert">{shopError}</StatusLine></div>
        ) : !shop ? (
          <div className="item-note"><Skeleton rows={4} /></div>
        ) : (
          <ul className="item-list">
            {shop.map((it) => {
              const stack = it.kind === 'consumable';
              const n = stack ? qty[it.itemId] ?? 1 : 1;
              const cost = it.price * n;
              return (
                <li key={it.itemId} className="item-row">
                  <span className="item-main">
                    <strong>{it.nameKo}</strong>
                    <span className="faint">{ko.inventory.kinds[it.kind]}</span>
                    <ItemStats it={it} />
                    <span className="item-desc muted">{it.descKo}</span>
                  </span>
                  <span className="item-side">
                    <span className="num">{ko.inventory.price(it.price)}</span>
                    {stack && (
                      <label className="item-qty-field">
                        <span className="sr-only">{it.nameKo} {ko.inventory.quantity}</span>
                        <input
                          type="number" className="input input-sm num" min={1} max={99} value={n}
                          onChange={(e) => setQty({ ...qty, [it.itemId]: Math.max(1, Math.min(99, Number(e.target.value) || 1)) })}
                        />
                      </label>
                    )}
                    <Button
                      size="sm" busy={busy === `b-${it.itemId}`}
                      disabledReason={away ?? (c.col < cost ? ko.inventory.notEnoughCol : null)}
                      onClick={() => act(`b-${it.itemId}`, () => api.buy(it.itemId, n), ko.inventory.bought(it.nameKo, n))}
                    >
                      {ko.inventory.buy}
                    </Button>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </Plate>
      {msg && <div className="inv-msg"><StatusLine tone={msg.tone} role="status">{msg.text}</StatusLine></div>}
    </div>
  );
}
