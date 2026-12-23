import { and, asc, desc, eq, inArray, lte, ne, or, sql } from 'drizzle-orm';
import { BALANCE, HUNTING_AREAS, QUESTS, getHuntingArea, getItem, getMonster, getQuest } from '@aincrad/game-data';
import { questFragment, tradedObservations } from '@aincrad/game-engine';
import {
  ko, type AuctionView, type CreateAuctionRequest, type CreateInfoListingRequest, type InfoListingView,
  type InfoPurchaseResult, type MarketResponse, type SellableSubjectView,
} from '@aincrad/shared';
import type { Db, Tx } from '../db/client.ts';
import { accounts, activities, auctions, characters, infoListings, infoPurchases, inventoryItems } from '../db/schema.ts';
import { GameError } from '../errors.ts';
import { settleAccount } from './activity.ts';
import { addEvent, audit } from './events.ts';
import { findLivingCharacter, lockLivingCharacter } from './characters.ts';
import { grantItem, itemInfo } from './inventory.ts';
import { knowledgeMap, learnTowns, mergeObservations } from './knowledge.ts';
import { areaMapView, monsterView } from './knowledgeViews.ts';

const M = BALANCE.market;
type AuctionRow = typeof auctions.$inferSelect;

const fee = (amount: number, rate: number) => Math.floor(amount * rate);
export const minNextBid = (a: Pick<AuctionRow, 'currentBid' | 'startPrice'>) =>
  a.currentBid === null ? a.startPrice : Math.max(a.currentBid + 1, Math.ceil(a.currentBid * (1 + M.minIncrementRate)));

async function inTown(db: Db | Tx, characterId: string) {
  const [act] = await db.select({ type: activities.type }).from(activities).where(eq(activities.characterId, characterId));
  return act?.type !== 'hunting';
}
async function assertInTown(db: Db | Tx, characterId: string) {
  if (!(await inTown(db, characterId))) throw new GameError('not_in_town');
}

/** Col credit that never fails (refunds, proceeds). Dead characters keep nothing (their Col is zeroed on death). */
async function credit(tx: Tx, characterId: string, amount: number) {
  if (amount <= 0) return;
  await tx.update(characters).set({ col: sql`${characters.col} + ${amount}` })
    .where(and(eq(characters.id, characterId), eq(characters.status, 'alive')));
}
/** Conditional debit: Col never goes negative, even under concurrent requests. */
async function debit(tx: Tx, characterId: string, amount: number) {
  const rows = await tx.update(characters).set({ col: sql`${characters.col} - ${amount}` })
    .where(and(eq(characters.id, characterId), eq(characters.status, 'alive'), sql`${characters.col} >= ${amount}`))
    .returning({ id: characters.id });
  if (rows.length === 0) throw new GameError('insufficient_col');
}

/** Settles one locked auction whose time is up (or that was just bought out). */
async function settleAuction(tx: Tx, a: AuctionRow, at: Date) {
  if (a.bidderCharacterId && a.currentBid !== null) {
    const [buyer] = await tx.select({ status: characters.status }).from(characters).where(eq(characters.id, a.bidderCharacterId));
    // A winner who died meanwhile gets nothing; the sale still completes (completed trades are not reversed).
    if (buyer?.status === 'alive') await grantItem(tx, a.bidderCharacterId, a.itemId, a.quantity, null, a.durability);
    await credit(tx, a.sellerCharacterId, a.currentBid - fee(a.currentBid, M.auctionFeeRate));
    await tx.update(auctions).set({ status: 'sold', settledAt: at }).where(eq(auctions.id, a.id));
    await addEvent(tx, a.sellerCharacterId, 'auction_sold', { itemId: a.itemId, quantity: a.quantity, price: a.currentBid }, at);
    await addEvent(tx, a.bidderCharacterId, 'auction_won', { itemId: a.itemId, quantity: a.quantity, price: a.currentBid }, at);
  } else {
    const [seller] = await tx.select({ status: characters.status }).from(characters).where(eq(characters.id, a.sellerCharacterId));
    if (seller?.status === 'alive') await grantItem(tx, a.sellerCharacterId, a.itemId, a.quantity, null, a.durability);
    await tx.update(auctions).set({ status: 'expired', settledAt: at }).where(eq(auctions.id, a.id));
    await addEvent(tx, a.sellerCharacterId, 'auction_expired', { itemId: a.itemId, quantity: a.quantity }, at);
  }
}

