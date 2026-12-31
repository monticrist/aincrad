import { expect, test } from '@playwright/test';
import { sidewaysScroll } from './fixtures.ts';
import { CAREFUL, get, newcomer, post } from './people.ts';

/** What one knows of a boss's blows before a raid, and how somebody who died in one learns what became of it (A80). */
test('a raid says what a known blow would take, and the dead read how it ended', async ({ page }, info) => {
  test.setTimeout(120_000);
  const shot = (name: string, fullPage = true) => page.screenshot({ path: `test-results/screens/${info.project.name}/${name}.png`, fullPage });
  const noOverflow = async () => expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
  const api = page.request, name = await newcomer(api, 'blow');
  await post(api, '/api/dev/character', { level: 8, items: { healingPotion: 5 }, stories: ['f1-strategy'] });
  await post(api, '/api/hunting/policy', { policy: CAREFUL, saveOnly: true });
  await post(api, '/api/party', { name: `${name} 파티`, role: 'striker' });
  await post(api, '/api/raid', { name: `${name} 공략대` });

  // of a boss one knows nothing of, nothing is said but that
  await page.goto('/raid');
  const blows = page.getByRole('region', { name: '내가 그대로 맞으면' });
  await expect(blows).toContainText('이 보스의 공격을 아직 하나도 모릅니다.');
  await expect(blows.locator('dt')).toHaveCount(0);

  // seen once it is told in words, well known in numbers; the heaviest first, and what goes past one's own line is said
  await post(api, '/api/dev/knowledge', { counts: { 'monster:koboldLord:sighted': 5, 'monster:koboldLord:ability:lordCleave': 40, 'monster:koboldLord:ability:lordSweep': 40, 'monster:koboldLord:ability:lordOverhead': 1 } });
  await page.reload();
  await expect(blows.locator('dt').first()).toHaveText('전방 휩쓸기');
  await expect(blows.locator('dd').first()).toHaveText(/^HP의 약 \d+%$/);
  await expect(blows.locator('.facts > div').filter({ hasText: '수직 내려치기' })).not.toContainText('%');
  await expect(blows).toContainText('내 후퇴선은 HP 25%입니다.');
  await expect(blows).not.toContainText('도약 내려찍기');
  await noOverflow();
  await shot('raid-blows');
  await page.goto('/raid?view=time');
  await page.getByRole('button', { name: '이 시각으로 예약' }).click();
  await expect(page.getByRole('dialog')).toContainText('물러나기 전에 쓰러질 수 있습니다.');
  await shot('raid-blows-book', false);
  await page.keyboard.press('Escape');

  // alone and without a line to turn back at, nobody comes home
  await post(api, '/api/hunting/policy', { policy: { ...CAREFUL, potionAt: 0, disengageAt: 0, retreatAt: 0, crystalAt: null }, saveOnly: true, acknowledgeRisk: true });
  const { battleId } = await post(api, '/api/dev/raid-depart');
  for (const seconds of [600, 180]) await post(api, '/api/dev/battle-advance', { battleId, seconds });
  expect((await get(api, '/api/dashboard')).death.raid).toMatchObject({ battleId, floor: 1, won: false });
  await page.goto('/');
  const how = page.locator('.death .facts > div').filter({ hasText: '그 레이드' });
  await expect(how).toContainText(/제1층 보스는 쓰러지지 않았다\(체력 \d+% 남음\)\./);
  await expect(page.getByRole('button', { name: '로그아웃' })).toBeVisible(); // there is no menu here either
  await noOverflow();
  await shot('raid-death');
  await how.getByRole('link', { name: '전투 보고 보기' }).click();
  await expect(page.getByRole('heading', { name: /제1층 보스 방/ }).first()).toBeVisible();
  await expect(page.getByRole('link', { name: '사망 기록으로 돌아가기' })).toBeVisible();
  // the report itself has room, not only its tabs
  await expect(page.getByText('이 전투에서 캐릭터가 사망했습니다.')).toBeInViewport();
  await noOverflow();
  await shot('raid-death-report');
  await page.getByRole('link', { name: '사망 기록으로 돌아가기' }).click();

  // and whoever comes after finds it among the fights of the account
  await page.getByRole('button', { name: '기록을 확인하고 새 캐릭터 만들기' }).click();
  await expect(page.getByRole('heading', { name: '새 캐릭터' })).toBeVisible();
  await post(api, '/api/characters', { name: `${name}b`.slice(-16), startingWeapon: 'oneHandedSword' });
  await page.goto('/party?view=recent');
  await expect(page.locator(`a[href="/battle/${battleId}"]`).first()).toBeVisible();
});

test('the quest of a floor whose boss has fallen no longer promises a raid', async ({ page }, info) => {
  const api = page.request;
  await newcomer(api, 'fallen');
  await page.goto('/quests');
  await expect(page.getByText('이 퀘스트를 마치면 이 층 보스에 도전하는 레이드를 꾸릴 수 있습니다.')).toBeVisible();
  // the world of these tests keeps its boss
  const dash = await get(api, '/api/dashboard');
  await page.route('**/api/dashboard*', (r) => r.fulfill({ json: { ...dash, world: { ...dash.world, frontier: 2 } } }));
  await page.reload();
  await expect(page.getByText('이 층의 보스는 이미 쓰러져서 레이드는 더 꾸릴 수 없습니다.')).toBeVisible();
  await expect(page.getByText('레이드를 꾸릴 수 있습니다.')).toHaveCount(0);
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `test-results/screens/${info.project.name}/quest-fallen.png`, fullPage: true });
});
