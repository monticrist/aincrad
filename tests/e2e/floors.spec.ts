import { expect, test, type Page } from '@playwright/test';
import { openView, sidewaysScroll, answerAlone } from './fixtures.ts';

/**
 * Each player chooses the floor they stand on, and hunts, shops and raids there (A43). The second floor is opened for
 * these tests and shut again: the server is shared with the specs that expect a first day.
 */
const frontier = (page: Page, floor: number) => page.request.post('/api/dev/floor', { data: { frontier: floor } });
const noOverflow = async (page: Page) => expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);

async function enter(page: Page, prefix: string) {
  const id = Date.now().toString(36).slice(-6);
  expect((await page.request.post('/api/auth/dev-login', { data: { name: `${prefix}-${id}` } })).ok()).toBe(true);
  expect((await page.request.post('/api/characters', { data: { name: `${prefix[0]!.toUpperCase()}${id}`, startingWeapon: 'oneHandedSword' } })).ok()).toBe(true);
  await answerAlone(page.request);
}

test.afterEach(async ({ page }) => { expect((await frontier(page, 1)).ok()).toBe(true); });

test('a player chooses a floor, and hunting, shop and raid are those of that floor', async ({ page }, info) => {
  const shot = (name: string) => page.screenshot({ path: `test-results/screens/${info.project.name}/${name}.png`, fullPage: true });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await enter(page, 'floors');
  expect((await frontier(page, 2)).ok()).toBe(true);
  expect((await page.request.post('/api/dev/character', { data: { level: 8 } })).ok()).toBe(true);

  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: '시작의 도시' })).toBeVisible();
  await shot('floor-town');
  await page.getByRole('main').getByRole('button', { name: /층 선택/ }).click();
  const gate = page.getByRole('dialog', { name: '층 선택' });
  await expect(gate.locator('.gate-row')).toHaveCount(2);
  await expect(gate.locator('.gate-row').nth(0)).toContainText('제2층최전선 · 보스 레이드 준비 중');
  await expect(gate.locator('.gate-row').nth(1)).toContainText('제1층돌파됨');
  await expect(gate.locator('.gate-row').nth(1)).toContainText('지금 여기');
  await expect(gate).toContainText('제3층은 제2층의 보스가 쓰러지면 열립니다.');
  await noOverflow(page);
  await page.screenshot({ path: `test-results/screens/${info.project.name}/floor-gate.png` });
  await gate.getByRole('button', { name: '제2층으로 이동' }).click();
  await expect(gate).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1, name: '울바스' })).toBeVisible();
  await expect(page.locator('.abar')).toContainText('제2층');
  // a quiet day: whether the trader is in town depends on the hour the test runs at
  expect((await page.request.post('/api/dev/world', { data: { trader: null } })).ok()).toBe(true);
  await shot('floor-town-2');

  // the hunting grounds are the second floor's, the first floor's are not on offer
  await page.goto('/hunting');
  await expect(page.getByRole('heading', { level: 1, name: '제2층 사냥터' })).toBeVisible();
  const areas = page.getByRole('list', { name: '제2층 사냥터' });
  await expect(areas).toContainText('황금빛 사바나');
  await expect(areas).not.toContainText('서쪽 평원');
  await noOverflow(page);
  await shot('floor-hunting-2');

  await page.goto('/inventory');
  await openView(page, '상점');
  await expect(page.locator('.shop-shelf')).toHaveText(['소모품', '제2층 장비']);
  await noOverflow(page);
  await shot('floor-shop-2');

  // no boss raid up here yet: said once, with nothing to press that could not work
  await page.goto('/raid');
  await expect(page.locator('#raid-intro')).toContainText('이 층의 보스 레이드는 아직 준비 중입니다');
  await expect(page.getByRole('button', { name: '레이드 결성' })).toHaveCount(0);
  await noOverflow(page);
  await shot('floor-raid-2');
  // from the same page one goes back down, and the page follows
  await page.getByRole('main').getByRole('button', { name: /층 선택/ }).click();
  await gate.getByRole('button', { name: '제1층으로 이동' }).click();
  await expect(page.locator('#raid-intro')).toContainText('이미 쓰러졌습니다');
  // the way up again is offered where the beaten boss is spoken of
  await page.locator('#raid-intro').getByRole('button', { name: '제2층으로 이동' }).click();
  await expect(page.locator('#raid-intro')).toContainText('아직 준비 중입니다');

  // the climb page looks at any floor and says which one stands on
  await page.goto('/climb');
  await expect(page.locator('#climb')).toContainText('지금 이 층에 있습니다.');
  await page.getByRole('button', { name: '제1층', exact: true }).click();
  await expect(page.locator('#climb').getByRole('button', { name: '제1층으로 이동' })).toBeEnabled();
  await noOverflow(page);
  await shot('floor-climb');
  expect(errors).toEqual([]);
});

