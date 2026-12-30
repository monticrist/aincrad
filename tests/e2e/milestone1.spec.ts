import { expect, test, type Page } from '@playwright/test';
import { openTraining, openView, sidewaysScroll, goAlone } from './fixtures.ts';

/**
 * Milestone 1 browser verification: real interactions against an isolated server.
 * Screenshots land in test-results/screens/<project>/ for design review.
 */

const shot = async (page: Page, name: string, project: string) => {
  await page.screenshot({ path: `test-results/screens/${project}/${name}.png`, fullPage: true });
};

async function noHorizontalOverflow(page: Page) {
  const overflow = await sidewaysScroll(page);
  expect(overflow, 'page must not scroll horizontally').toBeLessThanOrEqual(0);
}

async function devLogin(page: Page, name: string) {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'AINCRAD' })).toBeVisible();
  await page.getByLabel('개발용 표시 이름').fill(name);
  await page.getByRole('button', { name: '개발용 로그인' }).click();
  await expect(page.getByRole('heading', { name: '새 캐릭터' })).toBeVisible();
}

test('login → character creation → idle training → level-up choice → skills', async ({ page }, info) => {
  test.setTimeout(120_000);
  const p = info.project.name;
  const user = `e2e-${p}-${Date.now()}`;

  // Login screen
  await page.goto('/');
  await expect(page.getByLabel('아이디', { exact: true })).toBeVisible();
  await expect(page.getByText('Google 계정으로 로그인')).toHaveCount(0); // not set up here, and one can do without
  await noHorizontalOverflow(page);
  await shot(page, '01-login', p);

  // Character creation: permadeath is stated up front
  await devLogin(page, user);
  await expect(page.getByRole('heading', { name: '새 캐릭터' })).toBeVisible();
  await expect(page.getByText('HP가 0이 되면 이 캐릭터는 영구히 사망합니다.')).toBeVisible();
  const submit = page.getByRole('button', { name: '아인크라드에 들어간다' });
  await expect(submit).toBeDisabled();
  await page.getByLabel('이름', { exact: true }).fill('잘못된 이름');
  await expect(page.getByLabel('이름', { exact: true })).toHaveAttribute('aria-invalid', 'true');
  const charName = `R${Math.floor(Math.random() * 1e6)}`;
  await page.getByLabel('이름', { exact: true }).fill(charName);
  await page.getByText('레이피어', { exact: true }).click();
  await noHorizontalOverflow(page);
  await shot(page, '02-create', p);
  await submit.click();
  await goAlone(page);

  // Dashboard: activity bar shows identity, HP and safe-zone risk with text (not color only)
  const bar = page.getByRole('region', { name: '현재 상태' });
  await expect(bar.getByText(charName)).toBeVisible();
  await expect(bar.getByText('안전 구역')).toBeVisible();
  await expect(page.getByRole('heading', { name: '현재 활동' })).toBeVisible();
  await noHorizontalOverflow(page);
  await shot(page, '03-dashboard-idle', p);

  // Start idle training, then simulate time away
  await openTraining(page);
  await page.getByRole('button', { name: '훈련 시작' }).click();
  await expect(page.getByText('훈련 · 세검').first()).toBeVisible();
  // one sees that the training goes on: the character at practice, moving
  const yard = page.getByRole('img', { name: '허수아비를 상대로 기본 공격 훈련을 하는 모습' });
  await expect(yard).toBeVisible();
  const still = await yard.evaluate((el: HTMLCanvasElement) => el.toDataURL());
  await expect.poll(() => yard.evaluate((el: HTMLCanvasElement) => el.toDataURL())).not.toBe(still);
  for (let i = 0; i < 3; i++) {
    // wait for each advance to land, so the pending choices below are final before they are read
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/dev/advance') && r.ok()),
      page.getByRole('button', { name: '개발용: 60분 경과' }).click(),
    ]);
  }
  await expect(bar.getByText(/대기 중인 성장 선택 \d건/)).toBeVisible();
  // the news leads to the one place where it is decided
  await bar.getByRole('link', { name: /대기 중인 성장 선택 \d건/ }).click();
  await expect(page).toHaveURL(/\/character/);
  const growth = page.locator('#growth');
  await expect(growth.getByRole('heading', { name: '싸움법' })).toBeVisible();
  await expect(growth.getByRole('radio')).toHaveCount(3);
  await noHorizontalOverflow(page);
  await shot(page, '04-character-levelup', p);

  // Options persist across reload (server-side, never regenerated)
  const optionsBefore = await growth.locator('.way-name').allTextContents();
  await page.reload();
  await expect(growth.locator('.way-name')).toHaveText(optionsBefore);

  // Choose the first way of fighting: exactly one pending decision is consumed
  const badge = bar.locator('.abar-pending');
  const n = Number((await badge.textContent())?.match(/(\d+)건/)?.[1] ?? 0);
  await growth.locator('.way-option').first().click();
  await growth.getByRole('button', { name: `「${optionsBefore[0]}」 익히기` }).click();
  if (n > 1) await expect(badge).toHaveText(`대기 중인 성장 선택 ${n - 1}건`);
  else await expect(badge).toHaveCount(0);

  // Skills page: proficiency grew through use; slot rules are explained, not silent
  await page.goto('/skills');
  await expect(page.getByRole('heading', { name: '스킬' })).toBeVisible();
  const profText = await page.locator('.skill-row').first().locator('.skill-prof-num').textContent();
  expect(parseFloat(profText ?? '0')).toBeGreaterThan(10);
  await noHorizontalOverflow(page);
  await shot(page, '05-skills', p);

  // Character page with FM-style attribute table
  await page.goto('/character');
  await openView(page, '숙련');
  await expect(page.getByText('소드 스킬 숙련').first()).toBeVisible();
  await noHorizontalOverflow(page);
  await shot(page, '06-character', p);

  // Every module is open since M5; the raid screen states how a raid is formed
  await page.goto('/raid');
  await expect(page.getByRole('heading', { name: '레이드', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '레이드 결성' })).toBeDisabled();
  await shot(page, '07-raid', p);

  // Stopping is a routine action: no confirmation dialog
  await page.goto('/');
  await page.getByRole('button', { name: '활동 중단' }).click();
  await expect(page.getByRole('button', { name: '훈련 시작' })).toBeVisible();
});

