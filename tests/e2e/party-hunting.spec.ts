import { expect, test } from '@playwright/test';
import { advancePinned, openEntry, openSetting, openSpecies, openView, pickGround, pinOrigin, sidewaysScroll, goAlone } from './fixtures.ts';

/** Pinned character and hunt (dev fixtures): the party survives the field hunts below (checked by running this spec). */
const PARTY_SEED = 3;

test('party hunting: technique chain, Switch, companions, hate and monster moves', async ({ page }, info) => {
  test.setTimeout(120_000);
  const project = info.project.name;
  await page.goto('/');
  await page.getByLabel('개발용 표시 이름').fill(`ph-${project}-${Date.now()}`);
  await page.getByRole('button', { name: '개발용 로그인' }).click();
  await expect(page.getByRole('heading', { name: '새 캐릭터' })).toBeVisible();
  await pinOrigin(page, PARTY_SEED);
  await page.reload();
  const name = `P${Math.floor(Math.random() * 1e7)}`;
  await page.getByLabel('이름', { exact: true }).fill(name);
  await page.getByText('한손검', { exact: true }).click(); // the default is now the recommended weapon
  await page.getByRole('button', { name: '아인크라드에 들어간다' }).click();
  await goAlone(page);
  await expect(page.getByRole('region', { name: '현재 상태' }).getByText(name)).toBeVisible();

  // a party with a hired tank
  await page.goto('/party');
  await page.getByLabel('파티 이름').fill(`사냥-${project}`.slice(0, 20));
  await page.getByRole('region', { name: '파티 만들기' }).getByText('공격수').click();
  await page.getByRole('button', { name: '파티 만들기' }).click();
  await expect(page.getByText(/고용한 모험가는 파티원이 사냥할 때 함께 나갑니다/)).toBeVisible();
  await openView(page, '모험가');
  const hire = page.getByRole('region', { name: 'NPC 모험가 고용' });
  await openEntry(page, '바렌');
  await hire.getByRole('listitem').filter({ hasText: '바렌' }).getByRole('button', { name: '고용' }).click();
  await expect(page.getByText('모험가를 고용했습니다.')).toBeVisible();

  // doctrine: order mode + chain, Switch mode
  await page.goto('/hunting');
  await openSetting(page, '교전');
  await page.getByRole('radio', { name: '정보수집', exact: true }).first().check();
  await page.getByRole('radio', { name: '지역 탐사' }).check();
  await page.getByRole('radio', { name: '몬스터 관찰' }).check();
  await page.getByRole('radio', { name: '모두 교전', exact: true }).first().check();
  await pickGround(page, '시작의 도시 서쪽 평원');
  await openSetting(page, '교전');
  const tactics = page.getByRole('region', { name: '전투 운용' });
  await tactics.getByRole('radio', { name: '공격 위주' }).check();
  await openSetting(page, '소드 스킬');
  await tactics.getByRole('radio', { name: '타임라인' }).check();
  const track = tactics.getByRole('list', { name: /내 타임라인/ });
  await expect(track.getByRole('button', { name: /^1번째 슬랜트/ })).toBeVisible();
  await expect(track.getByRole('button', { name: /^2번째 기본 공격/ })).toBeVisible();
  await expect(tactics.getByText(/순서로 반복/)).toBeVisible();
  await expect(tactics.getByText(/한 바퀴 [\d.]+초 · 기술 1번/)).toBeVisible();
  // one slant per loop: read at stage 1 (the gap lets it fade), no warning yet
  await expect(track.getByRole('button', { name: /^1번째 슬랜트.*읽음 1단계/ })).toBeVisible();
  await expect(tactics.getByText(/몬스터가 2단계 이상 읽어/)).toHaveCount(0);
  // a second slant in the loop: read deeper, warning
  await tactics.getByRole('button', { name: '슬랜트 타임라인에 넣기' }).click();
  await expect(track.getByRole('button', { name: /^4번째 슬랜트.*읽음 2단계/ })).toBeVisible();
  await expect(tactics.getByText(/몬스터가 2단계 이상 읽어/)).toBeVisible();
  await tactics.getByRole('button', { name: '빼기' }).click();
  await expect(tactics.getByText(/몬스터가 2단계 이상 읽어/)).toHaveCount(0);
  // a hold step to line up with the enemy's cycle
  await tactics.getByRole('button', { name: '대기 타임라인에 넣기' }).click();
  await expect(track.getByRole('button', { name: /^4번째 대기, 0.5초/ })).toBeVisible();
  await tactics.getByRole('button', { name: '앞으로' }).click();
  await expect(track.getByRole('button', { name: /^3번째 대기/ })).toBeVisible();
  await expect(track.getByRole('listitem')).toHaveCount(4);
  await openSetting(page, '파티 · 스위치');
  await tactics.getByRole('radio', { name: '주고받기' }).check();
  await expect(tactics.getByText('기술을 연계하거나 체력이 떨어지면 여유 있는 동료와 교대')).toBeVisible();
  await expect(tactics.getByRole('radio', { name: '효율 중시' })).toBeChecked();
  await tactics.getByRole('radio', { name: '규율 중시' }).check();
  await tactics.getByRole('radiogroup', { name: /적 소드 스킬 끊기 우선/ }).getByRole('radio', { name: '사용', exact: true }).check();
  // style and position (A32): three styles for the weapon, five positions; the party timeline lines me up with Baren
  await openSetting(page, '무기 스타일 · 포지션');
  const styles = tactics.getByRole('group', { name: '무기 스타일' });
  await expect(styles.getByRole('radio')).toHaveCount(3);
  await styles.getByRole('radio', { name: /연계 검술/ }).check();
  await tactics.getByRole('group', { name: '포지션' }).getByRole('radio', { name: /^교대/ }).check();
  await expect(tactics.getByText(/스위치로 들어간 기술 피해 \+25%/)).toBeVisible();
  await openSetting(page, '파티 · 스위치');
  const partyTl = tactics.getByRole('list', { name: /파티 타임라인/ });
  await expect(partyTl.getByRole('listitem')).toHaveCount(2);
  await expect(tactics.getByText(/처음 8초 동안 스위치 \d+번/)).toBeVisible();
  await openSetting(page, '휴식과 스트레스');
  await page.getByLabel('휴식 시작').fill('0'); // this test watches fights; rests have a spec of their own
  await page.getByRole('button', { name: '사냥 시작' }).click();
  await page.locator('.stage-canvas').evaluate(el => el.scrollIntoView({ block: 'center' }));
  await page.locator('.stage-canvas').screenshot({ path: `test-results/screens/${project}/field.png` });
  await expect(page.getByRole('button', { name: '개발용: 1분 경과' })).toBeVisible();
  // later time skips continue from the activity's stored random state
  await advancePinned(page, 1, PARTY_SEED);

  // companions, report line, summary
  await openView(page, '보고');
  const companions = page.getByRole('region', { name: '함께 사냥' });
  await expect(companions.getByText('NPC', { exact: true })).toBeVisible();
  await expect(page.getByText(/동료 공격 기여 \d+%/)).toBeVisible();
  await expect(page.getByText(/스위치 연계 적중 \d+회/)).toBeVisible();
  await openView(page, '운용');
  const summary = page.getByRole('region', { name: '현재 운용' });
  await expect(summary.getByText(/스위치 주고받기 · 규율 중시 · 적 소드 스킬 끊기 우선/)).toBeVisible();
  await expect(summary.getByText(/연계 검술 · 교대/)).toBeVisible();
  await expect(summary.getByText(/슬랜트 → 기본 공격 → 대기 → 기본 공격/)).toBeVisible();
  // the replay shows hate bars for the party fight
  await openView(page, '전투');
  await expect(page.locator('.hate-row').first()).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.stage-log')).toBeVisible();
  await page.locator('.stage-canvas').evaluate(el => el.scrollIntoView({ block: 'center' }));
  await page.locator('.stage-canvas').screenshot({ path: `test-results/screens/${project}/field-combat.png` });
  // the timetable is shown with the enemy's measured rhythm once it is known
  await openSetting(page, '소드 스킬');
  const rhythm = page.getByRole('combobox', { name: '적 공격 주기' });
  for (let i = 0; i < 3 && !(await rhythm.isVisible()); i++) {
    await Promise.all([page.waitForResponse(r => r.url().includes('/api/dev/advance')),
      page.getByRole('button', { name: '개발용: 1분 경과' }).click()]);
    await expect(page.getByRole('button', { name: '개발용: 1분 경과' })).toBeEnabled();
  }
  await expect(rhythm).toBeVisible();
  await expect(page.getByText(/초마다 공격 · 예비 동작 [\d.]+초 · 한 바퀴에 \d+번/)).toBeVisible();
  await openView(page, '전투');
  await expect(page.locator('.hate-row')).toHaveCount(2);

  // monster tab: seen moves with attack kind
  await openSpecies(page, '프렌지 보어');
  const boar = page.getByRole('region', { name: '발견한 몬스터' }).getByRole('group', { name: '프렌지 보어' });
  await boar.getByText('동작별 대응과 경직 판정', { exact: true }).click();
  await expect(boar.getByRole('heading', { name: '공격 패턴' })).toBeVisible();
  await expect(boar.locator('.move').first().getByText('찌르기')).toBeVisible();
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `test-results/screens/${project}/party-hunting.png`, fullPage: true });
});
