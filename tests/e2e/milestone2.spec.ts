import { expect, test, type Page } from '@playwright/test';
import { advancePinned, gotoNav, openSetting, openView, pickGround, pinOrigin, sidewaysScroll, goAlone } from './fixtures.ts';

/**
 * Milestone 2 browser verification: offline hunting with a safety policy, low-HP warnings,
 * the shop, equipment, and permanent death with the lost/retained summary.
 */

const shot = async (page: Page, name: string, project: string) => {
  await page.screenshot({ path: `test-results/screens/${project}/${name}.png`, fullPage: true });
};

async function noHorizontalOverflow(page: Page) {
  const overflow = await sidewaysScroll(page);
  expect(overflow, 'page must not scroll horizontally').toBeLessThanOrEqual(0);
}

/**
 * Dev-only fixture seeds (see apps/server/test/dev-fixture.api.test.ts, which checks they still produce this outcome):
 * a pinned origin and hunt seed under which a level-1 character with every safety threshold at 0 is killed in the
 * labyrinth outskirts by a monster blow under the normal combat rules, before its psyche pulls it out.
 */
const DEATH_SEED = 9;
/** A character that survives a minute in the west field and meets a Frenzy Boar (checked by running this spec). */
const FIELD_SEED = 3;

async function newCharacter(page: Page, user: string, originSeed?: number) {
  await page.goto('/');
  await page.getByLabel('개발용 표시 이름').fill(user);
  await page.getByRole('button', { name: '개발용 로그인' }).click();
  await expect(page.getByRole('heading', { name: '새 캐릭터' })).toBeVisible();
  if (originSeed !== undefined) {
    await pinOrigin(page, originSeed);
    await page.reload();
    await expect(page.getByRole('heading', { name: '새 캐릭터' })).toBeVisible();
  }
  const name = `H${Math.floor(Math.random() * 1e7)}`;
  await page.getByLabel('이름', { exact: true }).fill(name);
  await page.getByText('한손검', { exact: true }).click(); // the default is now the recommended weapon
  await page.getByRole('button', { name: '아인크라드에 들어간다' }).click();
  await goAlone(page);
  await expect(page.getByRole('region', { name: '현재 상태' }).getByText(name)).toBeVisible();
  return name;
}

