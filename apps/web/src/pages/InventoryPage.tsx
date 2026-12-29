import { useEffect, useState } from 'react';
import { ko, type ShopResponse } from '@aincrad/shared';
import { useGame } from '../api/GameContext.tsx';
import { api, ApiFailure } from '../api/client.ts';
import { Button } from '../components/ui/Button.tsx';
import { FloorPicker } from '../components/game/FloorPicker.tsx';
import { InventoryMenu } from '../components/game/InventoryMenu.tsx';
import { TownNow } from '../components/game/WorldNews.tsx';
import { Skeleton } from '../components/ui/EmptyState.tsx';
import { Board } from '../components/ui/Board.tsx';
import { Plate } from '../components/ui/Plate.tsx';
import { ViewPanel, ViewTabs } from '../components/ui/ViewTabs.tsx';
import { StatusLine } from '../components/ui/StatusLine.tsx';
import { fmt } from '../lib/format.ts';
import { useRequest } from '../lib/request.ts';
import { useView } from '../lib/view.ts';
import { ItemStats } from './EquipmentPage.tsx';

const errText = (code: string) => (ko.errors as Record<string, string>)[code] ?? ko.errors.generic;
const VIEWS = ['bag', 'shop'] as const;
const KIND_ORDER = { consumable: 0, weapon: 1, armor: 2, material: 3 } as const;

