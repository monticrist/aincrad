import { expect, test } from '@playwright/test';

/** The climbing race: limits of the floor, first discoveries counted from a real hunt, and the empty states of a young world. */
test('the climb page shows the growth limits, and a hunt puts the character on the board', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const id = Date.now().toString(36).slice(-6);
  const shot = (name: string) => page.screenshot({ path: `test-results/screens/${info.project.name}/${name}.png`, fullPage: true });
  expect((await page.request.post('/api/auth/dev-login', { data: { name: `climb-${id}` } })).ok()).toBe(true);
  expect((await page.request.post('/api/characters', { data: { name: `C${id}`, startingWeapon: 'oneHandedSword' } })).ok()).toBe(true);

  await page.goto('/climb');
  await expect(page.getByRole('heading', { level: 1, name: '등반 경쟁' })).toBeVisible();
  await expect(page.locator('#climb-growth')).toContainText('레벨 상한');
  await expect(page.locator('#climb-growth')).toContainText('제2층(다음)');
  await expect(page.locator('#climb')).toContainText('아직 내 기록이 없습니다');
  await expect(page.locator('#climb-monument')).toContainText('아직 새겨진 이름이 없습니다');
  await shot('climb-new');

  const policy = { potionAt: 60, disengageAt: 50, retreatAt: 40, crystalAt: null, swordSkills: 'balanced', engage: 'scout', scoutFocus: 'area' };
  expect((await page.request.post('/api/activity/start', { data: { type: 'hunting', areaId: 'f1-west-field', policy, acknowledgeRisk: true } })).ok()).toBe(true);
  await expect.poll(async () => {
    await page.request.get('/api/dashboard');
    return ((await (await page.request.get('/api/climb')).json()) as { me: { discoveries: number } | null }).me?.discoveries ?? 0;
  }, { timeout: 90_000, intervals: [3000] }).toBeGreaterThan(0);
  await page.reload();
  await expect(page.locator('#climb-standings tr[data-me]')).toContainText(`C${id}`);
  await expect(page.locator('#climb')).toContainText('내 순위');
  await shot('climb-ranked');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  // nothing undiscovered is named
  expect(await page.content()).not.toMatch(/일루팡|koboldLord|미드나이트/);
  expect(errors).toEqual([]);
});

