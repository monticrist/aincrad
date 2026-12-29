import { expect, test } from '@playwright/test';
import { openView, sidewaysScroll, answerAlone } from './fixtures.ts';

/** Enhancing a weapon (A51): what a try costs and risks is said before it, the server decides, and the page shows what came of it. */
test('a weapon is enhanced at the smithy, by the smith in town and by oneself', async ({ page }, info) => {
  const shot = (name: string) => page.screenshot({ path: `test-results/screens/${info.project.name}/${name}.png`, fullPage: true });
  const id = Date.now().toString(36).slice(-6);
  const post = async (url: string, data: unknown) => expect((await page.request.post(url, { data })).ok(), url).toBe(true);
  type Bag = { id: string; itemId: string; quantity: number; enhance?: { level: number; used: number } }[];
  const me = async () => (await (await page.request.get('/api/dashboard')).json()).character as { col: number; inventory: Bag };
  const find = async (itemId: string) => (await me()).inventory.find((i) => i.itemId === itemId)!;
  await post('/api/auth/dev-login', { name: `enh-${id}` });
  await post('/api/characters', { name: `E${id}`, startingWeapon: 'oneHandedSword' });
  await answerAlone(page.request);
  await post('/api/dev/character', { level: 5, items: { ironSword: 1, koboldScrap: 99 } });
  await post('/api/inventory/equip', { inventoryId: (await find('ironSword')).id });
  await post('/api/shop/sell', { inventoryId: (await find('koboldScrap')).id, quantity: 60 });

  // from the equipment page straight to the anvil, with this weapon on it
  await page.goto('/equipment');
  await page.locator('.equip-slot', { hasText: '아이언 소드' }).getByRole('link', { name: '강화' }).click();
  const anvil = page.locator('.anvil');
  await expect(anvil.getByRole('combobox')).toHaveValue((await find('ironSword')).id);
  // nobody is born a smith: the one in town is there for that
  await expect(anvil.getByRole('button', { name: '마을 대장장이' })).toHaveAttribute('aria-pressed', 'true');
  await expect(anvil.locator('.anvil-chance')).toContainText('95%');
  await expect(anvil).toContainText('남은 시도 6/6');
  await expect(anvil).toContainText('실패해도 시도 1회와 비용, 재료는 사라집니다.');
  await expect(anvil.locator('.anvil-cost')).toContainText('110 /');
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
  await shot('enhance-town');

  const before = await me();
  await anvil.getByRole('button', { name: '+1 강화' }).click();
  await expect(anvil.getByRole('status')).toContainText(/성공했습니다|실패했습니다/);
  await expect(anvil).toContainText('남은 시도 5/6');
  // and it can be read where one is: the bar at the bottom does not lie over it
  expect(await anvil.getByRole('status').evaluate((el) => {
    const r = el.getBoundingClientRect(), top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!top && (el === top || el.contains(top) || top.contains(el));
  })).toBe(true);
  const once = await find('ironSword');
  expect(once.enhance!.used).toBe(1);
  expect((await me()).col).toBe(before.col - 110);
  await shot('enhance-struck');

  // by oneself it takes the trade
  await anvil.getByRole('button', { name: '직접' }).click();
  await expect(anvil.locator('.btn-reason')).toHaveText('대장장이를 배우고 장착해야 합니다.');
  await page.getByRole('button', { name: '입문하기' }).click();
  await page.getByRole('button', { name: '장착하기' }).click();
  await expect(anvil.locator('.anvil-cost')).toContainText('필요 숙련');
  await shot('enhance-self');

  // the forge is a press away, and the weapon keeps its name wherever it is shown
  await page.locator('#workshop').getByRole('button', { name: '무기 만들기' }).click();
  await expect(page.locator('.work-recipe')).toHaveCount(1);
  if (once.enhance!.level) {
    await page.goto('/inventory');
    await openView(page, '소지품');
    await expect(page.getByRole('main')).toContainText('아이언 소드 +1');
  }
});

test('from the fifth level on a miss takes a level, and that is asked about first', async ({ page }, info) => {
  const id = Date.now().toString(36).slice(-6);
  const post = async (url: string, data: unknown) => page.request.post(url, { data });
  await post('/api/auth/dev-login', { name: `risk-${id}` });
  await post('/api/characters', { name: `R${id}`, startingWeapon: 'oneHandedSword' });
  await answerAlone(page.request);
  await post('/api/dev/character', { level: 5, items: { ironSword: 1 } });
  // a weapon far along takes luck to make: the page is given one, the server is not
  await page.route(/\/api\/dashboard/, async (route) => {
    const res = await route.fetch(), body = await res.json();
    if (body.character) {
      Object.assign(body.character, { col: 5000 });
      const sword = body.character.inventory.find((i: { itemId: string }) => i.itemId === 'ironSword');
      sword.enhance = { ...sword.enhance, level: 4, used: 4 };
      sword.nameKo = '아이언 소드 +4';
      body.character.inventory.push({ ...sword, id: 'scrap', itemId: 'koboldScrap', nameKo: '코볼트 쇳조각', kind: 'material', quantity: 9, weapon: undefined, enhance: undefined });
      body.character.skills.push({ skillId: 'smithing', proficiency: 200, slot: 1, unlockedSwordSkills: [] });
    }
    await route.fulfill({ response: res, json: body });
  });
  let sent = 0;
  await page.route('**/api/character/life', async (route) => { sent += 1; await route.abort(); });
  await page.goto('/skills?view=workshop&enhance=any');
  const anvil = page.locator('.anvil');
  await anvil.getByRole('combobox').selectOption({ label: '아이언 소드 +4' });
  await expect(anvil.locator('.anvil-risk')).toHaveText('실패하면 시도 1회와 비용, 재료를 잃고 +3단계로 내려갑니다.');
  await expect(anvil.locator('.anvil-chance')).toContainText('78%'); // 70 at the level's own need, 8 for the 80 points above it
  await anvil.getByRole('button', { name: '+5 강화' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('실패할 확률은 22%입니다.');
  await page.screenshot({ path: `test-results/screens/${info.project.name}/enhance-risk.png` });
  await dialog.getByRole('button', { name: '취소' }).click();
  await expect(dialog).toBeHidden();
  expect(sent).toBe(0);
  await anvil.getByRole('checkbox').check();
  await expect(anvil.locator('.anvil-chance')).toContainText('88%');
});