test('whoever is out hunting is told why the gate is shut to them', async ({ page }, info) => {
  await enter(page, 'gated');
  expect((await frontier(page, 2)).ok()).toBe(true);
  expect((await page.request.post('/api/dev/character', { data: { level: 8, items: { healingPotion: 6 } } })).ok()).toBe(true);
  expect((await page.request.post('/api/travel', { data: { floor: 2 } })).ok()).toBe(true);
  const { areas } = await (await page.request.get('/api/hunting/areas')).json() as { areas: { id: string }[] };
  expect((await page.request.post('/api/activity/start', { data: {
    type: 'hunting', areaId: areas[0]!.id, acknowledgeRisk: true,
    policy: { potionAt: 60, disengageAt: 40, retreatAt: 25, crystalAt: null, swordSkills: 'balanced' },
  } })).ok()).toBe(true);
  await page.goto('/hunting');
  await page.locator('.abar').getByRole('button', { name: /제2층, 층 선택/ }).click();
  const gate = page.getByRole('dialog', { name: '층 선택' });
  await expect(gate).toContainText('사냥 중에는 층을 옮길 수 없습니다');
  await expect(gate.locator('.gate-row')).toHaveCount(2);
  await expect(gate.getByRole('button', { name: /이동/ })).toHaveCount(0);
  await noOverflow(page);
  await page.screenshot({ path: `test-results/screens/${info.project.name}/floor-gate-shut.png` });
  await page.keyboard.press('Escape');
  await expect(gate).toHaveCount(0);
});

test('a quest and a party member of another floor say where they are', async ({ page, browser }, info) => {
  await enter(page, 'party');
  expect((await page.request.post('/api/quests/f1-strategy/accept')).ok()).toBe(true);
  const name = `갈림-${info.project.name}`.slice(0, 20);
  expect((await page.request.post('/api/party', { data: { name, role: 'striker' } })).ok()).toBe(true);
  const ctx = await browser.newContext({ baseURL: info.project.use.baseURL });
  const mate = await ctx.newPage();
  await enter(mate, 'mate');
  const { openParties } = await (await mate.request.get('/api/party')).json() as { openParties: { id: string; name: string }[] };
  expect((await mate.request.post(`/api/party/${openParties.find((o) => o.name === name)!.id}/join`, { data: { role: 'tank' } })).ok()).toBe(true);
  expect((await frontier(page, 2)).ok()).toBe(true);
  expect((await page.request.post('/api/travel', { data: { floor: 2 } })).ok()).toBe(true);

  await page.goto('/party');
  const members = page.locator('#party-members').getByRole('listitem');
  await expect(members).toHaveCount(2);
  await expect(members.filter({ hasText: '제1층에 있음' })).toHaveCount(1);
  await noOverflow(page);
  await page.screenshot({ path: `test-results/screens/${info.project.name}/floor-party.png` });

  await page.goto('/quests');
  const quest = page.getByRole('region', { name: '제1층 공략 준비' });
  await expect(quest.getByRole('button', { name: '완료 보고' })).toBeDisabled();
  await expect(quest).toContainText('제1층의 퀘스트입니다. 그 층에서 이어 갈 수 있습니다.');
  await noOverflow(page);
  await page.screenshot({ path: `test-results/screens/${info.project.name}/floor-quest.png`, fullPage: true });
  await ctx.close();
});
