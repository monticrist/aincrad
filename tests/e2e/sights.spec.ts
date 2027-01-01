import { expect, test, type Page } from '@playwright/test';
import { SIGHTS, sightsOn } from '../../packages/game-data/src/index.ts';
import { sidewaysScroll, squeezedText } from './fixtures.ts';
import { hunt, newcomer, post, veteran } from './people.ts';

/** Places come upon (A77): what a hunt says of one, and how the map keeps it. The rules are tested in apps/server/test/sights.api.test.ts. */
const shot = async (page: Page, name: string, project: string) => {
  await page.evaluate(() => scrollTo(0, 0));
  await page.screenshot({ path: `test-results/screens/${project}/${name}.png`, fullPage: true });
};
const whole = (area: string) => Object.fromEntries([[`map:${area}:visited`, 1], ...Array.from({ length: 40 }, (_, i) => [`map:${area}:${i % 8}.${Math.floor(i / 8)}`, 3])]);
const FIELD = 'f1-west-field';

test('a place is found on a hunt, not on a map one was given', async ({ page }, info) => {
  await newcomer(page.request, 'sight');
  await post(page.request, '/api/dev/character', { level: 30, items: { healingPotion: 30 } });
  await post(page.request, '/api/dev/knowledge', { counts: whole(FIELD) });
  await page.goto(`/world#map-${FIELD}`);
  const ground = page.getByRole('region', { name: '시작의 도시 서쪽 평원', exact: true });
  await expect(ground.locator('.map-cell').first()).toBeVisible();
  await expect(ground.locator('.kn-sights')).toHaveCount(0);
  const page0 = await page.content();
  for (const s of SIGHTS) expect(page0.includes(s.nameKo), s.nameKo).toBe(false);

  await hunt(page.request, FIELD);
  await post(page.request, '/api/dev/advance', { minutes: 60, rngState: 4242 });
  for (let i = 0; i < 5; i++) await post(page.request, '/api/dev/advance', { minutes: 60 });
  await page.reload();
  const found = ground.locator('.kn-sights').getByRole('listitem');
  await expect(found).toHaveCount(sightsOn(FIELD).length);
  await expect(ground.locator('.map-sight')).toHaveCount(sightsOn(FIELD).length);
  const height = found.filter({ hasText: '성벽이 보이는 둔덕' });
  await expect(height).toContainText('둘레의 땅이 보였다');
  await expect(height.getByRole('img', { name: '성벽이 보이는 둔덕' })).toBeVisible();
  await expect(found.filter({ hasText: '껍질이 벗겨진 나무' })).toContainText('프렌지 보어의 버릇을 짐작했다 — 돌진');
  // what one read there: beside its picture, or at a touch where there is no room for it
  const open = height.getByRole('button', { name: '성벽이 보이는 둔덕' });
  if (await open.isVisible()) { await expect(height).not.toContainText('손바닥만 하다'); await open.click(); }
  await expect(height).toContainText('돌아보면 시작의 도시 성벽이 손바닥만 하다.');
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
  expect(await squeezedText(page)).toEqual([]);
  await shot(page, 'sights-field', info.project.name);

  // it is in the record of these six hours; the front page shows the latest few lines of that, and the rest at a touch
  await page.goto('/');
  await page.getByRole('button', { name: /^지난 기록 \d+개 더 보기$/ }).click();
  await expect(page.getByText('성벽이 보이는 둔덕').first()).toBeVisible();
  await shot(page, 'sights-dashboard', info.project.name);
});

test('a ground known well is still one page to read', async ({ page }, info) => {
  await veteran(page.request, 'sights');
  for (const [id, name] of [['f1-labyrinth-outskirts', '미궁 구역 외곽'], ['f1-horunka-forest', '호른카 숲'], ['f1-dim-mine', '등 꺼진 갱도'], ['f1-reed-marsh', '갈대 습지']] as const) {
    await page.goto('/world');
    await page.goto(`/world#map-${id}`);
    const ground = page.getByRole('region', { name, exact: true });
    await expect(ground.locator('.kn-sights').getByRole('listitem')).toHaveCount(sightsOn(id).length);
    expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
    expect(await squeezedText(page)).toEqual([]);
    await shot(page, `sights-${id}`, info.project.name);
  }
});
