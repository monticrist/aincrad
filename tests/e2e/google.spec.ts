import { expect, test, type Page } from '@playwright/test';
import type { MeResponse } from '@aincrad/shared';
import { answerAlone, sidewaysScroll } from './fixtures.ts';
import { newcomer, post } from './people.ts';

const screens = async (page: Page) => page.evaluate(() => document.documentElement.scrollHeight / window.innerHeight);

/**
 * What the way in looks like once there is Google: the server of these tests has none, so what it says of itself is changed on its
 * way to the page. What Google and the server say to each other: apps/server/test/google.api.test.ts.
 */
const say = (page: Page, change: (me: MeResponse) => Partial<MeResponse>) => page.route('**/api/me', async (route) => {
  const me = (await (await route.fetch()).json()) as MeResponse;
  await route.fulfill({ json: { ...me, googleLoginAvailable: true, passwordSignUpAvailable: false, devLoginAvailable: false, ...change(me) } });
});

test('new accounts are made with Google, and an old one still comes in', async ({ page }, info) => {
  const shot = (name: string) => page.screenshot({ path: `test-results/screens/${info.project.name}/${name}.png` });
  await say(page, () => ({}));
  await page.goto('/');
  const google = page.getByRole('link', { name: 'Google 계정으로 시작하기' });
  await expect(google).toBeInViewport();
  await expect(google).toHaveAttribute('href', '/api/auth/google/start');
  await expect(page.getByLabel('아이디', { exact: true })).toBeHidden();
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
  await shot('google-1-door');
  await page.getByText('아이디로 만든 계정으로 들어가기').click();
  await page.getByLabel('아이디', { exact: true }).fill('없는-사람');
  await page.getByLabel('비밀번호', { exact: true }).fill('seven swords and a lake');
  await expect(page.getByRole('button', { name: '계정 만들기' })).toHaveCount(0);
  await shot('google-2-old');
  await page.getByRole('button', { name: '로그인', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('아이디나 비밀번호가 맞지 않습니다.');
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
});

test('an account with a password can be tied to Google', async ({ page }, info) => {
  const wide = info.project.name !== 'mobile-390';
  await newcomer(page.request, 'tied');
  await say(page, (me) => ({ account: me.account && { ...me.account, ways: ['password'] } }));
  await page.goto('/');
  if (!wide) await page.getByRole('link', { name: '전체 메뉴' }).click();
  await page.getByRole('link', { name: '계정', exact: true }).click();
  await expect(page.getByRole('list', { name: '들어오는 방법' })).toHaveText('아이디와 비밀번호');
  await expect(page.getByRole('link', { name: 'Google 계정과 잇기' })).toHaveAttribute('href', '/api/auth/google/start?link=1');
  await expect(page.getByRole('link', { name: 'Google 계정과 잇기' })).toBeInViewport({ ratio: 1 });
  // the way to call others stands under it: on a phone that is a second screen
  expect(await screens(page)).toBeLessThanOrEqual(wide ? 1.01 : 2);
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `test-results/screens/${info.project.name}/account-1.png` });
  await page.goto('/account?google=taken');
  await expect(page.getByRole('alert')).toContainText('다른 Google 계정을 고르세요');
});

test('whoever came in by the wrong door leaves again before they make a character', async ({ page }, info) => {
  const id = Date.now().toString(36).slice(-7), hero = `W${id}`, name = `먼저-${id}`, password = 'seven swords and a lake';
  // somebody has a character under a name of their own, and pressed Google first: that makes an empty account beside it
  await post(page.request, '/api/auth/register', { name, password });
  await post(page.request, '/api/characters', { name: hero, startingWeapon: 'dagger' });
  await answerAlone(page.request);
  await post(page.request, '/api/auth/dev-login', { name: `empty-${id}` });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '새 캐릭터' })).toBeVisible();
  const leave = page.getByRole('button', { name: '로그아웃' });
  await expect(leave).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('button', { name: '아인크라드에 들어간다' })).toBeInViewport({ ratio: 1 });
  await leave.click();
  // back at the way in, and what they had is there again
  const form = page.locator('form.login-form').first();
  await form.getByLabel('아이디', { exact: true }).fill(name);
  await form.getByLabel('비밀번호', { exact: true }).fill(password);
  await form.locator('button[type=submit]').click();
  await expect(page.getByRole('region', { name: '현재 상태' }).getByText(hero)).toBeVisible();
  await expect(page.getByRole('heading', { name: '새 캐릭터' })).toHaveCount(0);
});
