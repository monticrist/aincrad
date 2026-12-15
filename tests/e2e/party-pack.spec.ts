import { expect, test } from '@playwright/test';

test('seven hunters meet a full pack on the west field', async ({ page }, info) => {
  test.setTimeout(120_000);
  const project = info.project.name;
  await page.goto('/');
  await page.getByLabel('개발용 표시 이름').fill(`full-${project}-${Date.now()}`);
  await page.getByRole('button', { name: '개발용 로그인' }).click();
  const name = `P${Math.floor(Math.random() * 1e7)}`;
  await page.getByLabel('이름', { exact: true }).fill(name);
  await page.getByText('한손검', { exact: true }).click(); // the default is now the recommended weapon
  await page.getByRole('button', { name: '아인크라드에 들어간다' }).click();
  await expect(page.getByRole('region', { name: '현재 상태' }).getByText(name)).toBeVisible();


  const post = async (url: string, data: object) => {
    const response = await page.request.post(url, { data });
    expect(response.ok(), await response.text()).toBeTruthy();
  };
  await post('/api/party', { name: '평원 탐사대', role: 'striker' });
  for (const npcId of ['npc-tank-1', 'npc-striker-1', 'npc-support-1', 'npc-striker-2', 'npc-support-2', 'npc-tank-2']) {
    await post('/api/party/hire', { npcId });
  }
  await page.goto('/party');
  await expect(page.getByText('7/7명', { exact: true })).toBeVisible();
  await page.goto('/hunting');
  await page.getByRole('radio', { name: '시작의 도시 서쪽 평원' }).check();
  await expect(page.getByText(/^전원 합류 시 7인 · 일반 교전당 4~7마리/)).toBeVisible();
  const search = page.getByRole('radiogroup', { name: '무리 탐색' });
  await expect(page.getByText(/평타 확률 · 베기 65% · 찌르기 25% · 휩쓸기 10%/)).toBeVisible();
  await search.getByText('소극적', { exact: true }).click();
  await expect(page.getByText(/^전원 합류 시 7인 · 일반 교전당 1~3마리/)).toBeVisible();
  await search.getByText('적극적', { exact: true }).click();
  await expect(page.getByText(/^전원 합류 시 7인 · 일반 교전당 6~7마리/)).toBeVisible();
  await page.getByRole('button', { name: '사냥 시작' }).click();
  await expect(page.getByRole('region', { name: '함께 사냥' }).getByText('NPC', { exact: true })).toHaveCount(6);
  const advance = page.getByRole('button', { name: '개발용: 1분 경과' });
  const report = page.getByText(/무리 교전 [1-9]\d*회 · 최대 [67]마리 동시 조우/);
  for (let i = 0; i < 3 && !await report.isVisible(); i++) {
    await Promise.all([page.waitForResponse(r => r.url().includes('/api/dev/advance')), advance.click()]);
    await expect(advance).toBeEnabled();
  }
  await expect(report).toBeVisible();
  await expect(page.getByRole('link', { name: /체력 재생 \d+\.\d+/ })).toBeVisible();
  await expect(page.getByText(/동료 합계 · 받은 피해 [1-9].*회복/)).toBeVisible();
  const scene = page.locator('.stage-canvas');
  await scene.evaluate(el => el.scrollIntoView({ block: 'center' }));
  await expect(scene).toHaveAttribute('aria-label', /프렌지 보어/);
  await expect(page.locator('.hate-row')).toHaveCount(7);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await scene.screenshot({ path: `test-results/screens/${project}/pack.png` });
});
