import { expect, test } from '@playwright/test';
import { answerAlone, sidewaysScroll, squeezedText } from './fixtures.ts';

/** A young world: what this floor can still give, no attempt yet, a blank stone. Nobody is ranked against anybody. */
test('the climb page shows the limits of the floor, its gear, and a monument still blank', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const id = Date.now().toString(36).slice(-6);
  expect((await page.request.post('/api/auth/dev-login', { data: { name: `climb-${id}` } })).ok()).toBe(true);
  expect((await page.request.post('/api/characters', { data: { name: `C${id}`, startingWeapon: 'oneHandedSword' } })).ok()).toBe(true);
  await answerAlone(page.request);

  await page.goto('/climb');
  await expect(page.getByRole('heading', { level: 1, name: '등반', exact: true })).toBeVisible();
  await expect(page.locator('#climb')).toContainText('아직 어느 공략대도 돌파하지 못했습니다');
  const growth = page.locator('#climb-growth');
  await expect(growth).toContainText('레벨 상한');
  await expect(growth).toContainText('제2층(다음)');
  // the next floor's shop is ahead of this one's, and asks for a higher level
  for (const row of ['상점 무기 공격력', '상점 방어구 방어력', '그 무기를 드는 레벨']) {
    const [here, next] = (await growth.getByRole('row', { name: row }).getByRole('cell').allTextContents()).map(Number);
    expect(next!, row).toBeGreaterThan(here!);
  }
  await expect(page.locator('#climb-monument')).toContainText('아직 새겨진 이름이 없습니다');
  await page.screenshot({ path: `test-results/screens/${info.project.name}/climb-new.png`, fullPage: true });
  await expect(page.getByText(/순위|점수/)).toHaveCount(0);
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
  // nothing undiscovered is named
  expect(await page.content()).not.toMatch(/일루팡|koboldLord|미드나이트/);
  expect(errors).toEqual([]);
});

/** A world some floors on: raids of many parties and of one, long names, the fallen, booked raids (served by the test). */
test('the monument keeps the party leaders and the Last Attack of the raid that broke through', async ({ page }, info) => {
  const id = Date.now().toString(36).slice(-6);
  expect((await page.request.post('/api/auth/dev-login', { data: { name: `stone-${id}` } })).ok()).toBe(true);
  expect((await page.request.post('/api/characters', { data: { name: `S${id}`, startingWeapon: 'oneHandedSword' } })).ok()).toBe(true);
  await answerAlone(page.request);
  const own = await (await page.request.get('/api/climb')).json();
  const day = (n: number) => new Date(Date.UTC(2026, 10, n, 12)).toISOString();
  const soon = (h: number) => new Date(Math.ceil(Date.now() / 1_800_000) * 1_800_000 + h * 3_600_000).toISOString();
  const name = (i: number, more: object = {}) => ({ name: i === 3 ? '가나다라마바사아자차카타' : `검사${i + 1}`, party: `파티 ${i + 1}`, raidLeader: i === 0, npc: false, fallen: i === 1, isMe: i === 3, ...more });
  const view = (floor: number) => ({
    ...own, floors: [{ floor: 3, cleared: false }, { floor: 2, cleared: true }, { floor: 1, cleared: true }],
    frontier: { floor, openedAt: day(20), cleared: floor < 3, hasBoss: true },
    growth: { ...own.growth, level: 9, xpRate: 24 },
    booked: floor < 3 ? [] : [
      { raidId: 'r1', raidName: '세 번째 도전', leaderName: '검사1', startsAt: soon(3), parties: 8, maxParties: 8, fighting: false },
      { raidId: 'r2', raidName: '아주 긴 이름을 가진 늦은 밤 공략대', leaderName: '검사2', startsAt: soon(30), parties: 5, maxParties: 8, fighting: false },
    ],
    attempts: floor < 3 ? [{ raidName: '제1층 공략대', leaderName: '검사1', status: 'won', startedAt: day(20), durationMs: 571_000, bossHpLeft: 0, fallen: 2 }] : [
      { raidName: '두 번째 시도', leaderName: '검사2', status: 'timeout', startedAt: day(18), durationMs: 720_000, bossHpLeft: 6, fallen: 0 },
      { raidName: '첫 시도', leaderName: '검사2', status: 'lost', startedAt: day(15), durationMs: 312_000, bossHpLeft: 61, fallen: 7 },
    ],
    monument: [
      { floor: 2, clearedAt: day(24), record: { raidName: '여섯이서', attempts: 1, openedAt: day(20), durationMs: 402_000, parties: 1,
        names: [name(0), name(1), name(3), name(4), name(5, { name: '하린', npc: true }), name(6, { name: '도윤', npc: true })],
        lastAttack: { name: '하린', kind: 'npc', fallen: false, isMe: false } } },
      { floor: 1, clearedAt: day(20), record: { raidName: '제1층 공략대', attempts: 3, openedAt: day(1), durationMs: 571_000, parties: 8,
        names: Array.from({ length: 8 }, (_, i) => name(i)), lastAttack: { name: '검사2', kind: 'player', fallen: true, isMe: false }, battleId: 'b0000000-0000-4000-8000-000000000001' } },
    ],
  });
  await page.route('**/api/climb*', (r) => r.fulfill({ json: view(Number(new URL(r.request().url()).searchParams.get('floor') ?? 3)) }));
  await page.goto('/climb');
  const attempts = page.locator('#climb-attempts');
  await expect(attempts).toContainText('세 번째 도전');
  await expect(attempts).toContainText('보스 체력 6% 남김');
  const stones = page.locator('#climb-monument .fold');
  // the newest line is open: one party alone, all of it
  await expect(stones.nth(0)).toContainText('파티원');
  await expect(stones.nth(0).locator('.cl-last')).toContainText('하린');
  // the ones before it say who and when, and open when asked. Several parties: their leaders only, the raid's own marked
  await expect(stones.nth(1)).toContainText(/제1층.*제1층 공략대 · 2026\. 11\. 20\./);
  await stones.nth(1).getByRole('button').click();
  await expect(stones.nth(1)).toContainText('3번째 도전 · 8개 파티');
  await expect(stones.nth(1).locator('.cl-names > li')).toHaveCount(8);
  await expect(stones.nth(1).getByLabel('레이드 리더')).toHaveCount(1);
  // the dead are marked with a word, not by the line through the name alone
  await expect(stones.nth(1).locator('.cl-last')).toContainText('사망');
  // the fight itself can be looked back at, where it is kept (A65)
  await expect(stones.getByRole('link', { name: '그날의 전투 보기' })).toHaveCount(1);
  await page.screenshot({ path: `test-results/screens/${info.project.name}/climb-stone.png`, fullPage: true });
  await page.getByRole('button', { name: '제1층', exact: true }).click();
  await expect(page.locator('#climb')).toContainText('「제1층 공략대」 공략대가 돌파했습니다. 이 층의 보스에는 다시 도전할 수 없습니다.');
  await expect(attempts).not.toContainText('세 번째 도전');
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
});

