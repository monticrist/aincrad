import { expect, test, type Page } from '@playwright/test';

/**
 * Milestone 5 browser verification: the branching floor quest, directive presets with a diff preview, a raid with a
 * raid leader and a second party leader (hierarchy shown read-only with reasons), and a live boss battle.
 * Parties here have no NPCs, so the boss is never defeated and the shared test server's floor 1 stays uncleared.
 */

const shot = async (page: Page, name: string, project: string) => {
  await page.screenshot({ path: `test-results/screens/${project}/${name}.png`, fullPage: true });
};

async function noHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, 'page must not scroll horizontally').toBeLessThanOrEqual(0);
}

async function newCharacter(page: Page, user: string) {
  await page.goto('/');
  await page.getByLabel('개발용 표시 이름').fill(user);
  await page.getByRole('button', { name: '개발용 로그인' }).click();
  await expect(page.getByRole('heading', { name: '새 캐릭터' })).toBeVisible();
  const name = `R${Math.floor(Math.random() * 1e7)}`;
  await page.getByLabel('이름', { exact: true }).fill(name);
  await page.getByText('한손검', { exact: true }).click(); // the default is now the recommended weapon
  await page.getByRole('button', { name: '아인크라드에 들어간다' }).click();
  await expect(page.getByRole('region', { name: '현재 상태' }).getByText(name)).toBeVisible();
  expect((await page.request.post('/api/dev/character', { data: { level: 6, items: { healingPotion: 6 } } })).ok()).toBe(true);
  return name;
}

async function gotoNav(page: Page, label: string) {
  const rail = page.getByRole('navigation').getByRole('link', { name: label, exact: true });
  if (await rail.first().isVisible()) await rail.first().click();
  else {
    await page.getByRole('navigation', { name: '하단 메뉴' }).getByRole('link', { name: '더보기' }).click();
    await page.getByRole('main').getByRole('link', { name: new RegExp(label) }).click();
  }
}

