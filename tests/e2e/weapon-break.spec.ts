import { expect, test, type Page } from '@playwright/test';
import type { CharacterView } from '@aincrad/shared';
import { gotoNav, openSetting, pinOrigin, sidewaysScroll, answerAlone } from './fixtures.ts';

/** Weapons break (A58): the line that sends a hunter home for a repair, the way back out, and what a break looks like. */
const post = async (page: Page, url: string, data: object = {}) => { const r = await page.request.post(url, { data }); expect(r.ok(), `${url} ${await r.text()}`).toBe(true); return r; };
const character = async (page: Page): Promise<CharacterView> => (await (await page.request.get('/api/dashboard')).json()).character;
async function enter(page: Page, prefix: string, dev: object) {
  const id = Date.now().toString(36).slice(-6);
  await post(page, '/api/auth/dev-login', { name: `${prefix}-${id}` });
  await pinOrigin(page, 11);
  await post(page, '/api/characters', { name: `${prefix[0]!.toUpperCase()}${id}`, startingWeapon: 'oneHandedSword' });
  await answerAlone(page.request);
  await post(page, '/api/dev/character', dev);
}
async function until(page: Page, what: string, seen: (c: CharacterView) => boolean, rngState?: number) {
  for (let i = 0; i < 240; i++) {
    const c = await character(page);
    expect(c, `${what}: died`).toBeTruthy();
    if (seen(c)) return c;
    await post(page, '/api/dev/advance', { minutes: 1, ...(i === 0 && rngState && { rngState }) });
  }
  throw new Error(`never ${what}`);
}
const RULES = { potionAt: 50, disengageAt: 40, retreatAt: 25, crystalAt: null, swordSkills: 'balanced' };
const hunt = (page: Page, policy: object) => post(page, '/api/activity/start', { type: 'hunting', areaId: 'f1-west-field', policy: { ...RULES, ...policy } });

test('a worn weapon is repaired before leaving, and sends its hunter home at the line', async ({ page }, info) => {
  test.setTimeout(120_000);
  const shot = (name: string, fullPage = true) => page.screenshot({ path: `test-results/screens/${info.project.name}/${name}.png`, fullPage });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await enter(page, 'worn', { level: 8, items: { healingPotion: 10, ironSword: 1 }, durability: 18 });
  await page.goto('/hunting');

  // At the line: no departure, one click to be ready.
  await expect(page.getByText('무기 내구도 18 · 수리한 뒤에 출발할 수 있습니다.').first()).toBeVisible();
  await expect(page.getByRole('button', { name: '사냥 시작' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '무료로 수리' })).toBeInViewport();
  await expect(page.locator('.hloc').first()).toBeVisible();
  await shot('weapon-worn', false);
  const panel = await openSetting(page, '안전선');
  const line = panel.getByLabel('무기 수리하러 귀환');
  await expect(line).toHaveValue('20');
  await expect(panel).toContainText('내구도 20 이하');
  await line.fill('0');
  await expect(panel).toContainText('내구도가 0이 되면 무기가 부서져 사라집니다.');
  await line.fill('60');
  await expect(panel).toContainText('내구도 60 이하');
  await expect(panel.getByLabel('무기가 부서지면 가방의 다른 무기로 계속 사냥')).toBeChecked();
  await shot('weapon-line');
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
  await page.getByRole('button', { name: '무료로 수리' }).first().click();
  await expect(page.getByText('수리한 뒤에 출발할 수 있습니다.')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '사냥 시작' })).toBeEnabled();
  expect((await character(page)).inventory.find((i) => i.equippedSlot === 'weapon')!.weapon!.durability).toBe(100);

  // On the way home for it, the player may keep it there; otherwise it goes out again by itself.
  await post(page, '/api/dev/character', { durability: 61 });
  await hunt(page, { repairAt: 60 });
  await until(page, 'on its way to a repair', (c) => c.activity?.weaponCall === 'worn', 77);
  await page.reload();
  await expect(page.getByText('무기를 수리하러 돌아가는 중입니다.').first()).toBeVisible();
  await expect(page.getByRole('button', { name: '수리하고 마을에 머물기' }).first()).toBeEnabled();
  await shot('weapon-repair-walk');
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
  const back = await until(page, 'hunting again', (c) => c.activity?.phase === 'hunting' && c.activity.weaponCall === null);
  expect(back.inventory.find((i) => i.equippedSlot === 'weapon')!.weapon!.durability).toBeGreaterThan(60);
  await page.goto('/');
  await expect(page.getByText(/수리하고 다시 사냥하러 나갔습니다/).first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('a weapon that breaks is gone: the spare is drawn, then bare hands and the road home', async ({ page }, info) => {
  test.setTimeout(120_000);
  const shot = (name: string, fullPage = true) => page.screenshot({ path: `test-results/screens/${info.project.name}/${name}.png`, fullPage });
  await enter(page, 'break', { level: 8, items: { healingPotion: 10, ironSword: 1 }, durability: 1 });
  const first = (await character(page)).inventory.find((i) => i.equippedSlot === 'weapon')!;
  await hunt(page, { repairAt: 0 });
  const drawn = await until(page, 'with the spare in hand', (c) => !c.inventory.some((i) => i.id === first.id), 77);
  expect(drawn.inventory.find((i) => i.equippedSlot === 'weapon')?.itemId).toBe('ironSword');
  await page.goto('/');
  await expect(page.getByText('스몰 소드가 부서졌습니다 · 아이언 소드를 꺼내 들었습니다').first()).toBeVisible();

  await post(page, '/api/dev/character', { durability: 1 });
  await until(page, 'fleeing with bare hands', (c) => !c.inventory.some((i) => i.weapon));
  await page.goto('/hunting');
  if ((await character(page)).activity) await expect(page.getByText('맨손으로 마을을 향해 달아나는 중입니다.').first()).toBeVisible();
  await shot('weapon-bare');
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
  await until(page, 'back in town', (c) => !c.activity);
  await page.goto('/hunting');
  await expect(page.locator('.hloc').first()).toBeVisible();
  await expect(page.getByText('무기를 장착해야 사냥할 수 있습니다.').first()).toBeVisible();
  await shot('weapon-none', false);
  await gotoNav(page, '장비');
  await expect(page.getByRole('heading', { name: '장비', exact: true })).toBeVisible();
  await shot('weapon-none-gear', false);

  // With no Col for another either, the town gives the simplest one.
  const left = Math.floor((await character(page)).col / 60);
  for (let n = left; (await character(page)).col >= 120; n = 1) await post(page, '/api/shop/buy', { itemId: 'healingPotion', quantity: Math.max(1, n) });
  await page.goto('/hunting');
  await expect(page.getByText('마을에서 하루에 한 번 기본 무기를 받을 수 있습니다.')).toBeVisible();
  await shot('weapon-given', false);
  await page.getByRole('button', { name: '기본 무기 받기' }).click();
  await expect(page.getByRole('button', { name: '사냥 시작' })).toBeEnabled();
  expect((await character(page)).inventory.find((i) => i.equippedSlot === 'weapon')?.itemId).toBe('smallSword');
});
