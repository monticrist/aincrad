import { expect, test } from '@playwright/test';
import { gotoNav, sidewaysScroll, goAlone } from './fixtures.ts';

test('skill selection opens the matching training setup without starting it', async ({ page }, info) => {
  test.setTimeout(90_000);
  const project = info.project.name;
  const mobile = (page.viewportSize()?.width ?? 0) < 768;
  const capture = async (name: string) => {
    await page.evaluate(() => document.fonts.ready);
    expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `test-results/screens/${project}/system-${name}.png` });
  };

  await page.goto('/');
  await page.getByLabel('개발용 표시 이름').fill(`window-${project}-${Date.now()}`);
  await page.getByRole('button', { name: '개발용 로그인' }).click();
  await page.getByLabel('이름', { exact: true }).fill(`하늘${project.split('-').pop()}`);
  await page.getByText('한손검', { exact: true }).click(); // the default is now the recommended weapon
  await page.getByRole('button', { name: '아인크라드에 들어간다' }).click();
  await goAlone(page);
  await expect(page.locator('.adventurer-portrait img')).toBeVisible();
  await page.locator('.adventurer-portrait img').evaluate((el: HTMLImageElement) => el.decode());
  await capture('home');
  await gotoNav(page, '스킬');
  const tabs = page.getByRole('tablist', { name: '스킬 선택' }).getByRole('tab');
  const sword = page.getByRole('tab', { name: /한손검/ });
  await expect(sword).toHaveAttribute('aria-selected', 'true');
  await sword.press('ArrowRight');
  await expect(tabs.nth(1)).toBeFocused();
  await expect(sword).toHaveAttribute('aria-selected', 'true');
  await tabs.nth(1).press('Enter');
  await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');
  await sword.click();
  const move = page.getByRole('button', { name: /슬랜트/ });
  await move.click();
  if (mobile) {
    await expect(page.getByRole('dialog', { name: '기술 상세' })).toBeVisible();
    await page.getByRole('button', { name: '닫기' }).click();
    await expect(move).toBeFocused();
    await move.click();
  }
  await capture('skills');
  await page.getByRole('link', { name: '슬랜트 단련하기' }).click();
  await expect(page.getByLabel('훈련할 소드 스킬')).toHaveValue('slant');
  await expect(page.getByRole('button', { name: '훈련 시작' })).toBeEnabled();
  await page.getByRole('button', { name: '훈련 시작' }).click();
  await expect(page.locator('.activity-title')).toContainText('슬랜트');
  await page.goto('/character');
  await expect(page.locator('.profile .char-name')).toBeVisible();
  await capture('profile');
  await page.goto('/equipment');
  await expect(page.locator('.equip-profile')).toBeVisible();
  await capture('equipment');
});
