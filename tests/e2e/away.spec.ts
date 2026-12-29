import { expect, test, type Page } from '@playwright/test';
import { sidewaysScroll } from './fixtures.ts';
import { fullParty, get, hunt, newcomer, post, veteran } from './people.ts';

/**
 * Coming back after having been away (A62): the first page begins with the fight that came nearest to a death, told as a scene,
 * and what the time has come to stands below it. It is there until it has been read.
 */
const shots = (page: Page, project: string) => (name: string) => page.screenshot({ path: `test-results/screens/${project}/${name}.png`, fullPage: true });
const screens = async (page: Page) => page.evaluate(() => document.documentElement.scrollHeight / window.innerHeight);
const gone = (page: Page, minutes: number, pinned = true) => post(page.request, '/api/dev/advance', { minutes, away: true, ...(pinned && { rngState: 4242 }) });

test('the worst moment of an absence is played, told, and closed', async ({ page }, info) => {
  const shot = shots(page, info.project.name), wide = info.project.name.startsWith('desktop');
  const fits = async () => { expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0); expect(await screens(page)).toBeLessThanOrEqual(wide ? 1.01 : 3); };
  await newcomer(page.request, 'away');
  await post(page.request, '/api/party', { name: '둘이서', role: 'striker' });
  await post(page.request, '/api/party/hire', { npcId: 'npc-support-1' });
  await hunt(page.request, 'f1-west-field');
  await gone(page, 300);

  await page.goto('/');
  const scene = page.getByRole('region', { name: '자리를 비운 동안' });
  await expect(scene).toBeVisible();
  // what is told is the fight, not the sum: who, how low, and what turned it
  await expect(scene.getByRole('heading', { level: 3 })).toHaveText(/^(.+, )?HP \d+%\. .+다$|쓰러졌다$/);
  await expect(scene.getByRole('img')).toBeInViewport();
  const lines = scene.locator('.scene-lines li');
  expect(await lines.count()).toBeGreaterThanOrEqual(3);
  await expect(scene.getByRole('button', { name: '지금 상황 보기' })).toBeVisible();
  // the sums come after it
  const order = await scene.evaluate((el) => [...el.querySelectorAll('.scene-lines, .scene-sums')].map((x) => x.className));
  expect(order).toEqual(['scene-lines', 'scene-sums']);
  await expect(scene.locator('.scene-sums')).toContainText('처치');
  await expect(page.getByRole('region', { name: '현재 활동' })).toHaveCount(0);
  await fits();
  await shot('away-1-back');

  // the line the fight has come to is marked, to the last one; and again from the beginning
  await expect(lines.last()).toHaveAttribute('data-now', '', { timeout: 30_000 });
  await shot('away-2-told');
  await scene.getByRole('button', { name: '다시 보기' }).click();
  await expect(lines.last()).not.toHaveAttribute('data-now', '');

  // on another page a chip leads back to it, until it has been read
  await page.goto('/character');
  const chip = page.locator('.abar').getByRole('link', { name: '비운 동안의 일' });
  await expect(chip).toBeVisible();
  await expect.poll(() => sidewaysScroll(page)).toBeLessThanOrEqual(0);
  await chip.click();
  await scene.getByRole('button', { name: '지금 상황 보기' }).click();
  await expect(page.getByRole('region', { name: '현재 활동' })).toBeVisible();
  await expect(scene).toHaveCount(0);
  await expect(chip).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('region', { name: '현재 활동' })).toBeVisible();
  await expect(scene).toHaveCount(0);
});

test('six people and a night away keep to the layout budget', async ({ page }, info) => {
  test.setTimeout(120_000);
  const wide = info.project.name.startsWith('desktop');
  await veteran(page.request, 'Night');
  await fullParty(page.request, '여섯이 함께');
  await hunt(page.request, 'f1-reed-marsh');
  await gone(page, 480);
  await page.goto('/');
  const scene = page.getByRole('region', { name: '자리를 비운 동안' });
  await expect(scene.getByRole('img')).toBeVisible();
  await expect(scene.getByRole('button', { name: '지금 상황 보기' })).toBeInViewport();
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
  expect(await screens(page)).toBeLessThanOrEqual(wide ? 1.01 : 3);
  await page.waitForTimeout(4000);
  await shots(page, info.project.name)('away-3-party');
});

test('a failed request says so and can be asked again', async ({ page }) => {
  await newcomer(page.request, 'awayerr');
  await hunt(page.request, 'f1-west-field');
  await gone(page, 60);
  await page.route('**/api/away', (r) => r.fulfill({ status: 500, body: '{}' }));
  await page.goto('/');
  const scene = page.getByRole('region', { name: '자리를 비운 동안' });
  await expect(scene.getByRole('alert')).toBeVisible();
  await page.unroute('**/api/away');
  await scene.getByRole('button', { name: '다시 불러오기' }).click();
  await expect(scene.locator('.scene-lines li').first()).toBeVisible();
});

test('the page of a death begins with the last fight', async ({ page }, info) => {
  const shot = shots(page, info.project.name);
  await newcomer(page.request, 'lastone');
  await post(page.request, '/api/activity/start', { type: 'hunting', areaId: 'f1-labyrinth-outskirts', acknowledgeRisk: true,
    policy: { potionAt: 0, disengageAt: 0, retreatAt: 0, crystalAt: null, swordSkills: 'aggressive' } });
  for (let i = 0; i < 30 && (await get(page.request, '/api/dashboard')).character; i++) await gone(page, 600, i === 0);
  await page.goto('/');
  const last = page.getByRole('region', { name: '마지막 싸움' });
  await expect(last).toBeVisible();
  await expect(last.getByRole('heading', { level: 3 })).toHaveText(/^마지막은 .+(이었다|였다)$/);
  // the same words as in the record beside it
  const blow = (await page.locator('.death .facts dd').first().textContent())!.match(/「(.+?)」/)?.[1];
  if (blow) await expect(last.getByRole('heading', { level: 3 })).toContainText(blow);
  await expect(last.locator('.scene-lines li').last()).toContainText('여기서 끝났다');
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
  if (info.project.name.startsWith('desktop')) expect(await screens(page)).toBeLessThanOrEqual(1.01);
  await expect(last.locator('.scene-lines li').last()).toHaveAttribute('data-now', '', { timeout: 30_000 });
  await shot('away-4-death');
});
