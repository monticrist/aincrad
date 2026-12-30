import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { sidewaysScroll } from './fixtures.ts';

/**
 * What a raid learned of how a floor boss changes stays in the bestiary for the next one: told more exactly the better it
 * is known, and to whoever has not seen it not at all, neither on the page nor in what the server sends. So does the boss's
 * ordinary swing, in the slot every monster has for its ordinary attack. A raid ends differently every time, so what an
 * account has seen is given to it here; the way there from a real raid is tested in apps/server/test/boss-phase.api.test.ts.
 */
const LORD = '일루팡 더 코볼트 로드';
const fact = (rest: string) => `monster:koboldLord:${rest}`;
/** the boss as an account knows it that has fought it, but never brought it far enough to change */
const FOUGHT = { [fact('sighted')]: 3, [fact('interval')]: 3, [fact('ability:lordSweep')]: 6, [fact('ability:lordCleave')]: 2, [fact('ability:lordCrusher')]: 1 };
const PHASES = { [fact('phase:guardsFirst')]: 10, [fact('phase:guards')]: 3, [fact('phase:guardsLast')]: 1, [fact('phase:weapon')]: 1 };
/** whatever would tell that it changes at all */
const TRACES = ['phase', '단계 변화', '근위병', '무기 교체', '전투 초반', '전투 중반', '전투 후반'];

let n = 0;
/** Signs a new account in, with a character and what it has seen of the boss. */
async function enter(api: APIRequestContext, seen: Record<string, number>) {
  const id = Date.now().toString(36).slice(-6) + n++;
  const name = `P${id}`;
  for (const [url, data] of [
    ['/api/auth/dev-login', { name: `phase-${id}` }], ['/api/characters', { name, startingWeapon: 'oneHandedSword' }], ['/api/dev/knowledge', { counts: seen }],
  ] as const) {
    const res = await api.post(url, { data });
    expect(res.ok(), `${url} ${await res.text()}`).toBe(true);
  }
  return name;
}

/** Opens a page and returns, as text, what the server sent for it. */
async function open(page: Page, path: string, api: string) {
  const [res] = await Promise.all([page.waitForResponse((r) => new URL(r.url()).pathname === api), page.goto(path)]);
  return res.text();
}
const entry = (page: Page) => page.getByRole('region', { name: LORD, exact: true });
const changes = (page: Page) => entry(page).getByRole('listitem').filter({ hasText: '단계 변화' });

async function noTrace(page: Page, sent: string, traces = TRACES) {
  const shown = await page.getByRole('main').innerHTML();
  for (const trace of traces) {
    expect(sent, `the answer tells of ${trace}`).not.toContain(trace);
    expect(shown, `the page tells of ${trace}`).not.toContain(trace);
  }
}
async function shot(page: Page, name: string, project: string) {
  expect(await sidewaysScroll(page), 'page must not scroll sideways').toBeLessThanOrEqual(0);
  await page.screenshot({ path: `test-results/screens/${project}/${name}.png`, fullPage: true });
}

test('the bestiary tells whoever saw the boss change what changes and when, as well as it is known', async ({ page }, info) => {
  await enter(page.request, { ...FOUGHT, ...PHASES });
  await open(page, '/world?view=monsters', '/api/knowledge');
  await expect(changes(page)).toHaveCount(4);
  // seen ten times, three times, once: the number, about when, only which part of the fight
  await expect(changes(page).nth(0)).toContainText('확인근위병 호출 — 체력이 75% 남으면 북쪽과 남쪽 안쪽 통로로 근위병이 들어온다. (한 번에 3명)관찰 10회');
  await expect(changes(page).nth(1)).toContainText('추정근위병 호출 — 체력이 절반쯤 남으면 북쪽과 남쪽 안쪽 통로로 근위병이 들어온다.관찰 3회');
  await expect(changes(page).nth(2)).toContainText('관찰근위병 호출 · 전투 후반관찰 1회');
  await expect(changes(page).nth(3)).toContainText('관찰무기 교체 · 전투 후반관찰 1회');
  // the attack that comes with the spear has not been seen, and is not told of
  await expect(entry(page)).not.toContainText('도약');
  await shot(page, 'boss-phase-bestiary', info.project.name);
});

