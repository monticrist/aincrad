import { expect, test, type Page } from '@playwright/test';
import { sidewaysScroll, squeezedText } from './fixtures.ts';
import { fullParty, get, hunt, newcomer, post, veteran } from './people.ts';

/** What the towns build together (A85): given to, chosen between, and what then stands. Its rules: apps/server/test/works.api.test.ts. */
const shot = async (page: Page, name: string, project: string) => {
  await page.evaluate(() => scrollTo(0, 0));
  await page.screenshot({ path: `test-results/screens/${project}/${name}.png`, fullPage: true });
};
const fits = async (page: Page) => {
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
  expect(await squeezedText(page)).toEqual([]);
};
const WORKS = ['f1-gate-road', 'f1-forest-rest', 'f1-cliff-bridge', 'f1-reed-lookout', 'f1-front-store'];
const work = (page: Page, id: string, as: Record<string, unknown> = {}) => post(page.request, '/api/dev/work', { id, ...as });
const col = async (page: Page) => (await get(page.request, '/api/dashboard')).character.col as number;
// the world is everybody's
test.beforeEach(async ({ page }) => { await newcomer(page.request, 'works'); for (const id of WORKS) await work(page, id); });
test.afterEach(async ({ page }) => { for (const id of WORKS) await work(page, id); });

test('a road out of the gate: found on the first page, given to, and one voice each', async ({ page }, info) => {
  test.setTimeout(120_000);
  await veteran(page.request, 'works');
  await work(page, 'f1-gate-road', { given: 360 });
  const before = await col(page);
  await page.goto('/');
  const news = page.getByRole('region', { name: '세상 소식', exact: true });
  await expect(news).toContainText('시작의 도시 「성문 밖 길」');
  await fits(page);
  await shot(page, 'works-dashboard', info.project.name);
  await news.getByRole('link', { name: '함께하기' }).click();

  await expect(page.getByRole('tab', { name: '공동 사업' })).toHaveAttribute('aria-selected', 'true');
  const entry = page.locator('#work-f1-gate-road-body');
  await expect(entry.getByRole('meter', { name: '성문 밖 길에 모인 콜' })).toHaveAttribute('aria-valuenow', /^4\d$/);
  await expect(entry.getByRole('img')).toHaveCount(2);
  // a way has to be chosen first, and the button says so
  await expect(entry.getByRole('button', { name: /콜 내기$/ })).toBeDisabled();
  await expect(entry).toContainText('먼저 방식을 고르세요.');
  // whoever follows the link has the way, the number and the button in one look
  await expect(entry.getByRole('button', { name: /콜 내기$/ })).toBeInViewport({ ratio: 1 });
  await fits(page);
  await shot(page, 'works-open', info.project.name);
  // nor does a low window hide the button
  const full = page.viewportSize()!;
  if (info.project.name === 'desktop-1366') for (const size of [{ width: 1366, height: 608 }, { width: 1024, height: 768 }]) {
    await page.setViewportSize(size);
    await page.goto('/world?view=works');
    await expect(entry.getByRole('img')).toHaveCount(2);
    await shot(page, `works-open-${size.width}x${size.height}`, info.project.name);
    await expect(entry.getByRole('button', { name: /콜 내기$/ })).toBeInViewport({ ratio: 1 });
  }
  await page.setViewportSize(full);

  await entry.locator('.twork-way', { hasText: '들판의 등' }).click();
  await entry.getByRole('spinbutton', { name: '낼 콜' }).fill('5');
  await expect(entry).toContainText('10콜부터 낼 수 있습니다.');
  await entry.getByRole('spinbutton', { name: '낼 콜' }).fill('150');
  await entry.getByRole('button', { name: '150콜 내기' }).click();
  await expect(entry.getByRole('status')).toContainText('「성문 밖 길」에 150콜을 냈습니다.');
  expect(before - await col(page)).toBe(150);
  await expect(entry).toContainText('내가 낸 몫 150콜');
  await expect(entry.locator('.beast-names')).toContainText('나');
  // another way is one press, and costs nothing
  await entry.locator('.twork-way', { hasText: '길 고르기' }).click();
  await expect(entry.getByRole('status')).toContainText('「길 고르기」 쪽에 표를 주었습니다.');
  await expect(entry.locator('.twork-way', { hasText: '길 고르기' })).toContainText('1표');
  await expect(entry.locator('.twork-way', { hasText: '들판의 등' })).toContainText('0표');
  expect(before - await col(page)).toBe(150);
  await fits(page);
  await shot(page, 'works-given', info.project.name);

  // the rest of it, as far as one may
  await entry.getByRole('button', { name: /^(모자란 만큼 다|낼 수 있는 만큼)$/ }).click();
  await entry.getByRole('button', { name: /콜 내기$/ }).click();
  await expect(entry.getByRole('status')).toContainText('다 모였습니다');
  await expect(entry).toContainText('「길 고르기」 ·');
  await expect(entry.getByRole('spinbutton')).toHaveCount(0);
  await fits(page);
  await shot(page, 'works-paid', info.project.name);
});

