import { expect, test, type Page } from '@playwright/test';
import { pickGround, sidewaysScroll, squeezedText } from './fixtures.ts';
import { get, hunt, newcomer, post, veteran } from './people.ts';
import { HUNTING_AREAS } from '../../packages/game-data/src/index.ts';

/** A great beast of the field (A76): heard of, sought out, wounded by many, and what stays of it. Its rules: apps/server/test/beasts.api.test.ts. */
const shot = async (page: Page, name: string, project: string) => {
  await page.evaluate(() => scrollTo(0, 0));
  await page.screenshot({ path: `test-results/screens/${project}/${name}.png`, fullPage: true });
};
const fits = async (page: Page) => {
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
  expect(await squeezedText(page)).toEqual([]);
};
const TREE = 'f1-wisteria', BOLT = 'f2-bolt';
// the world is everybody's
test.afterEach(async ({ page }) => {
  for (const id of [TREE, BOLT]) await post(page.request, '/api/dev/beast', { id, wounds: 0 });
  await post(page.request, '/api/dev/floor', { frontier: 1 });
});

test('a tree that walks: seen from the first page, sought out, and a tree again', async ({ page }, info) => {
  test.setTimeout(120_000);
  await veteran(page.request, 'beast');
  await post(page.request, '/api/dev/beast', { id: TREE, wounds: 0 });
  await page.goto('/');
  const news = page.getByRole('region', { name: '세상 소식', exact: true });
  await expect(news).toContainText('등나무');
  await expect(news).toContainText('상처 0/15');
  await fits(page);
  await shot(page, 'beast-dashboard', info.project.name);

  await news.getByRole('link', { name: '자세히' }).click();
  const plate = page.locator('#beast');
  await expect(plate.getByRole('meter', { name: '등나무에게 남은 상처' })).toHaveAttribute('aria-valuenow', '0');
  await expect(plate.getByRole('img')).toBeVisible();
  await expect(plate).toContainText('아직 아무도 상처를 남기지 못했습니다.');
  // what is to come is not told beforehand
  expect(await page.content()).not.toMatch(/꽃 진 등나무|뿌리 내리는|멈춰 선 등나무|다 졌다/);
  await fits(page);
  await shot(page, 'beast-news', info.project.name);

  // going after it is asked about, with what it means; leaving it be is not
  await plate.getByRole('button', { name: '맞서 나서기' }).click();
  const ask = page.getByRole('dialog');
  await expect(ask).toContainText('임계값은 정책이며 생존을 보장하지 않습니다.');
  await expect(ask.getByRole('button', { name: '취소' })).toBeFocused();
  await shot(page, 'beast-ask', info.project.name);
  await ask.getByRole('button', { name: '위험을 이해하고 맞서기' }).click();
  await expect(plate.getByRole('button', { name: '그만 맞서기' })).toBeVisible();
  // alone, it is said that it will not come to anything
  await expect(plate).toContainText('3명 이상이 함께여야 다가갑니다. 지금은 1명입니다.');
  await shot(page, 'beast-sought', info.project.name);

  // on the ground it is on, the same can be said and taken back
  const { area } = (await get(page.request, '/api/dashboard')).around.beast as { area: { id: string; nameKo: string } };
  await page.goto('/hunting');
  await shot(page, 'beast-grounds', info.project.name);
  await pickGround(page, area.nameKo);
  const ground = page.locator('.ground-beast:visible');
  await expect(ground).toContainText('등나무');
  await ground.getByRole('button', { name: '그만 맞서기' }).click();
  await expect(ground.getByRole('button', { name: '맞서 나서기' })).toBeVisible();
  await fits(page);
  await shot(page, 'beast-ground', info.project.name);

  // many wounds on it is another creature, and in the end a tree
  await post(page.request, '/api/dev/beast', { id: TREE, wounds: 7 });
  await page.goto('/world?view=news');
  await expect(plate).toContainText('꽃이 다 졌다');
  await expect(plate).toContainText('상처 7/15');
  await shot(page, 'beast-wounded', info.project.name);
  await post(page.request, '/api/dev/beast', { id: TREE, wounds: 15 });
  await page.reload();
  await expect(plate).toContainText('이제는 걷지 않는다.');
  await expect(plate.getByRole('button', { name: '맞서 나서기' })).toHaveCount(0);
  await expect(plate.locator('.beast-names')).toContainText('나');
  await shot(page, 'beast-fallen', info.project.name);
  // days later another of its kind is there, and who brought down the first is still told (A82)
  await expect(plate).toContainText('마지막 한 그루라고 말하지 않는다');
  await post(page.request, '/api/dev/beast', { id: TREE, wounds: 0, round: 2 });
  await page.reload();
  await expect(plate).toContainText('등나무 두 번째');
  await expect(plate).toContainText('상처 0/15');
  await plate.getByRole('button', { name: /첫 번째 · .*쓰러짐/ }).click();
  await expect(plate.getByRole('listitem').filter({ hasText: '나' }).first()).toBeVisible();
  await fits(page);
  await shot(page, 'beast-second', info.project.name);
  await post(page.request, '/api/dev/beast', { id: TREE, wounds: 15 });
  await page.goto('/');
  await expect(page.getByRole('region', { name: '지금 정할 일' })).toContainText('「등나무」에게 남긴 상처의 보답');
  await expect(page.locator('main')).toContainText('등꽃 가지');
  await fits(page);
  await shot(page, 'beast-thanks', info.project.name);
  // whoever hunts there from now on sees it standing
  await hunt(page.request, (await get(page.request, '/api/world/news')).beast.area.id);
  await post(page.request, '/api/dev/advance', { minutes: 40, rngState: 4242 });
  await page.goto('/hunting');
  await expect(page.locator('.stage-canvas').first()).toBeVisible();
  await page.waitForTimeout(1500);
  await shot(page, 'beast-tree', info.project.name);
});