// Settle older activity before acquiring the auction lock. Death may cancel the auction.
async function settleTraders(db: Db, id: string, now: Date) {
  const [a] = await db.select().from(auctions).where(eq(auctions.id, id));
  if (!a || a.status !== 'open') return;
  const at = a.endsAt < now ? a.endsAt : now;
  const ids = a.bidderCharacterId ? [a.sellerCharacterId, a.bidderCharacterId] : [a.sellerCharacterId];
  const owners = await db.select({ account: characters.accountId }).from(characters).where(inArray(characters.id, ids));
  for (const owner of owners) await settleAccount(db, owner.account, at);
}

/** Settles every auction that has ended. Called lazily on market reads and by the background worker. */
export async function settleDueAuctions(db: Db, now: Date) {
  const due = await db.select({ id: auctions.id }).from(auctions)
    .where(and(eq(auctions.status, 'open'), lte(auctions.endsAt, now))).limit(100);
  for (const { id } of due) {
    await settleTraders(db, id, now);
    await db.transaction(async (tx) => {
      const [a] = await tx.select().from(auctions).where(eq(auctions.id, id)).for('update');
      if (a && a.status === 'open' && a.endsAt <= now) await settleAuction(tx, a, now);
    });
  }
  return due.length;
}

export async function createAuction(db: Db, accountId: string, req: CreateAuctionRequest, now: Date) {
  return db.transaction(async (tx) => {
    const ch = await lockLivingCharacter(tx, accountId);
    await assertInTown(tx, ch.id);
    if (req.buyoutPrice !== null && req.buyoutPrice < req.startPrice) throw new GameError('invalid_request');
    const [open] = await tx.select({ n: sql<number>`count(*)::int` }).from(auctions)
      .where(and(eq(auctions.sellerCharacterId, ch.id), eq(auctions.status, 'open')));
    if ((open?.n ?? 0) >= M.maxOpenAuctions) throw new GameError('market_limit');
    const [row] = await tx.select().from(inventoryItems)
      .where(and(eq(inventoryItems.id, req.inventoryItemId), eq(inventoryItems.characterId, ch.id)));
    if (!row) throw new GameError('not_found');
    if (row.equippedSlot) throw new GameError('item_equipped');
    if (req.quantity > row.quantity) throw new GameError('insufficient_items');
    // Escrow: the item leaves the inventory and lives on the auction row until settlement.
    if (row.quantity === req.quantity) await tx.delete(inventoryItems).where(eq(inventoryItems.id, row.id));
    else await tx.update(inventoryItems).set({ quantity: row.quantity - req.quantity }).where(eq(inventoryItems.id, row.id));
    const [a] = await tx.insert(auctions).values({
      sellerCharacterId: ch.id, itemId: row.itemId, durability: row.durability, quantity: req.quantity, startPrice: req.startPrice,
      buyoutPrice: req.buyoutPrice, endsAt: new Date(now.getTime() + req.hours * 3_600_000), createdAt: now,
    }).returning();
    await addEvent(tx, ch.id, 'auction_listed', { itemId: row.itemId, quantity: req.quantity, startPrice: req.startPrice }, now);
    await audit(tx, accountId, 'market.auction.create', { auctionId: a!.id, itemId: row.itemId, quantity: req.quantity });
  });
}

/**
 * Places a bid (or a buyout when `amount` reaches the buyout price). The bid's Col is held in escrow; the previous
 * high bidder is refunded in the same transaction. Lock order: auction row first, then Col updates by character id.
 */
