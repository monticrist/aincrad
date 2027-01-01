import { expect, test, type Page } from '@playwright/test';
import {
  ko, type AuctionView, type InfoListingView, type MyLetterView, type OpenPartyView, type OpenRaidView, type PartyLetterView, type RaidBookingView, type SeekerView,
} from '@aincrad/shared';
import { sidewaysScroll, squeezedText } from './fixtures.ts';
import { bookSoon, climbed, fullParty, fullRaid, get, hunt, post, veteran } from './people.ts';

/**
 * The layout budget of docs/DESIGN.md §9, for a character with months behind it (the fullest pages there are): on a wide screen a
 * page is as high as the window, on a narrow one at most three screens, and what one came to do is on the first of them.
 */
const PAGES: [path: string, act?: RegExp][] = [
  ['/', /^(훈련 시작|사냥터 고르기|성장 고르기)$/], ['/hunting', /^사냥 시작$/], ['/hunting?view=report'], ['/hunting?view=monsters'], ['/hunting#doctrine-swords'],
  ['/character'], ['/character?view=nature'], ['/character#familiarity'], ['/character?view=mastery'],
  // on a phone the technique opens a dialog with the training button
  ['/skills', /단련하기$|^슬랜트/], ['/skills#workshop'], ['/skills?view=workshop&enhance=first', /^\+\d 강화/], ['/equipment', /^(장착|해제)$/], ['/inventory', /^(구입|장착|해제|판매)$/], ['/inventory#shop', /^구입$/],
  ['/inventory?view=shop'], ['/world?view=news'], ['/quests'], ['/quests?view=heard'], ['/quests?view=errands'], ['/quests?view=board'], ['/climb'], ['/world'], ['/world?view=monsters'], ['/world?view=known'],
  ['/party', /^파티 만들기$/], ['/party#party-hire'], ['/raid', /^(레이드 결성|파티 꾸리기)$/], ['/market'], ['/market#info'],
];

/** The works of the towns (A85): beside their list the first of them is open, on a phone one picks one first. */
const works = (page: Page): typeof PAGES[number] => ['/world?view=works', page.viewportSize()!.width >= 1024 ? /콜 내기$/ : /세우는 중|서 있음|낡아서 멈춤/];

async function lookAt(page: Page, pages: typeof PAGES) {
  const { width, height } = page.viewportSize()!;
  for (const [path, act] of pages) {
    await page.goto(path);
    await expect(page.locator('main .board')).toBeVisible();
    await expect(page.locator('main .skeleton')).toHaveCount(0);
    await expect.poll(async () => (await page.evaluate(() => document.documentElement.scrollHeight)) / height,
      { message: `${path}: screens` }).toBeLessThanOrEqual(width >= 1024 ? 1.01 : 3);
    expect(await sidewaysScroll(page), `${path}: scrolls sideways`).toBeLessThanOrEqual(0);
    expect(await squeezedText(page), `${path}: text without room at ${width}px`).toEqual([]);
    if (!act) continue;
    // on the first screen and really to be seen: neither cut off by the column it scrolls in nor under a bar or what is pinned to the foot
    const seen = () => page.evaluate((pattern) => [...document.querySelectorAll('main button, main a')].some((el) => {
      const r = el.getBoundingClientRect();
      return r.height > 0 && new RegExp(pattern).test((el.textContent ?? '').replace(/\s+/g, ' ').trim())
        && [r.top + 3, r.bottom - 3].every((y) => el.contains(document.elementFromPoint(r.left + r.width / 2, y)));
    }), act.source);
    await expect.poll(seen, { message: `${path}: ${act} on the first screen` }).toBe(true);
  }
}

