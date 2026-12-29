import { expect, test } from '@playwright/test';
import { sidewaysScroll } from './fixtures.ts';

test('isolated lab replays every packet, steps, drops and resyncs', async ({ page }, info) => {
  const api: string[] = [];
  const errors: string[] = [];
  page.on('request', r => { if (new URL(r.url()).pathname.startsWith('/api/')) api.push(r.url()); });
  page.on('pageerror', e=>errors.push(e.message));
  await page.goto('/combat-lab');
  await expect(page.getByRole('heading', {name:'AINCRAD Combat Lab'})).toBeVisible();
  const choose=page.getByLabel('시나리오');
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  const scene=page.locator('.stage-canvas');
  await expect(scene).toBeVisible();
  await page.getByLabel('모의 지연').selectOption('0');
  await expect(button('일시 정지')).toBeEnabled();
  await button('일시 정지').click();
  const range=page.getByLabel('재생 위치');
  const start=Number(await range.inputValue());
  await button('한 프레임').click();
  await expect.poll(async()=>Number(await range.inputValue())).toBeGreaterThan(start);
  await page.getByLabel('재생 속도').selectOption('0.5');
  await page.locator('.lab-events button').nth(5).click();
  await expect(page.locator('pre').first()).toContainText('"link": 4');
  await expect(scene).toBeVisible();
  await scene.scrollIntoViewIfNeeded();
  await expect.poll(()=>scene.evaluate(el=>(el as HTMLCanvasElement).getContext('2d')!.getImageData(20,20,1,1).data[3])).toBe(255);
  await page.screenshot({path:'test-results/screens/'+info.project.name+'/combat-lab.png',fullPage:true});
  for (const [id, count] of [['solo',5],['multi',6],['clash',6],['broke',9],['cover',4],['cut',5],['death',6],['settle',2],['hide',2],['camp',2],['found',8],['rejoin',9]] as const) {
    await choose.selectOption(id);
    await expect(page.locator('.lab-events button')).toHaveCount(count);
    if (id === 'clash') {
      await page.locator('.lab-events button').nth(4).click();
      await expect(page.locator('pre').first()).toContainText('"durability": 99');
    }
    await expect(scene).toBeVisible();
    if (id === 'broke') {
      await page.locator('.lab-events button').nth(5).click();
      await expect(page.locator('pre').first()).toContainText('"k": "broke"');
      for (let i = 0; i < 6; i++) await button('한 프레임').click();
      await page.screenshot({path:'test-results/screens/'+info.project.name+'/combat-lab-broke.png'});
      await page.locator('.lab-events button').nth(8).click();
      await page.screenshot({path:'test-results/screens/'+info.project.name+'/combat-lab-bare.png'});
    }
    if (id==='rejoin') {
      await expect(button('재접속')).toBeVisible();
      await expect(page.locator('summary')).toContainText('다시 동기화 1');
    } else {
      await page.locator('.lab-events button').last().click();
      await expect(button('재생')).toBeVisible();
      await button('다시 보기').click();
    }
  }
  await button('연결 끊기').click();
  await button('재접속').click();
  await expect(page.locator('summary')).toContainText('다시 동기화 2');
  await page.locator('summary').click();
  await expect(page.locator('details pre')).toContainText('encounterId');
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
  expect(api).toEqual([]);
  expect(errors).toEqual([]);
});
