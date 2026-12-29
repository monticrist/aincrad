import { expect, test } from '@playwright/test';
import { sidewaysScroll, answerAlone } from './fixtures.ts';

/** On a small server the first answer after a long absence takes its time: whoever waits is told so, and what to do. */
test('whoever waits long for the first answer is told what takes so long', async ({ page }, info) => {
  const shot = (name: string) => page.screenshot({ path: `test-results/screens/${info.project.name}/${name}.png`, fullPage: true });
  const id = Date.now().toString(36).slice(-6);
  expect((await page.request.post('/api/auth/dev-login', { data: { name: `wait-${id}` } })).ok()).toBe(true);
  expect((await page.request.post('/api/characters', { data: { name: `W${id}`, startingWeapon: 'oneHandedSword' } })).ok()).toBe(true);
  await answerAlone(page.request);

  // each of the first two questions is held back until it has been looked at
  const doors = ['/api/me', '/api/dashboard'].map((path) => { let open = () => {}; const opened = new Promise<void>((r) => { open = r; }); return { path, opened, open }; });
  for (const { path, opened } of doors) await page.route(`**${path}*`, async (route) => { await opened; await route.continue(); });
  await page.goto('/');
  const note = page.locator('.boot').getByRole('status');
  await expect(page.locator('.boot .skeleton').first()).toBeVisible();
  await expect(note).toHaveCount(0); // a short wait needs no words
  await expect(note).toHaveText('서버의 답을 기다리고 있습니다. 쉬고 있던 서버라면 깨어나는 데 1분쯤 걸립니다.', { timeout: 8_000 });
  // on a window of its own, not on the picture of the sky
  expect(await page.locator('.boot').evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
  await shot('waiting-server');
  doors[0]!.open();
  await expect(note).toHaveText('자리를 비운 동안의 일을 정리하고 있습니다. 오래 비웠다면 조금 걸리니 이 화면을 그대로 두세요.', { timeout: 8_000 });
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
  await shot('waiting-absence');
  // a server that cannot be reached is told apart from one that is busy, in the same place
  await page.route('**/api/dashboard*', (route) => route.abort());
  await page.reload();
  await expect(note).toHaveText('서버와 연결할 수 없습니다. 자동으로 다시 시도합니다.');
  await shot('waiting-offline');
  await page.unroute('**/api/dashboard*');
  doors[1]!.open();
  await expect(page.getByRole('region', { name: '현재 상태' }).getByText(`W${id}`)).toBeVisible();
  await expect(page.locator('.boot')).toHaveCount(0);
});