export function InventoryPage() {
  const { data, mutate, lastUpdated } = useGame();
  const request = useRequest(lastUpdated);
  const [res, setShop] = useState<ShopResponse | null>(null);
  const [shopError, setShopError] = useState<string | null>(null);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [allGear, setAllGear] = useState(false);
  const c = data?.character;
  const [view, open] = useView(VIEWS, (id) => (id.startsWith('shop-') ? 'shop' : VIEWS.find((v) => v === id)), !!c && !!res);
  const town = c?.town.id, step = data?.around?.nextAt;

  // the shop is the one of the town one stands in, at the prices of the hour (A55)
  const [asked, ask] = useState(0);
  useEffect(() => setShop(null), [town]);
  useEffect(() => {
    let live = true;
    setShopError(null);
    api.shop().then((r) => { if (live) setShop(r); }, (e) => { if (live) setShopError(errText(e instanceof ApiFailure ? e.code : 'generic')); });
    return () => { live = false; };
  }, [town, step, asked]);

  if (!c) return null;
  const away = c.activity?.type === 'hunting' ? ko.inventory.shopClosed : null;
  const act = async (key: string, fn: () => ReturnType<typeof api.dashboard>, ok: string) => {
    setBusy(key);
    setMsg(null);
    const err = await mutate(fn);
    request.done(err);
    setBusy(null);
    if (err === 'price_changed' || err === 'not_for_sale') ask((n) => n + 1);
    setMsg(err ? { tone: 'danger', text: err === 'network' && /^[bs]-/.test(key) ? ko.inventory.unanswered : errText(err) } : { tone: 'success', text: ok });
  };
  // of the gear, first what goes with the weapon one fights with; every other kind is a press away
  const mine = c.inventory.find((i) => i.equippedSlot === 'weapon')?.weapon?.type ?? c.startingWeapon;
  const shop = res?.items, fits = (it: ShopResponse['items'][number]) => allGear || !it.weapon || it.weapon.type === mine;
  const on = (shelf: ShopResponse['items'][number]['shelf']) => (shop ?? []).filter((it) => it.shelf === shelf && fits(it));
  // what one uses up on one side, what one wears on the other
  const sides = [
    [
      { id: 'supplies', title: ko.inventory.shopSupplies, items: on('common').filter((it) => !it.gear) },
      { id: 'road', title: ko.inventory.shopRoad, items: on('road') },
    ],
    [
      { id: 'town', title: ko.inventory.shopTown(c.town.nameKo), items: on('town') },
      { id: 'gear', title: ko.inventory.shopFloor(c.floor), items: on('common').filter((it) => it.gear) },
    ],
  ].map((side) => side.filter((x) => x.items.length > 0));
  const items = [...c.inventory].sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.nameKo.localeCompare(b.nameKo, 'ko'));

  return (
    <Board className="inventory">
      <ViewTabs label={ko.nav.inventory} value={view} onChange={(v) => { setMsg(null); open(v); }} tabs={VIEWS.map((id) => ({ id, label: ko.inventory.views[id] }))} />
      {msg && <StatusLine tone={msg.tone} role="status">{msg.text}</StatusLine>}
      <ViewPanel view={view}>
      {view === 'bag' ? <div className="inventory-window"><div className="saom-stage">
        <header><h1>{ko.inventory.title}</h1><span className="num">{fmt(c.col)} {ko.character.col}</span></header>
        <InventoryMenu key={c.id} c={c} items={items} errands={data?.quests?.errands??[]} busy={!!busy} away={away}
          locked={away ?? (data?.battleId ? ko.equipment.lockedWhileFighting : null)}
          eat={it=>act('eat-'+it.id,()=>api.life({kind:'eat',id:it.itemId}),it.nameKo+' \uC2DD\uC0AC \uC644\uB8CC')}
          sell={it=>act(`s-${it.id}`,()=>api.sell(it.id,it.quantity,request.name(`s-${it.id}-${it.quantity}`)),ko.inventory.sold(it.nameKo,it.quantity))}
          equip={it=>act(it.id,()=>it.equippedSlot?api.unequip(it.equippedSlot):api.equip(it.id),
            it.nameKo+(it.equippedSlot?' 장착을 해제했습니다.':' 장착을 완료했습니다.'))}/>
      </div></div> : (
      <Plate id="shop" title={ko.inventory.shop(c.town.nameKo)} headingLevel="h1" meta={<><span className="num shop-col">{fmt(c.col)} {ko.character.col}</span><FloorPicker titled /></>} flush>
        <p className="muted item-note">{ko.inventory.shopNote}</p>
        {res?.now && <p className="item-note hloc-facts"><TownNow at={res.now} /></p>}
        {away && <div className="item-note"><StatusLine tone="caution">{away}</StatusLine></div>}
        {shopError ? (
          <div className="item-note"><StatusLine tone="danger" role="alert">{shopError}</StatusLine></div>
        ) : !shop ? (
          <div className="item-note"><Skeleton rows={4} /></div>
        ) : (
          <div className="shop-shelves">{sides.map((side, i) => <div key={i} className="shop-side">
            {i === 1 && (
              <div className="shop-filter" role="group" aria-label={ko.inventory.gearShown}>
                {[false, true].map((all) => (
                  <button key={String(all)} type="button" className="chip-btn" aria-pressed={allGear === all} onClick={() => setAllGear(all)}>
                    {all ? ko.inventory.gearAll : ko.inventory.gearMine}
                  </button>
                ))}
              </div>
            )}
            {side.map((shelf) => (
            <section key={shelf.id} aria-labelledby={`shop-${shelf.id}`}>
              <h3 id={`shop-${shelf.id}`} className="shop-shelf">{shelf.title}</h3>
              {shelf.id === 'road' && <p className="muted item-note">{ko.inventory.shopRoadNote}</p>}
              <ul className="item-list">
                {shelf.items.map((it) => {
                  const stack = it.kind === 'consumable';
                  const n = stack ? qty[it.itemId] ?? 1 : 1;
                  const cost = it.price * n;
                  const have = c.inventory.reduce((sum, i) => sum + (i.itemId === it.itemId ? i.quantity : 0), 0);
                  return (
                    <li key={it.itemId} className="item-row">
                      <span className="item-main">
                        <strong>{it.nameKo}</strong>
                        <span className="faint">{ko.inventory.kinds[it.kind]}</span>
                        {have > 0 && <span className="item-qty num">{ko.inventory.owned(have)}</span>}
                        <ItemStats it={it} bag={c.inventory} />
                        <span className="item-desc muted">{it.descKo}</span>
                      </span>
                      <span className="item-side">
                        <span className="num">{ko.inventory.price(it.price)}{it.usual !== undefined && <span className="faint"> · {ko.inventory.usual(it.usual)}</span>}</span>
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
                          onClick={() => act(`b-${it.itemId}`, () => api.buy(it.itemId, n, it.price, request.name(`b-${it.itemId}-${n}`)), ko.inventory.bought(it.nameKo, n))}
                        >
                          {ko.inventory.buy}
                        </Button>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
            ))}
          </div>)}</div>
        )}
      </Plate>)}
      </ViewPanel>
    </Board>
  );
}
