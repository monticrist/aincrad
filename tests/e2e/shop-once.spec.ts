import { expect, test } from '@playwright/test';
import { get, newcomer } from './people.ts';

/** The answer to a purchase gets lost on the way: pressed again, it counts once. What the server does with it: hunting.api.test.ts. */
test('a purchase whose answer got lost is not made twice', async ({ page }) => {
  await newcomer(page.request, 'once');
  const pack = async () => {
    const c = (await get(page.request, '/api/dashboard')).character;
    return { col: c.col, n: c.inventory.find((i: { itemId: string }) => i.itemId === 'healingPotion').quantity };
  };
  await page.goto('/inventory?view=shop');
  const potion = page.getByRole('listitem').filter({ hasText: '회복 포션' }).first();
  await expect(potion).toBeVisible();
  const before = await pack();
  let lost = 0;
  await page.route('**/api/shop/buy', async (route) => {
    if (lost++) return route.continue();
    await route.fetch(); // it arrives, and is done
    await route.abort('connectionreset');
  });
  await potion.getByRole('button', { name: '구입' }).click();
  await expect(page.getByRole('main').getByRole('status').filter({ hasText: '다시 눌러도 거래는 한 번만 이루어집니다.' })).toBeVisible();
  await potion.getByRole('button', { name: '구입' }).click();
  await expect(page.getByRole('main').getByRole('status').filter({ hasText: '회복 포션' })).toBeVisible();
  const once = await pack();
  expect(once.n).toBe(before.n + 1);
  // and whoever has seen that it worked, and presses once more, wants another one
  await potion.getByRole('button', { name: '구입' }).click();
  await expect.poll(async () => (await pack()).n).toBe(before.n + 2);
  expect((await pack()).col).toBe(before.col - 2 * (before.col - once.col));
});
