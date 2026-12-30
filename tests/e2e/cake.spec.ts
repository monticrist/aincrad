import { expect, test } from '@playwright/test';
import { sidewaysScroll } from './fixtures.ts';
import { climbed, get, newcomer, post } from './people.ts';

// the world is everybody's
test.afterEach(async ({ page }) => { await post(page.request, '/api/dev/floor', { frontier: 1 }); });

/** A cake that brings luck (A70), at the anvil of the one town that bakes it. The rules are tested in apps/server/test/cake.api.test.ts. */
test('a cake is ordered before the anvil, and its luck shows in the chance', async ({ page }, info) => {
  const shot = (name: string) => page.screenshot({ path: `test-results/screens/${info.project.name}/${name}.png` });
  await newcomer(page.request, 'cake');
  await post(page.request, '/api/dev/character', { level: 12, items: { steelSword: 1, koboldScrap: 40, redSpottedBeetleMaterial: 20 } });
  await climbed(page.request, 2);
  const me = async () => (await get(page.request, '/api/dashboard')).character as { col: number; luck: number };
  await page.goto('/skills?view=workshop&enhance=first');
  const anvil = page.locator('#workshop .anvil'), cake = anvil.locator('.anvil-cake'), chance = anvil.locator('.anvil-chance strong');
  await expect(cake).toContainText('구름 크림 케이크');
  await expect(cake).toContainText('같은 마을에 있는 파티원도');
  // what the page is for stays above what is offered besides
  expect((await anvil.locator('.anvil-go').boundingBox())!.y).toBeLessThan((await cake.boundingBox())!.y);
  await cake.scrollIntoViewIfNeeded();
  await shot('cake-offered');
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
  const { col } = await me(), before = Number.parseInt(await chance.innerText(), 10);
  await cake.getByRole('button', { name: /한 판 시키기/ }).click();
  await expect(anvil).toContainText('운이 붙어 있습니다');
  await expect(cake).toHaveCount(0);
  expect(await me()).toMatchObject({ luck: 3 });
  expect((await me()).col).toBeLessThan(col);
  // the first level is as sure as it can be already; the third is not
  expect(Number.parseInt(await chance.innerText(), 10)).toBeGreaterThanOrEqual(before);
  await shot('cake-eaten');
});
