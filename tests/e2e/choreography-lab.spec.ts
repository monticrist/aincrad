import { expect, test } from '@playwright/test';

const SCENARIOS = [
  'basic_melee',
  'skill_success',
  'prep_hit_continue',
  'prep_hit_delay',
  'prep_hit_cancel',
  'recovery_hit',
  'multi_hit_skill',
  'offensive_switch',
  'defensive_switch_protect',
  'monster_break',
  'coop_chain',
  'novice_vs_expert',
] as const;

test('isolated choreography lab validates all 12 scenarios, controls, VFX toggle, speeds and captures visual proof', async ({ page }, info) => {
  const api: string[] = [];
  const errors: string[] = [];
  page.on('request', (r) => {
    if (new URL(r.url()).pathname.startsWith('/api/')) api.push(r.url());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });

  await page.goto('/choreography-lab');
  await expect(page.getByRole('heading', { name: 'AINCRAD Combat Choreography Lab' })).toBeVisible();

  const canvas = page.locator('.clab-canvas').first();
  await expect(canvas).toBeVisible();
  await expect
    .poll(() =>
      canvas.evaluate((el) => (el as HTMLCanvasElement).getContext('2d')!.getImageData(24, 24, 1, 1).data[3]),
    )
    .toBe(255);

  // Verify pause, speed controls (1x, 0.5x, 0.25x), and single-frame stepping (+1f / -1f)
  const pauseBtn = page.getByRole('button', { name: '일시 정지', exact: true });
  await pauseBtn.click();
  const scrubber = page.getByLabel('타임라인 위치');
  const setTime = async (ms: number) => {
    await scrubber.fill(String(ms));
    await scrubber.dispatchEvent('input');
    await expect(scrubber).toHaveValue(String(ms));
  };

  await setTime(600);
  await page.getByRole('button', { name: '+1 프레임', exact: true }).click();
  const afterPlus = Number(await scrubber.inputValue());
  expect(afterPlus).toBeGreaterThan(600);
  await page.getByRole('button', { name: '-1 프레임', exact: true }).click();
  const afterMinus = Number(await scrubber.inputValue());
  expect(afterMinus).toBeLessThan(afterPlus);

  const speedSel = page.getByLabel('재생 속도');
  for (const sp of ['0.5', '0.25', '1']) {
    await speedSel.selectOption(sp);
    await expect(speedSel).toHaveValue(sp);
  }

  // Capture representative visual validation frames on desktop-1366
  const scenarioSel = page.getByLabel('시나리오');
  const stagePlate = page.locator('.clab-main .plate').first();
  if (info.project.name === 'desktop-1366') {
    await page.screenshot({ path: 'test-results/choreography/01-full-lab-desktop.png', fullPage: true });

    const skillSel = page.getByLabel('소드 스킬');

    await scenarioSel.selectOption('skill_success');
    await skillSel.selectOption('slant');
    await page.getByRole('button', { name: '일시 정지', exact: true }).click();
    await setTime(760);
    await stagePlate.screenshot({ path: 'test-results/choreography/02-prep-pose-slant.png' });

    // Distinct Pre-Motion stances & SAO signature weapon glow across Sword Skills
    await skillSel.selectOption('vertical');
    await setTime(760);
    await stagePlate.screenshot({ path: 'test-results/choreography/10-prep-pose-vertical.png' });

    await skillSel.selectOption('horizontal');
    await setTime(760);
    await stagePlate.screenshot({ path: 'test-results/choreography/11-prep-pose-horizontal.png' });

    await skillSel.selectOption('vorpalStrike');
    await setTime(760);
    await stagePlate.screenshot({ path: 'test-results/choreography/12-prep-pose-vorpal-strike.png' });
    await setTime(1035);
    await stagePlate.screenshot({ path: 'test-results/choreography/13-vorpal-strike-lance.png' });

    // VFX Off silhouette check on Sword Skill strike
    await skillSel.selectOption('slant');
    await page.getByLabel('시각 효과 (VFX)').uncheck();
    await setTime(1020);
    await stagePlate.screenshot({ path: 'test-results/choreography/08-vfx-off-silhouette.png' });
    await page.getByLabel('시각 효과 (VFX)').check();

    // Asymmetric airborne retreat frame
    await setTime(1380);
    await stagePlate.screenshot({ path: 'test-results/choreography/05-asymmetric-retreat-airborne.png' });

    // Outcome B: Prep hit delayed stagger
    await scenarioSel.selectOption('prep_hit_delay');
    await page.getByRole('button', { name: '일시 정지', exact: true }).click();
    await setTime(865);
    await stagePlate.screenshot({ path: 'test-results/choreography/03-prep-hit-delay-stagger.png' });

    // Outcome C: Prep hit cancelled collapse
    await scenarioSel.selectOption('prep_hit_cancel');
    await page.getByRole('button', { name: '일시 정지', exact: true }).click();
    await setTime(940);
    await stagePlate.screenshot({ path: 'test-results/choreography/04-prep-hit-cancel-collapse.png' });

    // Offensive Switch mid-crossing
    await scenarioSel.selectOption('offensive_switch');
    await page.getByRole('button', { name: '일시 정지', exact: true }).click();
    await setTime(1160);
    await stagePlate.screenshot({ path: 'test-results/choreography/06-offensive-switch-crossing.png' });

    // Defensive Switch protecting preparing ally
    await scenarioSel.selectOption('defensive_switch_protect');
    await page.getByRole('button', { name: '일시 정지', exact: true }).click();
    await setTime(1120);
    await stagePlate.screenshot({ path: 'test-results/choreography/07-defensive-switch-protect.png' });

    // Side-by-Side Novice vs Master comparison
    await scenarioSel.selectOption('novice_vs_expert');
    await page.getByRole('button', { name: '일시 정지', exact: true }).click();
    await setTime(700);
    await expect(page.locator('.clab-canvas')).toHaveCount(2);
    await stagePlate.screenshot({ path: 'test-results/choreography/09-side-by-side-novice-vs-master.png' });
  } else {
    // Cycle through all 12 scenarios across every viewport to guarantee zero crashes/overflow
    for (const id of SCENARIOS) {
      await scenarioSel.selectOption(id);
      await expect(canvas).toBeVisible();
    }
    if (info.project.name === 'mobile-390') {
      await page.screenshot({ path: 'test-results/choreography/10-mobile-390.png', fullPage: true });
    }
  }

  // Verify zero horizontal overflow across all 4 viewports
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  expect(api).toEqual([]);
  expect(errors).toEqual([]);
});
