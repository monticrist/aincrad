import { expect, test, type Page } from '@playwright/test';
import type { CharacterView } from '@aincrad/shared';
import { strainPercent } from '../../packages/game-engine/src/restRules.ts';
import { openSetting, openView, pinOrigin, sidewaysScroll, answerAlone } from './fixtures.ts';

/**
 * Rest and stress (A48): what a rest line costs is on the page where it is set; a resting hunter is seen resting, not
 * fighting on; the report says where the time went; and a strained one makes camp, where cooking and fishing help.
 */
const noOverflow = async (page: Page) => expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
const post = async (page: Page, url: string, data: object = {}) => { const r = await page.request.post(url, { data }); expect(r.ok(), `${url} ${await r.text()}`).toBe(true); return r; };
const region = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const character = async (page: Page): Promise<CharacterView> => (await (await page.request.get('/api/dashboard')).json()).character;

async function enter(page: Page, prefix: string, level: number, items: Record<string, number>) {
  const id = Date.now().toString(36).slice(-6);
  await post(page, '/api/auth/dev-login', { name: `${prefix}-${id}` });
  await pinOrigin(page, 11);
  await post(page, '/api/characters', { name: `${prefix[0]!.toUpperCase()}${id}`, startingWeapon: 'oneHandedSword' });
  await answerAlone(page.request);
  await post(page, '/api/dev/character', { level, items });
}
/** The last fifteen seconds were a rest itself, not the settling in before it: that is what the stage has to show. */
const rested = (c: CharacterView) => { const ev = c.activity?.stage?.bouts.at(-1)?.ev[0]; return ev?.k === 'camp' && !('setup' in ev); };
/** Hunts on from a pinned state until the hunter is seen as wanted: ten minutes at a time while that is still far off, then one. */
async function until(page: Page, what: string, seen: (c: CharacterView) => boolean, far: (c: CharacterView) => boolean = () => false, rngState = 77) {
  let c = await character(page);
  for (let i = 0; i < 200; i++) {
    await post(page, '/api/dev/advance', { minutes: far(c) ? 10 : 1, ...(!c.activity?.totals.bouts && { rngState }) });
    c = await character(page);
    expect(c?.activity, `${what}: no longer out hunting`).toBeTruthy();
    if (seen(c)) return c;
  }
  throw new Error(`never ${what}`);
}