/** The climb goes on for years; the page must not grow with it (served by the test). */
test('four floors up, after many attempts, the climb page is still no longer than the layout budget', async ({ page }) => {
  const id = Date.now().toString(36).slice(-6), wide = page.viewportSize()!.width >= 1024;
  expect((await page.request.post('/api/auth/dev-login', { data: { name: `high-${id}` } })).ok()).toBe(true);
  expect((await page.request.post('/api/characters', { data: { name: `H${id}`, startingWeapon: 'oneHandedSword' } })).ok()).toBe(true);
  await answerAlone(page.request);
  const own = await (await page.request.get('/api/climb')).json();
  const day = (n: number) => new Date(Date.UTC(2026, 10, n, 12)).toISOString(), soon = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();
  const names = Array.from({ length: 8 }, (_, i) => ({ name: `가나다라마바사아자차${i}`, party: `파티 ${i + 1}`, raidLeader: !i, npc: false, fallen: i % 3 === 1, isMe: i === 2 }));
  await page.route('**/api/climb*', (r) => r.fulfill({ json: { ...own,
    floors: [5, 4, 3, 2, 1].map((floor) => ({ floor, cleared: floor < 5 })), frontier: { floor: 5, openedAt: day(28), cleared: false, hasBoss: true },
    booked: [3, 30].map((h) => ({ raidId: `r${h}`, raidName: '아주 긴 이름을 가진 늦은 밤 공략대', leaderName: '검사2', startsAt: soon(h), parties: 5, maxParties: 8, fighting: false })),
    attempts: Array.from({ length: 8 }, (_, i) => ({ raidName: `이번에는 꼭 넘는 공략대 ${i}`, leaderName: '검사2', status: i % 2 ? 'lost' : 'timeout', startedAt: day(27 - i), durationMs: 712_000, bossHpLeft: 6 + i, fallen: i })),
    monument: [4, 3, 2, 1].map((floor) => ({ floor, clearedAt: day(4 + floor * 5), record: { raidName: `제${floor}층 공략대`, attempts: 3, openedAt: day(1), durationMs: 571_000, parties: 8, names,
      lastAttack: { name: '검사2', kind: 'player', fallen: true, isMe: false }, battleId: `b0000000-0000-4000-8000-00000000000${floor}` } })),
  } }));
  await page.goto('/climb');
  const stones = page.locator('#climb-monument .fold'), attempts = page.locator('#climb-attempts');
  await expect(stones).toHaveCount(4);
  await expect(stones.first().locator('.cl-names > li')).toHaveCount(8);
  expect(await page.evaluate(() => document.documentElement.scrollHeight / innerHeight)).toBeLessThanOrEqual(wide ? 1.01 : 3);
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
  expect(await squeezedText(page)).toEqual([]);
  // whoever wants to read about every attempt still can; the raids that set out soon are never behind an older one
  if (!wide) {
    await expect(attempts.getByText('아주 긴 이름을 가진 늦은 밤 공략대')).toHaveCount(2);
    await attempts.getByRole('button', { name: '지난 도전 7번 더 보기' }).click();
  }
  await expect(attempts).toContainText('이번에는 꼭 넘는 공략대 7');
});

