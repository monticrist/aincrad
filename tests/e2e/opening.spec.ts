import { expect, test, type Page } from '@playwright/test';
import { sidewaysScroll } from './fixtures.ts';
import { born, get, post } from './people.ts';

/**
 * The first quarter of an hour (A61): somebody asks a new character along at the gate, the first fight, the first choice and the
 * first growth happen on the way, and after that one may leave. Whoever says no starts as before.
 */
const OPENING_STORY = 'f1-runaway';
const advance = (page: Page, minutes: number, rngState?: number) => post(page.request, '/api/dev/advance', { minutes, ...(rngState && { rngState }) });
const opening = async (page: Page) => (await get(page.request, '/api/dashboard')).opening;
/** Hunts on, a minute at a time, until the story stands at a step. */
async function until(page: Page, step: string) {
  for (let i = 0; i < 30; i++) {
    if ((await opening(page)).quest.steps.at(-1).id === step) return;
    await advance(page, 1);
  }
  throw new Error(`the story has not come to ${step}`);
}
const screens = async (page: Page) => page.evaluate(() => document.documentElement.scrollHeight / window.innerHeight);

test('a new character is asked along, chooses, grows and may leave', async ({ page }, info) => {
  const shot = (name: string) => page.screenshot({ path: `test-results/screens/${info.project.name}/${name}.png`, fullPage: true });
  const wide = info.project.name.startsWith('desktop');
  const fits = async () => { expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0); expect(await screens(page)).toBeLessThanOrEqual(wide ? 1.01 : 3); };
  await born(page.request, 'opening', 7);
  await page.goto('/');

  // the gate: one question, what it means, and nothing else
  await expect(page.getByRole('heading', { name: '서문 앞' })).toBeVisible();
  await expect(page.getByRole('main')).toContainText('미오라고 해요');
  await expect(page.getByRole('main')).toContainText('물러날 선을 정해 두어도 살아 돌아온다는 보장은 없습니다. 그 전에 쓰러질 수 있습니다.');
  await expect(page.getByRole('navigation')).toHaveCount(0);
  const go = page.getByRole('button', { name: '같이 나간다' });
  await expect(go).toBeInViewport();
  await fits();
  await shot('opening-1-meet');
  await go.click();

  // out there: the fight, what is said, and the scene
  await expect(page.getByRole('heading', { name: '서문을 나간 아이', level: 1 })).toBeVisible();
  const story = page.getByRole('region', { name: '서문을 나간 아이' });
  await expect(story).toContainText('목검');
  await expect(page.locator('.opening-says')).toContainText('발자국이 풀숲 쪽으로');
  await advance(page, 1, 4242);
  await page.reload();
  await expect(story).toContainText('목검');
  await fits();
  await shot('opening-2-search');
  await until(page, 'rock');
  await page.reload();
  await expect(story).toContainText('등은 제가 볼게요');
  await shot('opening-3-rock');

  // the fork, and with it the first level
  await until(page, 'brother');
  await page.reload();
  await expect(story).toContainText('어느 쪽이든 따라갈게요');
  const ways = story.locator('.qs-branch');
  await expect(ways).toHaveCount(2);
  await fits();
  if (info.project.name === 'mobile-390') await expect(ways.first().getByRole('button')).toBeInViewport();
  await shot('opening-4-fork');
  await ways.last().getByRole('button').click();
  await expect(story).toContainText('부러진 방패');
  expect((await get(page.request, '/api/dashboard')).character.level).toBe(2);
  const growth = page.getByRole('region', { name: '싸움법' });
  await expect(growth).toContainText('몸이 가벼워졌죠');
  await expect(story).toContainText('마을까지');
  await fits();
  await shot('opening-5-growth');
  await growth.locator('.way-option').first().click();
  await growth.getByRole('button', { name: /익히기$/ }).click();
  await expect(growth).toHaveCount(0);

  // home, and what the two of them part with
  await advance(page, 3);
  await page.reload();
  const hand = story.getByRole('button');
  await expect(hand.first()).toBeEnabled();
  await shot('opening-6-home');
  await hand.first().click();
  await expect(page.getByRole('heading', { name: '헤어지기 전에' })).toBeVisible();
  await expect(page.getByRole('main')).toContainText('나머지는 우리가 맡을게요');
  const again = page.getByRole('button', { name: '미오와 다시 나간다' });
  await expect(again).toBeInViewport();
  await fits();
  await shot('opening-7-farewell');
  await again.click();
  // a ground one has met something on is no longer taken on hearsay: it is asked for, as on the hunting page
  const sure = page.getByRole('dialog');
  await expect(sure).toContainText('임계값은 정책이며 생존을 보장하지 않습니다.');
  await shot('opening-7b-confirm');
  await sure.getByRole('button', { name: '위험을 이해하고 시작' }).click();

  // from here on the first page is how things stand, and the two of them are out
  await expect(page.locator('#activity')).toBeVisible();
  const d = await get(page.request, '/api/dashboard');
  expect(d.opening).toBeNull();
  expect(d.character.activity.type).toBe('hunting');
  expect(d.character.activity.companions.map((c: { name: string }) => c.name)).toContain('미오');
  await shot('opening-8-after');
});

test('whoever goes alone starts in town, has heard of the child, and is not asked twice', async ({ page }) => {
  await born(page.request, 'alone', 7);
  // a link into the game is not held up by the question
  await page.goto('/hunting');
  await expect(page.getByRole('heading', { name: '서문 앞' })).toHaveCount(0);
  await page.goto('/');
  await page.getByRole('button', { name: '혼자 먼저 둘러본다' }).click();
  await expect(page.locator('#activity').getByRole('link', { name: '사냥터 고르기' })).toBeVisible();
  await page.reload();
  await expect(page.locator('#activity')).toBeVisible();
  const { quests } = await get(page.request, '/api/quests');
  expect(quests.find((q: { id: string }) => q.id === OPENING_STORY).status).toBe('available');
});