export async function placeBid(db: Db, accountId: string, auctionId: string, amount: number | 'buyout', now: Date) {
  await settleTraders(db, auctionId, now);
  return db.transaction(async (tx) => {
    const ch = await findLivingCharacter(tx, accountId);
    if (!ch) throw new GameError('no_character');
    await assertInTown(tx, ch.id);
    const [a] = await tx.select().from(auctions).where(eq(auctions.id, auctionId)).for('update');
    if (!a) throw new GameError('not_found');
    if (a.status !== 'open' || a.endsAt <= now) throw new GameError('auction_closed');
    if (a.sellerCharacterId === ch.id) throw new GameError('own_listing');
    const bid = amount === 'buyout' ? a.buyoutPrice : amount;
    if (bid === null) throw new GameError('invalid_request');
    const buyout = a.buyoutPrice !== null && bid >= a.buyoutPrice;
    if (!buyout && bid < minNextBid(a)) throw new GameError('bid_too_low');
    const final = buyout ? a.buyoutPrice! : bid;
    const prev = a.bidderCharacterId && a.currentBid !== null ? { id: a.bidderCharacterId, amount: a.currentBid } : null;
    // Character rows are updated in id order to avoid deadlocks between concurrent bids. A refund to the same
    // character (raising one's own bid) goes first, so only the difference needs to be available.
    if (prev && (prev.id === ch.id || prev.id < ch.id)) {
      await credit(tx, prev.id, prev.amount);
      await debit(tx, ch.id, final);
    } else {
      await debit(tx, ch.id, final);
      if (prev) await credit(tx, prev.id, prev.amount);
    }
    const [updated] = await tx.update(auctions)
      .set({ currentBid: final, bidderCharacterId: ch.id, bids: a.bids + 1 })
      .where(eq(auctions.id, a.id)).returning();
    if (prev && prev.id !== ch.id) await addEvent(tx, prev.id, 'auction_outbid', { itemId: a.itemId, refund: prev.amount }, now);
    await audit(tx, accountId, buyout ? 'market.auction.buyout' : 'market.auction.bid', { auctionId: a.id, amount: final });
    if (buyout) await settleAuction(tx, updated!, now);
  });
}

export async function cancelAuction(db: Db, accountId: string, auctionId: string, now: Date) {
  return db.transaction(async (tx) => {
    const ch = await lockLivingCharacter(tx, accountId);
    const [a] = await tx.select().from(auctions).where(eq(auctions.id, auctionId)).for('update');
    if (!a || a.sellerCharacterId !== ch.id) throw new GameError('not_found');
    if (a.status !== 'open') throw new GameError('auction_closed');
    if (a.bids > 0) throw new GameError('auction_has_bids');
    await grantItem(tx, ch.id, a.itemId, a.quantity, null, a.durability);
    await tx.update(auctions).set({ status: 'cancelled', settledAt: now }).where(eq(auctions.id, a.id));
  });
}

/** On death the character's open auctions end: escrowed items are lost with the character, bidders are refunded. */
export async function cancelAuctionsOnDeath(tx: Tx, characterId: string, at: Date) {
  const open = await tx.select().from(auctions)
    .where(and(eq(auctions.sellerCharacterId, characterId), eq(auctions.status, 'open'))).for('update');
  for (const a of open) {
    if (a.bidderCharacterId && a.currentBid !== null) await credit(tx, a.bidderCharacterId, a.currentBid);
    await tx.update(auctions).set({ status: 'cancelled', settledAt: at }).where(eq(auctions.id, a.id));
  }
}

/* ---------------------------------------------------------------- information */

type SubjectKind = InfoListingView['subjectKind'];
const PREFIX: Record<SubjectKind, string> = { monster: 'monster', area: 'map', quest: 'quest' };
const subjectFragmentsPrefix = (kind: SubjectKind, id: string) => `${PREFIX[kind]}:${id}:`;
/** what one must have seen or heard oneself before there is anything to tell about a subject */
const FIRST_FACT = { monster: (id: string) => `monster:${id}:sighted`, quest: questFragment.lead };

/** What a buyer has got to know of a story, by name (A46). */
function storyLines(questId: string, changed: string[]): string[] {
  const q = getQuest(questId)!, L = ko.market.storyLine;
  return changed.map((id) => {
    const [, , kind, name] = id.split(':');
    return kind === 'step' ? L.step(q.steps.find((s) => s.id === name)?.nameKo ?? '') : kind === 'ending' ? L.ending(q.endings?.find((e) => e.id === name)?.nameKo ?? '') : L.lead;
  });
}

