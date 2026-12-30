import { expect, test, type Page } from '@playwright/test';
import { openEntry, openView, sidewaysScroll } from './fixtures.ts';
import { climbed, get, home, hunt, newcomer, post } from './people.ts';

/** A rock struck with bare hands (A69): the scene, what leaving costs, and the skill at its end. The rules are tested in apps/server/test/martial.api.test.ts. */
const shot = (page: Page, name: string, project: string) => page.screenshot({ path: `test-results/screens/${project}/${name}.png` });
const ROCK = 'f2-rock';
// the world is everybody's
test.afterEach(async ({ page }) => { await post(page.request, '/api/dev/floor', { frontier: 1 }); });

/** Somebody who has found the way up to the rock and stands in the town below it. */
async function below(page: Page) {
  await newcomer(page.request, 'rock');
  await post(page.request, '/api/dev/character', { level: 30, items: { healingPotion: 30 } });
  await climbed(page.request, 2);
  await post(page.request, '/api/dev/character', { at: { story: ROCK, step: 'rock' } });
  await hunt(page.request, 'f2-horn-gorge');
  await post(page.request, '/api/dev/advance', { minutes: 5 });
  await home(page.request, 'f2-taran');
}
const layer = async (page: Page) => (await get(page.request, '/api/dashboard')).character.activity.strike as { layer: number; have: number; need: number; everyMs: number };

test('a rock comes apart under bare hands, and leaving it costs what was begun', async ({ page }, info) => {
  await below(page);
  await page.goto('/quests');
  await openView(page, '진행 중');
  const entry = await openEntry(page, '세 겹 바위');
  await expect(entry).toContainText('3겹 중 1겹째');
  await expect(entry).toContainText('그동안 사냥은 하지 못합니다.');
  await expect(entry).toContainText('떨어져 나간 겹은 돌아오지 않습니다.');
  await shot(page, 'rock-story', info.project.name);
  await entry.getByRole('button', { name: '바위 앞에 서기' }).click();
  await expect(entry).toContainText('지금 바위를 치고 있습니다.');

  await post(page.request, '/api/dev/advance', { minutes: 90 });
  await page.goto('/');
  const now = page.locator('#activity');
  await expect(now).toContainText('바위 치는 중 · 3겹 중 1겹째');
  await expect(now).toContainText('타란 뒤 벼랑');
  await expect(now.getByRole('img', { name: '금이 간 바위. 3겹 가운데 1겹째, 50% 깨짐' })).toBeVisible();
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
  await shot(page, 'rock-first', info.project.name);

  // on to the second layer
  const { have, need, everyMs } = await layer(page);
  await post(page.request, '/api/dev/advance', { minutes: Math.ceil(((need - have + need * 0.6) * everyMs) / 60_000) });
  await page.reload();
  await expect(now).toContainText('바위 치는 중 · 3겹 중 2겹째');
  await shot(page, 'rock-second', info.project.name);

  await now.getByRole('button', { name: '바위 앞 떠나기' }).click();
  const ask = page.getByRole('dialog', { name: '바위 앞을 떠납니다' });
  await expect(ask).toContainText('이 겹에 낸 금은 메워집니다.');
  await expect(ask.getByRole('button', { name: '취소' })).toBeFocused();
  await shot(page, 'rock-leave', info.project.name);
  await ask.getByRole('button', { name: '취소' }).click();
  expect((await layer(page)).have).toBeGreaterThan(0);

  // whoever is about to go hunting is told what it costs
  await page.goto('/hunting');
  await expect(page.getByText('바위를 치는 중입니다. 지금 사냥을 나가면')).toBeVisible();

  await page.goto('/');
  await now.getByRole('button', { name: '바위 앞 떠나기' }).click();
  await ask.getByRole('button', { name: '두고 떠나기' }).click();
  await expect(now).not.toContainText('바위 치는 중');
  await page.goto('/quests');
  await openView(page, '진행 중');
  await expect(await openEntry(page, '세 겹 바위')).toContainText(/3겹 중 2겹째 0\//);
});

test('whoever takes the rock apart has learnt to do without a weapon', async ({ page }, info) => {
  await below(page);
  await post(page.request, '/api/activity/start', { type: 'strike', questId: ROCK });
  await post(page.request, '/api/dev/advance', { minutes: 20 * 60 });
  await page.goto('/quests');
  await openView(page, '진행 중');
  const entry = await openEntry(page, '세 겹 바위');
  await expect(entry).toContainText('바위가 쥐고 있던 것');
  await entry.getByRole('button', { name: /검 끝을 노인의 손에/ }).click();
  await expect(page.getByText('엑스트라 스킬 「체술」').first()).toBeVisible();
  await shot(page, 'rock-taught', info.project.name);

  await page.goto('/skills');
  await page.getByRole('tab', { name: /^체술/ }).click();
  await shot(page, 'rock-skill', info.project.name);
  await expect(page.getByText('무기가 모두 부러져도 물러나지 않고')).toBeVisible();
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
});
