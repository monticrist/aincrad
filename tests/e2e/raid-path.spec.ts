import { expect, test } from '@playwright/test';
import { sidewaysScroll, goAlone } from './fixtures.ts';

/** Hunting → exploration → growth → raid: the path shows one next step and follows what the player does. */
test('the raid path leads from a new character to the quest and stays on the raid page', async ({ page }, info) => {
  const p = info.project.name;
  const secrets = async () => { for (const s of ['코볼트', '일루팡', 'koboldLord']) expect(await page.content()).not.toContain(s); };
  const noOverflow = async () => expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
  const shot = (name: string) => page.screenshot({ path: `test-results/screens/${p}/${name}.png`, fullPage: true });
  await page.goto('/');
  await page.getByLabel('개발용 표시 이름').fill(`path-${p}-${Date.now()}`);
  await page.getByRole('button', { name: '개발용 로그인' }).click();
  await page.getByLabel('이름', { exact: true }).fill(`P${Math.floor(Math.random() * 1e7)}`);
  await page.getByText('한손검', { exact: true }).click();
  await page.getByRole('button', { name: '아인크라드에 들어간다' }).click();
  await goAlone(page);

  const path = page.getByRole('region', { name: '제1층 보스까지' });
  await expect(path.getByRole('listitem')).toHaveCount(7);
  const next = path.locator('[aria-current="step"]');
  await expect(next).toHaveCount(1);
  await expect(next).toContainText('공략 퀘스트');
  await noOverflow();
  await secrets();
  await shot('raid-path-new');

  await next.getByRole('link', { name: '퀘스트 보기' }).click();
  await page.getByRole('button', { name: '퀘스트 받기' }).click();
  await expect(page.getByText('퀘스트를 받았습니다.')).toBeVisible();
  await page.goto('/raid');
  await expect(next).toContainText('사냥');
  await expect(next.getByRole('link', { name: '사냥하러 가기' })).toBeVisible();
  await noOverflow();
  await secrets();
  await shot('raid-path-raid');

  // the step's link leads to a hunt that can be started, on a phone too
  await next.getByRole('link', { name: '사냥하러 가기' }).click();
  await expect(page.getByRole('button', { name: '사냥 시작', exact: true })).toBeVisible();
  expect(await page.evaluate(() => window.innerWidth)).toBe(info.project.use.viewport!.width);
  await noOverflow();
  await page.getByRole('button', { name: '사냥 시작', exact: true }).click({ trial: true });
  await shot('raid-path-hunting');

  expect((await page.request.post('/api/dev/character', { data: { level: 8, items: { healingPotion: 6 } } })).ok()).toBe(true);
  await page.goto('/quests');
  await page.getByRole('button', { name: '완료 보고' }).click();
  await expect(page.locator('li.qs-branch').filter({ hasText: '선발대' })).toContainText('0/12');
  await secrets();
});
