import { expect, test } from '@playwright/test';
import type { DashboardResponse } from '../../packages/shared/src/index.ts';
import { fullParty, get, hunt, newcomer, post } from './people.ts';

/** A fight is settled before it is seen. What is counted beside the scene waits for it (docs/FUN_CRITIQUE.md, 3 ③). */
test('what a hunt has brought keeps step with the fight one is watching', async ({ page }) => {
  test.setTimeout(120_000);
  await newcomer(page.request, 'stepa');
  await post(page.request, '/api/dev/character', { level: 30, items: { healingPotion: 60 } });
  await hunt(page.request, 'f1-west-field', { recoverIn: 'field' });
  await post(page.request, '/api/dev/advance', { minutes: 60, rngState: 4242 });
  await get(page.request, '/api/dashboard');
  // somebody watches from here on: a few rounds until the last one is a fight that is won
  let seen!: DashboardResponse;
  const last = () => seen.character!.activity!.stage!.bouts.at(-1)!.ev.filter((e) => e.k === 'kill').length;
  for (let i = 0; i < 20; i++) {
    await post(page.request, '/api/dev/advance', { minutes: 1 });
    seen = await get(page.request, '/api/dashboard');
    if (last() > 0) break;
  }
  expect(last()).toBeGreaterThan(0);
  // the page is told this and nothing newer
  await page.route('**/api/dashboard*', (route) => route.fulfill({ json: seen }));
  const settled = seen.character!.activity!.report!.kills.reduce((n, k) => n + k.count, 0);
  await page.goto('/hunting');
  const kills = page.locator('.hunt-numbers dd').first(), shown = async () => Number((await kills.innerText()).replace(/,/g, ''));
  await expect.poll(shown).toBeLessThan(settled);
  await expect(page.locator('.stage-log')).toContainText('처치', { timeout: 60_000 });
  await expect.poll(shown, { timeout: 60_000 }).toBe(settled);
});

test('one finds oneself among six', async ({ page }, info) => {
  test.setTimeout(120_000);
  const name = await newcomer(page.request, 'stepb');
  await post(page.request, '/api/dev/character', { level: 12, items: { healingPotion: 60 } });
  await fullParty(page.request, name);
  await hunt(page.request, 'f1-west-field', { recoverIn: 'field' });
  await post(page.request, '/api/dev/advance', { minutes: 60, rngState: 4242 });
  await get(page.request, '/api/dashboard');
  await post(page.request, '/api/dev/advance', { minutes: 2 });
  await page.goto('/hunting');
  await expect(page.locator('.stage-log')).toContainText(/\S/, { timeout: 60_000 });
  for (let i = 0; i < 4; i++) {
    await page.locator('.stage-canvas').screenshot({ path: `test-results/screens/${info.project.name}/six-${i}.png` });
    await page.waitForTimeout(1300);
  }
});