/** A floor boss falls once: afterwards the raid page has nothing to form a raid for (served by the test). */
test('a beaten floor offers no raid any more', async ({ page }, info) => {
  const id = Date.now().toString(36).slice(-6);
  expect((await page.request.post('/api/auth/dev-login', { data: { name: `done-${id}` } })).ok()).toBe(true);
  expect((await page.request.post('/api/characters', { data: { name: `D${id}`, startingWeapon: 'oneHandedSword' } })).ok()).toBe(true);
  await answerAlone(page.request);
  await page.route('**/api/raid', (r) => r.fulfill({ json: { floor: 1, hasBoss: true, raid: null, openRaids: [], createBlockedKo: '이 층의 보스는 이미 쓰러졌습니다. 다시 도전할 수 없습니다.', joinBlockedKo: null, floorCleared: true, timetable: null } }));
  await page.route('**/api/raid-path', (r) => r.fulfill({ json: { floor: 1, cleared: true, openFloor: 2, steps: [], next: null } }));
  await page.goto('/raid');
  await expect(page.locator('#raid-intro')).toContainText('다시 도전할 수 없습니다');
  await expect(page.getByRole('link', { name: '누가 돌파했는지 보기' })).toBeVisible();
  await expect(page.getByRole('button', { name: '레이드 결성' })).toHaveCount(0);
  await page.screenshot({ path: `test-results/screens/${info.project.name}/raid-cleared.png`, fullPage: true });
});

/** The report of a raid says what part each played, without ranking them, and who ended it (the fight is a real one, the report the test's). */
test('a raid report shows each part without a ranking', async ({ page }, info) => {
  test.setTimeout(90_000);
  const id = Date.now().toString(36).slice(-6);
  expect((await page.request.post('/api/auth/dev-login', { data: { name: `report-${id}` } })).ok()).toBe(true);
  expect((await page.request.post('/api/characters', { data: { name: `R${id}`, startingWeapon: 'oneHandedSword' } })).ok()).toBe(true);
  await answerAlone(page.request);
  await page.goto('/raid-lab?preset=party6&parties=2&sentinels=0&rules=combat-1.9&loadout=experienced&seed=5');
  const run = page.waitForResponse((r) => r.url().endsWith('/raid-lab/run'));
  await page.getByRole('button', { name: '새 레이드 시작' }).click();
  const { view } = await (await run).json();
  const allies = view.units.filter((u: { side: string }) => u.side === 'ally');
  const units = allies.map((u: { id: string; nameKo: string; kind: string; role: string }, i: number) => ({
    id: u.id, nameKo: u.nameKo, kind: u.kind, role: u.role, state: i === 2 ? 'down' : 'active', dmgDealt: 300 + i * 40, dmgTaken: 300, healed: 0, kills: 0, skillsUsed: 9,
    switches: 1, dodges: 4, hitByTelegraph: 0, counterHitsTaken: 1, guarded: 2, potionsUsed: 0, skillsCut: 0, notesKo: ['스위치로 1번 이어 쳤습니다.'],
    contribution: Math.round((0.3 + i * 0.12) * 10) / 10,
  }));
  const fake = '00000000-0000-4000-8000-000000000001';
  await page.route(`**/api/battles/${fake}*`, (r) => r.fulfill({ json: { ...view, id: fake, report: {
    outcome: 'won', durationMs: 300_000, causes: [], units, lastAttack: { nameKo: units[0].nameKo, kind: 'player', mine: true },
    mine: { xp: 120, col: 431, items: [{ nameKo: '코트 오브 미드나이트', quantity: 1 }], died: false },
  } } }));
  await page.goto(`/battle/${fake}`);
  const report = page.locator('#battle-report');
  await expect(report).toContainText('마지막 일격을 넣었습니다.');
  await expect(report.locator('tbody tr').first()).toContainText('0.3배');
  await expect(report.getByText(/\d위/)).toHaveCount(0);
  await expect(report).toContainText('1.0배가 레이드 한 사람의 평균입니다.');
  await report.screenshot({ path: `test-results/screens/${info.project.name}/climb-report.png` });
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
});
