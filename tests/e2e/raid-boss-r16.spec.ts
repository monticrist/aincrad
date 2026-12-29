import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { goAlone } from './fixtures.ts';

/**
 * R1.6 review recordings: the max-size Floor 1 raid under the boss combat rules (combat-1.0), replayed by the real
 * engine and masked by the server's own viewEvent, on the existing stage (R1.5). Parry stances get their own motion
 * in R1.7; here the recordings show the authored attack areas, who they strike, and the boss's states.
 *   veteran fixture: verified pattern knowledge and a prepared parry/counter plan
 *   novice fixture:  the identical room and equipment, competency -3, no knowledge, no plan
 * Stills: test-results/screens/<p>/r16-*.png, recordings: test-results/videos/<p>/r16-*.webm.
 */

interface Moments {
  wide?: { from: number; impact: number; ability: string; victims: number };
  coop?: { from: number; impact: number; counter: number | null };
  weak?: { from: number; impact: number; result: string };
  leap?: { from: number; impact: number };
}

const FIX = { veteran: 'test-results/stage-r16.json', novice: 'test-results/stage-r16-novice.json' };
const body: Record<string, string> = {};
const moments: Record<string, Moments> = {};
test.beforeAll(() => {
  mkdirSync('test-results', { recursive: true });
  for (const [k, file] of Object.entries(FIX)) {
    if (!existsSync(file)) execFileSync(process.execPath, ['--import', 'tsx', 'scripts/raid-stage-fixture.mjs', file, '3', '4', '7', 'combat-1.0', ...(k === 'novice' ? ['novice'] : [])], { stdio: 'pipe' });
    body[k] = readFileSync(file, 'utf8');
    moments[k] = JSON.parse(readFileSync(file.replace(/\.json$/, '.moments.json'), 'utf8'));
  }
});

async function login(page: Page, user: string) {
  await page.goto('/');
  await page.getByLabel('개발용 표시 이름').fill(user);
  await page.getByRole('button', { name: '개발용 로그인' }).click();
  await expect(page.getByRole('heading', { name: '새 캐릭터' })).toBeVisible();
  await page.getByLabel('이름', { exact: true }).fill(`R${Math.floor(Math.random() * 1e7)}`);
  await page.getByText('한손검', { exact: true }).click();
  await page.getByRole('button', { name: '아인크라드에 들어간다' }).click();
  await goAlone(page);
  await expect(page.getByRole('region', { name: '현재 상태' })).toBeVisible();
}

async function recorder(browser: Browser, base: BrowserContext, project: string, size: { width: number; height: number }, mobile: boolean) {
  const state = await base.storageState();
  return async (name: string, fixture: string, run: (page: Page) => Promise<void>) => {
    const ctx = await browser.newContext({
      storageState: state, viewport: size, locale: 'ko-KR', colorScheme: 'dark', hasTouch: mobile, isMobile: mobile,
      recordVideo: { dir: `test-results/videos/${project}/raw`, size },
    });
    await ctx.route('**/api/battles/stage-max*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: body[fixture] }));
    const page = await ctx.newPage();
    await run(page);
    const video = page.video();
    await page.close();
    await video?.saveAs(`test-results/videos/${project}/${name}.webm`);
    await ctx.close();
  };
}

async function openRaid(page: Page, camera: string) {
  await page.goto('/battle/stage-max');
  const field = page.getByRole('region', { name: '전장' });
  // the novice replay is the longest (~1.5 MB); give a phone time to load it
  await expect(field.locator('canvas')).toHaveAttribute('aria-label', /아군 28명/, { timeout: 20_000 });
  await field.scrollIntoViewIfNeeded();
  await field.getByRole('combobox', { name: '카메라', exact: true }).selectOption({ label: camera });
  return field;
}

async function scrub(page: Page, tick: number) {
  await page.locator('.bt-scrub input[type=range]').fill(String(tick));
  await page.waitForTimeout(450);
}

async function play(page: Page, ms: number) {
  await page.getByRole('button', { name: '재생' }).click();
  await page.waitForTimeout(ms);
  await page.getByRole('button', { name: '일시 정지' }).click();
}

const BOSS = '일루팡 더 코볼트 로드';

test('R1.6 review recordings: wide swings on a crowd, cooperative parry and counter, leap, novice comparison', async ({ page, browser }, info) => {
  const p = info.project.name;
  test.skip(p !== 'desktop-1366' && p !== 'mobile-390', 'review materials are captured at one desktop and one phone layout');
  test.setTimeout(300_000);
  const size = page.viewportSize()!;
  await login(page, `r16-${p}-${Date.now()}`);
  const record = await recorder(browser, page.context(), p, size, p === 'mobile-390');
  const dir = `test-results/screens/${p}`;
  const v = moments.veteran!;
  const n = moments.novice!;

  if (v.coop) await record('r16-coop-parry-counter', 'veteran', async (pg) => {
    const field = await openRaid(pg, BOSS);
    await scrub(pg, v.coop!.from);
    await field.screenshot({ path: `${dir}/r16-a-signature-windup.png` });
    await play(pg, (v.coop!.impact - v.coop!.from) * 100 + 300);
    await field.screenshot({ path: `${dir}/r16-b-deflected.png` });
    if (v.coop!.counter) {
      await scrub(pg, v.coop!.counter + 3);
      await field.screenshot({ path: `${dir}/r16-c-major-stagger.png` });
      await play(pg, 2600);
    }
  });
  if (v.wide) await record('r16-crowd-wide-swing', 'veteran', async (pg) => {
    const field = await openRaid(pg, '전체 보기');
    await scrub(pg, v.wide!.from);
    await play(pg, (v.wide!.impact - v.wide!.from) * 100 + 900);
    await scrub(pg, v.wide!.impact);
    await field.screenshot({ path: `${dir}/r16-d-wide-swing-impact.png` });
  });
  if (v.leap) await record('r16-leap', 'veteran', async (pg) => {
    const field = await openRaid(pg, BOSS);
    await scrub(pg, v.leap!.from);
    await play(pg, (v.leap!.impact - v.leap!.from) * 100 + 1200);
    await field.screenshot({ path: `${dir}/r16-e-leap.png` });
  });
  if (n.weak) await record('r16-novice-unparried', 'novice', async (pg) => {
    const field = await openRaid(pg, BOSS);
    await scrub(pg, n.weak!.from);
    await play(pg, (n.weak!.impact - n.weak!.from) * 100 + 900);
    await scrub(pg, n.weak!.impact);
    await field.screenshot({ path: `${dir}/r16-f-novice-unparried.png` });
  });
  if (n.wide) await record('r16-novice-crowd', 'novice', async (pg) => {
    const field = await openRaid(pg, '전체 보기');
    await scrub(pg, n.wide!.from);
    await play(pg, (n.wide!.impact - n.wide!.from) * 100 + 900);
    await scrub(pg, n.wide!.impact);
    await field.screenshot({ path: `${dir}/r16-g-novice-wide-swing.png` });
  });

  // nothing about the boss's patterns beyond the observable events reaches the page
  await record('r16-secrecy', 'veteran', async (pg) => {
    await openRaid(pg, '전체 보기');
    const html = await pg.content();
    for (const hidden of ['factKo', 'windupMs', 'recoverMs', 'counterWindowMs', 'minContributors', '혼자서는 받아낼 수 없고', 'patterns']) {
      expect(html).not.toContain(hidden);
    }
  });
});
