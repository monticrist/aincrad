import { expect, test, type Page } from '@playwright/test';
import type { MeResponse, ReportView } from '@aincrad/shared';
import { sidewaysScroll, squeezedText } from './fixtures.ts';
import { born, get, newcomer, post } from './people.ts';

/** Calling somebody into the game, and what whoever runs it is told of those who came (A81). The rules: apps/server/test/invites.api.test.ts. */
const screens = async (page: Page) => page.evaluate(() => document.documentElement.scrollHeight / window.innerHeight);
const fits = async (page: Page, most: number) => {
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
  expect(await squeezedText(page)).toEqual([]);
  expect(await screens(page)).toBeLessThanOrEqual(most);
};

test('a link brings somebody here, and both hear of it', async ({ page, browser }, info) => {
  test.setTimeout(90_000);
  const phone = info.project.name === 'mobile-390', shot = (p: Page, name: string) => p.screenshot({ path: `test-results/screens/${info.project.name}/${name}.png` });
  await newcomer(page.request, 'host');
  await post(page.request, '/api/party', { name: '부르는 파티', role: 'striker' });
  const host = (await get(page.request, '/api/dashboard')).character.name as string;
  // found from where one looks for people as well
  await page.goto('/party?view=people');
  await page.getByRole('link', { name: '내 초대 주소' }).click();
  const plate = page.locator('#invite'), link = plate.getByLabel('내 초대 주소');
  await expect(link).toHaveValue(/\/i\/[a-z0-9]{8}$/);
  await expect(plate).toContainText('이 주소로 온 사람 0명');
  await fits(page, phone ? 2 : 1.01);
  await shot(page, 'invite-1-mine');
  const url = await link.inputValue();

  const other = await browser.newContext({ viewport: info.project.use.viewport!, baseURL: new URL(url).origin });
  try {
    const guest = await other.newPage();
    await guest.goto(url);
    await expect(guest.getByText(`「${host}」 님이 아인크라드로 불렀습니다.`)).toBeVisible();
    expect(await sidewaysScroll(guest)).toBeLessThanOrEqual(0);
    await shot(guest, 'invite-2-door');
    // it is not lost on the way in, wherever that leads
    const name = `손님${info.parallelIndex}${Date.now() % 10_000}`;
    await post(guest.request, '/api/auth/dev-login', { name });
    await guest.goto('/');
    await guest.getByLabel('이름', { exact: true }).fill(name);
    await guest.getByRole('button', { name: '아인크라드에 들어간다' }).click();
    await expect.poll(async () => (await get(guest.request, '/api/dashboard')).character?.name).toBe(name);
    expect((await get(guest.request, '/api/dashboard')).partyLetters).toBe(1);
    // and is of no use afterwards
    expect(await guest.evaluate(() => localStorage.getItem('aincrad.invite'))).toBeNull();
    await page.reload();
    await expect(plate).toContainText('이 주소로 온 사람 1명');
    await expect(plate).toContainText(name);
    await page.goto('/');
    await expect(page.getByText(`${name}`).first()).toBeVisible();
  } finally {
    await other.close();
  }
});

test('whoever runs the game sees how far people came', async ({ page }, info) => {
  await born(page.request, 'owner');
  await page.goto('/account');
  await expect(page.getByRole('link', { name: '운영 기록 보기' })).toHaveCount(0);
  await page.goto('/report');
  await expect(page.getByRole('alert')).toBeVisible();
  // the server of these tests is run by nobody: what it would say to them is put in on the way
  await page.route('**/api/me', async (route) => {
    const me = (await (await route.fetch()).json()) as MeResponse;
    await route.fulfill({ json: { ...me, account: me.account && { ...me.account, role: 'admin' } } });
  });
  const steps = ([['account', 48, 6], ['character', 42, 5], ['hunt', 37, 9], ['level3', 28, 4], ['again', 19, 3], ['level5', 14, 2], ['story', 11, 1], ['level8', 7, 0], ['raid', 4, 1]] as const).map(([k, n, stopped]) => ({ k, n, stopped }));
  const days = Array.from({ length: 14 }, (_, i) => ({ day: new Date(Date.UTC(2026, 11, 31 - i)).toISOString().slice(0, 10), door: 41 - i * 2, links: i % 4, fresh: 9 - (i % 7), invited: i % 3, players: 16 - i, back: 9 - (i % 9), minutes: 2150 - i * 140 }));
  await page.route('**/api/report', (route) => route.fulfill({ json: { people: 48, steps, days } satisfies ReportView }));
  await page.goto('/account');
  await page.getByRole('link', { name: '운영 기록 보기' }).click();
  await expect(page.getByRole('row', { name: /사냥을 나갔다/ })).toContainText('77%');
  await expect(page.getByRole('row', { name: /12\.31/ })).toContainText('35.8시간');
  await page.screenshot({ path: `test-results/screens/${info.project.name}/report.png`, fullPage: true });
  await fits(page, info.project.name.startsWith('desktop') ? 1.01 : 2);
});