test('offline hunting with a safety policy, shop and equipment', async ({ page }, info) => {
  const p = info.project.name;
  await newCharacter(page, `m2a-${p}-${Date.now()}`, FIELD_SEED);

  await gotoNav(page, '사냥');
  await expect(page.getByRole('heading', { name: '제1층 사냥터' })).toBeVisible();
  // Fog of war: nothing observed yet, and the policy never promises survival.
  await expect(page.getByText('아직 이곳에서 확인한 몬스터가 없습니다.', { exact: false }).first()).toBeVisible();
  await expect(page.getByText('임계값은 정책이며 생존을 보장하지 않습니다.').first()).toBeVisible();
  await expect(page.getByText('회복 포션 3개 · 전이 크리스털 0개')).toBeVisible();
  const html = await page.content();
  for (const secret of ['frenzyBoar', 'ruinKobold', 'heavyCleave', 'forestWolf']) expect(html).not.toContain(secret);
  await noHorizontalOverflow(page);
  await shot(page, '10-hunting-setup', p);

  // Policy sliders keep retreat ≤ disengage.
  await openSetting(page, '안전선');
  await page.getByLabel('전투 이탈 시도').fill('60');
  await expect(page.getByLabel('새 교전 중지 · 휴식')).toHaveValue('60');
  await page.getByLabel('전투 이탈 시도').fill('25');
  await page.getByLabel('새 교전 중지 · 휴식').fill('40');

  // Sword Skill doctrine: usage leaning, low-HP override, per-technique frequency, locked techniques shown.
  const tactics = page.getByRole('region', { name: '전투 운용' });
  await openSetting(page, '교전');
  await tactics.getByRole('radiogroup', { name: '교전 선택' }).getByRole('radio', { name: '강한 적 회피' }).check();
  // one line of consequence per group; the reasoning is folded away
  await expect(tactics.getByText('강한 적은 몰래 지나침', { exact: false })).toBeVisible();
  await expect(tactics.getByText('2레벨 이상 높은 몬스터는 몰래 지나치려 합니다', { exact: false })).toBeHidden();
  await tactics.getByText('설명 보기').first().click();
  await expect(tactics.getByText('2레벨 이상 높은 몬스터는 몰래 지나치려 합니다', { exact: false })).toBeVisible();
  await openSetting(page, '휴식과 스트레스');
  await page.getByLabel('휴식 시작').fill('0'); // this test watches fights; rests have a spec of their own
  await openSetting(page, '소드 스킬');
  await tactics.getByRole('radiogroup', { name: '사용 성향' }).getByRole('radio', { name: '기회 때만' }).check();
  await expect(tactics.getByText('안전한 틈과 끊을 수 있는 준비 동작에만 · 가장 안전', { exact: false })).toBeVisible();
  await tactics.getByRole('radiogroup', { name: '위급할 때' }).getByRole('radio', { name: '사용 안 함' }).check();
  // per-technique frequencies only show in the manual mix mode (the default picks by situation and traits)
  await tactics.getByRole('radiogroup', { name: '기술 순서' }).getByRole('radio', { name: '빈도로 섞기' }).check();
  await expect(tactics.getByRole('radiogroup', { name: /슬랜트/ })).toBeVisible();
  await expect(tactics.getByText('버티컬 (숙련도 40)', { exact: false })).toBeVisible();
  await tactics.getByRole('radiogroup', { name: /슬랜트/ }).getByRole('radio', { name: '안 씀' }).check();
  await expect(tactics.getByText("모든 기술이 '안 씀'이라 소드 스킬을 쓰지 않습니다.")).toBeVisible();
  await tactics.getByRole('radiogroup', { name: /슬랜트/ }).getByRole('radio', { name: '자주' }).check();
  await expect(tactics.getByText('100%')).toBeVisible();
  // each technique: attack type, a startup | post-motion bar and a verdict instead of numbers
  const slant = tactics.getByRole('radiogroup', { name: /슬랜트/ });
  await expect(slant.locator('.tech-pattern')).toHaveText('베기');
  await expect(slant.locator('.tech-verdict')).toHaveText('보통');
  await expect(slant).toContainText('선딜 0.53초 · 후딜 0.95초');
  await expect(tactics.locator('.tech-verdict', { hasText: '×' })).toHaveCount(0);
  await tactics.scrollIntoViewIfNeeded();
  await shot(page, '10b-combat-doctrine', p);

  // Low-risk area: no confirmation needed.
  await pickGround(page, '시작의 도시 서쪽 평원');
  await page.getByRole('button', { name: '사냥 시작' }).click();
  await expect(page.getByText('사냥 중 · 시작의 도시 서쪽 평원').first()).toBeVisible();
  // In the field the page is for watching: the doctrine is a line for each part, the controls open on request.
  await expect(page.getByRole('heading', { name: '제1층 사냥터' })).toHaveCount(0);
  await expect(tactics).toHaveCount(0);
  await openView(page, '운용');
  const summary = page.getByRole('region', { name: '현재 운용' });
  // how one goes out stays in reach (A63); every other control is closed
  const onlyAttitude = async () => {
    await expect(summary.getByRole('radiogroup')).toHaveCount(1);
    await expect(summary.getByRole('radiogroup', { name: /사냥 태도/ })).toBeVisible();
  };
  await expect(summary.getByText('기회 때만 · 슬랜트 자주')).toBeVisible();
  // the line that counts, not the slider's 0: out here it rests where it takes no new fight
  await expect(summary.getByText('HP 40% · 스트레스 60에 야영 · 사냥터에서 회복')).toBeVisible();
  await onlyAttitude();
  await openSetting(page, '소드 스킬');
  await expect(summary.getByRole('radiogroup', { name: '사용 성향' }).getByRole('radio', { name: '기회 때만' })).toBeChecked();
  const applyBtn = page.getByRole('button', { name: '운용 변경 적용' });
  await expect(applyBtn).toBeDisabled();
  await openSetting(page, '교전');
  await summary.getByRole('radiogroup', { name: '방어 성향' }).getByRole('radio', { name: '방어 위주' }).check();
  await expect(page.getByText('적용하지 않은 변경이 있습니다', { exact: false }).first()).toBeVisible();
  await expect(summary.getByText('적용 전', { exact: true })).toHaveCount(1); // the line that is not yet what the hunt goes by
  await applyBtn.click();
  // applied: the controls close and the line shows the new doctrine
  await expect(page.getByText('지금부터 새 운용 방식이 적용됩니다.')).toBeVisible();
  await onlyAttitude();
  await expect(summary.getByText('적용 전', { exact: true })).toHaveCount(0);
  await expect(summary.getByText('방어 위주', { exact: false })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('region', { name: '현재 운용' }).getByText('방어 위주', { exact: false })).toBeVisible();
  // Battle playback: a side-scrolling canvas replaying the server's recorded fights.
  await openView(page, '전투');
  const stage = page.locator('figure.stage');
  await expect(stage).toBeVisible();
  await expect(stage.getByRole('img', { name: /시작의 도시 서쪽 평원 사냥 장면/ })).toBeVisible();
  await expect(page.getByRole('button', { name: '개발용: 1분 경과' })).toBeVisible();
  await advancePinned(page, 1, FIELD_SEED);
  await expect(stage.getByText(/(프렌지 보어|그린 웜)(와 교전|과 교전|에게 기습당함| 처치)/).first()).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(800);
  await shot(page, '11b-hunting-stage', p);
  // Knowledge recorded and revealed only after observation.
  await openView(page, '몬스터별');
  await expect(page.getByText('프렌지 보어').first()).toBeVisible();
  // per-attack results of this hunt
  await openView(page, '보고');
  const results = page.locator('details.hreport-attacks');
  await results.locator('summary').click();
  await expect(results.getByRole('rowheader', { name: '기본 공격' })).toBeVisible();
  await expect(results.getByRole('columnheader', { name: '위험' })).toBeVisible();
  await expect(results.getByRole('columnheader')).toHaveCount(4);
  await noHorizontalOverflow(page);
  await shot(page, '11-hunting-running', p);

  // Shop is closed while in the field; recall walks back rather than teleporting.
  // A short solo hunt can already have triggered the safety line.
  const recall = page.getByRole('button', { name: '귀환 명령' });
  if (await recall.isEnabled()) await recall.click();
  await expect(page.getByText('마을로 귀환 중').first()).toBeVisible();
  await page.getByRole('button', { name: '개발용: 60분 경과' }).click();
  await expect(page.getByRole('region', { name: '현재 상태' }).getByText('대기 중')).toBeVisible();

  await gotoNav(page, '인벤토리');
  const owned = page.getByRole('main').locator('.item-row', { hasText: '회복 포션' }).first();
  const count = async () => {
    const m = /×(\d+)/.exec(await owned.innerText());
    return m ? Number(m[1]) : (await owned.isVisible()) ? 1 : 0;
  };
  const before = await count();
  await openView(page, '상점');
  await expect(page.getByRole('heading', { name: '시작의 도시 상점' })).toBeVisible();
  const potionRow = page.getByRole('main').locator('.item-row', { hasText: '회복 포션' }).last();
  await potionRow.getByRole('button', { name: '구입' }).click();
  await expect(page.getByText('회복 포션 1개를 구입했습니다.')).toBeVisible();
  await expect(potionRow).toContainText(`보유 ${before + 1}`);
  await openView(page, '소지품');
  await expect.poll(count).toBe(before + 1);
  await noHorizontalOverflow(page);
  await shot(page, '12-inventory-shop', p);

  await gotoNav(page, '장비');
  await expect(page.getByRole('heading', { name: '장비', exact: true })).toBeVisible();
  await expect(page.getByRole('meter', { name: '내구도' }).first()).toBeVisible();
  const repair = page.getByRole('button', { name: '무료 수리' }).first();
  if (await repair.isVisible()) {
    await repair.click();
    await expect(page.getByText('내구도 100/100').first()).toBeVisible();
  }
  await expect(page.getByText('스몰 소드').first()).toBeVisible();
  await noHorizontalOverflow(page);
  await shot(page, '13-equipment', p);
});