test('a rest line shows its price, is kept to, and is accounted for', async ({ page }, info) => {
  test.setTimeout(90_000);
  const shot = (name: string, fullPage = true) => page.screenshot({ path: `test-results/screens/${info.project.name}/${name}.png`, fullPage });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await enter(page, 'rest', 8, { healingPotion: 5 });
  await page.goto('/hunting');

  // The setting says what it costs before anybody sets out.
  const panel = await openSetting(page, '휴식과 스트레스');
  const line = panel.getByLabel('휴식 시작');
  await expect(line).toHaveValue('80');
  await expect(panel).toContainText('준비 30초');
  await expect(panel).toContainText('넉넉한 HP로 다음 교전을 시작합니다.');
  const price = async () => Number(/되찾는 데 약 (\d+)초/.exec(await panel.innerText())![1]);
  const usual = await price();
  await line.fill('90');
  await expect(panel).toContainText('조금만 다쳐도 쉽니다.');
  expect(await price()).toBeGreaterThan(usual);
  await shot('rest-setup');
  await panel.screenshot({ path: `test-results/screens/${info.project.name}/rest-panel.png` });
  await line.fill('0');
  await expect(panel).toContainText('새 교전 중지 기준인 HP 40%에서 먼저 쉽니다.');
  await line.fill('60');
  expect(await price()).toBeLessThan(usual);

  // Where to recover from a wound decides what the line for no new fights does.
  await panel.getByRole('radiogroup', { name: '다쳤을 때 회복' }).getByRole('radio', { name: '마을에서' }).check();
  await openSetting(page, '안전선');
  await expect(page.getByLabel('새 교전 중지 · 귀환')).toBeVisible();
  await openSetting(page, '휴식과 스트레스');
  await panel.getByRole('radiogroup', { name: '다쳤을 때 회복' }).getByRole('radio', { name: '사냥터에서' }).check();
  await openSetting(page, '안전선');
  await expect(page.getByLabel('새 교전 중지 · 휴식')).toBeVisible();
  await openSetting(page, '휴식과 스트레스');
  const breaks = panel.getByRole('radiogroup', { name: '스트레스 휴식' });
  await expect(breaks.getByRole('radio', { name: '60' })).toBeChecked();
  await breaks.getByRole('radio', { name: '안 함' }).check();
  await expect(panel).toContainText('스트레스가 90에 이르면 사냥을 끝내고 마을로 돌아갑니다. 고용한 동료는 55보다 높아지면 먼저 돌아갑니다.');
  await breaks.getByRole('radio', { name: '75' }).check();
  await expect(panel).toContainText('스트레스가 75에 이르면 야영하며');
  // What company is worth at a camp is told before one goes looking for any.
  await panel.getByText('휴식이 하는 일').click();
  await expect(panel.getByText('여럿이 쉬면 번갈아 망을 봅니다. 서 있는 동료 한 사람마다 모두의 긴장이 20% 빨리 풀립니다.')).toBeVisible();
  await noOverflow(page);
  await panel.screenshot({ path: `test-results/screens/${info.project.name}/rest-why.png` });
  await panel.getByText('휴식이 하는 일').click();

  // What a ground is like to rest on, without a word of places nobody has seen.
  await openView(page, '사냥터');
  const west = page.locator('.ground');
  await expect(west).toContainText('쉬는 동안 습격 드묾');
  await expect(west).not.toContainText('야영지');

  await page.getByRole('button', { name: '사냥 시작' }).click();
  await expect(page.getByText('사냥 중 · 시작의 도시 서쪽 평원').first()).toBeVisible();
  const resting = await until(page, 'resting', (c) => !!c.activity!.camp && !c.activity!.camp.settling && rested(c) && c.hp / c.maxHp < 0.85);
  expect(resting.activity!.policy).toMatchObject({ restAt: 60, breakAt: 75, recoverIn: 'field' });

  // Opened in the middle of a rest, the page shows a rest: not the fight before it.
  await page.reload();
  const stage = page.locator('figure.stage');
  await expect(stage.locator('.stage-now')).toHaveText('쉬면서 HP를 회복하는 중');
  await expect(page.locator('.abar')).toContainText('휴식 중 · 시작의 도시 서쪽 평원');
  await expect(page.locator('.camp')).toContainText('HP 95%가 되면 사냥을 이어 갑니다.');
  await expect(page.getByRole('meter', { name: '스트레스' })).toBeVisible();
  await expect(page.locator('.abar')).not.toContainText('스트레스'); // calm: no news for the status bar
  await noOverflow(page);
  await shot('rest-resting');
  await stage.screenshot({ path: `test-results/screens/${info.project.name}/rest-stage.png` });

  // No fight is begun under the line: only somebody who finds the resting hunter gets one.
  await post(page, '/api/dev/advance', { minutes: 120 });
  await page.reload();
  await openView(page, '보고');
  const report = page.locator('.rest-report');
  await expect(report).toContainText('시간 배분');
  await expect(report).toContainText(/사냥 \d+%/);
  await expect(report).toContainText(/휴식 준비 \d+%/);
  await expect(report).toContainText(/휴식 \d+회/);
  await noOverflow(page);
  await shot('rest-report');
  expect(errors).toEqual([]);
});

/** Hours of hunting in starting gear, where about one in eighteen dies before the strain shows: a pinned hunt in which this one lives. */
const CAMP_SEED = 76;

