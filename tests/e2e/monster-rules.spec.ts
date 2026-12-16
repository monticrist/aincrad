import { expect, test } from '@playwright/test';
import { advancePinned, pinOrigin } from './fixtures.ts';

/** Pinned character and hunt (dev fixtures); later time skips continue from the activity's stored random state. */
const SCOUT_SEED = 3;

test('scout first, then set, save and clear a discovered species exception', async ({ page }, info) => {
  const project = info.project.name;
  await page.goto('/');
  await page.getByLabel('개발용 표시 이름').fill(`scout-${project}-${Date.now()}`);
  await page.getByRole('button', { name: '개발용 로그인' }).click();
  await expect(page.getByRole('heading', { name: '새 캐릭터' })).toBeVisible();
  await pinOrigin(page, SCOUT_SEED);
  await page.reload();
  const name = `S${Math.floor(Math.random() * 1e7)}`;
  await page.getByLabel('이름', { exact: true }).fill(name);
  await page.getByText('한손검', { exact: true }).click(); // the default is now the recommended weapon
  await page.getByRole('button', { name: '아인크라드에 들어간다' }).click();
  await expect(page.getByRole('region', { name: '현재 상태' }).getByText(name)).toBeVisible();
  await page.goto('/hunting');
  const panel = page.getByRole('region', { name: '발견한 몬스터' });
  await expect(panel.getByText(/아직 발견한 몬스터/)).toBeVisible();
  await expect(panel.getByRole('combobox')).toHaveCount(0);
  await page.getByRole('radio', { name: '시작의 도시 서쪽 평원' }).check();
  await page.getByRole('radio', { name: '정보수집' }).check();
  await expect(page.getByRole('region', { name: '전투 운용' }).getByText(/지형과 몬스터를 더 자주/)).toBeVisible();
  await page.getByRole('button', { name: '사냥 시작' }).click();
  await expect(page.getByText('정보수집 중 · 시작의 도시 서쪽 평원').first()).toBeVisible();
  const sighting = panel.getByRole('group', { name: '프렌지 보어' });
  await expect(page.getByRole('button', { name: '개발용: 1분 경과' })).toBeVisible();
  await advancePinned(page, 1, SCOUT_SEED);
  for (let i = 0; i < 4 && !await sighting.isVisible(); i++) {
    await Promise.all([page.waitForResponse(r => r.url().includes('/api/dev/advance')),
      page.getByRole('button', { name: '개발용: 1분 경과' }).click()]);
  }
  const boar = sighting;
  await expect(boar).toBeVisible();
  await expect(page.getByRole('link', { name: /새 정보 [1-9].*신뢰도 상승/ })).toBeVisible();
  const mode = boar.getByRole('combobox', { name: '전투 방식' });
  const move = boar.getByRole('combobox', { name: '소드 스킬' });
  const usage = boar.getByRole('combobox', { name: '사용 성향' });
  await expect(move).toBeHidden();
  await boar.locator('summary').click();
  await expect(boar.locator('.fact').first()).toBeVisible();
  await mode.selectOption('guard');
  await usage.selectOption('aggressive');
  await move.selectOption('slant');
  await expect(boar.getByRole('option', { name: /버티컬/ })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.screenshot({ path: `test-results/screens/${project}/monster-rules.png`, fullPage: true });
  const apply = page.getByRole('button', { name: '운용 변경 적용' });
  await apply.click();
  await expect(page.getByText('지금부터 새 운용 방식이 적용됩니다.')).toBeVisible();
  await page.reload();
  await expect(mode).toHaveValue('guard');
  await expect(move).toHaveValue('slant');
  await expect(usage).toHaveValue('aggressive');
  await expect(page.getByRole('link', { name: '몬스터별 지정 1종' })).toBeVisible();
  await expect(apply).toHaveCount(0);
  await mode.selectOption('scout');
  await expect(move).toBeHidden();
  await boar.getByRole('button', { name: '기본값으로' }).click();
  await apply.click();
  await expect(page.getByText('지금부터 새 운용 방식이 적용됩니다.')).toBeVisible();
  await page.reload();
  await expect(mode).toHaveValue('');
  await expect(move).toBeHidden();
});
