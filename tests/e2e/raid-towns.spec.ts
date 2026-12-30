import { expect, test, type Page } from '@playwright/test';
import { sidewaysScroll } from './fixtures.ts';
import { get, newcomer, post } from './people.ts';

/** The towns whose stories one has seen through go along to the boss's door (A64). */
const STORIES = ['f1-runaway', 'f1-medicine', 'f1-grey-muzzle', 'f1-three-days', 'f1-post', 'f1-tally', 'f1-windmill'];
/** The boss room takes one raid at a time: the fight is over before the next test wants it. */
async function overWith(page: Page, battleId: string) {
  for (const seconds of [600, 180]) await post(page.request, '/api/dev/battle-advance', { battleId, seconds });
  const b = await get(page.request, `/api/battles/${battleId}`);
  expect(['lost', 'withdrawn', 'timeout']).toContain(b.status);
  return b;
}
const noOverflow = async (page: Page) => expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);

test('a raid leader asks the towns along, one after another, until the steps are full', async ({ page }, info) => {
  test.setTimeout(90_000);
  const shot = (name: string) => page.screenshot({ path: `test-results/screens/${info.project.name}/${name}.png`, fullPage: true });
  const api = page.request, name = await newcomer(api, 'towns');
  await post(api, '/api/dev/character', { level: 8, items: { healingPotion: 10 }, stories: ['f1-strategy'] });
  await post(api, '/api/party', { name: `${name} 파티`, role: 'striker' });
  await post(api, '/api/raid', { name: `${name} 공략대` });

  // nobody has done anything for anybody yet
  await page.goto('/raid');
  const towns = page.getByRole('region', { name: '함께 가는 마을' });
  await expect(towns).toContainText('아직 따라나서겠다는 마을이 없습니다.');
  await expect(page.getByRole('img', { name: /48명 가운데 1명/ })).toBeVisible();
  await noOverflow(page);
  await shot('raid-towns-none');

  await post(api, '/api/dev/character', { stories: STORIES });
  await page.reload();
  await expect(towns.getByRole('listitem')).toHaveCount(7);
  const asked = async (town: string) => {
    await towns.getByRole('listitem').filter({ hasText: `${town} 사람들` }).getByRole('button', { name: '함께 가자고 하기' }).click();
    await expect(page.getByText(`${town} 사람들이 함께 갑니다.`)).toBeVisible();
  };
  for (const town of ['톨바나', '등잔골', '갈밭나루']) await asked(town);
  await expect(page.getByRole('img', { name: /48명 가운데 19명/ })).toBeVisible();
  await expect(page.getByText('이 인원으로는 이기기 어렵습니다.')).toBeVisible();
  await noOverflow(page);
  await shot('raid-towns-some');

  for (const town of ['메다이 마을', '라젤 마을', '호른카 마을', '시작의 도시']) await asked(town);
  await expect(page.getByRole('img', { name: /48명 가운데 43명/ })).toBeVisible();
  await expect(page.getByText('이 인원으로는 이기기 어렵습니다.')).toHaveCount(0);
  await expect(towns.getByRole('button', { name: '남아 달라고 하기' })).toHaveCount(7);
  await noOverflow(page);
  await shot('raid-towns-all');

  // a story that has ended says that its town will come
  await page.goto('/quests#quest-f1-medicine');
  await expect(page.getByText('호른카 마을 사람들이 이 층 보스의 문 앞까지 함께 가겠다고 합니다.')).toBeVisible();
  await noOverflow(page);
  await shot('raid-towns-story');

  // these tests share one world, whose boss has to stand for the others: so few never win
  await page.goto('/raid');
  for (const town of ['톨바나', '등잔골', '갈밭나루', '메다이 마을', '라젤 마을']) {
    await towns.getByRole('listitem').filter({ hasText: `${town} 사람들` }).getByRole('button', { name: '남아 달라고 하기' }).click();
    await expect(page.getByText(`${town} 사람들은 마을에 남습니다.`)).toBeVisible();
  }
  const { battleId } = await post(api, '/api/dev/raid-depart');
  await page.goto(`/battle/${battleId}`);
  await expect(page.locator('.bt-raid')).toContainText('호른카 마을 사람들');
  await noOverflow(page);
  await page.waitForTimeout(2500);
  await shot('raid-towns-battle');
  expect((await get(api, `/api/battles/${battleId}`)).raid.parties).toHaveLength(3);
  await overWith(page, battleId);
});

test('whoever was not there looks back at the fight that opened a floor, from its beginning', async ({ page }, info) => {
  test.setTimeout(90_000);
  const api = page.request, name = await newcomer(api, 'watch');
  await post(api, '/api/dev/character', { level: 8, stories: ['f1-strategy', ...STORIES.slice(0, 2)] });
  await post(api, '/api/party', { name: `${name} 파티`, role: 'striker' });
  await post(api, '/api/raid', { name: '첫 문을 연 사람들' });
  for (const town of ['f1-town-of-beginnings', 'f1-horunka']) await post(api, '/api/raid/town', { town, along: true });
  const { battleId } = await post(api, '/api/dev/raid-depart');
  const own = await overWith(page, battleId);
  // somebody else altogether comes along; of a fight that opened nothing they are told nothing
  await newcomer(api, 'later');
  expect((await api.get(`/api/battles/${battleId}`)).status()).toBe(404);
  // the world of these tests keeps its boss: the same fight as the server tells it to somebody who was not in it
  await page.route(`**/api/battles/${battleId}*`, (r) => r.fulfill({ json: {
    ...own, status: 'won', onlooker: true, partyId: null, isLeader: false, directives: [], units: own.units.map((u: object) => ({ ...u, isMe: false })),
    raid: { ...own.raid, isRaidLeader: false }, report: { ...own.report, outcome: 'won', mine: null },
  } }));
  await page.goto(`/battle/${battleId}`);
  const scrub = page.locator('.bt-scrub input');
  await expect(page.getByRole('button', { name: '일시 정지' })).toBeVisible();
  await page.getByRole('button', { name: /속도 1배/ }).click();
  await page.getByRole('button', { name: /속도 2배/ }).click();
  await expect(page.getByRole('button', { name: /속도 4배/ })).toHaveText('4배속');
  await expect.poll(async () => Number(await scrub.inputValue())).toBeGreaterThan(60);
  expect(Number(await scrub.inputValue())).toBeLessThan(own.currentTick);
  // nothing here is the onlooker's to decide
  await expect(page.getByRole('tab', { name: '지시', exact: true })).toHaveCount(0);
  await noOverflow(page);
  await page.screenshot({ path: `test-results/screens/${info.project.name}/battle-onlooker.png`, fullPage: true });
});
