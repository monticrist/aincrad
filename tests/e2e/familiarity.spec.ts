import { expect, test } from '@playwright/test';
import { advancePinned, openSetting, openTraining, openView, pinOrigin, sidewaysScroll, goAlone } from './fixtures.ts';

/** Pinned character and hunt (dev fixtures): survives the one-minute hunt and is attacked by a fang (checked by running this spec). */
const STUDY_SEED = 2;

test('sparring, character ratings and field learning', async ({ page }, info) => {
  const dir = `test-results/screens/${info.project.name}`;
  const shot = async (name: string) => {
    expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `${dir}/familiarity-${name}.png` });
  };
  await page.goto('/');
  await page.getByLabel('개발용 표시 이름').fill(`study-${info.project.name}-${Date.now()}`);
  await page.getByRole('button', { name: '개발용 로그인' }).click();
  await expect(page.getByRole('heading', { name: '새 캐릭터' })).toBeVisible();
  await pinOrigin(page, STUDY_SEED);
  await page.reload();
  await page.getByLabel('이름', { exact: true }).fill(`연습${Date.now().toString().slice(-9)}`);
  await page.getByText('레이피어', { exact: true }).click();
  await page.getByRole('button', { name: '아인크라드에 들어간다' }).click();
  await goAlone(page);
  await openTraining(page);
  const partner = page.getByLabel('대련 상대 무기', { exact: true });
  const technique = page.getByLabel('훈련할 소드 스킬', { exact: true });
  await expect(technique).toHaveValue('');
  await technique.selectOption('linear');
  await expect(partner).toHaveValue('');
  await partner.selectOption({ label: '한손검 · 베기' });
  await shot('setup');
  await page.getByRole('button', { name: '훈련 시작' }).click();
  await expect(page.getByText('대련 상대 무기 · 한손검 · 베기')).toBeVisible();
  await page.getByRole('button', { name: '개발용: 60분 경과' }).click();
  await expect(page.getByText(/훈련 60회/)).toBeVisible();
  const openRatings = page.getByRole('link', { name: '전투 이해도 보기' });
  await openRatings.click();
  const ratings = page.getByRole('region', { name: '전투 이해도' });
  const row = (name: RegExp) => ratings.getByRole('button', { name });
  const effect = ratings.getByRole('status');
  // the link opens the view that has them, with its first line on the screen
  await expect(ratings.getByRole('heading', { name: '전투 이해도' })).toBeAttached();
  await expect(ratings.getByText('회복력', { exact: true })).toBeInViewport();
  // one's own weapons show how often they were used, everything else its rating
  await expect(row(/내 무기.*레이피어/).locator('strong')).toHaveText('60');
  await expect(row(/상대 무기.*레이피어/).locator('strong')).toHaveText('1');
  await expect(row(/내 무기.*한손검/).locator('strong')).toHaveText('0');
  await expect(row(/상대 무기.*한손검/).locator('strong')).toHaveText(/[2-5]/);
  await expect(ratings).not.toContainText('이빨');
  await row(/상대 무기.*한손검/).click();
  await expect(effect).toContainText('60회 상대');
  await expect(effect).toContainText('회피 +');
  await expect(effect).not.toContainText('명중');
  await row(/공격 방식.*찌르기/).press('Enter');
  await expect(effect).toContainText('60회 경험');
  await expect(effect).toContainText('평타 0 · 소드 스킬 60 · 상대 0');
  await expect(ratings.locator('.regen-mastery')).toContainText('피격 0회');
  await expect(ratings.locator('.regen-mastery')).toContainText('1.60%/초');
  await expect(effect).toContainText('명중 +');
  await expect(effect).toContainText('회피 +');
  await shot('ratings');
  const masteries = page.getByRole('region', { name: '소드 스킬 숙련' });
  const weaponSkills = page.getByRole('region', { name: '무기 스킬 숙련도' });
  const linear = masteries.getByRole('row', { name: /리니어/ });
  const twin = masteries.getByRole('row', { name: /듀엣/ });
  await openView(page, '숙련');
  await expect(linear.getByRole('cell').first()).toHaveText('60회');
  await expect(weaponSkills.getByRole('row', { name: /세검.*레이피어/ })).toContainText('60회');
  await page.reload();
  await openView(page, '전투 이해도');
  await row(/공격 방식.*베기/).click();
  await expect(effect).toContainText('60회 경험');
  await ratings.getByText('이해도는 어떻게 오르나요?').click();
  await expect(ratings.getByText(/사망하면 이해도를 잃습니다/)).toBeVisible();
  await page.goto('/');
  const advance = page.getByRole('button', { name: '개발용: 60분 경과' });
  for (let i = 0; i < 3; i++) {
    await advance.click();
    await expect(advance).toBeEnabled();
  }
  await page.getByRole('button', { name: '활동 중단' }).click();
  await expect(partner).toBeVisible();
  await technique.selectOption('rapierTwinThrust');
  await page.getByRole('button', { name: '훈련 시작' }).click();
  await expect(page.locator('.activity-title')).toContainText('듀엣');
  await advance.click();
  await expect(page.getByText(/듀엣 훈련 60회/)).toBeVisible();
  await openRatings.click();
  await openView(page, '숙련');
  await expect(linear.getByRole('cell').first()).toHaveText('240회');
  await expect(twin.getByRole('cell').first()).toHaveText('60회');
  await expect(weaponSkills.getByRole('row', { name: /세검.*레이피어/ })).toContainText('300회');
  await weaponSkills.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await shot('mastery');
  await page.goto('/skills');
  await expect(page.getByRole('row', { name: /리니어/ })).toContainText('240회');
  await page.goto('/equipment');
  await expect(page.getByText(/무기 스킬 · 세검.*숙련도/)).toBeVisible();
  await page.goto('/hunting');
  await openSetting(page, '소드 스킬');
  const tactics = page.getByRole('region', { name: '전투 운용' });
  // per-technique frequencies only show in the manual mix mode (the default picks by situation and traits)
  await tactics.getByRole('radiogroup', { name: '기술 순서' }).getByRole('radio', { name: '빈도로 섞기' }).check();
  await tactics.getByRole('radiogroup', { name: /듀엣/ }).getByRole('radio', { name: '안 씀' }).check();
  await tactics.getByRole('radiogroup', { name: /리니어/ }).getByRole('radio', { name: '자주' }).check();
  await page.getByRole('button', { name: '사냥 시작', exact: true }).click();
  await expect(page.locator('figure.stage')).toBeVisible();
  await openView(page, '운용');
  await expect(page.getByRole('region', { name: '현재 운용' }).getByText('리니어 자주', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: '개발용: 1분 경과' })).toBeVisible();
  await advancePinned(page, 1, STUDY_SEED);
  await expect(page.locator('.hunt-numbers dd').first()).not.toHaveText('0');
  await openView(page, '보고');
  await expect(page.getByRole('link', { name: '이번 사냥의 실전 성장' })).toBeVisible();
  // evade predictions and the ratings link sit with the per-attack details
  await page.locator('details.hreport-attacks summary').click();
  await expect(page.getByText(/예측 회피 \d+회/)).toBeVisible();
  await openRatings.click();
  await openView(page, '특성·훈련');
  await expect(page.locator('.attr-practice-note')).toContainText('무기 숙련은 1000까지 오릅니다'); // floors do not cap it (GAME_DESIGN)
  // what does nothing yet is not listed; the catalog reports practice per attribute row: at least one attribute gained from this hunt
  await openView(page, '능력치');
  const catalog = page.locator('.ability-catalog');
  await expect(catalog).not.toContainText('예정');
  await expect(catalog.locator('.ability-row p').filter({ hasText: /^(개인|일반) 훈련 누적 \+/ }).filter({ hasNotText: '+0.00' }).first())
    .toContainText(/훈련 누적 \+\d+\.\d{2}/);
  await catalog.scrollIntoViewIfNeeded();
  await shot('field-practice');
  await openView(page, '전투 이해도');
  await row(/상대 무기.*이빨/).click();
  await expect(effect).toContainText(/[1-9]\d*회 상대/);
  // what the monsters of other grounds carry is not named before one has met it
  await expect(row(/상대 무기·유형 (덩굴|도끼|긴 칼)/)).toHaveCount(0);
  await openView(page, '숙련');
  await expect(twin.getByRole('cell').first()).toHaveText('60회');
  await expect(linear.getByRole('cell').first()).not.toHaveText('240회');
  await shot('hunt');
});

