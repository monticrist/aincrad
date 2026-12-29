import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { goAlone } from './fixtures.ts';

/**
 * R1.7 visual acceptance recordings (docs/RAID_OPERATION_PLAN.md R1.7): eight battles replayed by the real engine under
 * the current rules (combat-1.5) and masked by the server's own viewEvent, drawn by the production stage with the
 * R1.7 additions (parry stance, parry result, counter window, flinch and major stagger, blows met together).
 *   1 party chain · 2 party synchronised defence · 3 raid advance/attack/recover/withdraw · 4 continuous raid Sword
 *   Skill exchange · 5 several members intercepting a boss blow · 6 successful and failed cooperative defence ·
 *   7 weapon differences · 8 48-member raid
 * Recordings: test-results/videos/<p>/r17-*.webm; stills: test-results/screens/<p>/r17-*.png.
 */

const DIR = 'test-results/r17';
type Scene = Record<string, number | string | null | string[]> & { name: string };
let scenes: Scene[] = [];
const body: Record<string, string> = {};
test.beforeAll(() => {
  mkdirSync('test-results', { recursive: true });
  if (!existsSync(`${DIR}/scenes.json`)) execFileSync(process.execPath, ['--import', 'tsx', 'scripts/r17-fixtures.mjs', DIR], { stdio: 'pipe' });
  scenes = JSON.parse(readFileSync(`${DIR}/scenes.json`, 'utf8'));
  for (const s of scenes) body[s.name] = readFileSync(`${DIR}/${s.name}.json`, 'utf8');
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

async function recorder(browser: Browser, base: BrowserContext, project: string, size: { width: number; height: number }) {
  const state = await base.storageState();
  return async (name: string, run: (page: Page) => Promise<void>) => {
    const ctx = await browser.newContext({
      storageState: state, viewport: size, locale: 'ko-KR', colorScheme: 'dark',
      recordVideo: { dir: `test-results/videos/${project}/raw`, size },
    });
    await ctx.route('**/api/battles/r17-*', (route) => {
      const id = new URL(route.request().url()).pathname.split('/').pop()!.replace(/^r17-/, '');
      return route.fulfill({ status: 200, contentType: 'application/json', body: body[id] ?? '{}' });
    });
    const page = await ctx.newPage();
    await run(page);
    const video = page.video();
    await page.close();
    await video?.saveAs(`test-results/videos/${project}/r17-${name}.webm`);
    await ctx.close();
  };
}

async function open(page: Page, name: string, allies: RegExp, camera?: string) {
  await page.goto(`/battle/r17-${name}`);
  const field = page.getByRole('region', { name: '전장' });
  await expect(field.locator('canvas')).toHaveAttribute('aria-label', allies, { timeout: 30_000 });
  await field.scrollIntoViewIfNeeded();
  if (camera) {
    const cam = field.getByRole('combobox', { name: '카메라', exact: true });
    if (await cam.count()) await cam.selectOption({ label: camera }, { timeout: 5000 });
  }
  return field;
}

async function scrub(page: Page, tick: number) {
  await page.locator('.bt-scrub input[type=range]').fill(String(Math.max(0, Math.round(tick))));
  await page.waitForTimeout(400);
}

async function play(page: Page, ticks: number) {
  await page.getByRole('button', { name: '재생' }).click();
  await page.waitForTimeout(Math.max(500, ticks * 100));
  // on a busy computer a recording may have come to its end first; then it stands there, and there is nothing to pause
  const ended = page.getByRole('button', { name: '재생' });
  await page.getByRole('button', { name: '일시 정지' }).or(ended).waitFor();
  if (!await ended.isVisible()) await page.getByRole('button', { name: '일시 정지' }).click({ timeout: 2_000 }).catch(() => expect(ended).toBeVisible());
}

const BOSS = '일루팡 더 코볼트 로드';
const n = (v: unknown) => Number(v);

test('R1.7 visual acceptance: eight recordings on the production stage', async ({ page, browser }, info) => {
  const p = info.project.name;
  test.skip(p !== 'desktop-1366', 'acceptance recordings are captured at the desktop layout');
  test.setTimeout(600_000);
  await login(page, `r17-${Date.now()}`);
  const record = await recorder(browser, page.context(), p, page.viewportSize()!);
  const shots = `test-results/screens/${p}`;
  const s = Object.fromEntries(scenes.map((x) => [x.name, x]));

  const chain = s['1-party-chain']!;
  await record('1-party-chain', async (pg) => {
    const field = await open(pg, '1-party-chain', /아군 6명/, '플레이어');
    await scrub(pg, n(chain.from));
    await play(pg, n(chain.to) - n(chain.from));
    await field.screenshot({ path: `${shots}/r17-1-party-chain.png` });
  });

  const sync = s['2-party-sync-defence']!;
  await record('2-party-sync-defence', async (pg) => {
    const field = await open(pg, '2-party-sync-defence', /아군 6명/, '플레이어');
    await scrub(pg, n(sync.from));
    await play(pg, n(sync.to) - n(sync.from) - 12);
    await field.screenshot({ path: `${shots}/r17-2-party-sync-defence.png` });
    await play(pg, 12);
  });

  const adv = s['3-raid-advance-attack-withdraw']!;
  await record('3-raid-advance-attack-withdraw', async (pg) => {
    const field = await open(pg, '3-raid-advance-attack-withdraw', /아군 24명/, '전체 보기');
    await scrub(pg, 0);
    await play(pg, n(adv.to));
    await field.screenshot({ path: `${shots}/r17-3a-raid-engaged.png` });
    if (adv.withdrawFrom !== null) {
      await scrub(pg, n(adv.withdrawFrom));
      await play(pg, n(adv.withdrawTo) - n(adv.withdrawFrom));
      await field.screenshot({ path: `${shots}/r17-3b-raid-withdraw.png` });
    }
  });

  const ex = s['4-raid-skill-exchange']!;
  await record('4-raid-skill-exchange', async (pg) => {
    const field = await open(pg, '4-raid-skill-exchange', /아군 24명/, BOSS);
    await scrub(pg, n(ex.from));
    await play(pg, n(ex.to) - n(ex.from));
    await field.screenshot({ path: `${shots}/r17-4-raid-skill-exchange.png` });
  });

  const icp = s['5-raid-intercept-boss-blow']!;
  await record('5-raid-intercept-boss-blow', async (pg) => {
    const field = await open(pg, '5-raid-intercept-boss-blow', /아군 24명/, BOSS);
    await scrub(pg, n(icp.from));
    await play(pg, n(icp.to) - n(icp.from) - 14);
    await field.screenshot({ path: `${shots}/r17-5a-parry-stances.png` });
    await play(pg, 14);
    await field.screenshot({ path: `${shots}/r17-5b-blow-met.png` });
  });

  const coop = s['6-raid-coop-defence-success-fail']!;
  await record('6-raid-coop-defence-success-fail', async (pg) => {
    const field = await open(pg, '6-raid-coop-defence-success-fail', /아군 24명/, BOSS);
    if (coop.successFrom !== null) {
      await scrub(pg, n(coop.successFrom));
      await play(pg, n(coop.successTo) - n(coop.successFrom));
      if (coop.major !== null) {
        await scrub(pg, n(coop.major) + 4);
        await field.screenshot({ path: `${shots}/r17-6a-major-stagger.png` });
      }
    }
    if (coop.failFrom !== null) {
      await scrub(pg, n(coop.failFrom));
      await play(pg, n(coop.failTo) - n(coop.failFrom));
      await field.screenshot({ path: `${shots}/r17-6b-defence-failed.png` });
    }
  });

  const wd = s['7-weapon-differences']!;
  await record('7-weapon-differences', async (pg) => {
    const field = await open(pg, '7-weapon-differences', /아군 6명/, '플레이어');
    await scrub(pg, n(wd.from));
    await play(pg, n(wd.to) - n(wd.from));
    await field.screenshot({ path: `${shots}/r17-7-weapon-differences.png` });
  });

  const big = s['8-raid-48']!;
  await record('8-raid-48', async (pg) => {
    const field = await open(pg, '8-raid-48', /아군 48명/, '전체 보기');
    await scrub(pg, 0);
    await play(pg, n(big.to));
    await scrub(pg, n(big.midFrom));
    await play(pg, n(big.midTo) - n(big.midFrom));
    await field.screenshot({ path: `${shots}/r17-8-raid-48.png` });
  });
});
