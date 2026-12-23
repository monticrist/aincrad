import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router';
import {
  ko, type AuctionView, type CreateInfoListingRequest, type InfoListingView, type InfoPurchaseResult, type MarketResponse,
} from '@aincrad/shared';
import { useGame } from '../api/GameContext.tsx';
import { api, ApiFailure } from '../api/client.ts';
import { MapKnowledgeGrid, MonsterKnowledgeGrid } from '../components/game/Knowledge.tsx';
import { Button } from '../components/ui/Button.tsx';
import { EmptyState, Skeleton } from '../components/ui/EmptyState.tsx';
import { Plate } from '../components/ui/Plate.tsx';
import { StatusLine } from '../components/ui/StatusLine.tsx';
import { duration, fmt } from '../lib/format.ts';

const m = ko.market;
const errText = (code: string) => (ko.errors as Record<string, string>)[code] ?? ko.errors.generic;
type Tab = 'items' | 'info' | 'mine';
type Msg = { tone: 'success' | 'danger'; text: string } | null;

export function MarketPage() {
  const { refresh } = useGame();
  const [data, setData] = useState<MarketResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { hash } = useLocation();
  const [tab, setTab] = useState<Tab>(hash === '#info' ? 'info' : 'items');
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const [purchase, setPurchase] = useState<InfoPurchaseResult | null>(null);

  const load = useCallback(() => {
    setError(null);
    api.market().then(setData, (e) => setError(e instanceof ApiFailure ? e.code : 'generic'));
  }, []);
  useEffect(load, [load]);

  /** Runs a market action that returns a fresh market view, then refreshes Col and inventory. */
  const run = async (key: string, fn: () => Promise<MarketResponse>, ok: string) => {
    setBusy(key);
    setMsg(null);
    try {
      setData(await fn());
      setMsg({ tone: 'success', text: ok });
      void refresh();
    } catch (e) {
      setMsg({ tone: 'danger', text: errText(e instanceof ApiFailure ? e.code : 'generic') });
    } finally {
      setBusy(null);
    }
  };
  const buyInfo = async (id: string) => {
    setBusy(`buy-${id}`);
    setMsg(null);
    setPurchase(null);
    try {
      const r = await api.buyInfo(id);
      setData(r.market);
      setPurchase(r.result);
      setMsg({ tone: 'success', text: m.bought(r.result.newFragments, r.result.upgraded) });
      void refresh();
    } catch (e) {
      setMsg({ tone: 'danger', text: errText(e instanceof ApiFailure ? e.code : 'generic') });
    } finally {
      setBusy(null);
    }
  };

  if (error && !data) {
    return (
      <Plate title={m.title} headingLevel="h1">
        <StatusLine tone="danger" role="alert">{errText(error)} <Button size="sm" kind="quiet" onClick={load}>{ko.common.retry}</Button></StatusLine>
      </Plate>
    );
  }
  if (!data) return <Skeleton rows={6} />;
  const away = data.inTown ? null : m.notInTown;

  return (
    <div className="mk">
      <Plate id="mk-market" title={m.title} headingLevel="h1" meta={<span className="num">{m.col(fmt(data.col))}</span>}>
        <p className="muted kn-lead">{m.lead}</p>
        {away && <StatusLine tone="caution">{away}</StatusLine>}
        <div className="mk-tabs" role="tablist" aria-label={m.title}>
          {(['items', 'info', 'mine'] as const).map((t) => (
            <button
              key={t} type="button" role="tab" id={`mk-tab-${t}`} aria-controls={`mk-panel-${t}`} aria-selected={tab === t}
              className="mk-tab" onClick={() => { setTab(t); setMsg(null); setPurchase(null); }}
            >
              {m.tabs[t]}
            </button>
          ))}
        </div>
        {msg && <StatusLine tone={msg.tone} role={msg.tone === 'danger' ? 'alert' : 'status'}>{msg.text}</StatusLine>}
      </Plate>

      <div role="tabpanel" id={`mk-panel-${tab}`} aria-labelledby={`mk-tab-${tab}`} className="mk-panel">
        {tab === 'items' && (
          <div className="mk-grid">
            <Plate id="mk-auctions" title={m.auctions} flush>
              {data.auctions.length === 0 ? <EmptyState>{m.noAuctions}</EmptyState> : (
                <ul className="mk-list">
                  {data.auctions.map((a) => (
                    <AuctionRow key={a.id} a={a} busy={busy} away={away} col={data.col}
                      onBid={(amount) => run(`bid-${a.id}`, () => api.bid(a.id, amount), m.bidPlaced)}
                      onBuyout={() => run(`bo-${a.id}`, () => api.buyout(a.id), m.bidPlaced)} />
                  ))}
                </ul>
              )}
              <p className="faint mk-note">{m.escrowNote}</p>
            </Plate>
            <ListItemForm data={data} away={away} busy={busy === 'list'}
              onSubmit={(req) => run('list', () => api.createAuction(req), m.listed)} />
          </div>
        )}

        {tab === 'info' && (
          <div className="mk-grid">
            <div className="mk-col">
              <Plate id="mk-info-listings" title={m.infoListings} flush>
                {data.infoListings.length === 0 ? <EmptyState>{m.noInfo}</EmptyState> : (
                  <ul className="mk-list">
                    {data.infoListings.map((l) => (
                      <InfoRow key={l.id} l={l} busy={busy === `buy-${l.id}`} away={away} col={data.col} onBuy={() => buyInfo(l.id)} />
                    ))}
                  </ul>
                )}
                <p className="faint mk-note">{m.noPreview} {m.tradedCap}</p>
              </Plate>
              {purchase && (purchase.monster || purchase.area || purchase.quest) && (
                <Plate id="purchase-result" title={m.changedSlots}>
                  {purchase.monster && <MonsterKnowledgeGrid monster={purchase.monster} changed={new Set(purchase.changed)} />}
                  {purchase.area && <MapKnowledgeGrid area={purchase.area} changed={new Set(purchase.changed)} />}
                  {purchase.quest && <>
                    <p><strong>{purchase.quest.nameKo}</strong> · <Link to="/quests">{ko.quest.story.open}</Link></p>
                    <ul className="kn-effects">{purchase.quest.lines.map((line) => <li key={line}>{line}</li>)}</ul>
                  </>}
                </Plate>
              )}
            </div>
            <SellInfoForm data={data} away={away} busy={busy === 'sell-info'}
              onSubmit={(req) => run('sell-info', () => api.createInfoListing(req), m.infoListed)} />
          </div>
        )}

        {tab === 'mine' && (
          <div className="mk-grid">
            <Plate id="mk-my-auctions" title={m.myAuctions} flush>
              {data.myAuctions.length === 0 ? <EmptyState>{m.noMyAuctions}</EmptyState> : (
                <ul className="mk-list">
                  {data.myAuctions.map((a) => (
                    <AuctionRow key={a.id} a={a} busy={busy} away={away} col={data.col}
                      onCancel={() => run(`cancel-${a.id}`, () => api.cancelAuction(a.id), m.cancelled)} />
                  ))}
                </ul>
              )}
            </Plate>
            <Plate id="mk-my-info" title={m.listInfo} flush>
              {data.myInfoListings.length === 0 ? <EmptyState>{m.noInfo}</EmptyState> : (
                <ul className="mk-list">
                  {data.myInfoListings.map((l) => (
                    <li key={l.id} className="mk-row">
                      <div className="mk-main">
                        <strong>{l.subjectKo}</strong>
                        <span className="faint num">{m.fragmentsN(l.offered)} · {m.col(fmt(l.price))} · {m.sales(l.sales)}</span>
                      </div>
                      <div className="mk-side">
                        <Button size="sm" kind="quiet" busy={busy === `close-${l.id}`}
                          onClick={() => run(`close-${l.id}`, () => api.closeInfo(l.id), m.closed)}>{m.close}</Button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Plate>
          </div>
        )}
      </div>
    </div>
  );
}

function Remaining({ endsAt }: { endsAt: string }) {
  const { now } = useGame();
  const left = new Date(endsAt).getTime() - now;
  return <span className="num">{left <= 0 ? m.ended : duration(left)}</span>;
}

function AuctionRow({ a, busy, away, col, onBid, onBuyout, onCancel }: {
  a: AuctionView; busy: string | null; away: string | null; col: number;
  onBid?: (amount: number) => void; onBuyout?: () => void; onCancel?: () => void;
}) {
  const [amount, setAmount] = useState(a.minBid);
  useEffect(() => setAmount(a.minBid), [a.minBid]);
  const open = a.status === 'open';
  const bidWhy = away ?? (a.leading ? m.leading : amount < a.minBid ? m.minBid(fmt(a.minBid)) : amount > col ? ko.errors.insufficient_col : null);
  return (
    <li className="mk-row">
      <div className="mk-main">
        <strong>{a.item.nameKo}{a.item.weapon && ' · ' + ko.equipment.remaining(a.item.weapon.durability)}{a.quantity > 1 && <span className="num"> ×{fmt(a.quantity)}</span>}</strong>
        <span className="faint">{m.seller} {a.sellerName}</span>
        <dl className="mk-facts">
          <div><dt>{a.currentBid === null ? m.startPrice : m.currentBid}</dt><dd className="num">{m.col(fmt(a.currentBid ?? a.startPrice))}</dd></div>
          {a.buyoutPrice !== null && <div><dt>{m.buyout}</dt><dd className="num">{m.col(fmt(a.buyoutPrice))}</dd></div>}
          <div><dt>{m.bids(a.bids)}</dt><dd>{open ? <Remaining endsAt={a.endsAt} /> : m.status[a.status]}</dd></div>
        </dl>
        {a.leading && <span className="chip" data-on="">{m.leading}</span>}
      </div>
      {open && (onBid || onCancel) && (
        <div className="mk-side">
          {onBid && (
            <>
              <label className="mk-bid">
                <span className="faint">{m.bidAmount}</span>
                <input className="input" type="number" inputMode="numeric" min={a.minBid} step={1} value={amount}
                  onChange={(e) => setAmount(Math.max(0, Math.floor(Number(e.target.value) || 0)))} />
              </label>
              <Button size="sm" busy={busy === `bid-${a.id}`} disabledReason={bidWhy} onClick={() => onBid(amount)}>{m.bid}</Button>
              {a.buyoutPrice !== null && onBuyout && (
                <Button size="sm" kind="quiet" busy={busy === `bo-${a.id}`}
                  disabledReason={away ?? (a.buyoutPrice > col ? ko.errors.insufficient_col : null)} onClick={onBuyout}>
                  {m.buyNow}
                </Button>
              )}
            </>
          )}
          {onCancel && a.mine && (
            <Button size="sm" kind="quiet" busy={busy === `cancel-${a.id}`} disabledReason={a.bids > 0 ? ko.errors.auction_has_bids : null} onClick={onCancel}>
              {m.cancel}
            </Button>
          )}
        </div>
      )}
    </li>
  );
}

/** Listing with the buyer's comparison: offered N, already known K, new N−K. Contents are never previewed. */
function InfoRow({ l, busy, away, col, onBuy }: { l: InfoListingView; busy: boolean; away: string | null; col: number; onBuy: () => void }) {
  const nothing = l.newCount === 0 && l.upgrades === 0;
  const why = l.purchased ? m.purchased : nothing ? m.allKnown : away ?? (l.price > col ? ko.errors.insufficient_col : null);
  return (
    <li className="mk-row">
      <div className="mk-main">
        <strong>{l.subjectKo}</strong>
        <span className="faint">{m.seller} {l.sellerName} · {m.sales(l.sales)}</span>
        <dl className="mk-compare" aria-label={m.genuinelyNew}>
          <div><dt>{m.offered}</dt><dd className="num">{l.offered}</dd></div>
          <div><dt>{m.alreadyKnown}</dt><dd className="num">{l.alreadyKnown}</dd></div>
          <div data-emph=""><dt>{m.genuinelyNew}</dt><dd className="num">{l.newCount}</dd></div>
        </dl>
        {l.upgrades > 0 && <span className="faint">{m.upgrades(l.upgrades)}</span>}
      </div>
      <div className="mk-side">
        <span className="mk-pricebox">
          <span className="num mk-price">{m.col(fmt(l.price))}</span>
          {l.pricePerNew !== null && <span className="faint num">{m.perNew(fmt(l.pricePerNew))}</span>}
        </span>
        <Button size="sm" busy={busy} disabledReason={why} onClick={onBuy}>{m.buyInfo}</Button>
      </div>
    </li>
  );
}

function ListItemForm({ data, away, busy, onSubmit }: {
  data: MarketResponse; away: string | null; busy: boolean;
  onSubmit: (req: { inventoryItemId: string; quantity: number; startPrice: number; buyoutPrice: number | null; hours: 1 | 6 | 24 }) => void;
}) {
  const [itemId, setItemId] = useState('');
  const [qty, setQty] = useState(1);
  const [start, setStart] = useState(10);
  const [buyout, setBuyout] = useState<number | ''>('');
  const [hours, setHours] = useState<1 | 6 | 24>(6);
  const item = data.sellableItems.find((i) => i.id === itemId) ?? data.sellableItems[0];
  useEffect(() => setQty((q) => Math.min(q, item?.quantity ?? 1)), [item]);
  const why = away ?? (!item ? m.noSellable : buyout !== '' && buyout < start ? m.buyoutBelowStart : null);
  return (
    <Plate id="mk-list-item" title={m.listItem}>
      {data.sellableItems.length === 0 ? <EmptyState>{m.noSellable}</EmptyState> : (
        <form className="mk-form" onSubmit={(e) => { e.preventDefault(); if (item) onSubmit({ inventoryItemId: item.id, quantity: qty, startPrice: start, buyoutPrice: buyout === '' ? null : buyout, hours }); }}>
          <label><span>{m.item}</span>
            <select className="select" value={item?.id ?? ''} onChange={(e) => setItemId(e.target.value)}>
              {data.sellableItems.map((i) => <option key={i.id} value={i.id}>{i.nameKo}{i.weapon && ' · ' + ko.equipment.remaining(i.weapon.durability)}{i.quantity > 1 ? ` ×${i.quantity}` : ''}</option>)}
            </select>
          </label>
          <label><span>{m.quantity}</span>
            <input className="input" type="number" min={1} max={item?.quantity ?? 1} value={qty} onChange={(e) => setQty(Math.max(1, Math.min(item?.quantity ?? 1, Math.floor(Number(e.target.value) || 1))))} />
          </label>
          <label><span>{m.startPrice}</span>
            <input className="input" type="number" min={1} value={start} onChange={(e) => setStart(Math.max(1, Math.floor(Number(e.target.value) || 1)))} />
          </label>
          <label><span>{m.buyout}</span>
            <input className="input" type="number" min={1} placeholder={m.noBuyout} value={buyout} onChange={(e) => setBuyout(e.target.value === '' ? '' : Math.max(1, Math.floor(Number(e.target.value) || 1)))} />
          </label>
          <label><span>{m.hours}</span>
            <select className="select" value={hours} onChange={(e) => setHours(Number(e.target.value) as 1 | 6 | 24)}>
              {([1, 6, 24] as const).map((h) => <option key={h} value={h}>{m.hoursOpt(h)}</option>)}
            </select>
          </label>
          <p className="faint">{m.feeNote(Math.round(data.fees.auction * 100))}</p>
          <Button kind="primary" type="submit" busy={busy} disabledReason={why}>{m.list}</Button>
        </form>
      )}
    </Plate>
  );
}

function SellInfoForm({ data, away, busy, onSubmit }: {
  data: MarketResponse; away: string | null; busy: boolean;
  onSubmit: (req: CreateInfoListingRequest) => void;
}) {
  const [key, setKey] = useState('');
  const [price, setPrice] = useState(20);
  const subject = data.sellableSubjects.find((s) => `${s.kind}:${s.id}` === key) ?? data.sellableSubjects[0];
  return (
    <Plate id="mk-sell-info" title={m.listInfo}>
      {data.sellableSubjects.length === 0 ? <EmptyState>{m.noSubjects}</EmptyState> : (
        <form className="mk-form" onSubmit={(e) => { e.preventDefault(); if (subject) onSubmit({ subjectKind: subject.kind, subjectId: subject.id, price }); }}>
          <label><span>{m.subject}</span>
            <select className="select" value={subject ? `${subject.kind}:${subject.id}` : ''} onChange={(e) => setKey(e.target.value)}>
              {data.sellableSubjects.map((s) => (
                <option key={`${s.kind}:${s.id}`} value={`${s.kind}:${s.id}`}>
                  {s.nameKo} {s.kind === 'area' ? m.mapInfo : s.kind === 'quest' ? m.storyInfo : m.monsterInfo} · {m.fragmentsN(s.fragments)}
                </option>
              ))}
            </select>
          </label>
          <label><span>{m.price}</span>
            <input className="input" type="number" min={1} value={price} onChange={(e) => setPrice(Math.max(1, Math.floor(Number(e.target.value) || 1)))} />
          </label>
          <p className="faint">{m.infoNote} {m.feeNote(Math.round(data.fees.info * 100))}</p>
          <Button kind="primary" type="submit" busy={busy} disabledReason={away}>{m.sell}</Button>
        </form>
      )}
    </Plate>
  );
}