test('a bull that bolts a gorge: the way beyond is not there until it falls', async ({ page }, info) => {
  test.setTimeout(90_000);
  await newcomer(page.request, 'bolt');
  await post(page.request, '/api/dev/floor', { frontier: 2 });
  await post(page.request, '/api/dev/character', { level: 12 });
  // as far as the gorge, and every cell of it: that alone would show the town behind it, were the way open
  const way = ['f2-savanna', 'f2-east-crags', 'f2-horn-gorge'];
  await post(page.request, '/api/dev/knowledge', { counts: Object.fromEntries(way.flatMap((id) => [[`map:${id}:visited`, 1], ...HUNTING_AREAS[id]!.map.flatMap((row, y) => [...row].map((_, x) => [`map:${id}:${x}.${y}`, 1] as const))])) });
  await post(page.request, '/api/travel', { floor: 2 });
  await post(page.request, '/api/dev/beast', { id: BOLT, wounds: 0 });
  await page.goto('/world?view=news');
  const plate = page.locator('#beast');
  await expect(plate).toContainText('빗장뿔');
  await expect(plate).toContainText('뿔자국 협곡');
  await expect(plate).toContainText('이 소가 쓰러질 때까지');
  await fits(page);
  await shot(page, 'bolt-news', info.project.name);
  // nothing of it is in what the page was sent
  for (const url of ['/api/dashboard', '/api/hunting/areas', '/api/world/news', '/api/knowledge']) expect(JSON.stringify(await get(page.request, url)), url).not.toMatch(/타란|f2-taran|f2-labyrinth|f2-arena/);
  await post(page.request, '/api/dev/beast', { id: BOLT, wounds: 4 });
  await page.reload();
  await expect(plate).toContainText('한쪽 뿔이 벽에 박힌 채');
  await shot(page, 'bolt-cracked', info.project.name);
  await post(page.request, '/api/dev/beast', { id: BOLT, wounds: 9 });
  await page.reload();
  await expect(plate).toContainText('두 뿔이 문설주처럼 서 있다');
  // whoever goes through the gorge now finds the town at its other end
  await hunt(page.request, 'f2-horn-gorge');
  await post(page.request, '/api/dev/advance', { minutes: 5 });
  await page.goto('/world');
  await expect(page.locator('main')).toContainText('타란');
  await fits(page);
  await page.goto('/world?view=news');
  await expect(plate.getByRole('img')).toBeVisible();
  await shot(page, 'bolt-fallen', info.project.name);
});
