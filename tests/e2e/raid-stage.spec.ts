import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { sidewaysScroll, goAlone } from './fixtures.ts';

/**
 * R1.5 animated combat stage at the maximum raid size: 4 parties × 7 = 28 allies against the Floor 1 boss, its
 * guards and the guards it calls. The battle is a real engine replay shaped by the server's own event masking
 * (scripts/raid-stage-fixture.mjs); the page is served the view through a mocked battle endpoint so the shared
 * in-memory server's floor state is untouched. Captures the animated and tactical views at the same tick, the
 * party and character cameras, and measures paint time while playing.
 */

const FIXTURE = 'test-results/stage-max.json';
let fixture = '';
test.beforeAll(() => {
  mkdirSync('test-results', { recursive: true });
  execFileSync(process.execPath, ['--import', 'tsx', 'scripts/raid-stage-fixture.mjs', FIXTURE, '3', '4', '7'], { stdio: 'pipe' });
  fixture = readFileSync(FIXTURE, 'utf8');
});

const shot = async (page: Page, name: string, project: string, region?: string) => {
  const target = region ? page.getByRole('region', { name: region }) : page;
  await target.screenshot({ path: `test-results/screens/${project}/${name}.png`, ...(region ? {} : { fullPage: true }) });
};

async function login(page: Page, user: string) {
  await page.goto('/');
  await page.getByLabel('개발용 표시 이름').fill(user);
  await page.getByRole('button', { name: '개발용 로그인' }).click();
  await expect(page.getByRole('heading', { name: '새 캐릭터' })).toBeVisible();
  await page.getByLabel('이름', { exact: true }).fill(`S${Math.floor(Math.random() * 1e7)}`);
  await page.getByText('한손검', { exact: true }).click();
  await page.getByRole('button', { name: '아인크라드에 들어간다' }).click();
  await goAlone(page);
  await expect(page.getByRole('region', { name: '현재 상태' })).toBeVisible();
}

async function scrub(page: Page, tick: number) {
  await page.locator('.bt-scrub input[type=range]').fill(String(tick));
  await page.waitForTimeout(450); // camera easing settles
}

const stats = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const q = (p: number) => s[Math.min(s.length - 1, Math.floor(p * s.length))] ?? 0;
  return { frames: s.length, mean: +(s.reduce((n, x) => n + x, 0) / Math.max(1, s.length)).toFixed(2), p50: +q(0.5).toFixed(2), p95: +q(0.95).toFixed(2), max: +(s.at(-1) ?? 0).toFixed(2) };
};

async function measure(page: Page, ms: number) {
  await page.evaluate(() => { if (window.__aincradStage) window.__aincradStage.samples.length = 0; });
  await page.getByRole('button', { name: '재생' }).click();
  await page.waitForTimeout(ms);
  await page.getByRole('button', { name: '일시 정지' }).click();
  return page.evaluate(() => ({ samples: [...(window.__aincradStage?.samples ?? [])], lod: window.__aincradStage?.lod, drawn: window.__aincradStage?.drawn, culled: window.__aincradStage?.culled, actors: window.__aincradStage?.actors }));
}

test('animated raid stage: max raid size, cameras, tactical parity and paint budget', async ({ page }, info) => {
  test.setTimeout(150_000);
  const p = info.project.name;
  await login(page, `stg-${p}-${Date.now()}`);
  await page.route('**/api/battles/stage-max*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: fixture }));
  await page.goto('/battle/stage-max');
  const field = page.getByRole('region', { name: '전장' });
  const canvas = field.locator('canvas');
  await expect(canvas).toHaveAttribute('aria-label', /애니메이션 전장: 아군 28명, 적 6체/);
  await expect(field.getByRole('button', { name: '전투 화면' })).toHaveAttribute('aria-pressed', 'true');

  // the raid at full engagement, raid-wide camera
  await scrub(page, 420);
  await shot(page, 'stage-raid-wide', p, '전장');
  await shot(page, 'stage-page', p);
  const overflow = await sidewaysScroll(page);
  expect(overflow).toBeLessThanOrEqual(0);

  // the battlefield gets the screen: on desktop it is wider than the whole side panel column
  const fieldBox = (await field.boundingBox())!;
  const vw = page.viewportSize()!.width;
  expect(fieldBox.width / vw).toBeGreaterThan(vw >= 1280 ? 0.6 : 0.85);

  // party-focused and character-tracking cameras, and manual zoom
  const camera = field.getByRole('combobox', { name: '카메라', exact: true });
  await camera.selectOption({ label: '파티 · 유격대' });
  await scrub(page, 421);
  await shot(page, 'stage-party-camera', p, '전장');
  await camera.selectOption({ label: '일루팡 더 코볼트 로드' });
  await scrub(page, 422);
  await expect(canvas).toHaveAttribute('data-lod', 'primary');
  await shot(page, 'stage-track-boss', p, '전장');
  await field.getByRole('button', { name: '축소' }).click();
  await field.getByRole('button', { name: '축소' }).click();
  await scrub(page, 423);
  await shot(page, 'stage-zoomed-out', p, '전장');

  // the tactical map shows the same battle at the same tick
  await camera.selectOption({ label: '전체 보기' });
  await scrub(page, 420);
  await field.getByRole('button', { name: '전술 지도' }).click();
  await expect(field.getByRole('button', { name: '전술 지도' })).toHaveAttribute('aria-pressed', 'true');
  await shot(page, 'stage-tactical-same-tick', p, '전장');
  await field.getByRole('button', { name: '전투 화면' }).click();

  // paint budget while playing: raid-wide (crowded overview) and tracking (full detail)
  await scrub(page, 300);
  const wide = await measure(page, 4000);
  await camera.selectOption({ label: '파티 · 선봉대' });
  await scrub(page, 300);
  const party = await measure(page, 4000);
  // following one character, zoomed in: figures off screen are culled
  await camera.selectOption({ label: '세라' });
  await field.getByRole('button', { name: '확대', exact: true }).click();
  await field.getByRole('button', { name: '확대', exact: true }).click();
  await scrub(page, 300);
  const track = await measure(page, 3000);
  const row = (m: typeof wide) => ({ ...stats(m.samples), lod: m.lod, drawn: m.drawn, culled: m.culled, actors: m.actors });
  const report = { project: p, viewport: page.viewportSize(), raidWide: row(wide), partyCamera: row(party), trackingZoomed: row(track) };
  mkdirSync(`test-results/screens/${p}`, { recursive: true });
  writeFileSync(`test-results/screens/${p}/stage-perf.json`, JSON.stringify(report, null, 2));
  console.log('stage-perf', JSON.stringify(report));
  expect(report.raidWide.frames).toBeGreaterThan(30);
  // the canvas paint of 34 combatants must fit comfortably in a 60 Hz frame
  expect(report.raidWide.p95).toBeLessThan(16);
  expect(report.partyCamera.p95).toBeLessThan(16);
  expect(report.trackingZoomed.p95).toBeLessThan(16);
  expect(report.trackingZoomed.culled ?? 0).toBeGreaterThan(0);

  // a mid-fight frame while playing (Sword Skill light, strikes and reactions in motion)
  await camera.selectOption({ label: '전체 보기' });
  await scrub(page, 610);
  await shot(page, 'stage-raid-late', p, '전장');
  for (const secret of ['koboldLord', 'ruinKoboldSentinel', 'lordSweep', 'enemyClass']) expect(await page.content()).not.toContain(secret);
});
