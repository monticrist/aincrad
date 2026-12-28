import { expect, test, type Page } from '@playwright/test';
import { openView, sidewaysScroll } from './fixtures.ts';
import { CAREFUL, newcomer, post, veteran } from './people.ts';

/**
 * The world that goes on by itself (A55): what one hears of it on the first page, how grounds and towns show it, what it does to
 * the shelves, and thanks for having lent a hand. How it goes on is not the subject here (apps/server/test/world.api.test.ts).
 */
const CITY = 'f1-town-of-beginnings';
const region = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const noOverflow = async (page: Page) => expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);

test('the world is heard of, seen on the grounds and felt in the shop, and says thanks', async ({ page }, info) => {
  test.setTimeout(120_000);
  const shot = async (name: string) => {
    await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({ path: `test-results/screens/${info.project.name}/${name}.png`, fullPage: true });
  };
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await veteran(page.request, 'worldly');
  await post(page.request, '/api/dev/world', {
    pressure: { 'f1-reed-marsh': 90, 'f1-east-pass': 55, 'f1-barren-terrace': 82 }, going: ['f1-boar-drive', 'f1-crow-bells'], won: ['f1-rockfall'], lost: ['f1-howling'], trader: CITY,
    thanks: { id: 'f1-boar-drive', kills: 64 },
  });

  // on the first page: the troubles, how far everybody has got, the trader, and when there will be more to hear
  await page.goto('/');
  const news = region(page, '세상 소식');
  await expect(news).toContainText('내려오는 발굽');
  await expect(news).toContainText(/모두 함께 \d+\/340마리/);
  await expect(news.getByRole('link', { name: '도우러 가기' })).not.toHaveCount(0);
  await expect(news.getByRole('meter')).toHaveCount(2);
  await expect(news).toContainText('떠돌이 상단이 이 마을에 있습니다.');
  if (page.viewportSize()!.width >= 1024) await expect(news).toContainText(/다음 소식까지 /);
  await noOverflow(page);
  await shot('world-dashboard');

  // thanks wait among the things to see to, and are given once
  const waiting = region(page, '지금 정할 일');
  await expect(waiting).toContainText('「내려오는 발굽」의 보답을 받을 수 있습니다.');
  await waiting.getByRole('button', { name: '보답 받기' }).click();
  await expect(waiting.getByRole('status')).toContainText('고맙다는 인사와 함께 받았습니다');
  await expect(waiting.getByRole('button', { name: '보답 받기' })).toHaveCount(0);

  // from the trouble straight to its ground
  await news.getByRole('link', { name: '도우러 가기' }).last().click();
  await expect(page.getByRole('radio', { name: '풍차 골짜기' })).toBeChecked();
  await shot('world-grounds');
  await noOverflow(page);

  // the shelves of this town: its own prices, and the trader's goods
  await page.goto('/inventory?view=shop');
  const shop = page.locator('#shop');
  await expect(shop.getByRole('heading', { name: '떠돌이 상단' })).toBeVisible();
  await expect(shop).toContainText(/평온함|뒤숭숭함|비상/);
  await noOverflow(page);
  await shot('world-shop');

  // another town has a smith of its own
  await post(page.request, '/api/activity/start', { type: 'travel', town: 'f1-horunka', acknowledgeRisk: true, policy: CAREFUL });
  await post(page.request, '/api/dev/advance', { minutes: 30 });
  await page.goto('/inventory?view=shop');
  await expect(shop.getByRole('heading', { name: '호른카 마을의 대장간' })).toBeVisible();
  await expect(shop).toContainText('숲지기의 소드');
  await noOverflow(page);
  await shot('world-smith');

  // what was told lately has a page of its own
  await page.goto('/world');
  await openView(page, '소식');
  await expect(region(page, '세상 소식').getByRole('listitem').first()).toBeVisible();
  await noOverflow(page);
  await shot('world-news');
  await post(page.request, '/api/dev/world', {});
  expect(errors).toEqual([]);
});

test('a newcomer hears only of places it knows', async ({ page }) => {
  await newcomer(page.request, 'fresh');
  await post(page.request, '/api/dev/world', { going: ['f1-boar-drive', 'f1-lake-lights'], won: ['f1-rockfall'], trader: 'f1-lamp-dell' });
  await page.goto('/');
  const news = region(page, '세상 소식');
  await expect(news).toContainText('내려오는 발굽');
  for (const hidden of ['물 밑의 불빛', '등잔골', '갈밭나루', '안개 호수']) await expect(page.locator('body')).not.toContainText(hidden);
  await post(page.request, '/api/dev/world', {});
});