test('connection loss shows a reconnection state and recovers', async ({ page }, info) => {
  await devLogin(page, `e2e-net-${info.project.name}-${Date.now()}`);
  await page.getByLabel('이름', { exact: true }).fill(`N${Math.floor(Math.random() * 1e6)}`);
  await page.getByText('한손검', { exact: true }).click(); // the default is now the recommended weapon
  await page.getByRole('button', { name: '아인크라드에 들어간다' }).click();
  await goAlone(page);
  await expect(page.getByRole('heading', { name: '현재 활동' })).toBeVisible();

  await openTraining(page);
  await page.route('**/api/**', (route) => route.abort('internetdisconnected'));
  await page.getByRole('button', { name: '훈련 시작' }).click();
  if (info.project.name.startsWith('desktop')) {
    await expect(page.getByRole('status').filter({ hasText: '재연결 중' })).toBeVisible();
    await shot(page, '08-reconnecting', info.project.name);
  }
  await page.unroute('**/api/**');
  await expect(page.getByRole('button', { name: '훈련 시작' })).toBeEnabled();
  await page.getByRole('button', { name: '훈련 시작' }).click();
  await expect(page.getByRole('button', { name: '활동 중단' })).toBeVisible();
});

test('navigation adapts: rail on desktop, tab bar on mobile', async ({ page }, info) => {
  await devLogin(page, `e2e-nav-${info.project.name}-${Date.now()}`);
  await page.getByLabel('이름', { exact: true }).fill(`V${Math.floor(Math.random() * 1e6)}`);
  await page.getByText('한손검', { exact: true }).click(); // the default is now the recommended weapon
  await page.getByRole('button', { name: '아인크라드에 들어간다' }).click();
  await goAlone(page);
  await expect(page.getByRole('heading', { name: '현재 활동' })).toBeVisible();
  const mobile = info.project.name === 'mobile-390';
  await expect(page.getByRole('navigation', { name: '하단 메뉴' })).toBeVisible({ visible: mobile });
  await expect(page.getByRole('navigation', { name: '주 메뉴' })).toBeVisible({ visible: !mobile });
  if (!mobile) {
    // The icon-only tablet rail keeps the same names and focus states.
    const rail = page.getByRole('navigation', { name: '주 메뉴' });
    const home = rail.getByRole('link', { name: '현황' });
    const hunting = rail.getByRole('link', { name: '사냥' });
    await expect(rail.getByRole('link', { name: '캐릭터' })).toBeVisible();
    await expect(rail.getByRole('link', { name: '스킬' })).toBeVisible();
    await expect(home).toHaveAttribute('aria-current', 'page');
    const selected = await home.evaluate((el) => getComputedStyle(el).backgroundColor);
    await hunting.hover();
    await expect(hunting).toHaveCSS('background-color', 'rgb(255, 240, 213)');
    await home.focus();
    await page.keyboard.press('Tab');
    await expect(hunting).toBeFocused();
    await expect(hunting).toHaveCSS('outline-style', 'solid');
    await page.keyboard.press('Enter');
    await expect(hunting).toHaveAttribute('aria-current', 'page');
    await expect(hunting).toHaveCSS('background-color', selected);
    await expect(home).not.toHaveAttribute('aria-current', 'page');
    await noHorizontalOverflow(page);
    await page.screenshot({ path: `test-results/screens/${info.project.name}/silver-menu.png` });
  }
  if (mobile) {
    await page.getByRole('navigation', { name: '하단 메뉴' }).getByRole('link', { name: '교류' }).click();
    await expect(page.locator('.strip').getByRole('link')).toHaveText(['파티', '레이드', '거래소']);
    await expect(page.getByRole('navigation', { name: '하단 메뉴' }).getByRole('link', { name: '교류' })).toHaveAttribute('aria-current', 'true');
    await page.getByRole('link', { name: '전체 메뉴' }).click();
    await expect(page.getByRole('main').getByRole('link', { name: /레이드/ })).toBeVisible();
    await shot(page, '09-mobile-more', info.project.name);
  }
});
