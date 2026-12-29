import { expect, test } from '@playwright/test';
import { openView, sidewaysScroll, goAlone } from './fixtures.ts';

test('inventory selection, equipment, rotation and local cape', async ({ page }, info) => {
  const id = Math.floor(Math.random() * 1e7);
  await page.goto('/');
  await page.getByLabel('개발용 표시 이름').fill('inv' + id);
  await page.getByRole('button', { name: '개발용 로그인' }).click();
  await expect(page.getByRole('heading', { name: '새 캐릭터' })).toBeVisible();
  await page.getByLabel('이름', { exact: true }).fill('아렌' + id);
  await page.getByText('한손검', { exact: true }).click();
  await page.getByRole('button', { name: '아인크라드에 들어간다' }).click();
  await goAlone(page);
  await expect(page.getByRole('region', { name: '현재 상태' })).toBeVisible();

  await page.goto('/inventory');
  const menu = page.locator('.saom');
  const tab = (name: string) => menu.getByRole('button', { name, exact: true });
  const entry = (name: string) => menu.locator('.saom-list button', { hasText: name });
  const checkWidth = async () => expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
  await expect(entry('회복 포션')).toBeVisible();
  await checkWidth();
  await page.locator('.saom-stage').screenshot({ path: `test-results/inventory-${info.project.name}.png` });
  await tab('스킬').click();
  await expect(menu.locator('.saom-info')).toContainText('숙련도');
  await tab('장비').click();
  await entry('망토').click();
  await menu.locator('.cape-picker select').selectOption('teal');
  const avatar = menu.getByRole('slider');
  await avatar.press('ArrowRight');
  await expect(avatar).toHaveAttribute('aria-valuenow', '345');
  await checkWidth();
  await tab('스몰 소드 선택').click();
  await expect(entry('스몰 소드')).toHaveAttribute('aria-pressed', 'true');
  // At 345° only the sword projects into this strip. Ignore antialiasing and PNG encoding.
  const bladePixels = () => avatar.evaluate(el => {
    const data = (el as HTMLCanvasElement).getContext('2d')!.getImageData(0, 0, 210, 640).data;
    let solid = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i]! > 200) solid++;
    return solid;
  });
  await expect.poll(bladePixels).toBeGreaterThan(100);
  await tab('해제').click();
  await expect(tab('장착')).toBeEnabled();
  await expect.poll(bladePixels).toBe(0);
  await entry('스몰 소드').click();
  await expect(menu.getByText('착용 미리보기')).toBeVisible();
  await expect.poll(bladePixels).toBeGreaterThan(100);
  await tab('장착').click();
  await expect(tab('해제')).toBeEnabled();
  await expect(menu.getByText('착용 미리보기')).toHaveCount(0);
  await expect.poll(bladePixels).toBeGreaterThan(100);
  await checkWidth();
  await page.screenshot({ path: `test-results/gear-${info.project.name}.png` });
  await tab('소지품').click();
  const count = async () => Number((await entry('회복 포션').innerText()).match(/×(\d+)/)?.[1]);
  const before = await count();
  await openView(page, '상점');
  await page.locator('li.item-row', { hasText: '회복 포션' }).getByRole('button', { name: '구입' }).click();
  await expect(page.locator('li.item-row', { hasText: '회복 포션' })).toContainText(`보유 ${before + 1}`);
  await openView(page, '소지품');
  await expect.poll(count).toBe(before + 1);
  await entry('회복 포션').click();
  await menu.getByRole('button', {name: /모두 판매/}).click();
  await expect(entry('회복 포션')).toHaveCount(0);
  await page.goto('/equipment');
  await expect(page.getByRole('combobox',{name:/망토/})).toHaveValue('teal');
  await page.getByRole('combobox',{name:/전투 자세/}).selectOption('2');
  await page.reload();
  await expect(page.getByRole('combobox',{name:/전투 자세/})).toHaveValue('2');
  await checkWidth();
});

test('player rig rotates and swaps separate layers locally', async ({page}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/rig-lab?tab=players');
  const canvas = page.getByRole('slider', {name:'캐릭터 회전'});
  await expect(canvas).toBeVisible();
  const calls: string[] = [];
  page.on('request', r => { if (r.url().includes('/api/')) calls.push(r.url()); });
  const pixels = () => canvas.evaluate(c => (c as HTMLCanvasElement).toDataURL());
  const frames = new Set<string>();
  for (const direction of ['정면', '우측', '후면', '좌측']) {
    await page.getByRole('button', {name:direction, exact:true}).click();
    frames.add(await pixels());
  }
  expect(frames.size).toBe(4);
  for (const [label, values] of [
    ['무기', ['rapier','mace','dagger','spear','']],
    ['방어구', ['clothTunic','none']],
    ['망토', ['red','ivory','none']],
  ] as const) {
    for (const value of values) {
      const prev = await pixels();
      await page.getByRole('combobox', {name:label}).selectOption(value);
      await expect.poll(async () => (await pixels()) !== prev).toBe(true);
    }
  }
  expect(calls).toEqual([]);
});
