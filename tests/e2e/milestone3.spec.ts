import { expect, test, type Page } from '@playwright/test';
import { pinOrigin } from './fixtures.ts';

/** Pinned characters and scouting trip (dev fixtures): the scout reaches town safely (checked by running this spec). */
const SCOUT_SEED = 3;

/**
 * Milestone 3 browser verification: hunting fills the fog-of-war map and the bestiary with fragments,
 * information is sold as copies with a count-only comparison, and items are auctioned with escrow.
 */

const shot = async (page: Page, name: string, project: string) => {
  await page.screenshot({ path: `test-results/screens/${project}/${name}.png`, fullPage: true });
};

async function noHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, 'page must not scroll horizontally').toBeLessThanOrEqual(0);
}

async function newCharacter(page: Page, user: string) {
  await page.goto('/');
  await page.getByLabel('개발용 표시 이름').fill(user);
  await page.getByRole('button', { name: '개발용 로그인' }).click();
  await expect(page.getByRole('heading', { name: '새 캐릭터' })).toBeVisible();
  await pinOrigin(page, SCOUT_SEED);
  await page.reload();
  const name = `K${Math.floor(Math.random() * 1e7)}`;
  await page.getByLabel('이름', { exact: true }).fill(name);
  await page.getByText('한손검', { exact: true }).click(); // the default is now the recommended weapon
  await page.getByRole('button', { name: '아인크라드에 들어간다' }).click();
  await expect(page.getByRole('region', { name: '현재 상태' }).getByText(name)).toBeVisible();
  return name;
}

async function gotoNav(page: Page, label: string) {
  const rail = page.getByRole('navigation').getByRole('link', { name: label, exact: true });
  if (await rail.first().isVisible()) await rail.first().click();
  else {
    await page.getByRole('navigation', { name: '하단 메뉴' }).getByRole('link', { name: '더보기' }).click();
    await page.getByRole('main').getByRole('link', { name: new RegExp(label) }).click();
  }
}

/** Surveys the west field for ten minutes of game time through the API (the hunting UI is covered by the M2 spec). */
async function scoutField(page: Page) {
  const policy = { potionAt: 50, disengageAt: 40, retreatAt: 25, crystalAt: 15, swordSkills: 'opportunistic', engage: 'scout', scoutFocus: 'area' };
  expect((await page.request.post('/api/activity/start', { data: { type: 'hunting', areaId: 'f1-west-field', policy } })).ok()).toBe(true);
  expect((await page.request.post('/api/dev/advance', { data: { minutes: 10, rngState: SCOUT_SEED } })).ok()).toBe(true);
  await page.request.post('/api/activity/stop', { data: {} });
  await page.request.post('/api/dev/advance', { data: { minutes: 10 } }).catch(() => undefined);
  const dash = await (await page.request.get('/api/dashboard')).json();
  expect(dash.character, 'a short scouting trip should reach town safely').not.toBeNull();
  expect(dash.character.activity).toBeNull();
}