test('한손검 unlocks Vertical without inheriting Slant practice', async ({ page }, info) => {
  const project = info.project.name;
  const dir = `test-results/screens/${project}`;
  await page.goto('/');
  await page.getByLabel('개발용 표시 이름').fill(`sword-${project}-${Date.now()}`);
  await page.getByRole('button', { name: '개발용 로그인' }).click();
  await page.getByLabel('이름', { exact: true }).fill(`여울${project.split('-').pop()}`);
  await page.getByText('한손검', { exact: true }).click(); // the default is now the recommended weapon
  // the weapon skill and the Sword Skill it brings are named before one goes in
  await page.getByRole('tab', { name: '한손검으로 싸우기' }).click();
  await expect(page.getByRole('region', { name: '한손검으로 싸우기' })).toContainText('첫 소드 스킬 ‘슬랜트’');
  await page.getByRole('button', { name: '아인크라드에 들어간다' }).click();
  await goAlone(page);
  await openTraining(page);
  const weapon = page.getByLabel('단련할 무기 스킬');
  const technique = page.getByLabel('훈련할 소드 스킬');
  const start = page.getByRole('button', { name: '훈련 시작' });
  const stop = page.getByRole('button', { name: '활동 중단' });
  const advance = page.getByRole('button', { name: '개발용: 60분 경과' });
  await expect(weapon.locator('option:checked')).toHaveText('한손검');
  await expect(technique.locator('option[value="vertical"]')).toHaveCount(0);
  await technique.selectOption('slant');
  await page.getByLabel('대련 상대 무기').selectOption('rapier');
  await start.click();
  for (let n = 1; n <= 3; n++) {
    await advance.click();
    await expect(page.locator('.activity-stats')).toContainText(`${n * 60}`);
  }
  await stop.click();
  await technique.selectOption('vertical');
  await expect(page.getByText(/버티컬 1점 \(0회\)/)).toBeVisible();
  await page.screenshot({ path: `${dir}/familiarity-training.png` });
  await start.click();
  await advance.click();
  await expect(page.getByText(/버티컬 훈련 60회/)).toBeVisible();
  await stop.click();
  await page.getByRole('link', { name: '전투 이해도 보기' }).click();
  await openView(page, '숙련');
  const shared = page.getByRole('region', { name: '무기 스킬 숙련도' });
  await expect(shared.getByRole('row', { name: /한손검/ })).toContainText('240회');
  const moves = page.getByRole('region', { name: '소드 스킬 숙련' });
  await expect(moves.getByRole('row', { name: /슬랜트/ })).toContainText('180회');
  await expect(moves.getByRole('row', { name: /^버티컬/ })).toContainText('60회');
  await moves.evaluate((el) => el.scrollIntoView({ block: 'end' }));
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `${dir}/familiarity-sword.png` });
});
