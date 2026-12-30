import { expect, test } from '@playwright/test';
import { sidewaysScroll, answerAlone } from './fixtures.ts';

/** Bread with cream on it, and the garden behind it (A52): sown once, grown while one is away, baked, spread and eaten. */
test('a garden is sown, grows while one is away, and ends as bread with cream on it', async ({ page }, info) => {
  const shot = (name: string) => page.screenshot({ path: `test-results/screens/${info.project.name}/${name}.png`, fullPage: true });
  const id = Date.now().toString(36).slice(-6);
  const post = async (url: string, data: unknown) => { const r = await page.request.post(url, { data }); expect(r.ok(), `${url} ${await r.text()}`).toBe(true); };
  const me = async () => (await (await page.request.get('/api/dashboard')).json()).character as { col: number; garden: { sown: unknown[] } | null; inventory: { id: string; itemId: string; quantity: number }[] };
  const have = async (itemId: string) => (await me()).inventory.find((i) => i.itemId === itemId)?.quantity ?? 0;
  await post('/api/auth/dev-login', { name: `kit-${id}` });
  await post('/api/characters', { name: `K${id}`, startingWeapon: 'oneHandedSword' });
  await answerAlone(page.request);
  // level 6: three slots, one for the sword, one for the garden and one for the kitchen
  await post('/api/dev/character', { level: 6, items: { boarMeat: 4, cream: 2, slimeCore: 1 } });

  await page.goto('/skills?view=workshop');
  const shop = page.locator('#workshop');
  await shop.getByRole('button', { name: /농사/ }).click();
  await shop.getByRole('button', { name: '입문하기' }).click();
  const garden = shop.locator('.garden');
  await expect(garden.locator('.garden-beds li')).toHaveCount(2);
  const rye = garden.locator('.work-recipe', { hasText: '흑맥' });
  await expect(rye.getByRole('button')).toHaveText('장착 필요');
  await shop.getByRole('button', { name: '장착하기' }).click();
  // the price stands on the button, and what cannot be sown yet says why
  await expect(rye.getByRole('button')).toHaveText('2이랑 심기 · 24 콜');
  await expect(garden.locator('.work-recipe', { hasText: '달맞이잎' }).getByRole('button')).toHaveText('숙련 300 필요');
  const { col } = await me();
  await rye.getByRole('button').click();
  await expect(garden.locator('[data-state="growing"]')).toHaveCount(2);
  await expect(rye.getByRole('button')).toHaveText('빈 이랑 없음');
  expect((await me()).col).toBe(col - 24);
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
  await shot('garden-sown');

  // it grows during whatever else is done; not on the west field, where a chest holds black bread (A68)
  // how the hunt goes is not the subject: by now the character is far stronger than the ground
  await post('/api/dev/character', { level: 30 });
  await post('/api/activity/start', { type: 'hunting', areaId: 'f1-north-plain', policy: { potionAt: 60, disengageAt: 50, retreatAt: 35, crystalAt: null, swordSkills: 'balanced' } });
  await post('/api/dev/advance', { minutes: 240, rngState: 4242 });
  await post('/api/activity/stop', {});
  for (let i = 0; i < 4 && (await (await page.request.get('/api/dashboard')).json()).character.activity; i++) await post('/api/dev/advance', { minutes: 5 });
  await page.reload();
  // what is ripe is seen before one looks for it
  await expect(shop.getByRole('button', { name: /농사/ })).toContainText('수확 2');
  await shop.getByRole('button', { name: /농사/ }).click();
  await expect(garden.locator('[data-state="ripe"]')).toHaveCount(2);
  await shot('garden-ripe');
  await garden.getByRole('button', { name: '모두 거두기 · 2이랑' }).click();
  await expect(garden.locator('[data-state="empty"]')).toHaveCount(2);
  expect(await have('rye')).toBe(6);

  await shop.getByRole('button', { name: /^요리/ }).click();
  await shop.getByRole('button', { name: '입문하기' }).click();
  await shop.getByRole('button', { name: '장착하기' }).click();
  const dish = (name: string) => shop.locator('.work-recipe').filter({ has: page.locator('strong', { hasText: new RegExp(`^${name}`) }) });
  await expect(dish('검은 빵 굽기').getByRole('button')).toHaveText('작업 시작');
  // what is out of reach waits in the book, and says what it takes
  await expect(dish('맑은 묵')).toHaveCount(0);
  const book = shop.getByRole('button', { name: /숙련이나 재료가 모자란 것/ });
  await book.click();
  await expect(dish('맑은 묵').getByRole('button')).toHaveText('숙련 30 필요');
  await expect(dish('크림 바른 검은 빵').getByRole('button')).toHaveText('재료 부족');
  // nothing of floors nobody has reached
  await expect(shop).not.toContainText('게딱지');
  // even with the whole book open the page keeps to three screens on a phone
  expect(await page.evaluate(() => document.documentElement.scrollHeight / innerHeight)).toBeLessThanOrEqual(3);
  await shot('kitchen-book');
  await book.click();
  await dish('검은 빵 굽기').getByRole('button').click();
  await expect(shop.getByRole('status')).toContainText('검은 빵 굽기 진행 중');
  await post('/api/dev/advance', { minutes: 5 });
  await page.reload();
  await shop.getByRole('button', { name: /^요리/ }).click();
  await dish('크림 바른 검은 빵').getByRole('button').click();
  await expect(shop.getByRole('status')).toContainText('크림 바른 검은 빵 진행 중');
  await post('/api/dev/advance', { minutes: 1 });
  await page.reload();
  await expect(shop.locator('.work-state')).toContainText('크림 바른 검은 빵 × 1');
  expect(await have('cream')).toBe(1);
  await shop.getByRole('button', { name: /^요리/ }).click();
  await shot('kitchen');
});