export async function createInfoListing(db: Db, accountId: string, req: CreateInfoListingRequest, now: Date) {
  return db.transaction(async (tx) => {
    const ch = await lockLivingCharacter(tx, accountId);
    await assertInTown(tx, ch.id);
    const real = { monster: getMonster, area: getHuntingArea, quest: getQuest }[req.subjectKind](req.subjectId);
    if (!real) throw new GameError('not_found');
    const known = await knowledgeMap(tx, accountId, [subjectFragmentsPrefix(req.subjectKind, req.subjectId)]);
    // Only map cells are sold for an area (not the "visited" marker).
    const fragments = [...known].filter(([id]) => id !== `map:${req.subjectId}:visited`)
      .map(([id, f]) => ({ id, observations: f.observations }));
    if (req.subjectKind !== 'area' && !known.has(FIRST_FACT[req.subjectKind](req.subjectId))) throw new GameError('not_found');
    if (fragments.length === 0) throw new GameError('nothing_to_sell');
    const [open] = await tx.select({ n: sql<number>`count(*)::int` }).from(infoListings)
      .where(and(eq(infoListings.sellerAccountId, accountId), eq(infoListings.status, 'open')));
    if ((open?.n ?? 0) >= M.maxOpenInfoListings) throw new GameError('market_limit');
    const [l] = await tx.insert(infoListings).values({
      sellerAccountId: accountId, subjectKind: req.subjectKind, subjectId: req.subjectId, fragments, price: req.price, createdAt: now,
    }).returning();
    await audit(tx, accountId, 'market.info.create', { listingId: l!.id, subjectKind: req.subjectKind, fragments: fragments.length });
  });
}

export async function closeInfoListing(db: Db, accountId: string, listingId: string) {
  const rows = await db.update(infoListings).set({ status: 'closed' })
    .where(and(eq(infoListings.id, listingId), eq(infoListings.sellerAccountId, accountId), eq(infoListings.status, 'open')))
    .returning({ id: infoListings.id });
  if (rows.length === 0) throw new GameError('not_found');
}

/** Buys a copy of the listed knowledge. Contents are merged (max counts, capped below "verified"). */
export async function buyInfo(db: Db, accountId: string, listingId: string, now: Date): Promise<InfoPurchaseResult> {
  return db.transaction(async (tx) => {
    const ch = await lockLivingCharacter(tx, accountId);
    await assertInTown(tx, ch.id);
    const [l] = await tx.select().from(infoListings).where(eq(infoListings.id, listingId)).for('update');
    if (!l || l.status !== 'open') throw new GameError('not_found');
    if (l.sellerAccountId === accountId) throw new GameError('own_listing');
    const cmp = await compare(tx, accountId, l);
    if (cmp.newCount === 0 && cmp.upgrades === 0) throw new GameError('nothing_new');
    const inserted = await tx.insert(infoPurchases).values({ listingId: l.id, buyerAccountId: accountId, price: l.price, newFragments: cmp.newCount, createdAt: now })
      .onConflictDoNothing().returning({ id: infoPurchases.listingId });
    if (inserted.length === 0) throw new GameError('already_purchased');
    await debit(tx, ch.id, l.price);
    const seller = await findLivingCharacter(tx, l.sellerAccountId);
    if (seller) {
      await credit(tx, seller.id, l.price - fee(l.price, M.infoFeeRate));
      await addEvent(tx, seller.id, 'info_sold', { price: l.price }, now);
    }
    await tx.update(infoListings).set({ sales: l.sales + 1 }).where(eq(infoListings.id, l.id));
    const result = await mergeObservations(
      tx, accountId, Object.fromEntries(l.fragments.map((f) => [f.id, tradedObservations(f.id, f.observations)])), 'trade', now,
    );
    // a map, bought or drawn, shows where its roads lead
    const shown = l.subjectKind === 'area' ? await learnTowns(tx, accountId, getHuntingArea(l.subjectId)!, now) : null;
    await addEvent(tx, ch.id, 'info_bought', { newFragments: result.added, upgraded: result.upgraded, price: l.price }, now);
    for (const id of shown?.changed ?? []) await addEvent(tx, ch.id, 'town_found', { town: id.split(':')[1], by: 'map', areaId: l.subjectId }, now);
    await audit(tx, accountId, 'market.info.buy', { listingId: l.id, price: l.price, added: result.added });
    const known = await knowledgeMap(tx, accountId);
    const [acc] = await tx.select({ seenAt: accounts.knowledgeSeenAt }).from(accounts).where(eq(accounts.id, accountId));
    const seenAt = acc?.seenAt ?? null;
    const mon = l.subjectKind === 'monster' ? getMonster(l.subjectId) : undefined;
    const area = l.subjectKind === 'area' ? getHuntingArea(l.subjectId) : undefined;
    const changed = l.subjectKind === 'quest' ? [] : result.changed.map((id) => {
      if (area) return id.slice(`map:${area.id}:`.length);
      const rest = id.slice(`monster:${l.subjectId}:`.length);
      if (rest === 'sighted') return 'identity';
      if (rest.startsWith('habitat:')) return 'habitat';
      if (rest.startsWith('ability:')) return `ability-${mon!.abilities.findIndex((a) => a.id === rest.slice(8))}`;
      if (rest.startsWith('drop:')) return `drop-${mon!.drops.findIndex((d) => d.itemId === rest.slice(5))}`;
      if (rest.startsWith('affinity:')) return `affinity-${rest.slice(9)}`;
      return rest;
    });
    return {
      newFragments: result.added, upgraded: result.upgraded, changed: [...new Set(changed)],
      monster: mon ? monsterView(mon, known, seenAt) : null,
      area: area ? areaMapView(area, known, seenAt) : null,
      quest: l.subjectKind === 'quest' ? { nameKo: getQuest(l.subjectId)!.nameKo, lines: storyLines(l.subjectId, result.changed) } : null,
    };
  });
}

