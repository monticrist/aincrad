import { expect, test, type Page } from '@playwright/test';
import { openView, sidewaysScroll, answerAlone } from './fixtures.ts';

/** Gear by floor (A42): what a level may put on, what a floor's shop and forge offer, and nothing about the floors ahead. */

const AHEAD = /담금질|흑림|은엽|각인의|붉은 갑각|안개 비단|겨울잠|황혼의 수의/;
const noOverflow = async (page: Page) => expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);

test('gear is bought ahead but worn from its level on', async ({ page }, info) => {
  const shot = (name: string) => page.screenshot({ path: `test-results/screens/${info.project.name}/${name}.png`, fullPage: true });
  const id = Date.now().toString(36).slice(-6);
  expect((await page.request.post('/api/auth/dev-login', { data: { name: `gear-${id}` } })).ok()).toBe(true);
  expect((await page.request.post('/api/characters', { data: { name: `G${id}`, startingWeapon: 'oneHandedSword' } })).ok()).toBe(true);
  await answerAlone(page.request);
  expect((await page.request.post('/api/dev/character', { data: { items: { ironSword: 1, leatherCoat: 1, koboldScrap: 6 } } })).ok()).toBe(true);

  // level 1: the sword is in the bag, stronger than the one worn, and says what it takes
  await page.goto('/equipment');
  const sword = page.locator('li.item-row', { hasText: '아이언 소드' });
  await expect(sword).toContainText(/지금보다 \+\d/);
  await expect(sword.getByRole('button', { name: '장착' })).toBeDisabled();
  await expect(sword.locator('.btn-reason')).toHaveText('레벨 5부터 장착');
  await noOverflow(page);
  await shot('gear-level-short');
  // the server holds the line as well
  const bag = (await (await page.request.get('/api/dashboard')).json()).character.inventory as { id: string; itemId: string }[];
  const refused = await page.request.post('/api/inventory/equip', { data: { inventoryId: bag.find((i) => i.itemId === 'ironSword')!.id } });
  expect(refused.status()).toBe(409);
  expect(await refused.text()).toContain('level_too_low');

  // the shop: supplies, then this floor's line with the level each piece needs; the floors ahead are not named
  await page.goto('/inventory');
  await openView(page, '상점');
  await expect(page.getByRole('heading', { name: '제1층 장비' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '제2층 장비' })).toHaveCount(0);
  await expect(page.locator('li.item-row', { hasText: '아이언 소드' }).last()).toContainText('레벨 5부터 장착');
  // what goes with one's own weapon comes first, every other kind is a press away
  await expect(page.locator('li.item-row', { hasText: '아이언 레이피어' })).toHaveCount(0);
  await page.getByRole('button', { name: '모든 장비' }).click();
  await expect(page.locator('li.item-row', { hasText: '아이언 레이피어' })).toBeVisible();
  expect(await page.getByRole('main').innerText()).not.toMatch(AHEAD);
  await noOverflow(page);
  await shot('gear-shop');

  // the workshop lists the lines of floors already open
  await page.goto('/skills');
  await openView(page, '생활 공방');
  const workshop = page.locator('#workshop');
  await workshop.getByRole('button', { name: /대장장이/ }).click();
  await expect(workshop.locator('.work-recipe')).toHaveCount(1);
  await expect(workshop.locator('.work-recipe')).toContainText('제1층 장비 · 레벨 5부터 장착');
  await expect(workshop).toContainText('제2층이 열리면');
  expect(await workshop.innerText()).not.toMatch(AHEAD);
  await workshop.screenshot({ path: `test-results/screens/${info.project.name}/gear-workshop.png` });

  // level 5: it goes on
  expect((await page.request.post('/api/dev/character', { data: { level: 5 } })).ok()).toBe(true);
  await page.goto('/equipment');
  await sword.getByRole('button', { name: '장착' }).click();
  await expect(page.locator('.equip-slot', { hasText: '아이언 소드' })).toBeVisible();
  await expect(page.locator('li.item-row', { hasText: '스몰 소드' })).toContainText(/지금보다 −\d/);
  await noOverflow(page);
});

/** The shop of a floor above sells what keeps one alive and that floor's line, nothing of the floors below (A43). */
test('the shop has the line of the floor one stands on', async ({ page }, info) => {
  const id = Date.now().toString(36).slice(-6);
  expect((await page.request.post('/api/auth/dev-login', { data: { name: `shelf-${id}` } })).ok()).toBe(true);
  expect((await page.request.post('/api/characters', { data: { name: `H${id}`, startingWeapon: 'oneHandedSword' } })).ok()).toBe(true);
  await answerAlone(page.request);
  try {
    expect((await page.request.post('/api/dev/floor', { data: { frontier: 2 } })).ok()).toBe(true);
    expect((await page.request.post('/api/travel', { data: { floor: 2 } })).ok()).toBe(true);
    // a quiet day: whether the trader is in town depends on the hour the test runs at
    expect((await page.request.post('/api/dev/world', { data: { trader: null } })).ok()).toBe(true);
    await page.goto('/inventory');
    await openView(page, '상점');
    const shop = page.locator('#shop');
    await expect(shop.getByRole('heading', { name: '울바스 상점' })).toBeVisible();
    await expect(shop.locator('.shop-shelf')).toHaveText(['소모품', '제2층 장비']);
    await expect(shop).toContainText('레벨 8부터 장착');
    await shop.getByRole('button', { name: '모든 장비' }).click();
    await expect(shop).not.toContainText('아이언 소드');
    await noOverflow(page);
    await shop.screenshot({ path: `test-results/screens/${info.project.name}/gear-shelves.png` });
  } finally {
    expect((await page.request.post('/api/dev/floor', { data: { frontier: 1 } })).ok()).toBe(true);
  }
});