test('whoever has not seen it finds no trace of it, until they buy what others saw', async ({ page, playwright, baseURL }, info) => {
  await enter(page.request, FOUGHT);
  await noTrace(page, await open(page, '/world?view=monsters', '/api/knowledge'));
  await expect(entry(page)).toContainText('전방 휩쓸기');
  await shot(page, 'boss-phase-unseen', info.project.name);

  // somebody who was there sells what they know of the boss
  const other = await playwright.request.newContext({ baseURL });
  const seller = await enter(other, { ...FOUGHT, ...PHASES });
  expect((await other.post('/api/market/info', { data: { subjectKind: 'monster', subjectId: 'koboldLord', price: 5 } })).ok()).toBe(true);
  await other.dispose();

  const offers = await open(page, '/market', '/api/market');
  await page.getByRole('tab', { name: '정보 거래' }).click();
  const offer = page.getByRole('region', { name: '정보 매물' }).getByRole('listitem').filter({ hasText: seller });
  await expect(offer).toContainText('제공 조각9이미 앎5새 조각4');
  await noTrace(page, offers);
  await offer.getByRole('button', { name: '정보 구입' }).click();
  await expect(page.getByText('새 조각 4개를 얻었습니다.')).toBeVisible();

  // the slots it changed are marked, and hearsay stops short of certainty
  const marked = page.getByRole('region', { name: '이번 구입으로 바뀐 칸' }).locator('li[data-changed]');
  await expect(marked).toHaveCount(4);
  await expect(marked.nth(0)).toContainText('단계 변화추정근위병 호출 — 체력이 4분의 3쯤 남으면');
  await expect(marked.nth(3)).toContainText('단계 변화관찰무기 교체 · 전투 후반');
  await shot(page, 'boss-phase-bought', info.project.name);

  await open(page, '/world?view=monsters', '/api/knowledge');
  await expect(changes(page)).toHaveCount(4);
});

test('its ordinary swing stands in the 기본 공격 slot of whoever met it, and of whoever buys that from them', async ({ page, playwright, baseURL }, info) => {
  const attack = entry(page).getByRole('listitem').filter({ hasText: '기본 공격' });
  const told = '도끼 휘두르기 — 틈틈이 도끼를 짧게 휘둘러 앞쪽 가까이를 넓게 벤다. 막거나 물러서면 덜 다친다.';
  await enter(page.request, FOUGHT);
  const sent = await open(page, '/world?view=monsters', '/api/knowledge');
  await expect(attack).toHaveText('기본 공격미확인—');
  await noTrace(page, sent, ['lordSlash', '도끼 휘두르기']);

  // somebody from a raid, where it swings all the time, sells what they know of the boss
  const met = { ...FOUGHT, [fact('ability:lordSlash')]: 60 };
  const other = await playwright.request.newContext({ baseURL });
  const seller = await enter(other, met);
  expect((await other.post('/api/market/info', { data: { subjectKind: 'monster', subjectId: 'koboldLord', price: 5 } })).ok()).toBe(true);
  await other.dispose();

  const offers = await open(page, '/market', '/api/market');
  await page.getByRole('tab', { name: '정보 거래' }).click();
  await noTrace(page, offers, ['lordSlash', '도끼 휘두르기']);
  await page.getByRole('region', { name: '정보 매물' }).getByRole('listitem').filter({ hasText: seller }).getByRole('button', { name: '정보 구입' }).click();
  const marked = page.getByRole('region', { name: '이번 구입으로 바뀐 칸' }).locator('li[data-changed]');
  await expect(marked).toHaveCount(1);
  await expect(marked).toContainText(`기본 공격추정${told}관찰 5회`);
  await shot(page, 'boss-swing-bought', info.project.name);

  // the same page for somebody who was there themselves
  await enter(page.request, met);
  await open(page, '/world?view=monsters', '/api/knowledge');
  await expect(attack).toContainText(`기본 공격확인${told} (예고 동작이 있음)관찰 60회`);
  await expect(attack).toContainText('예고 동작을 더 잘 피합니다 (+12%)');
  await shot(page, 'boss-swing-bestiary', info.project.name);
});