test('what stands is seen where it does something, and what is worn says so', async ({ page }, info) => {
  test.setTimeout(150_000);
  await veteran(page.request, 'works');
  await work(page, 'f1-forest-rest', { stands: 'hut', given: 800 });
  await work(page, 'f1-cliff-bridge', { stands: 'stone', worn: true, given: 300 });
  await work(page, 'f1-reed-lookout', { stands: 'tower' });
  await page.goto('/world#work-f1-forest-rest');
  const at = (id: string) => page.locator(`#work-${id}`);
  await expect(at('f1-forest-rest').locator('.twork-state')).toHaveText('서 있음');
  await expect(at('f1-cliff-bridge').locator('.twork-state')).toHaveText('낡아서 멈춤');
  const entry = page.locator('#work-f1-forest-rest-body');
  await expect(entry).toContainText('약초꾼의 오두막');
  await expect(entry).toContainText(/뒤까지 서 있음/);
  await fits(page);
  await shot(page, 'works-stands', info.project.name);
  await page.locator('#work-f1-cliff-bridge-head').click();
  await expect(page.locator('#work-f1-cliff-bridge-body')).toContainText('제때 손보지 못해');
  await fits(page);
  await shot(page, 'works-worn', info.project.name);

  await page.goto('/hunting#ground-f1-horunka-forest');
  await expect(page.locator('#ground-f1-horunka-forest')).toContainText('약초꾼의 오두막');
  await fits(page);
  await shot(page, 'works-grounds', info.project.name);
  await hunt(page.request, 'f1-horunka-forest');
  await post(page.request, '/api/dev/advance', { minutes: 45, rngState: 4242 });
  expect((await get(page.request, '/api/dashboard')).character.activity.stage.works).toEqual(['hut']);
  await page.goto('/hunting');
  await expect(page.locator('.stage-canvas').first()).toBeVisible();
  await page.waitForTimeout(2500);
  await shot(page, 'works-hunt', info.project.name);
  // nobody gives anything out in the field
  await page.goto('/world#work-f1-forest-rest');
  await expect(entry).toContainText('사냥에서 돌아와 마을에 있을 때 낼 수 있습니다.');
});

test('whoever has just begun knows of the first town only', async ({ page }) => {
  await page.goto('/world?view=works');
  await expect(page.locator('#works .fold')).toHaveCount(1);
  expect(await page.content()).not.toMatch(/숲 어귀|벼랑의 다리|물가의 높은|미궁 앞 보급소|호른카 마을|네펜데스|성채터/);
});

test('a town that pays a part of what hired hands ask for a raid says so where the sum stands', async ({ page }, info) => {
  await veteran(page.request, 'works');
  await fullParty(page.request, '여섯이 함께');
  await page.goto('/party');
  const members = page.locator('#party-members');
  await expect(members).toContainText(/레이드 고용비 [\d,]+ 콜/);
  await expect(members).not.toContainText('원정 창고');
  await work(page, 'f1-front-store', { stands: 'store' });
  await page.reload();
  await expect(members).toContainText(/마을의 원정 창고가 [\d,]+콜을 대신 냅니다/);
  await fits(page);
  await shot(page, 'works-party', info.project.name);
});
