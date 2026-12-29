import { expect, test, type Page } from '@playwright/test';
import { advancePinned, pickGround, pinOrigin, sidewaysScroll, answerAlone } from './fixtures.ts';

/**
 * Towns are found, walked between and fallen back to (A44), all from the hunting page: the list is grouped by known town,
 * a far ground is walked to first, and the recall can name a town.
 */
const FOREST = 'f1-horunka-forest';
const CAREFUL = { potionAt: 60, disengageAt: 0, retreatAt: 0, crystalAt: null, swordSkills: 'balanced' };
const noOverflow = async (page: Page) => expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);

async function enter(page: Page, prefix: string) {
  const id = Date.now().toString(36).slice(-6);
  expect((await page.request.post('/api/auth/dev-login', { data: { name: `${prefix}-${id}` } })).ok()).toBe(true);
  await pinOrigin(page, 11);
  const name = `${prefix[0]!.toUpperCase()}${id}`;
  expect((await page.request.post('/api/characters', { data: { name, startingWeapon: 'oneHandedSword' } })).ok()).toBe(true);
  await answerAlone(page.request);
  expect((await page.request.post('/api/dev/character', { data: { level: 12, items: { healingPotion: 20 } } })).ok()).toBe(true);
  return name;
}

/** Hours of surveying the forest: enough of its map to know the village at its edge. */
async function survey(page: Page) {
  expect((await page.request.post('/api/activity/start', { data: {
    type: 'hunting', areaId: FOREST, acknowledgeRisk: true, policy: { ...CAREFUL, engage: 'scout', scoutFocus: 'area' },
  } })).ok()).toBe(true);
  await advancePinned(page, 20, 4242);
}

/** Time passes on a walk that is already under way (its random state goes on from where it was). */
async function pass(page: Page, minutes: number) {
  expect((await page.request.post('/api/dev/advance', { data: { minutes } })).ok()).toBe(true);
  await page.reload();
}

test('towns are found on the map, chosen for the way back and walked between', async ({ page }, info) => {
  const shot = async (name: string) => {
    await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({ path: `test-results/screens/${info.project.name}/${name}.png`, fullPage: true });
  };
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await enter(page, 'towns');

  // a newcomer knows one town; nothing on the page tells of another
  await page.goto('/hunting');
  const grounds = page.getByRole('list', { name: '제1층 사냥터' });
  const towns = grounds.locator('.htown');
  await expect(towns).toHaveCount(1);
  await expect(towns.first()).toContainText('지금 있는 마을');
  await expect(page.locator('body')).not.toContainText(/호른카 마을|톨바나|메다이|라젤/);
  await expect(page.getByRole('listitem').filter({ has: page.getByRole('radio', { name: /호른카 숲/ }) }).last()).toContainText('바로 사냥 시작');
  await noOverflow(page);
  await shot('towns-newcomer');

  // a day of surveying: the map shows a village, and the way back leads there unless another town is named
  await survey(page);
  const panel = page.getByRole('main');
  await expect(panel.getByText('정보수집 중 · 호른카 숲')).toBeVisible();
  const back = panel.getByLabel('돌아갈 마을');
  await expect(back.locator('option').first()).toHaveText(/가장 가까운 마을 · 호른카 마을/);
  await noOverflow(page);
  await shot('towns-recall');
  await back.selectOption({ label: await back.locator('option').filter({ hasText: /^시작의 도시/ }).innerText() });
  await panel.getByRole('button', { name: '귀환 명령' }).click();
  await expect(panel.getByText('마을로 귀환 중 · 시작의 도시')).toBeVisible();
  // under way, the destination may still change
  await expect(panel.getByRole('button', { name: '행선지 변경' })).toBeDisabled();
  await panel.getByLabel('다른 행선지').selectOption({ index: 1 });
  await panel.getByRole('button', { name: '행선지 변경' }).click();
  await expect(panel.getByText('마을로 귀환 중 · 호른카 마을')).toBeVisible();
  await noOverflow(page);
  await shot('towns-way-back');
  await pass(page, 5);

  // in the village: it leads the list, and the city is a walk away
  await expect(towns).toHaveCount(2);
  await expect(towns.nth(0)).toContainText('호른카 마을');
  await expect(towns.nth(0)).toContainText('지금 있는 마을');
  await expect(towns.nth(1)).toContainText(/걸어서 약 \d분/);
  await noOverflow(page);
  await shot('towns-village');
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: '호른카 마을' })).toBeVisible();
  await expect(page.getByText('새 마을 발견 · 호른카 마을')).toBeVisible();

  await page.goto('/hunting');
  await page.getByRole('button', { name: '시작의 도시 이동' }).click();
  const dialog = page.getByRole('dialog', { name: '위험한 길을 지납니다' });
  if (await dialog.isVisible()) {
    await page.screenshot({ path: `test-results/screens/${info.project.name}/towns-confirm.png` });
    await dialog.getByRole('button', { name: '위험을 이해하고 이동' }).click();
  }
  await expect(panel.getByText('마을 이동 중 · 시작의 도시')).toBeVisible();
  await expect(panel.getByText(/도착까지/)).toBeVisible();
  await noOverflow(page);
  await shot('towns-trip');
  await pass(page, 10);
  await expect(towns.nth(0)).toContainText('시작의 도시');
  expect(errors).toEqual([]);
});

