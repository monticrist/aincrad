import { expect, test, type Page } from '@playwright/test';
import type { CharacterView, StageEventView } from '@aincrad/shared';
import { openSetting, openView, sidewaysScroll } from './fixtures.ts';
import { newcomer, post } from './people.ts';

/**
 * How one goes out (A63): one choice over the button that sets out, a word before looking for trouble, a leader that is
 * seen for what it is, and an account of it afterwards.
 */
const noOverflow = async (page: Page) => expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
const character = async (page: Page): Promise<CharacterView> => (await (await page.request.get('/api/dashboard')).json()).character;
const attitude = (page: Page) => page.getByRole('radiogroup', { name: /사냥 태도/ });
const leader = (e: StageEventView) => e.k === 'enc' && !!e.chief;

test('one choice sets how much is risked, and is asked about where it risks more', async ({ page }, info) => {
  const shot = (name: string, fullPage = true) => page.screenshot({ path: `test-results/screens/${info.project.name}/${name}.png`, fullPage });
  await newcomer(page.request, 'manner');
  await post(page.request, '/api/dev/character', { level: 4, items: { healingPotion: 20 } });
  await page.goto('/hunting');
  const start = page.locator('.hunt-start'), choice = attitude(page);
  await expect(choice.getByRole('radio', { name: '보통' })).toBeChecked();
  await expect(start).toContainText('낮은 위험');
  await expect(page.getByRole('button', { name: '사냥 시작', exact: true })).toBeInViewport();
  await shot('attitude-normal', false);

  // the lines it stands for are the ones on the page, and those of one's own are named as such
  await choice.getByRole('radio', { name: '조심히' }).check();
  await expect(start).toContainText('외떨어진 적만 고르고');
  await openSetting(page, '안전선');
  const heal = page.getByLabel('회복 포션 사용');
  await expect(heal).toHaveValue('60');
  await heal.fill('70');
  await expect(start).toContainText('직접 정함');
  for (const name of ['조심히', '보통', '거칠게']) await expect(choice.getByRole('radio', { name })).not.toBeChecked();
  await noOverflow(page);
  await shot('attitude-own', false);

  await choice.getByRole('radio', { name: '거칠게' }).check();
  await expect(start).toContainText('위험 불확실');
  await openSetting(page, '교전');
  await expect(page.getByRole('radiogroup', { name: '우두머리' }).getByRole('radio', { name: '찾아다님' })).toBeChecked();
  await shot('attitude-rough');

  // the west field asks nobody for a word, but whoever goes there like this
  await page.getByRole('button', { name: '사냥 시작', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('일부러 위험한 싸움을 찾습니다');
  await expect(dialog).toContainText('거칠게 · 우두머리 찾아다님');
  await noOverflow(page);
  await shot('attitude-confirm', false);
  await dialog.getByRole('button', { name: /위험을 이해/ }).click();
  await expect(page.locator('.hunt-status')).toContainText('거칠게');
  expect((await character(page)).activity).toMatchObject({ risk: 'uncertain', policy: { chiefs: true, breakAt: 75 } });
});

test('a leader is seen on the stage and told of afterwards; a quieter hunt can be made of it at any time', async ({ page }, info) => {
  test.setTimeout(90_000);
  const shot = (name: string, fullPage = true) => page.screenshot({ path: `test-results/screens/${info.project.name}/${name}.png`, fullPage });
  await newcomer(page.request, 'leader');
  await post(page.request, '/api/dev/character', { level: 6, items: { healingPotion: 60, ironSword: 1, leatherCoat: 1 } });
  const { inventory, huntingPolicy } = await character(page);
  for (const itemId of ['ironSword', 'leatherCoat']) await post(page.request, '/api/inventory/equip', { inventoryId: inventory.find((i) => i.itemId === itemId)!.id });
  await post(page.request, '/api/activity/start', { type: 'hunting', areaId: 'f1-west-field', acknowledgeRisk: true, policy: { ...huntingPolicy, breakAt: 75, chiefs: true } });
  // minute by minute until one is on the stage. The page begins with the latest bout, and the hunt goes on by the real clock as well:
  // where another bout has come between finding it and opening the page, the next one is looked for
  let met = false;
  for (let i = 0; i < 240 && !met; i++) {
    await post(page.request, '/api/dev/advance', { minutes: 1, ...(i === 0 && { rngState: 7 }) }); // with this one it comes within ten minutes, as a rule
    const c = await character(page);
    expect(c.activity, 'still out hunting').toBeTruthy();
    if (!c.activity!.stage?.bouts.at(-1)?.ev.some(leader)) continue;
    const first = page.waitForResponse((r) => r.url().includes('/api/dashboard'));
    await page.goto('/hunting');
    met = !!((await (await first).json()) as { character: typeof c }).character.activity?.stage?.bouts.at(-1)?.ev.some(leader);
  }
  expect(met).toBe(true);
  await expect(page.locator('figure.stage .stage-log')).toContainText('우두머리', { timeout: 40_000 });
  await page.locator('figure.stage').screenshot({ path: `test-results/screens/${info.project.name}/attitude-leader.png` });
  await noOverflow(page);

  // long enough for that fight to be settled, and no longer: nobody is safe out there for hours
  await post(page.request, '/api/dev/advance', { minutes: 5 });
  await page.reload();
  await openView(page, '보고');
  await expect(page.getByText(/쓰러뜨린 우두머리 · /)).toBeVisible();
  await noOverflow(page);
  await shot('attitude-report');

  // turning to a quieter hunt is a routine thing: nothing is asked
  await openView(page, '운용');
  await attitude(page).getByRole('radio', { name: '보통' }).check();
  await page.getByRole('button', { name: '운용 변경 적용', exact: true }).click();
  await expect(page.locator('.hunt-status')).toContainText('보통');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // back to the rough one it is
  await attitude(page).getByRole('radio', { name: '거칠게' }).check();
  await page.getByRole('button', { name: '운용 변경 적용', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('더 위험하게 사냥합니다');
  await page.getByRole('dialog').getByRole('button', { name: '위험을 이해하고 적용' }).click();
  await expect(page.locator('.hunt-status')).toContainText('거칠게');
});