/** A world some floors on: many names, long names, the fallen, and a switch back to a finished race (served by the test). */
test('a finished race: standings, raids and the monument stay readable', async ({ page }, info) => {
  const id = Date.now().toString(36).slice(-6);
  expect((await page.request.post('/api/auth/dev-login', { data: { name: `stone-${id}` } })).ok()).toBe(true);
  expect((await page.request.post('/api/characters', { data: { name: `S${id}`, startingWeapon: 'oneHandedSword' } })).ok()).toBe(true);
  const own = await (await page.request.get('/api/climb')).json();
  const names = Array.from({ length: 20 }, (_, i) => (i === 3 ? '가나다라마바사아자차카타' : `검사${i + 1}`));
  const day = (n: number) => new Date(Date.UTC(2026, 10, n, 12)).toISOString();
  const view = (floor: number) => ({
    ...own, floors: [{ floor: 2, cleared: false }, { floor: 1, cleared: true }],
    frontier: { floor, openedAt: day(20), cleared: floor === 1, hasBoss: floor === 1 }, racers: 64,
    growth: { ...own.growth, level: 9, xpRate: 24 },
    standings: names.map((name, i) => ({ rank: i + 1, name, level: 9 - (i % 4), points: 402 - i * 17, discoveries: 42 - i, raidPoints: 240 - i * 11, raids: 3, lastAttack: i === 0, fallen: i === 1, isMe: i === 3 })),
    me: { rank: 4, name: names[3], level: 6, points: 351, discoveries: 39, raidPoints: 207, raids: 3, lastAttack: false, fallen: false, isMe: true },
    attempts: [
      { raidName: '제1층 공략대', leaderName: '검사1', status: 'won', startedAt: day(20), durationMs: 571_000, bossHpLeft: 0, fallen: 2 },
      { raidName: '두 번째 시도', leaderName: '검사2', status: 'timeout', startedAt: day(18), durationMs: 720_000, bossHpLeft: 6, fallen: 0 },
      { raidName: '첫 시도', leaderName: '검사2', status: 'lost', startedAt: day(15), durationMs: 312_000, bossHpLeft: 61, fallen: 7 },
    ],
    monument: [{ floor: 1, clearedAt: day(20), record: { raidName: '제1층 공략대', leaderName: '검사1', attempts: 3, openedAt: day(1), durationMs: 571_000,
      lastAttack: { name: '검사1', kind: 'player' }, names: names.map((name, i) => ({ name, party: '첫째', fallen: i === 1 || i === 7, isMe: i === 3 })) } }],
  });
  await page.route('**/api/climb*', (r) => r.fulfill({ json: view(r.request().url().includes('floor=1') ? 1 : 2) }));
  await page.goto('/climb');
  await page.getByRole('button', { name: '제1층', exact: true }).click();
  await expect(page.locator('#climb')).toContainText('보스가 쓰러졌고 순위가 굳었습니다.');
  await expect(page.locator('#climb-attempts')).toContainText('보스 체력 6% 남김');
  await expect(page.locator('#climb-monument')).toContainText('3번째 도전');
  await page.screenshot({ path: `test-results/screens/${info.project.name}/climb-past.png`, fullPage: true });
  // the score is on screen without scrolling the table sideways
  const score = page.locator('#climb-standings tbody tr').first().locator('td').nth(1);
  expect(await score.evaluate((e) => e.getBoundingClientRect().right <= window.innerWidth)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

/** The report of a raid puts the part each played first, and says who ended it (the fight is a real one, the report the test's). */
test('a raid report ranks everyone by contribution', async ({ page }, info) => {
  test.setTimeout(90_000);
  const id = Date.now().toString(36).slice(-6);
  expect((await page.request.post('/api/auth/dev-login', { data: { name: `report-${id}` } })).ok()).toBe(true);
  expect((await page.request.post('/api/characters', { data: { name: `R${id}`, startingWeapon: 'oneHandedSword' } })).ok()).toBe(true);
  await page.goto('/raid-lab?preset=party6&parties=2&sentinels=0&rules=combat-1.9&loadout=experienced&seed=5');
  const run = page.waitForResponse((r) => r.url().endsWith('/raid-lab/run'));
  await page.getByRole('button', { name: '새 레이드 시작' }).click();
  const { view } = await (await run).json();
  const allies = view.units.filter((u: { side: string }) => u.side === 'ally');
  const units = allies.map((u: { id: string; nameKo: string; kind: string; role: string }, i: number) => ({
    id: u.id, nameKo: u.nameKo, kind: u.kind, role: u.role, state: i === 2 ? 'down' : 'active', dmgDealt: 300 + i * 40, dmgTaken: 300, healed: 0, kills: 0, skillsUsed: 9,
    switches: 1, dodges: 4, hitByTelegraph: 0, counterHitsTaken: 1, guarded: 2, potionsUsed: 0, skillsCut: 0, notesKo: ['스위치로 1번 이어 쳤습니다.'],
    contribution: { score: Math.round((0.3 + i * 0.12) * 10) / 10, rank: allies.length - i },
  }));
  const fake = '00000000-0000-4000-8000-000000000001';
  await page.route(`**/api/battles/${fake}*`, (r) => r.fulfill({ json: { ...view, id: fake, report: {
    outcome: 'won', durationMs: 300_000, causes: [], units, lastAttack: { nameKo: units[0].nameKo, kind: 'player', mine: true },
    mine: { xp: 120, col: 431, items: [{ nameKo: '코트 오브 미드나이트', quantity: 1 }], died: false },
  } } }));
  await page.goto(`/battle/${fake}`);
  const report = page.locator('#battle-report');
  await expect(report).toContainText('마지막 일격을 넣었습니다.');
  await expect(report.locator('tbody tr').first()).toContainText('1위');
  await expect(report).toContainText('1.0배가 레이드 한 사람의 평균입니다.');
  await report.screenshot({ path: `test-results/screens/${info.project.name}/climb-report.png` });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