test('knowledge from hunting, information trading and auctions', async ({ page, browser }, info) => {
  test.setTimeout(120_000);
  const p = info.project.name;
  const seller = await newCharacter(page, `m3s-${p}-${Date.now()}`);
  await scoutField(page);

  // Fog-of-war map: explored cells appear, unknown cells carry nothing but their position.
  await gotoNav(page, '월드맵');
  const field = page.getByRole('region', { name: '시작의 도시 서쪽 평원' });
  await expect(field.getByText(/40칸 중 [1-9]\d*칸 탐사/)).toBeVisible();
  await noHorizontalOverflow(page);
  await shot(page, 'm3-world-map', p);

  // Bestiary: the boar has fragments; monsters never met are absent from the page entirely.
  await gotoNav(page, '몬스터 도감');
  await expect(page.getByRole('region', { name: '프렌지 보어' })).toBeVisible();
  await expect(page.getByRole('region', { name: '프렌지 보어' }).getByText('관찰').first()).toBeVisible();
  const html = await page.content();
  for (const secret of ['forestWolf', '숲 늑대', 'ruinKobold', '코볼트', 'littleNepenthes', '네펜데스']) expect(html).not.toContain(secret);
  await noHorizontalOverflow(page);
  await shot(page, 'm3-bestiary', p);

  await gotoNav(page, '지식 보관소');
  await expect(page.getByText('지식은 계정에 남습니다. 캐릭터가 죽어도 사라지지 않습니다.')).toBeVisible();
  await noHorizontalOverflow(page);

  // Sell the boar knowledge as an information listing, and auction one potion.
  await gotoNav(page, '거래소');
  await page.getByRole('tab', { name: '정보 거래' }).click();
  const sell = page.getByRole('region', { name: '정보 팔기' });
  await sell.getByLabel('대상').selectOption((await sell.locator('option', { hasText: '프렌지 보어 정보' }).getAttribute('value'))!);
  await sell.getByLabel('가격').fill('5');
  await sell.getByRole('button', { name: '정보 올리기' }).click();
  await expect(page.getByText('정보를 올렸습니다.')).toBeVisible();

  // a potion to auction, whatever the hunt used up (the character is back in town)
  expect((await page.request.post('/api/shop/buy', { data: { itemId: 'healingPotion', quantity: 1 } })).ok()).toBe(true);
  await page.reload();
  await page.getByRole('tab', { name: '아이템 경매' }).click();
  const list = page.getByRole('region', { name: '아이템 경매 올리기' });
  await list.getByLabel('아이템').selectOption((await list.locator('option', { hasText: '회복 포션' }).getAttribute('value'))!);
  await list.getByLabel('시작가').fill('7');
  await list.getByRole('button', { name: '경매 올리기' }).click();
  await expect(page.getByText('경매에 올렸습니다.')).toBeVisible();
  await shot(page, 'm3-market-seller', p);

  // A second player: the listing names no unknown monster and offers only counts before purchase.
  const ctx = await browser.newContext({ viewport: page.viewportSize() ?? undefined });
  const buyer = await ctx.newPage();
  await newCharacter(buyer, `m3b-${p}-${Date.now()}`);
  await gotoNav(buyer, '거래소');
  await buyer.getByRole('tab', { name: '정보 거래' }).click();
  const listings = buyer.getByRole('region', { name: '정보 매물' });
  const mine = listings.getByRole('listitem').filter({ hasText: seller });
  const row = mine.filter({ hasText: '아직 확인하지 못한 몬스터에 대한 정보' });
  await expect(row).toBeVisible();
  expect(await buyer.content()).not.toContain('프렌지 보어');
  await expect(row.getByText('새 조각', { exact: true })).toBeVisible();
  await row.getByRole('button', { name: '정보 구입' }).click();
  await expect(buyer.getByText(/새 조각 \d+개를 얻었습니다/)).toBeVisible();
  const changed = buyer.getByRole('region', { name: '이번 구입으로 바뀐 칸' });
  await expect(changed).toBeVisible();
  await expect(changed.locator('[data-changed]').first()).toBeVisible();
  await expect(mine.filter({ hasText: '프렌지 보어 정보' }).getByRole('button', { name: '정보 구입' })).toBeDisabled();
  await noHorizontalOverflow(buyer);
  await shot(buyer, 'm3-market-buyer', p);

  // Bid on the potion: Col is held in escrow and the buyer is shown as the high bidder.
  await buyer.getByRole('tab', { name: '아이템 경매' }).click();
  const auction = buyer.getByRole('region', { name: '진행 중인 경매' }).getByRole('listitem').filter({ hasText: seller }).filter({ hasText: '회복 포션' });
  await auction.getByRole('button', { name: '입찰', exact: true }).click();
  await expect(buyer.getByText('입찰했습니다.')).toBeVisible();
  await buyer.getByRole('tab', { name: '내 거래' }).click();
  await expect(buyer.getByText('최고 입찰 중').first()).toBeVisible();
  await ctx.close();
});
