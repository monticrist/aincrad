import { expect, test } from '@playwright/test';
import type { BattleEventView, BattleUnitView } from '@aincrad/shared';

test('boss stagger precedes victory and seeking restores the actual last attacker', async ({ page }) => {
  test.setTimeout(90000);
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  const login = await page.request.post('/api/auth/dev-login', { data: { name: 'la' + Date.now() } });
  expect(login.ok()).toBeTruthy();
  await page.goto('/raid-lab?preset=party6&parties=2&sentinels=0&rules=combat-1.9&loadout=experienced&seed=5&rig=1');
  const run = page.waitForResponse(r => r.url().endsWith('/raid-lab/run'));
  await page.getByRole('button', { name: '새 레이드 시작' }).click();
  const { view } = await (await run).json();
  expect(view.status).toBe('won');
  const boss = view.units.find((u: BattleUnitView) => u.boss);
  const down = view.events.find((e: BattleEventView) => e.k === 'down' && e.u === boss.id);
  const attacker = view.units.find((u: BattleUnitView) => u.id === down.by);
  expect(down.skillId).toBeTruthy();
  expect(view.events).toContainEqual(expect.objectContaining({
    k: 'hit', u: down.by, t: down.t, target: boss.id, skillId: down.skillId,
  }));
  const stage = page.locator('canvas.stg-canvas');
  const scrub = page.getByLabel('전투 시점', { exact: true });
  await page.getByRole('button', { name: '마지막 일격 5초 전' }).click();
  await scrub.fill(String(down.t));
  await expect(stage).toHaveAccessibleName(/LAST ATTACK/);
  expect(await stage.getAttribute('aria-label')).toContain(`${attacker.nameKo} · ${down.nameKo}`);
  // Sample the live silhouette, excluding the nameplate. It should occupy the center at close range.
  await expect.poll(() => stage.evaluate(el => {
    const canvas = el as HTMLCanvasElement;
    const { width, height } = canvas;
    const pixels = canvas.getContext('2d')!.getImageData(0, 0, width, height).data;
    let top = height, bottom = 0;
    for (let y = 0; y < height * .78; y++) {
      for (let x = Math.floor(width * .36); x < width * .64; x++) {
        const i = (y * width + x) * 4;
        if (pixels[i] === 255 && pixels[i+1] === 246 && pixels[i+2] === 200) {
          top = Math.min(top, y);
          bottom = y;
        }
      }
    }
    return (bottom - top) / height;
  })).toBeGreaterThan(.3);
  await scrub.fill(String(down.t + Math.round(400 / view.tickMs)));
  await expect(stage).toHaveAttribute('data-boss-clip', 'spear_stagger');
  await expect(stage).not.toHaveAccessibleName(/CONGRATULATIONS/);
  const end = (await scrub.getAttribute('max'))!;
  await scrub.fill(end);
  await expect(stage).toHaveAccessibleName(/CONGRATULATIONS · BOSS DEFEATED · LAST ATTACK/);
  expect(await stage.getAttribute('aria-label')).toContain(attacker.nameKo);
  await scrub.fill(String(down.t - 2));
  await expect(stage).not.toHaveAccessibleName(/CONGRATULATIONS/);
  await expect(stage).toHaveAccessibleName(/LAST ATTACK/);
  await page.getByRole('button', { name: '재생', exact: true }).click();
  await expect(scrub).toHaveValue(end, { timeout: 25000 });
  await expect(stage).toHaveAccessibleName(/CONGRATULATIONS/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});
