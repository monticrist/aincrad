import { expect, test, type Page } from '@playwright/test';
import { sidewaysScroll } from './fixtures.ts';
import { born, fullParty, get, hunt, newcomer, post, veteran } from './people.ts';

/**
 * Coming back after having been away (A62): the first page begins with the fight that came nearest to a death, told as a scene,
 * and what the time has come to stands below it. It is there until it has been read.
 */
const shots = (page: Page, project: string) => (name: string) => page.screenshot({ path: `test-results/screens/${project}/${name}.png`, fullPage: true });
const screens = async (page: Page) => page.evaluate(() => document.documentElement.scrollHeight / window.innerHeight);
const gone = (page: Page, minutes: number, pinned = true, rngState = 4242) => post(page.request, '/api/dev/advance', { minutes, away: true, ...(pinned && { rngState }) });

test('the worst moment of an absence is played, told, and closed', async ({ page }, info) => {
  const shot = shots(page, info.project.name), wide = info.project.name.startsWith('desktop');
  const fits = async () => { expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0); expect(await screens(page)).toBeLessThanOrEqual(wide ? 1.01 : 3); };
  await newcomer(page.request, 'away');
  await post(page.request, '/api/party', { name: '둘이서', role: 'striker' });
  await post(page.request, '/api/party/hire', { npcId: 'npc-support-1' });
  await hunt(page.request, 'f1-west-field');
  await gone(page, 300, true, 31); // five hours in which one of them comes down to a good quarter, whatever the hour: the grounds change by the clock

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

test('where nothing came near to a death, the news is what was found', async ({ page }, info) => {
  // one far too strong for this ground, which has not been walked yet. Alone: with companions of level 3 to 5 along, one of them has a close call in most absences
  await newcomer(page.request, 'quiet');
  await post(page.request, '/api/dev/character', { level: 20, items: { healingPotion: 20 } });
  await hunt(page.request, 'f1-west-field');
  await gone(page, 240);
  const { away } = await get(page.request, '/api/away');
  expect(away.finds.length).toBeGreaterThan(0);
  await page.goto('/');
  const head = page.getByRole('region', { name: '자리를 비운 동안' }).getByRole('heading', { level: 3 });
  await expect(head).toHaveText(/^큰 고비 없이 .+다$/);
  await expect(head).toContainText(away.finds[0].nameKo);
  await shots(page, info.project.name)('away-6-quiet');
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
  // out of the gate with Mio, and then somewhere much too deep
  const name = await born(page.request, 'lastone');
  await post(page.request, '/api/opening', { answer: 'together', acknowledgeRisk: true });
  await post(page.request, '/api/activity/stop');
  for (let i = 0; i < 10 && (await get(page.request, '/api/dashboard')).character.activity; i++) await post(page.request, '/api/dev/advance', { minutes: 2 });
  await post(page.request, '/api/dev/character', { level: 1, stories: ['f1-fisher', 'f1-medicine', 'f1-post', 'f1-tally'] });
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
  // what it did stands before what it lost (A66)
  const life = page.getByRole('region', { name: '살아온 일' });
  await expect(life.locator('.life-stories li')).toHaveCount(3);
  await expect(life).toContainText('그 전에도 이야기 1편을 끝까지 보았다.');
  await expect(life).toContainText('「서문을 나간 아이」의 끝은 보지 못했다.');
  await expect(life.locator('.life-plaque')).toHaveText(`미오가 서문 안쪽 명판, 돌아오지 못한 사람들의 줄에 ‘${name}’ 이름을 새겼다.`);
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
  if (info.project.name.startsWith('desktop')) expect(await screens(page)).toBeLessThanOrEqual(1.01);
  await expect(last.locator('.scene-lines li').last()).toHaveAttribute('data-now', '', { timeout: 30_000 });
  await shot('away-4-death');

  // whoever comes next finds the name inside the gate
  await page.getByRole('button', { name: '기록을 확인하고 새 캐릭터 만들기' }).click();
  await expect(page.getByRole('heading', { name: '새 캐릭터' })).toBeVisible();
  await post(page.request, '/api/characters', { name: `${name}b`.slice(-16), startingWeapon: 'oneHandedSword' });
  await page.goto('/');
  await expect(page.getByRole('button', { name: '같이 나간다' })).toBeVisible();
  await expect(page.locator('.story-text').last()).toContainText(`${name}.`);
  if (info.project.name !== 'tablet-768') expect(await screens(page)).toBeLessThanOrEqual(1.01);
  await shot('away-5-next');
});
