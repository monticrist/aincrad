import { expect, test, type Page } from '@playwright/test';
import { sidewaysScroll, goAlone } from './fixtures.ts';

/** The way in on a public server: make an account, leave, come back. (The dev login below the form exists only in development.) */
const noOverflow = async (page: Page) => expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);

test('an account is made, left and come back to', async ({ page }, info) => {
  const project = info.project.name;
  const shot = (name: string) => page.screenshot({ path: `test-results/screens/${project}/${name}.png`, fullPage: true });
  const id = Date.now().toString(36).slice(-7);
  const name = `여울-${id}`, hero = `R${id}`, password = 'seven swords and a lake';
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'AINCRAD' })).toBeVisible();
  const form = page.locator('form.login-form').first();
  const field = (label: string) => form.getByLabel(label, { exact: true });
  const press = (label: string) => form.locator('button[type=submit]', { hasText: label }).click();
  const alert = form.getByRole('alert');
  await noOverflow(page);
  await shot('login');

  // nothing is sent before there is something to send, and the empty field is where one is taken
  await press('로그인');
  await expect(alert).toHaveText('아이디와 비밀번호를 입력하세요.');
  await expect(field('아이디')).toBeFocused();

  // what a new account needs is said before it is asked for
  await form.getByRole('button', { name: '계정 만들기' }).click();
  await expect(alert).toHaveCount(0);
  await expect(form).toContainText('8자 이상');
  await expect(form).toContainText('비밀번호를 잊으면 계정을 되찾을 수 없습니다.');
  await noOverflow(page);
  await shot('login-join');
  const enter = async (n: string, p: string, again = p) => { await field('아이디').fill(n); await field('비밀번호').fill(p); await field('비밀번호 확인').fill(again); await press('계정 만들기'); };
  for (const [n, p, again, text, where] of [
    ['두 단어', password, password, '아이디는 한글·영문·숫자와 _ - 로 2~20자여야 합니다.', '아이디'],
    [name, 'short', 'short', '비밀번호는 8자 이상이어야 합니다.', '비밀번호'],
    [name, password, `${password}.`, '비밀번호 확인이 비밀번호와 다릅니다.', '비밀번호 확인'],
    [name, 'password1', 'password1', '너무 쉬운 비밀번호입니다. 흔한 말이나 아이디와 비슷한 것은 피하세요.', '비밀번호'],
  ] as const) {
    await enter(n, p, again);
    await expect(alert).toHaveText(text);
    await expect(field(where)).toBeFocused();
    await expect(field(where)).toHaveAttribute('aria-invalid', 'true');
  }
  await noOverflow(page);
  await shot('login-join-refused');
  await enter(name, password);
  await expect(page.getByRole('heading', { name: '새 캐릭터' })).toBeVisible();
  await page.getByLabel('이름', { exact: true }).fill(hero);
  await page.getByRole('button', { name: '아인크라드에 들어간다' }).click();
  await goAlone(page);
  await expect(page.getByRole('region', { name: '현재 상태' }).getByText(hero)).toBeVisible();

  const leave = async () => {
    if (project === 'mobile-390') await page.goto('/more');
    await page.getByRole('button', { name: '로그아웃' }).click();
    await expect(field('아이디')).toBeVisible();
  };
  await leave();
  // a taken name is refused where it was typed
  await form.getByRole('button', { name: '계정 만들기' }).click();
  await enter(name.toUpperCase(), password);
  await expect(alert).toHaveText('이미 쓰이는 아이디입니다. 다른 아이디를 고르세요.');
  await expect(field('아이디')).toBeFocused();
  // back to signing in, with what was typed still there
  await form.getByRole('button', { name: '로그인하기' }).click();
  await expect(field('아이디')).toHaveValue(name.toUpperCase());
  await field('비밀번호').fill('seven swords');
  await press('로그인');
  await expect(alert).toHaveText('아이디나 비밀번호가 맞지 않습니다.');
  await shot('login-wrong');
  await field('비밀번호').fill(password);
  await field('비밀번호').press('Enter');
  await expect(page.getByRole('region', { name: '현재 상태' }).getByText(hero)).toBeVisible();
  await page.reload();
  await expect(page.getByRole('region', { name: '현재 상태' }).getByText(hero)).toBeVisible();
});