test('every page keeps to the layout budget', async ({ page }) => {
  test.setTimeout(240_000);
  const full = page.viewportSize()!;
  const look = async (pages: typeof PAGES) => {
    await lookAt(page, pages);
    if (full.width !== 1366) return;
    // what such a laptop leaves under the browser's own bars
    await page.setViewportSize({ width: 1366, height: 608 });
    await lookAt(page, pages);
    await page.setViewportSize(full);
  };
  await veteran(page.request, 'Budget');
  // as much going on in the world as there ever is at once
  await post(page.request, '/api/dev/world', {
    going: ['f1-boar-drive', 'f1-crow-bells'], won: ['f1-rockfall'], lost: ['f1-howling'], trader: 'f1-town-of-beginnings', thanks: { id: 'f1-keep-fires', kills: 64 },
    pressure: { 'f1-reed-marsh': 90, 'f1-east-pass': 55, 'f1-barren-terrace': 82 },
  });
  await look([...PAGES, works(page)]);
  // with a way of fighting to choose (A67), wherever it says so
  await post(page.request, '/api/dev/character', { level: 14, grow: true });
  await look([['/character#growth', /^싸움법 고르기/], ['/']]);
  // the same character as the leader of a full party
  await fullParty(page.request, '여섯이 함께');
  const party: typeof PAGES = [['/party', /^함께 사냥하러 가기$/], ['/party?view=people'], ['/party#party-notice'], ['/party?view=hire'], ['/party?view=plans']];
  await look(party);
  // out hunting with all of them: much cannot be done until one is back, and every button says why
  await hunt(page.request, 'f1-horunka-forest');
  await post(page.request, '/api/dev/advance', { minutes: 150, rngState: 4242 });
  const field: typeof PAGES = [['/', /^귀환 명령$/], ['/hunting', /^귀환 명령$/], ['/hunting?view=report', /^귀환 명령$/], ['/equipment'], ['/inventory?view=shop'], ['/skills?view=workshop'], ['/quests?view=errands'], ['/market']];
  await look(field);
  // and while they rest: there is more to tell about that than about a fight
  const rests = async () => Boolean((await get(page.request, '/api/dashboard')).character.activity.camp);
  for (let i = 0; i < 90 && !(await rests()); i++) await post(page.request, '/api/dev/advance', { minutes: 1 });
  expect(await rests()).toBe(true);
  await look(field.slice(0, 2));
  // a window that does not fill the screen: the narrowest that still gets two columns
  if (full.width !== 1366) return;
  await page.setViewportSize({ width: 1024, height: 768 });
  await lookAt(page, [...field, ...party.slice(3), ['/world'], ['/world?view=monsters'], ['/world?view=known'], works(page), ['/quests'], ['/character']]);
});

test('nor do the pages grow with the floors one knows', async ({ page }) => {
  test.setTimeout(120_000);
  await veteran(page.request, 'Budget');
  await climbed(page.request, 5);
  try {
    // of the grounds those with the most to tell: kinds, chests, places, ways
    await lookAt(page, [['/world#map-f1-north-plain'], ['/world#map-f1-labyrinth-outskirts'], ['/world#map-f1-dim-mine']]);
    await lookAt(page, [
      ['/'], ['/hunting', /^사냥 시작$/], ['/hunting?view=monsters'], ['/world'], ['/world#map-f1-horunka-forest'], ['/world?view=monsters'], ['/world#monster-frenzyBoar'], ['/world?view=known'], 
      ['/quests'], ['/quests?view=heard'], ['/quests?view=errands'], ['/climb'], ['/market#info'], works(page),
    ]);
  } finally { await post(page.request, '/api/dev/floor', { frontier: 1 }); }
});

