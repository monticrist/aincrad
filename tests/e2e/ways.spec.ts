import { expect, test, type Page } from '@playwright/test';
import type { CharacterView, StageEventView } from '@aincrad/shared';
import { openView, sidewaysScroll } from './fixtures.ts';
import { newcomer, post } from './people.ts';

/**
 * Ways of fighting (A67): every few levels one of three is chosen, side by side, with what it takes said beside what it gives;
 * it is for good, it is seen in the fight, and the hunt tells what it did.
 */
const character = async (page: Page): Promise<CharacterView> => (await (await page.request.get('/api/dashboard')).json()).character;
const noOverflow = async (page: Page) => expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);

test('one of three is looked at, taken for good, and trains the levels in between', async ({ page }, info) => {
  const shot = (name: string, fullPage = true) => page.screenshot({ path: `test-results/screens/${info.project.name}/${name}.png`, fullPage });
  await newcomer(page.request, 'waysel');
  await post(page.request, '/api/dev/character', { level: 6, grow: true });
  await page.goto('/character#growth');
  const panel = page.locator('#growth'), cards = panel.locator('.way-option'), take = panel.getByRole('button', { name: /익히기|싸움법 고르기/ });
  await expect(panel.getByRole('heading', { name: '싸움법' })).toBeVisible();
  await expect(cards).toHaveCount(3);
  for (let i = 0; i < 3; i++) await expect(cards.nth(i)).toContainText('대신');
  await expect(panel).toContainText('죽을 때까지 바뀌지 않습니다');
  // nothing is taken by looking
  await expect(take).toBeDisabled();
  await expect(panel).toContainText('먼저 싸움법 하나를 짚어 보세요');
  await noOverflow(page);
  await shot('ways-choice');

  const [first] = (await character(page)).pendingChoices, names = await cards.locator('.way-name').allTextContents();
  await cards.nth(0).click();
  await cards.nth(1).click();
  await expect(take).toHaveText(`「${names[1]}」 익히기`);
  // the levels it stands for are behind already: what it trains comes at once
  await expect(cards.nth(1)).toContainText('+3');
  await expect(cards.nth(1)).not.toContainText('레벨마다');
  await expect(take).toBeInViewport();
  await shot('ways-picked', false);
  expect((await character(page)).ways).toEqual([]);
  await take.click();
  await expect(panel).toContainText('레벨 5 도달');
  await expect(cards.first()).toContainText('레벨 7까지 레벨마다 +1');
  await expect(panel.getByRole('status')).toContainText(`「${names[1]}」`);
  const learnt = await character(page);
  expect(learnt.ways).toEqual([{ id: first!.way!.offer[1], level: 2 }]);
  expect(learnt.pendingChoices).toHaveLength(1);
  expect(await cards.locator('.way-name').allTextContents()).not.toContain(names[1]);

  // the second; after it there is nothing to choose until the eighth level
  const [second] = await cards.locator('.way-name').allTextContents();
  await cards.nth(0).click();
  await take.click();
  await expect(panel).toHaveCount(0);
  await openView(page, '특성·훈련');
  const mine = page.locator('#ways');
  for (const name of [names[1]!, second!]) await expect(mine).toContainText(name);
  await expect(mine).toContainText('다음 싸움법은 레벨 8에서 고릅니다');
  await noOverflow(page);
  await shot('ways-mine', false);
});

test('what it does is seen in the fight and told of the hunt', async ({ page }, info) => {
  test.setTimeout(90_000);
  const shot = (name: string, fullPage = true) => page.screenshot({ path: `test-results/screens/${info.project.name}/${name}.png`, fullPage });
  await newcomer(page.request, 'wayfig');
  await post(page.request, '/api/dev/character', { level: 6, ways: ['again', 'riposte'], items: { healingPotion: 60, ironSword: 1, leatherCoat: 1 } });
  for (const itemId of ['ironSword', 'leatherCoat']) await post(page.request, '/api/inventory/equip', { inventoryId: (await character(page)).inventory.find((i) => i.itemId === itemId)!.id });
  await post(page.request, '/api/activity/start', { type: 'hunting', areaId: 'f1-horunka-forest', acknowledgeRisk: true, policy: { ...(await character(page)).huntingPolicy, recoverIn: 'field' } });
  await post(page.request, '/api/dev/advance', { minutes: 60, rngState: 4242 });
  await page.goto('/hunting');
  const tally = page.locator('.hunt-status .way-tally');
  await expect(tally).toContainText(/겹쳐 베기 [\d,]+번/);
  await expect(tally).toContainText(/받아치기 [\d,]+번/);
  await noOverflow(page);
  await shot('ways-hunt', false);
  // a round with such a blow in it, as the page plays it
  const blow = (e: StageEventView) => e.k === 'hit' && e.way === 'again';
  const fights = async () => (await character(page)).activity!.stage!.bouts.flatMap((b) => b.ev).some(blow);
  for (let i = 0; i < 20 && !(await fights()); i++) await post(page.request, '/api/dev/advance', { minutes: 1 });
  expect(await fights()).toBe(true);
  await page.reload();
  await expect(page.locator('.stage-log')).toContainText('겹쳐 베기', { timeout: 60_000 });
  await page.locator('.stage').first().screenshot({ path: `test-results/screens/${info.project.name}/ways-stage.png` });
});
