import { expect, test } from '@playwright/test';
import type { MeResponse } from '@aincrad/shared';
import { sidewaysScroll, squeezedText } from './fixtures.ts';
import { newcomer } from './people.ts';

/** What is kept of whoever plays (A83): to be read before one has an account, and with one. */
test('the privacy page is there for everybody', async ({ page }, info) => {
  const phone = info.project.name === 'mobile-390', address = 'keeper.of.the.castle@example.com';
  await page.route('**/api/me', async (route) => {
    const me = (await (await route.fetch()).json()) as MeResponse;
    await route.fulfill({ json: { ...me, contact: address } });
  });
  await page.goto('/');
  await page.getByRole('link', { name: '개인정보처리방침' }).click();
  await expect(page).toHaveURL(/\/privacy$/);
  await expect(page.getByRole('heading', { level: 1, name: '개인정보처리방침' })).toBeVisible();
  await expect(page.getByRole('main')).toContainText('이름, 이메일, 사진은 받지 않습니다');
  await expect(page.getByRole('link', { name: address })).toHaveAttribute('href', `mailto:${address}`);
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
  expect(await squeezedText(page)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollHeight / window.innerHeight)).toBeLessThanOrEqual(phone ? 3 : 1.01);
  await page.screenshot({ path: `test-results/screens/${info.project.name}/privacy-1.png`, fullPage: true });
  await page.getByRole('link', { name: '게임으로' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'AINCRAD' })).toBeVisible();
  await page.screenshot({ path: `test-results/screens/${info.project.name}/privacy-2-door.png` });

  // somebody who plays finds it where their account is, and opens it by its address as well
  await newcomer(page.request, 'reader');
  await page.goto('/account');
  await page.getByRole('link', { name: '개인정보처리방침' }).click();
  await expect(page.getByRole('heading', { level: 1, name: '개인정보처리방침' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: '개인정보처리방침' })).toBeVisible();
  // the page shows before it has heard who is asking: an answer still on its way is nobody's fault
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});