/** The longest lists the server sends of what other people do (partyPeople.ts, raid.ts, market.ts), served in place of this world's. */
async function crowd(page: Page) {
  const many = <T>(n: number, of: (i: number) => T) => Array.from({ length: n }, (_, i) => of(i));
  const soon = (i: number) => new Date(Math.ceil(Date.now() / 1_800_000 + 1 + i) * 1_800_000).toISOString(), at = new Date().toISOString();
  const party = (i: number) => ({ id: `p${i}`, name: `새벽을 기다리는 일행 ${i}`, leaderName: `Wanderer${i}`, leaderLevel: 12, floor: 1, members: 6, maxMembers: 6, purpose: 'raid' as const });
  const openParties = many(30, (i): OpenPartyView => ({
    ...party(i), companions: 5, roles: ['tank'], entry: 'ask', minLevel: 3, wanted: ['tank', 'support'], area: { nameKo: '시작의 도시 서쪽 평원' }, way: 'ask', whyKo: ko.party.people.why.companions,
  }));
  const letters = many(6, (i): MyLetterView => ({ id: `l${i}`, kind: 'invite', at, party: party(i) }));
  const asks = many(12, (i): PartyLetterView => ({ id: `a${i}`, kind: 'ask', name: `Asker${i}`, level: 3, floor: 1, role: 'striker', at }));
  const seekers = many(20, (i): SeekerView => ({ characterId: `c${i}`, name: `Seeker${i}`, level: 3, floor: 1, role: 'support', purpose: 'hunt', invited: false }));
  const openRaids = many(20, (i): OpenRaidView => ({ id: `r${i}`, name: `첫 층을 넘는 공략대 ${i}`, leaderName: `Wanderer${i}`, parties: 3, maxParties: 8, startsAt: i < 5 ? soon(i) : null }));
  const booked = many(60, (i): RaidBookingView => ({ raidId: `r${i}`, raidName: `첫 층을 넘는 공략대 ${i}`, leaderName: `Wanderer${i}`, startsAt: soon(i), parties: 3, maxParties: 8, fighting: i === 0 }));
  const auctions = (n: number, mine: boolean) => many(n, (i): AuctionView => ({
    id: `x${i}`, item: { itemId: 'healingPotion', nameKo: '회복 포션', kind: 'consumable', descKo: '', sell: 1 }, quantity: 3, sellerName: `Wanderer${i}`,
    startPrice: 7, buyoutPrice: 40, currentBid: 12, minBid: 13, bids: 2, endsAt: soon(i), status: 'open', mine, leading: false,
  }));
  const listings = (n: number, mine: boolean) => many(n, (i): InfoListingView => ({
    id: `i${i}`, subjectKo: '프렌지 보어 정보', subjectKind: 'monster', floor: 1, sellerName: `Wanderer${i}`, price: 5, sales: 2, createdAt: at, mine,
    offered: 9, alreadyKnown: 6, newCount: 3, upgrades: 1, pricePerNew: 2, purchased: false,
  }));
  await page.route(/\/api\/(party|raid|market)(\?.*)?$/, async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    const response = await route.fetch(), b = await response.json();
    if ('openParties' in b) Object.assign(b, b.party ? { seekers, party: { ...b.party, letters: asks } } : { openParties, letters });
    if ('openRaids' in b) {
      b.openRaids = openRaids;
      // one's own raid goes in long after all the others
      b.timetable.booked = b.raid ? [...booked, { ...booked[1], raidId: b.raid.id, raidName: b.raid.name, startsAt: soon(100) }] : booked;
    }
    if ('auctions' in b) Object.assign(b, { auctions: auctions(60, false), myAuctions: auctions(20, true), infoListings: listings(60, false), myInfoListings: listings(20, true) });
    await route.fulfill({ response, json: b });
  });
}

test('nor with how many play', async ({ page }) => {
  test.setTimeout(120_000);
  const name = await veteran(page.request, 'Budget'), wide = page.viewportSize()!.width >= 1024;
  await crowd(page);
  await lookAt(page, [['/market'], ['/market#info'], ['/market?view=mine'], ['/raid', /^(레이드 결성|파티 꾸리기)$/], ['/party', /^수락$/]]);
  const open = page.getByRole('region', { name: '사람을 찾는 파티' }), rows = open.getByRole('listitem');
  if (wide) await expect(rows).toHaveCount(30);
  else {
    // the others are one button away, and it stays at hand when they are folded up again
    await expect(rows).toHaveCount(3);
    await open.getByRole('button', { name: '27개 더 보기' }).click();
    await expect(rows).toHaveCount(30);
    await open.getByRole('button', { name: '줄여 보기' }).click();
    await expect(rows).toHaveCount(3);
    await expect(open.getByRole('button', { name: '27개 더 보기' })).toBeInViewport();
  }
  await fullParty(page.request, `${name} 일행`);
  await lookAt(page, [['/party'], ['/party?view=people', /^수락$/], ['/raid', /^레이드 결성$/]]);
  await post(page.request, '/api/raid', { name: `${name} 공략대`.slice(0, 24) });
  await lookAt(page, [['/raid', /^시각$/], ['/raid?view=time', /^이 시각으로 예약$/]]);
  // one's own hour is not held back with the others
  await expect(page.getByRole('region', { name: '예약된 공략' }).getByText('우리 레이드')).toBeVisible();
  await post(page.request, '/api/raid/leave');
});

test('a raid of eight parties keeps to it as well', async ({ page, playwright, baseURL }) => {
  test.setTimeout(120_000);
  const name = await veteran(page.request, 'Budget');
  await fullParty(page.request, `${name} 본대`);
  const others = await Promise.all(Array.from({ length: 7 }, () => playwright.request.newContext({ baseURL })));
  await fullRaid(page.request, others);
  await lookAt(page, [['/raid', /^시각$/], ['/raid?view=time', /^이 시각으로 예약$/], ['/raid?view=plan'], ['/raid?view=tactics']]);
  // and on its eve, with eight fires to walk between (A71)
  await bookSoon(page.request);
  await lookAt(page, [['/raid', /^(다 같이 들어가서|한마디 남기기$)/], ['/raid?view=parties', /^전야$/]]);
  // nobody else is to find it on the list
  await post(page.request, '/api/raid/leave');
  await Promise.all(others.map((o) => o.dispose()));
});