test('dangerous area confirmation, low-HP warning and permanent death', async ({ page }, info) => {
  const p = info.project.name;
  const name = await newCharacter(page, `m2b-${p}-${Date.now()}`, DEATH_SEED);
  await gotoNav(page, '사냥');
  await expect(page.getByRole('heading', { name: '제1층 사냥터' })).toBeVisible();

  // Reckless policy: no potions, never disengage, never retreat.
  await openSetting(page, '안전선');
  await page.getByLabel('전투 이탈 시도').fill('0');
  await page.getByLabel('새 교전 중지 · 휴식').fill('0');
  await page.getByLabel('회복 포션 사용').fill('0');
  await page.getByRole('checkbox', { name: '위급할 때 전이 크리스털 사용' }).uncheck();

  await pickGround(page, '미궁 구역 외곽');
  await page.getByRole('button', { name: '사냥 시작' }).click();
  const dialog = page.getByRole('dialog', { name: '위험한 사냥터에 들어갑니다' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('사망은 되돌릴 수 없습니다', { exact: false })).toBeVisible();
  await expect(dialog.getByRole('button', { name: '취소' })).toBeFocused();
  await noHorizontalOverflow(page);
  await shot(page, '14-risk-confirm', p);
  await dialog.getByRole('button', { name: '위험을 이해하고 시작' }).click();
  // It is a long way from the Town of Beginnings: the walk comes first, and is already part of the danger (A44).
  await expect(page.getByText('사냥터로 가는 중 · 미궁 구역 외곽').first()).toBeVisible();

  // Advance an hour on the pinned hunt seed: the fixture character dies to a monster blow under the normal rules.
  // (Thresholds of 0 do not guarantee this for every character: psyche may pull one out, see dev-fixture.api.test.ts.)
  await expect(page.getByRole('button', { name: '개발용: 60분 경과' })).toBeVisible();
  await advancePinned(page, 60, DEATH_SEED);
  await expect(page.getByRole('heading', { name: '사망' })).toBeVisible();
  await expect(page.getByText(name, { exact: false }).first()).toBeVisible();
  await expect(page.getByRole('heading', { name: '잃은 것' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '남은 것' })).toBeVisible();
  await expect(page.getByText(/지식 조각 [1-9]\d*개/)).toBeVisible();
  await noHorizontalOverflow(page);
  await shot(page, '15-death', p);

  // Acknowledge → new character; knowledge carried over.
  await page.getByRole('button', { name: '기록을 확인하고 새 캐릭터 만들기' }).click();
  await expect(page.getByRole('heading', { name: '새 캐릭터' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: '새 캐릭터' })).toBeVisible();
});