test('floor quest, presets, raid hierarchy and boss battle', async ({ page, browser }, info) => {
  test.setTimeout(150_000);
  const p = info.project.name;
  await newCharacter(page, `m5l-${p}-${Date.now()}`);

  // Quest: accept → rumor → choose a branch → meeting
  await gotoNav(page, '퀘스트');
  const quest = page.getByRole('region', { name: '제1층 공략 준비' });
  await quest.getByRole('button', { name: '퀘스트 받기' }).click();
  await expect(page.getByText('퀘스트를 받았습니다.')).toBeVisible();
  await quest.getByRole('button', { name: '완료 보고' }).click();
  await expect(quest.getByText('정찰', { exact: true })).toBeVisible();
  for (const secret of ['코볼트', 'koboldLord', 'ruinKobold']) expect(await page.content()).not.toContain(secret);
  await quest.locator('li.qs-branch').filter({ hasText: '보급' }).getByRole('button', { name: '이 길로 진행' }).click();
  await expect(quest.getByText('고른 길: 보급')).toBeVisible();
  await noHorizontalOverflow(page);
  await shot(page, 'm5-quest', p);
  await quest.getByRole('button', { name: '완료 보고' }).click();
  await expect(page.getByText('퀘스트를 완료했습니다.')).toBeVisible();

  // Party + preset with a diff preview
  await gotoNav(page, '파티');
  const partyName = `선-${p}`.slice(0, 20);
  await page.getByLabel('파티 이름').fill(partyName);
  await page.getByRole('button', { name: '파티 만들기' }).click();
  await expect(page.getByRole('heading', { name: partyName })).toBeVisible();
  const presets = page.getByRole('region', { name: '전술 프리셋' });
  await presets.getByPlaceholder('프리셋 이름').fill('기본형');
  await presets.getByRole('button', { name: '현재 지시 저장' }).click();
  await expect(presets.getByText('프리셋을 저장했습니다.')).toBeVisible();
  await page.getByRole('region', { name: '전술 지시' }).getByRole('radiogroup', { name: '방어' }).getByText('막기 중시', { exact: true }).click();
  await expect(page.getByText('전술을 바꿨습니다.')).toBeVisible();
  await expect(presets.getByText('막기 중시')).toBeVisible();
  await expect(presets.getByText('기본 방어')).toBeVisible();
  await presets.getByRole('button', { name: '프리셋 적용' }).click();
  await expect(presets.getByText('1개 범주를 바꿨습니다.')).toBeVisible();

  // Raid: form it, set a raid-wide directive
  await gotoNav(page, '레이드');
  await page.getByLabel('레이드 이름').fill(`공략-${p}`.slice(0, 24));
  await page.getByRole('button', { name: '레이드 결성' }).click();
  await expect(page.getByText('레이드를 결성했습니다.')).toBeVisible();
  const raidDirs = page.getByRole('region', { name: '레이드 지시' });
  await raidDirs.getByRole('radiogroup', { name: '대형' }).getByText('산개', { exact: true }).click();
  await expect(page.getByText('레이드 지시를 바꿨습니다.')).toBeVisible();

  // A second party leader joins; raid categories are read-only for them with the reason
  const ctx = await browser.newContext({ baseURL: info.project.use.baseURL, viewport: info.project.use.viewport });
  const other = await ctx.newPage();
  await newCharacter(other, `m5o-${p}-${Date.now()}`);
  const otherParty = `둘-${p}`.slice(0, 20);
  await other.goto('/party');
  await other.getByLabel('파티 이름').fill(otherParty);
  await other.getByRole('button', { name: '파티 만들기' }).click();
  await expect(other.getByRole('heading', { name: otherParty })).toBeVisible();
  await other.goto('/raid');
  await expect(other.getByRole('button', { name: '레이드 결성' })).toBeDisabled();
  await other.getByRole('region', { name: '모집 중인 레이드' }).getByRole('listitem').filter({ hasText: `공략-${p}`.slice(0, 24) })
    .getByRole('button', { name: '파티로 참가' }).click();
  await expect(other.getByText('레이드에 참가했습니다.')).toBeVisible();
  await expect(other.getByRole('region', { name: '레이드 지시' }).getByText('레이드 리더만 변경할 수 있습니다')).toBeVisible();
  await other.goto('/party');
  const od = other.getByRole('region', { name: '전술 지시' });
  await expect(od.getByText('레이드 리더만 변경할 수 있습니다').first()).toBeVisible();
  await expect(od.getByRole('radiogroup', { name: '대형' }).getByRole('radio', { name: '산개' })).toBeChecked();
  await shot(other, 'm5-party-in-raid', p);

  // The hour is the raid leader's to book; the other party sees the same form read-only
  await page.reload();
  await expect(page.getByRole('region', { name: `공략-${p}`.slice(0, 24) }).getByText(otherParty)).toBeVisible();
  const booking = page.getByRole('region', { name: '공략 시각', exact: true });
  await expect(booking.getByText('아직 예약한 시각이 없습니다.')).toBeVisible();
  await noHorizontalOverflow(page);
  await shot(page, 'm5-raid', p);
  await booking.getByRole('button', { name: '이 시각으로 예약' }).click();
  const dialog = page.getByRole('dialog', { name: /출발할까요\?$/ });
  await expect(dialog.getByText(/생존을 보장하지/)).toBeVisible();
  await page.screenshot({ path: `test-results/screens/${p}/m5-raid-confirm.png` });
  await dialog.getByRole('button', { name: '위험을 이해하고 예약' }).click();
  await expect(booking.getByText('공략 시각을 예약했습니다.')).toBeVisible();
  await expect(booking.getByText(/출발/).first()).toBeVisible();
  await expect(page.getByRole('region', { name: '현재 상태' }).getByRole('link', { name: /레이드 .* 출발/ })).toBeVisible();
  await expect(page.getByRole('region', { name: '예약된 공략' }).getByText('우리 레이드')).toBeVisible();
  await noHorizontalOverflow(page);
  await shot(page, 'm5-raid-booked', p);
  await other.goto('/raid');
  const seen = other.getByRole('region', { name: '공략 시각', exact: true });
  await expect(seen.getByText('레이드 리더만 시각을 예약할 수 있습니다')).toBeVisible();
  await expect(seen.getByLabel('시각', { exact: true })).toBeDisabled();
  await expect(seen.getByRole('button', { name: '예약 취소' })).toHaveCount(0);
  await expect(seen.getByRole('button', { name: '개발용: 지금 출발' })).toHaveCount(0);

  // QA control: the raid sets out now instead of at its hour
  await booking.getByRole('button', { name: '개발용: 지금 출발' }).click();
  await expect(page).toHaveURL(/\/battle\//);
  await expect(page.getByText(/레이드 「/)).toBeVisible();
  await expect(page.getByRole('region', { name: '전장' }).locator('canvas')).toBeVisible();

  // The other party leader commands their own categories but not the raid's
  await other.goto(page.url());
  const live = other.getByRole('region', { name: '전술 지시' });
  await expect(live.getByText('레이드 리더만 변경할 수 있습니다').first()).toBeVisible();
  await live.getByRole('radiogroup', { name: '공격' }).getByText('집중 공격').click();
  await expect(live.getByText(/전환 중 · 예상/).or(other.getByRole('region', { name: '전투 기록' }).getByText(/공격 → 집중 공격/)).first()).toBeVisible();
  await noHorizontalOverflow(other);
  await shot(other, 'm5-battle-live', p);
  await ctx.close();

  // Finish: the raid without NPCs falls back or is wiped; the report attributes causes by role
  // (and leave the boss room free: only one raid at a time may be in there)
  for (let i = 0; i < 2; i++) await page.request.post('/api/dev/battle-advance', { data: { battleId: page.url().split('/').pop(), seconds: 600 } });
  await page.reload();
  // permadeath: a leader who fell sees the death screen instead of the report
  await expect(page.getByRole('region', { name: '전투 보고' }).or(page.getByRole('heading', { name: '사망', level: 1 }))).toBeVisible({ timeout: 15_000 });
  await noHorizontalOverflow(page);
  await shot(page, 'm5-battle-report', p);
});