async function compare(db: Db | Tx, accountId: string, l: typeof infoListings.$inferSelect) {
  const mine = await knowledgeMap(db, accountId, [subjectFragmentsPrefix(l.subjectKind, l.subjectId)]);
  let alreadyKnown = 0;
  let upgrades = 0;
  for (const f of l.fragments) {
    const have = mine.get(f.id);
    if (!have) continue;
    alreadyKnown += 1;
    if (have.observations < tradedObservations(f.id, f.observations)) upgrades += 1;
  }
  return { offered: l.fragments.length, alreadyKnown, newCount: l.fragments.length - alreadyKnown, upgrades, mine };
}

/* ---------------------------------------------------------------- views */

async function sellerNames(db: Db | Tx, characterIds: string[], accountIds: string[]) {
  const byChar = new Map<string, string>();
  const byAccount = new Map<string, string>();
  if (characterIds.length > 0) {
    for (const r of await db.select({ id: characters.id, name: characters.name }).from(characters).where(inArray(characters.id, characterIds))) byChar.set(r.id, r.name);
  }
  if (accountIds.length > 0) {
    for (const r of await db.select({ accountId: characters.accountId, name: characters.name }).from(characters)
      .where(and(inArray(characters.accountId, accountIds), eq(characters.status, 'alive')))) byAccount.set(r.accountId, r.name);
  }
  return { byChar, byAccount };
}

function auctionView(a: AuctionRow, me: string | null, names: Map<string, string>): AuctionView {
  return {
    id: a.id, item: itemInfo(a.itemId, a.durability), quantity: a.quantity, sellerName: names.get(a.sellerCharacterId) ?? '—',
    startPrice: a.startPrice, buyoutPrice: a.buyoutPrice, currentBid: a.currentBid, minBid: minNextBid(a), bids: a.bids,
    endsAt: a.endsAt.toISOString(), status: a.status, mine: a.sellerCharacterId === me, leading: a.bidderCharacterId !== null && a.bidderCharacterId === me,
  };
}

