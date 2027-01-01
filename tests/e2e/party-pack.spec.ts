import { expect, test } from '@playwright/test';
import type { DashboardResponse, StageBoutView } from '../../packages/shared/src/index.ts';
import { advancePinned, openSetting, openView, pickGround, pinOrigin, sidewaysScroll, goAlone } from './fixtures.ts';

/** Pinned character and hunt (dev fixtures); later time skips continue from the activity's stored random state. */
const PACK_SEED = 3;

test('a full party of six meets a full pack on the west field (A34 capacity)', async ({ page }, info) => {
  test.setTimeout(180_000);
  const project = info.project.name;
  await page.goto('/');
  await page.getByLabel('개발용 표시 이름').fill(`full-${project}-${Date.now()}`);
  await page.getByRole('button', { name: '개발용 로그인' }).click();
  await expect(page.getByRole('heading', { name: '새 캐릭터' })).toBeVisible();
  await pinOrigin(page, PACK_SEED);
  await page.reload();
  const name = `P${Math.floor(Math.random() * 1e7)}`;
  await page.getByLabel('이름', { exact: true }).fill(name);
  await page.getByText('한손검', { exact: true }).click(); // the default is now the recommended weapon
  await page.getByRole('button', { name: '아인크라드에 들어간다' }).click();
  await goAlone(page);
  await expect(page.getByRole('region', { name: '현재 상태' }).getByText(name)).toBeVisible();


  const post = async (url: string, data: object) => {
    const response = await page.request.post(url, { data });
    expect(response.ok(), await response.text()).toBeTruthy();
  };
  await post('/api/party', { name: '평원 탐사대', role: 'striker' });
  for (const npcId of ['npc-tank-1', 'npc-striker-1', 'npc-support-1', 'npc-striker-2', 'npc-support-2']) {
    await post('/api/party/hire', { npcId });
  }
  // a seventh member is refused: a party holds six including the leader
  const over = await page.request.post('/api/party/hire', { data: { npcId: 'npc-tank-2' } });
  expect((await over.json()).error).toBe('party_full');
  await page.goto('/party');
  await expect(page.getByText('6/6명', { exact: true })).toBeVisible();
  await page.goto('/hunting');
  await pickGround(page, '시작의 도시 서쪽 평원');
  await expect(page.getByText(/^전원 합류 시 6인 · 일반 교전당 \d+~\d+마리/)).toBeVisible();
  const search = page.getByRole('radiogroup', { name: '무리 탐색' });
  await openSetting(page, '소드 스킬');
  await expect(page.getByText(/평타 확률 · 베기 65% · 찌르기 25% · 휩쓸기 10%/)).toBeVisible();
  await openSetting(page, '교전');
  await search.getByText('소극적', { exact: true }).click();
  await expect(page.getByText(/^전원 합류 시 6인 · 일반 교전당 1~\d+마리/)).toBeVisible();
  await search.getByText('적극적', { exact: true }).click();
  await expect(page.getByText(/^전원 합류 시 6인 · 일반 교전당 \d+~\d+마리/)).toBeVisible();
  await page.getByRole('button', { name: '사냥 시작' }).click();
  await expect(page.locator('figure.stage')).toBeVisible();
  await openView(page, '보고');
  await expect(page.getByRole('region', { name: '함께 사냥' }).getByText('NPC', { exact: true })).toHaveCount(5);
  const advance = page.getByRole('button', { name: '개발용: 1분 경과' });
  const report = page.getByText(/무리 교전 [1-9]\d*회 · 최대 [4-7]마리 동시 조우/);
  await expect(page.getByRole('button', { name: '개발용: 1분 경과' })).toBeVisible();
  await advancePinned(page, 1, PACK_SEED);
  for (let i = 0; i < 3 && !await report.isVisible(); i++) {
    await Promise.all([page.waitForResponse(r => r.url().includes('/api/dev/advance')), advance.click()]);
    await expect(advance).toBeEnabled();
  }
  await expect(report).toBeVisible();
  await expect(page.getByRole('link', { name: /체력 재생 \d+\.\d+/ })).toBeVisible();
  await expect(page.getByText(/동료 합계 · 받은 피해 [1-9].*회복/)).toBeVisible();
  await openView(page, '전투');
  const scene = page.locator('.stage-canvas');
  await scene.evaluate(el => el.scrollIntoView({ block: 'center' }));
  // six who go looking for groups also have to catch their breath (A48): go on until the stage shows them fighting
  const boars = /프렌지 보어/;
  for (let i = 0; i < 8 && !boars.test(await scene.getAttribute('aria-label') ?? ''); i++) {
    await Promise.all([page.waitForResponse(r => r.url().includes('/api/dev/advance')), advance.click()]);
    await expect(advance).toBeEnabled();
    await expect(scene).toHaveAttribute('aria-label', boars, { timeout: 8_000 }).catch(() => undefined);
  }
  await expect(scene).toHaveAttribute('aria-label', boars);
  await expect(page.locator('.hate-row')).toHaveCount(6);
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
  await scene.screenshot({ path: `test-results/screens/${project}/pack.png` });
  // two species share this field, and a group may hold both: each kind is named with its number (A45)
  const mixed = page.locator('.stage').getByText(/[가-힣 ]+ \d마리, [가-힣 ]+ \d마리와 교전/).first();
  for (let i = 0; i < 6 && !await mixed.isVisible(); i++) {
    await Promise.all([page.waitForResponse(r => r.url().includes('/api/dev/advance')), advance.click()]);
    await expect(advance).toBeEnabled();
    await mixed.waitFor({ state: 'visible', timeout: 8_000 }).catch(() => undefined);
  }
  await expect(mixed).toBeVisible();
  await scene.screenshot({ path: `test-results/screens/${project}/pack-mixed.png` });
  // the end of a fight leaves everything below the stage where it was, the recall button too. Six go from one group straight to the
  // next while they are fresh, so the page is told one of their fights once more, and after it a round in which they meet nobody
  let told!: DashboardResponse, fight: StageBoutView | undefined;
  for (let i = 0; i < 20 && !fight; i++) {
    if (i) await post('/api/dev/advance', { minutes: 1 });
    told = await (await page.request.get('/api/dashboard?interest=stage')).json() as DashboardResponse;
    fight = told.character!.activity!.stage!.bouts.find((b) => b.phase === 'hunting' && b.ev[0]?.k === 'enc' && b.ev.at(-1)!.k === 'kill');
  }
  const stage = told.character!.activity!.stage!;
  stage.bouts = [fight!, { ...fight!, at: new Date(Date.parse(fight!.at) + stage.boutMs).toISOString(), ev: [] }];
  await page.route('**/api/dashboard*', (route) => route.fulfill({ json: told }));
  await page.reload();
  await openView(page, '전투');
  const depth = () => page.locator('.stage').evaluate((el) => Math.round(el.getBoundingClientRect().bottom - el.querySelector('canvas')!.getBoundingClientRect().bottom));
  await expect(page.locator('.stage-log')).toContainText(/\S/, { timeout: 20_000 });
  const during = await depth();
  await expect(page.locator('.stage-now')).toHaveText('사냥감을 찾는 중', { timeout: 40_000 });
  expect(await depth()).toBe(during);
});
