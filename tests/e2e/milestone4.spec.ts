import { expect, test, type Page } from '@playwright/test';
import { ko } from '@aincrad/shared';
import { gotoNav, openEntry, openMembers, openSetting, openView, sidewaysScroll, goAlone } from './fixtures.ts';

/**
 * Milestone 4 browser verification (updated for A32): a party with NPC adventurers, every member's timeline on one
 * clock with positions, the companion editor (position, style, timeline), candidate preview, directives with
 * knowledge locks, and party fights merged into hunting. Members only watch; the leader alone changes directives.
 * (The live battle viewer and report are covered by the raid spec.)
 */

const shot = async (page: Page, name: string, project: string) => {
  await page.screenshot({ path: `test-results/screens/${project}/${name}.png`, fullPage: true });
};

async function noHorizontalOverflow(page: Page) {
  const overflow = await sidewaysScroll(page);
  expect(overflow, 'page must not scroll horizontally').toBeLessThanOrEqual(0);
}

async function newCharacter(page: Page, user: string) {
  await page.goto('/');
  await page.getByLabel('개발용 표시 이름').fill(user);
  await page.getByRole('button', { name: '개발용 로그인' }).click();
  await expect(page.getByRole('heading', { name: '새 캐릭터' })).toBeVisible();
  const name = `P${Math.floor(Math.random() * 1e7)}`;
  await page.getByLabel('이름', { exact: true }).fill(name);
  await page.getByText('한손검', { exact: true }).click(); // the default is now the recommended weapon
  await page.getByRole('button', { name: '아인크라드에 들어간다' }).click();
  await goAlone(page);
  await expect(page.getByRole('region', { name: '현재 상태' }).getByText(name)).toBeVisible();
  return name;
}