test('one press on a far ground: the walk first, the hunt by itself', async ({ page }, info) => {
  await enter(page, 'faraway');
  await page.goto('/hunting');
  await pickGround(page, '미궁 구역 외곽');
  // the button stays in sight however long the list of grounds is
  await page.evaluate(() => scrollTo(0, 0));
  await expect(page.locator('.hunt-start')).toContainText(/걸어서 약 \d+분 뒤 사냥 시작/);
  await expect(page.getByRole('button', { name: '사냥 시작', exact: true })).toBeInViewport();
  await page.screenshot({ path: `test-results/screens/${info.project.name}/towns-start.png` });
  await page.getByRole('button', { name: '사냥 시작', exact: true }).click();
  await page.getByRole('dialog', { name: '위험한 사냥터에 들어갑니다' }).getByRole('button', { name: '위험을 이해하고 시작' }).click();
  const main = page.getByRole('main');
  await expect(main.getByText('사냥터로 가는 중 · 미궁 구역 외곽')).toBeVisible();
  await expect(main.getByText('도착하면 바로 사냥을 시작합니다.')).toBeVisible();
  await expect(page.locator('.abar')).toContainText('사냥터로 가는 중');
  await noOverflow(page);
  await page.evaluate(() => scrollTo(0, 0));
  await page.screenshot({ path: `test-results/screens/${info.project.name}/towns-approach.png`, fullPage: true });
  await advancePinned(page, 5, 9);
  // there and about it: a first fight may already have sent the hunter to rest
  await expect(main.getByText(/(사냥 중|휴식 중|쉴 자리를 찾는 중) · 미궁 구역 외곽/)).toBeVisible();
});

test('what one companion knows, the party can use', async ({ page, browser }, info) => {
  await enter(page, 'guided');
  const party = `길잡이-${info.project.name}`.slice(0, 20);
  expect((await page.request.post('/api/party', { data: { name: party, role: 'striker' } })).ok()).toBe(true);
  const ctx = await browser.newContext({ baseURL: info.project.use.baseURL });
  const guide = await ctx.newPage();
  const name = await enter(guide, 'knows');
  await survey(guide);
  await page.goto('/hunting');
  await expect(page.locator('.htown')).toHaveCount(1);
  const { openParties } = await (await guide.request.get('/api/party')).json() as { openParties: { id: string; name: string }[] };
  expect((await guide.request.post(`/api/party/${openParties.find((o) => o.name === party)!.id}/join`, { data: { role: 'tank' } })).ok()).toBe(true);
  await page.reload();
  const village = page.locator('.htown').filter({ hasText: '호른카 마을' });
  await expect(village).toContainText(`동료 ${name}의 정보`);
  await expect(village.getByRole('button', { name: '호른카 마을 이동' })).toBeEnabled();
  await noOverflow(page);
  await page.screenshot({ path: `test-results/screens/${info.project.name}/towns-told.png`, fullPage: true });
  await ctx.close();
});