export async function marketView(db: Db, accountId: string, now: Date): Promise<MarketResponse> {
  await settleDueAuctions(db, now);
  const ch = await findLivingCharacter(db, accountId);
  const me = ch?.id ?? null;
  const open = await db.select().from(auctions).where(eq(auctions.status, 'open')).orderBy(asc(auctions.endsAt)).limit(60);
  const mineRows = me
    ? await db.select().from(auctions).where(or(eq(auctions.sellerCharacterId, me), eq(auctions.bidderCharacterId, me)))
      .orderBy(desc(auctions.createdAt)).limit(20)
    : [];
  const listings = await db.select().from(infoListings).where(eq(infoListings.status, 'open')).orderBy(desc(infoListings.createdAt)).limit(60);
  const myListings = await db.select().from(infoListings)
    .where(and(eq(infoListings.sellerAccountId, accountId), ne(infoListings.status, 'closed'))).orderBy(desc(infoListings.createdAt));
  const purchases = await db.select({ id: infoPurchases.listingId }).from(infoPurchases).where(eq(infoPurchases.buyerAccountId, accountId));
  const bought = new Set(purchases.map((p) => p.id));
  const { byChar, byAccount } = await sellerNames(db, [...new Set([...open, ...mineRows].map((a) => a.sellerCharacterId))], [...new Set(listings.map((l) => l.sellerAccountId))]);
  const known = await knowledgeMap(db, accountId);

  const infoView = async (l: typeof infoListings.$inferSelect): Promise<InfoListingView> => {
    const cmp = await compare(db, accountId, l);
    // Never name a monster this account has not sighted, or a story it has not heard of (the listing would leak its existence).
    const met = l.subjectKind !== 'area' && known.has(FIRST_FACT[l.subjectKind](l.subjectId));
    const area = l.subjectKind === 'area' ? getHuntingArea(l.subjectId) : undefined, story = l.subjectKind === 'quest' ? getQuest(l.subjectId) : undefined;
    const subjectKo = l.subjectKind === 'area' ? `${area?.nameKo ?? '?'} ${ko.market.mapInfo}`
      : story ? (met ? `「${story.nameKo}」 ${ko.market.storyInfo}` : ko.market.unknownStory)
        : met ? `${getMonster(l.subjectId)!.nameKo} ${ko.market.monsterInfo}` : ko.market.unknownMonster;
    return {
      id: l.id, subjectKo, subjectKind: l.subjectKind, floor: area?.floor ?? story?.floor ?? getMonster(l.subjectId)?.nativeFloor ?? 1, sellerName: byAccount.get(l.sellerAccountId) ?? ko.market.sellerGone,
      price: l.price, sales: l.sales, createdAt: l.createdAt.toISOString(), mine: l.sellerAccountId === accountId,
      offered: cmp.offered, alreadyKnown: cmp.alreadyKnown, newCount: cmp.newCount, upgrades: cmp.upgrades,
      pricePerNew: cmp.newCount > 0 ? Math.ceil(l.price / cmp.newCount) : null, purchased: bought.has(l.id),
    };
  };

  const sellableSubjects: SellableSubjectView[] = [];
  for (const area of Object.values(HUNTING_AREAS)) {
    const n = [...known.keys()].filter((id) => id.startsWith(`map:${area.id}:`) && id !== `map:${area.id}:visited`).length;
    if (n > 0) sellableSubjects.push({ kind: 'area', id: area.id, nameKo: area.nameKo, fragments: n });
  }
  for (const id of known.keys()) {
    const m = /^monster:([^:]+):sighted$/.exec(id);
    const mon = m ? getMonster(m[1]!) : undefined;
    if (mon) sellableSubjects.push({ kind: 'monster', id: mon.id, nameKo: mon.nameKo, fragments: [...known.keys()].filter((k) => k.startsWith(`monster:${mon.id}:`)).length });
  }
  for (const q of QUESTS) {
    if (known.has(questFragment.lead(q.id))) sellableSubjects.push({ kind: 'quest', id: q.id, nameKo: q.nameKo, fragments: [...known.keys()].filter((k) => k.startsWith(`quest:${q.id}:`)).length });
  }
  const inv = me ? await db.select().from(inventoryItems).where(eq(inventoryItems.characterId, me)) : [];
  return {
    inTown: me ? await inTown(db, me) : false,
    col: ch?.col ?? 0,
    auctions: open.filter((a) => a.sellerCharacterId !== me).map((a) => auctionView(a, me, byChar)),
    myAuctions: mineRows.map((a) => auctionView(a, me, byChar)),
    infoListings: await Promise.all(listings.filter((l) => l.sellerAccountId !== accountId).map(infoView)),
    myInfoListings: await Promise.all(myListings.map(infoView)),
    sellableItems: inv.filter((i) => !i.equippedSlot && getItem(i.itemId)).map((i) => ({ ...itemInfo(i.itemId, i.durability), id: i.id, quantity: i.quantity, equippedSlot: null })),
    sellableSubjects,
    fees: { auction: M.auctionFeeRate, info: M.infoFeeRate },
  };
}