test('a strained hunter makes camp, cooks, fishes and comes down', async ({ page }, info) => {
  test.setTimeout(90_000);
  const shot = (name: string, fullPage = true) => page.screenshot({ path: `test-results/screens/${info.project.name}/${name}.png`, fullPage });
  await enter(page, 'camp', 8, { healingPotion: 9, boarMeat: 6 });
  for (const [skillId, slot] of [['cooking', 1], ['fishing', 2]] as const) {
    await post(page, '/api/character/life', { kind: 'learn', id: skillId });
    await post(page, '/api/character/skills/slot', { skillId, slot });
  }
  await page.goto('/skills#workshop');
  const workshop = region(page, '생활 공방');
  await expect(workshop.getByRole('meter', { name: '스트레스' })).toBeVisible();
  await expect(workshop).toContainText('야영할 때 저절로 식사를 만들고 낚시를 해서');
  await noOverflow(page);
  await shot('rest-workshop');

  await post(page, '/api/activity/start', { type: 'hunting', areaId: 'f1-west-field', acknowledgeRisk: true,
    policy: { potionAt: 50, disengageAt: 40, retreatAt: 25, crystalAt: null, swordSkills: 'balanced', restAt: 80, breakAt: 45, recoverIn: 'field' } });
  const camp = await until(page, 'camping', (c) => c.activity!.camp?.reason === 'stress' && rested(c), (c) => (c.stress ?? 0) < 38, CAMP_SEED);
  expect(camp.stress).toBeGreaterThan(14);
  await page.goto('/hunting');
  await expect(page.locator('.stage-now')).toContainText('야영하며 긴장을 푸는 중');
  await expect(page.locator('.abar')).toContainText(/스트레스 \d+긴장/);
  await expect(page.locator('.camp')).toContainText('야영 중');
  await expect(page.locator('.camp')).toContainText('스트레스 10 이하, HP 95%가 되면 사냥을 이어 갑니다.');
  await noOverflow(page);
  await shot('rest-camp');
  await page.locator('figure.stage').screenshot({ path: `test-results/screens/${info.project.name}/rest-camp-stage.png` });

  await post(page, '/api/dev/advance', { minutes: 90 });
  await page.reload();
  await openView(page, '보고');
  const report = page.locator('.rest-report');
  await expect(report).toContainText(/야영 \d+회/);
  // which of the two dishes comes first is a matter of what was hunted and caught
  await expect(report).toContainText(/야영 식사 [^낚]*잔불 꼬치/);
  await noOverflow(page);
  await shot('rest-camp-report');
});