test('party: timelines, positions, styles, directives and hunting together', async ({ page, browser }, info) => {
  test.setTimeout(120_000);
  const p = info.project.name;
  await newCharacter(page, `m4l-${p}-${Date.now()}`);

  await gotoNav(page, '파티');
  await expect(page.getByRole('heading', { name: '파티', exact: true })).toBeVisible();
  const partyName = `대-${p}`.slice(0, 20);
  await page.getByLabel('파티 이름').fill(partyName);
  await page.getByRole('region', { name: '파티 만들기' }).getByText('공격수').click();
  await page.getByRole('button', { name: '파티 만들기' }).click();
  await expect(page.getByRole('heading', { name: partyName })).toBeVisible();

  // Compare adventurers by stats, hire two and stagger one opening.
  await openView(page, '모험가');
  const hire = page.getByRole('region', { name: 'NPC 모험가 고용' });
  await hire.getByLabel('비교 기준').selectOption('accuracy');
  // strangers cannot be compared by what they can do (A53): no number of theirs is shown
  await expect(hire.getByText(ko.attributes.accuracy + ' ', { exact: false }).filter({ hasText: /\d/ })).toHaveCount(0);
  const baren = hire.getByRole('listitem').filter({ hasText: '바렌' });
  await expect(baren).not.toContainText('방패병');
  await openEntry(page, '바렌');
  await baren.getByRole('button', { name: '고용' }).click();
  await expect(page.getByText('모험가를 고용했습니다.')).toBeVisible();
  await expect(baren.getByText('고용 중', { exact: true })).toBeVisible();
  // whoever has gone along can be: first in the list, with the number it was sorted by
  await expect(hire.getByRole('listitem').first()).toContainText('바렌');
  await expect(hire.getByRole('listitem').first()).toContainText(new RegExp(`${ko.attributes.accuracy} \\d+`));
  await openEntry(page, '미오');
  await hire.getByRole('listitem').filter({ hasText: '미오' }).getByRole('button', { name: '고용' }).click();
  await openMembers(page);
  await expect(page.getByRole('region', { name: partyName }).getByText('3/6명')).toBeVisible();
  // Every member's timeline on one clock, with the position each one opens from.
  await openView(page, '타임라인');
  const party = page.getByRole('region', { name: '파티 타임라인' });
  await expect(party.getByRole('list', { name: /파티 타임라인, 처음 8초/ }).getByRole('listitem')).toHaveCount(3);
  await expect(party.getByText(/처음 8초 동안 스위치 \d+번/)).toBeVisible();
  await expect(party.getByText(/스위치 순서 /)).toBeVisible();

  // Companion editor: position, style and the companion's own timeline, saved together.
  const plan = page.getByRole('region', { name: '동료 타임라인' });
  const track = plan.getByRole('region', { name: '바렌' });
  await openView(page, '동료 운용');
  await openEntry(page, '바렌');
  await track.getByLabel('포지션').selectOption('flank');
  await expect(track.getByText(/접촉 후 1초에 첫 행동 · 스위치 순번 3/)).toBeVisible();
  const styles = track.getByLabel('스타일');
  const styleIds = await styles.locator('option').evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value));
  expect(styleIds).toHaveLength(3);
  await styles.selectOption(styleIds[1]!);
  await track.getByRole('button', { name: /대기 타임라인에 넣기/ }).click();
  await noHorizontalOverflow(page);
  await track.getByRole('button', { name: '타임라인 적용' }).click();
  await expect(page.getByText('동료 타임라인을 적용했습니다.')).toBeVisible();
  await page.reload();
  await openEntry(page, '바렌');
  await expect(track.getByLabel('포지션')).toHaveValue('flank');
  await expect(track.getByLabel('스타일')).toHaveValue(styleIds[1]!);
  await expect(track.getByRole('list', { name: /바렌의 타임라인/ }).getByRole('listitem').filter({ hasText: '대기' })).toHaveCount(1);
  const hideChrome = { style: '.abar, .tabbar { visibility:hidden !important; }' };
  await plan.screenshot({ ...hideChrome, path: `test-results/screens/${p}/npc-timetable.png` });

  // Candidates show their position and timeline, and can be previewed in the party timeline before hiring.
  // Only of somebody one has gone out with: how a stranger fights is not known (A53).
  await openView(page, '모험가');
  await openEntry(page, '세라');
  await expect(hire.getByRole('button', { name: '파티 타임라인에서 보기' })).toHaveCount(0);
  expect((await page.request.post('/api/dev/knowledge', { data: { counts: { 'npc:npc-support-2:met': 1 } } })).ok()).toBe(true);
  await page.reload();
  await openEntry(page, '세라');
  const candidate = hire.getByRole('listitem').filter({ has: page.getByRole('button', { name: '파티 타임라인에서 보기' }) }).first();
  await candidate.getByRole('button', { name: '파티 타임라인에서 보기' }).click();
  await expect(party.getByRole('list', { name: /파티 타임라인, 처음 8초/ }).getByRole('listitem')).toHaveCount(4);
  await party.screenshot({ ...hideChrome, path: `test-results/screens/${p}/party-timeline.png` });
  await hire.screenshot({ ...hideChrome, path: `test-results/screens/${p}/npc-comparison.png` });

  // a knowledge-gated directive is locked and names nothing undiscovered
  await openView(page, '전술 지시');
  const dirs = page.getByRole('region', { name: '전술 지시' });
  await expect(dirs.getByText(/필요 지식/).first()).toBeVisible();
  await expect(dirs.getByText('아직 확인하지 못한 몬스터', { exact: false }).first()).toBeVisible();
  const html = await page.content();
  for (const secret of ['frenzyBoar', 'ruinKobold', '코볼트', '프렌지', 'littleNepenthes']) expect(html).not.toContain(secret);
  await dirs.getByRole('radiogroup', { name: '방어' }).getByText('막기 중시', { exact: true }).click();
  await expect(page.getByText('전술을 바꿨습니다.')).toBeVisible();
  await noHorizontalOverflow(page);
  await shot(page, 'm4-party', p);

  // a second player joins and sees the directives read-only
  const ctx = await browser.newContext({ baseURL: info.project.use.baseURL, viewport: info.project.use.viewport });
  const member = await ctx.newPage();
  await newCharacter(member, `m4m-${p}-${Date.now()}`);
  await member.goto('/party');
  await member.getByRole('region', { name: '사람을 찾는 파티' }).getByRole('listitem').filter({ hasText: partyName })
    .getByRole('button', { name: '들어가기' }).click();
  await expect(member.getByText('파티에 들어갔습니다.')).toBeVisible();
  await openView(member, '전술 지시');
  await expect(member.getByRole('region', { name: '전술 지시' }).getByText('파티장만 변경할 수 있습니다')).toBeVisible();

  // party fights are hunting: the party page sends the party to the field instead of starting a skirmish
  await ctx.close();
  await page.reload();
  await expect(page.getByRole('button', { name: '토벌 시작' })).toHaveCount(0);
  await page.getByRole('link', { name: '함께 사냥하러 가기' }).click();
  await expect(page).toHaveURL(/\/hunting/);
  await openSetting(page, '무기 스타일 · 포지션');
  await expect(page.getByRole('radiogroup', { name: '포지션' }).or(page.getByRole('group', { name: '포지션' })).first()).toBeVisible();
});
