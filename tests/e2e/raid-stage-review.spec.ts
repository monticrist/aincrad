import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { goAlone } from './fixtures.ts';

/**
 * R1.5 acceptance materials: short recordings and same-tick stills of every presentation mode, on the same
 * max-size Floor 1 raid replay as raid-stage.spec, plus the ordinary hunting stage (dev Combat Lab) for comparison.
 * Desktop 1366 and mobile 390 only (the two layouts that differ); the stills land in test-results/screens/<p>/review-*,
 * the recordings in test-results/videos/<p>/*.webm.
 */

const FIXTURE = 'test-results/stage-max.json';
let fixture = '';
test.beforeAll(() => {
  mkdirSync('test-results', { recursive: true });
  if (!existsSync(FIXTURE)) execFileSync(process.execPath, ['--import', 'tsx', 'scripts/raid-stage-fixture.mjs', FIXTURE, '3', '4', '7'], { stdio: 'pipe' });
  fixture = readFileSync(FIXTURE, 'utf8');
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

const SAME_TICK = 480;
const PLAY_FROM = 455;

async function recorder(browser: Browser, base: BrowserContext, project: string, size: { width: number; height: number }, mobile: boolean) {
  const state = await base.storageState();
  return async (name: string, run: (page: Page) => Promise<void>) => {
    const ctx = await browser.newContext({
      storageState: state, viewport: size, locale: 'ko-KR', colorScheme: 'dark', hasTouch: mobile, isMobile: mobile,
      recordVideo: { dir: `test-results/videos/${project}/raw`, size },
    });
    await ctx.route('**/api/battles/stage-max*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: fixture }));
    const page = await ctx.newPage();
    await run(page);
    const video = page.video();
    await page.close();
    await video?.saveAs(`test-results/videos/${project}/${name}.webm`);
    await ctx.close();
  };
}

async function openRaid(page: Page) {
  await page.goto('/battle/stage-max');
  const field = page.getByRole('region', { name: '전장' });
  await expect(field.locator('canvas')).toHaveAttribute('aria-label', /아군 28명, 적 6체/);
  await field.scrollIntoViewIfNeeded();
  return field;
}

async function scrub(page: Page, tick: number) {
  await page.locator('.bt-scrub input[type=range]').fill(String(tick));
  await page.waitForTimeout(500);
}

async function play(page: Page, ms: number) {
  await page.getByRole('button', { name: '재생' }).click();
  await page.waitForTimeout(ms);
  await page.getByRole('button', { name: '일시 정지' }).click();
}

test('R1.5 review materials: every mode at the same tick, short recordings, hunting comparison', async ({ page, browser }, info) => {
  const p = info.project.name;
  test.skip(p !== 'desktop-1366' && p !== 'mobile-390', 'review materials are captured at one desktop and one phone layout');
  test.setTimeout(240_000);
  const size = page.viewportSize()!;
  const mobile = p === 'mobile-390';
  await login(page, `rev-${p}-${Date.now()}`);
  const record = await recorder(browser, page.context(), p, size, mobile);
  const dir = `test-results/screens/${p}`;

  // same raid, same tick, four presentations
  await record('raid-modes-same-tick', async (pg) => {
    const field = await openRaid(pg);
    const camera = field.getByRole('combobox', { name: '카메라', exact: true });
    await scrub(pg, SAME_TICK);
    await field.screenshot({ path: `${dir}/review-a-raid-wide.png` });
    await camera.selectOption({ label: '파티 · 선봉대' });
    await scrub(pg, SAME_TICK);
    await field.screenshot({ path: `${dir}/review-b-party.png` });
    await camera.selectOption({ label: '일루팡 더 코볼트 로드' });
    await scrub(pg, SAME_TICK);
    await field.screenshot({ path: `${dir}/review-c-track-boss.png` });
    await camera.selectOption({ label: '세라' });
    await scrub(pg, SAME_TICK);
    await field.screenshot({ path: `${dir}/review-d-track-member.png` });
    await camera.selectOption({ label: '전체 보기' });
    await field.getByRole('button', { name: '전술 지도' }).click();
    await scrub(pg, SAME_TICK);
    await field.screenshot({ path: `${dir}/review-e-tactical.png` });
  });

  // live playback in each camera
  for (const [name, label] of [['raid-wide', '전체 보기'], ['party', '파티 · 선봉대'], ['track-boss', '일루팡 더 코볼트 로드'], ['track-member', '세라']] as const) {
    await record(`play-${name}`, async (pg) => {
      const field = await openRaid(pg);
      await field.getByRole('combobox', { name: '카메라', exact: true }).selectOption({ label });
      await scrub(pg, PLAY_FROM);
      await play(pg, 5000);
    });
  }
  await record('play-tactical', async (pg) => {
    const field = await openRaid(pg);
    await field.getByRole('button', { name: '전술 지도' }).click();
    await scrub(pg, PLAY_FROM);
    await play(pg, 5000);
  });
  // the guards' summon and the late fight (deaths, Switch exchanges at the boss)
  await record('play-late-boss', async (pg) => {
    const field = await openRaid(pg);
    await field.getByRole('combobox', { name: '카메라', exact: true }).selectOption({ label: '일루팡 더 코볼트 로드' });
    await scrub(pg, 780);
    await play(pg, 6000);
    await field.screenshot({ path: `${dir}/review-f-late-boss.png` });
  });

  // ordinary hunting (production HuntingStage in the dev Combat Lab), same shared renderer and definitions
  await record('hunting-lab', async (pg) => {
    await pg.goto('/combat-lab');
    await expect(pg.getByRole('heading', { name: 'AINCRAD Combat Lab' })).toBeVisible();
    await pg.getByLabel('모의 지연').selectOption('0');
    await pg.getByLabel('시나리오').selectOption('multi');
    const scene = pg.locator('.stage-canvas');
    await scene.scrollIntoViewIfNeeded();
    await pg.waitForTimeout(3500);
    await scene.screenshot({ path: `${dir}/review-g-hunting.png` });
    await pg.getByLabel('시나리오').selectOption('cut');
    await pg.waitForTimeout(3500);
  });
});