test('what strain takes from every ability is told wherever strain is, and moves nothing (A88)', async ({ page }, info) => {
  test.setTimeout(90_000);
  const shot = (name: string) => page.screenshot({ path: `test-results/screens/${info.project.name}/${name}.png` });
  const bar = page.locator('.abar'), height = async () => (await bar.boundingBox())!.height;
  await enter(page, 'weary', 8, { healingPotion: 20 });
  await post(page, '/api/activity/start', { type: 'hunting', areaId: 'f1-west-field', acknowledgeRisk: true,
    policy: { potionAt: 50, disengageAt: 40, retreatAt: 25, crystalAt: null, swordSkills: 'balanced', restAt: 80, breakAt: null, recoverIn: 'field' } });
  // a calm mind costs nothing, and nothing is said of it
  await until(page, 'hunting', (c) => c.activity!.phase === 'hunting');
  await page.goto('/hunting');
  await expect(bar).toContainText('시작의 도시 서쪽 평원');
  await expect(bar.locator('.stress')).toHaveCount(0);
  const calm = await height();
  await page.goto('/character');
  await expect(page.locator('#abilities')).toBeVisible();
  await expect(page.getByText('때문에 지금 싸우면')).toHaveCount(0);

  await until(page, 'worn out', (c) => c.stress! >= 74, (c) => (c.stress ?? 0) < 62);
  /** the number and the percentage beside it belong together, by the very rule the fights go by */
  const fitting = (text: string, said: RegExp) => {
    const [, n, pct] = said.exec(text) ?? [];
    expect(n, text).toBeTruthy();
    expect(Number(pct)).toBeGreaterThanOrEqual(strainPercent(Number(n) - 0.5));
    expect(Number(pct)).toBeLessThanOrEqual(strainPercent(Number(n) + 0.5));
    expect(Number(pct)).toBeGreaterThan(14);
  };
  await page.goto('/character');
  const line = page.getByText('때문에 지금 싸우면');
  await expect(line).toBeVisible();
  fitting(await line.innerText(), /스트레스 (\d+) 때문에 지금 싸우면 모든 능력치가 (\d+)% 낮습니다/);
  await noOverflow(page);
  await shot('strain-abilities');
  // the note is one line more: on the lowest window a PC is meant to have, the page still fits
  const size = page.viewportSize()!;
  if (info.project.name.startsWith('desktop')) {
    await page.setViewportSize({ width: 1366, height: 608 });
    expect(await page.evaluate(() => document.documentElement.scrollHeight / window.innerHeight)).toBeLessThanOrEqual(1.01);
    await shot('strain-abilities-low');
    await page.setViewportSize(size);
  }
  await page.goto('/hunting');
  await expect(bar.locator('.stress')).toBeVisible();
  fitting((await bar.locator('.stress').textContent())!, /(\d+)\D*−(\d+)%/);
  expect(Math.abs(await height() - calm)).toBeLessThan(1);
  const meter = page.locator('main').getByRole('meter', { name: '스트레스' }).first();
  fitting((await meter.getAttribute('aria-valuetext'))!, /(\d+)\D*능력치 −(\d+)%/);
  await noOverflow(page);
  await shot('strain-hunting');
});

test('a party rests together, by its average', async ({ page }, info) => {
  test.setTimeout(90_000);
  await enter(page, 'band', 5, { healingPotion: 5 });
  await post(page, '/api/party', { name: `쉼-${info.project.name}`.slice(0, 20), role: 'striker' });
  await post(page, '/api/party/hire', { npcId: 'npc-tank-1' });
  await post(page, '/api/activity/start', { type: 'hunting', areaId: 'f1-west-field', acknowledgeRisk: true,
    policy: { potionAt: 50, disengageAt: 40, retreatAt: 25, crystalAt: null, swordSkills: 'balanced', restAt: 80, breakAt: 60, recoverIn: 'field' } });
  // the one who asks for the rest is a companion: the hunter alone would have gone on
  const average = (c: CharacterView) => { const all = [c.hp / c.maxHp, ...c.activity!.companions.map((m) => m.hp / m.maxHp)]; return all.reduce((a, b) => a + b, 0) / all.length; };
  const camp = page.locator('.camp');
  // Such a rest has fifteen seconds left, or thirty: where it ends while the page opens, all of it is asked of the next one.
  await expect(async () => {
    await until(page, 'resting for a companion', (c) => c.activity!.camp?.reason === 'rest' && rested(c) && c.hp / c.maxHp > average(c) + 0.05);
    await page.goto('/hunting');
    await expect(camp).toContainText('나와 파티 평균 HP가 모두 95%가 되면 사냥을 이어 갑니다.', { timeout: 4000 });
    await expect(camp).toContainText(/파티 평균 HP \d+%/, { timeout: 1000 });
    await expect(page.locator('.stage-now')).toHaveText('쉬면서 HP를 회복하는 중', { timeout: 4000 });
  }).toPass({ timeout: 70_000 });
  await noOverflow(page);
  await page.screenshot({ path: `test-results/screens/${info.project.name}/rest-party.png`, fullPage: true });
  await page.locator('figure.stage').screenshot({ path: `test-results/screens/${info.project.name}/rest-party-stage.png` });
});
