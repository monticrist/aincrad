import { expect, test, type Page } from '@playwright/test';
import { allRows, openEntry, openView, sidewaysScroll, goAlone } from './fixtures.ts';

/**
 * Raid Operation R1 in the browser: leaders assign party missions in raid preparation (within their authority), the
 * live battle shows every party's mission, destination and progress, and an authorized leader gives a positioning
 * order that is relayed (pending → applied). Parties have no NPCs, so floor 1 stays uncleared on the shared server.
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
  const name = `O${Math.floor(Math.random() * 1e7)}`;
  await page.getByLabel('이름', { exact: true }).fill(name);
  await page.getByText('한손검', { exact: true }).click();
  await page.getByRole('button', { name: '아인크라드에 들어간다' }).click();
  await goAlone(page);
  await expect(page.getByRole('region', { name: '현재 상태' }).getByText(name)).toBeVisible();
  expect((await page.request.post('/api/dev/character', { data: { level: 6, items: { healingPotion: 6 } } })).ok()).toBe(true);
  return name;
}

async function finishQuest(page: Page) {
  await page.goto('/quests');
  const quest = page.getByRole('region', { name: '제1층 공략 준비' });
  await quest.getByRole('button', { name: '퀘스트 받기' }).click();
  await expect(page.getByText('퀘스트를 받았습니다.')).toBeVisible();
  await quest.getByRole('button', { name: '완료 보고' }).click();
  await quest.locator('li.qs-branch').filter({ hasText: '보급' }).getByRole('button', { name: '이 길로 진행' }).click();
  await expect(quest.getByText('고른 길: 보급')).toBeVisible();
  await quest.getByRole('button', { name: '완료 보고' }).click();
  await expect(page.getByText('퀘스트를 완료했습니다.')).toBeVisible();
}

async function makeParty(page: Page, name: string) {
  await page.goto('/party');
  await page.getByLabel('파티 이름').fill(name);
  await page.getByRole('button', { name: '파티 만들기' }).click();
  await expect(page.getByRole('heading', { name })).toBeVisible();
}

test('raid operation: mission assignment, live mission status and an authorized positioning order', async ({ page, browser }, info) => {
  test.setTimeout(150_000);
  const p = info.project.name;
  await newCharacter(page, `opl-${p}-${Date.now()}`);
  await finishQuest(page);
  const leadParty = `본대-${p}`.slice(0, 20);
  await makeParty(page, leadParty);
  const raidName = `작전-${p}`.slice(0, 24);
  await page.goto('/raid');
  await page.getByLabel('레이드 이름').fill(raidName);
  await page.getByRole('button', { name: '레이드 결성' }).click();
  await expect(page.getByText('레이드를 결성했습니다.')).toBeVisible();

  const ctx = await browser.newContext({ baseURL: info.project.use.baseURL, viewport: info.project.use.viewport });
  const other = await ctx.newPage();
  await newCharacter(other, `opo-${p}-${Date.now()}`);
  const otherParty = `유격-${p}`.slice(0, 20);
  await makeParty(other, otherParty);
  await other.goto('/raid');
  await (await allRows(other.getByRole('region', { name: '모집 중인 레이드' }))).filter({ hasText: raidName })
    .getByRole('button', { name: '파티로 참가' }).click();
  await expect(other.getByText('레이드에 참가했습니다.')).toBeVisible();

  // the second leader edits only their own party; the raid leader's party is read-only with the reason
  await openView(other, '작전');
  const otherPlan = other.getByRole('region', { name: '파티 임무' });
  await expect(otherPlan.getByText('아직 아무도 고치지 않아 기본 작전이 적용됩니다.')).toBeVisible();
  await openEntry(other, leadParty);
  const theirLead = otherPlan.getByRole('region', { name: leadParty });
  await expect(theirLead.getByText('레이드 리더나 그 파티의 파티장만 바꿀 수 있습니다')).toBeVisible();
  await expect(theirLead.getByRole('button', { name: '임무 추가' })).toHaveCount(0);
  await openEntry(other, otherParty);
  const own = otherPlan.getByRole('region', { name: otherParty });
  await expect(own.getByLabel('임무', { exact: true }).first()).toHaveValue('clearAdds');
  // each player's own choice for their own character: the other's stays as it was
  const seek = other.getByRole('checkbox', { name: '마지막 일격 노리기' });
  await expect(seek).not.toBeChecked();
  await seek.click();
  await expect(other.getByText('마지막 일격을 노립니다.')).toBeVisible();
  await expect(seek).toBeChecked();
  await shot(other, 'op-raid-plan-member-leader', p);
  // the same raid seen from another floor (A43; only the floor is the test's: one floor has a boss raid so far)
  await other.route('**/api/raid', async (r) => {
    const json = await (await r.fetch()).json();
    await r.fulfill({ json: { ...json, raid: { ...json.raid, floor: 2 } } });
  });
  await other.reload();
  await openView(other, '편성');
  await expect(other.locator('#raid-parties')).toContainText('제2층 보스에 도전하는 레이드입니다. 출발할 때 모두 그 층으로 모입니다.');
  await noHorizontalOverflow(other);
  await shot(other, 'op-raid-elsewhere', p);
  await other.unroute('**/api/raid');

  // the raid leader redirects the second party's approach to the north flank
  await page.reload();
  await openView(page, '작전');
  const plan = page.getByRole('region', { name: '파티 임무' });
  const second = plan.getByRole('region', { name: otherParty });
  await openEntry(page, otherParty);
  await second.getByLabel('목적지').selectOption({ label: '보스 북측 측면' });
  await second.getByRole('button', { name: '임무 저장' }).click();
  await expect(page.getByText('파티 임무를 저장했습니다.')).toBeVisible();
  await expect(plan.getByText('아직 아무도 고치지 않아 기본 작전이 적용됩니다.')).toHaveCount(0);
  // an impossible plan is refused with the reason (a step after a never-ending boss engagement needs a start condition)
  const mine = plan.getByRole('region', { name: leadParty });
  await openEntry(page, leadParty);
  await mine.getByRole('button', { name: '임무 추가' }).click();
  await mine.getByRole('button', { name: '임무 저장' }).click();
  await expect(page.getByText('파티 임무를 확인하세요. 시작할 수 없는 조합이 있습니다.')).toBeVisible();
  await page.reload();
  await openEntry(page, otherParty);
  await expect(page.getByRole('region', { name: '파티 임무' }).getByRole('region', { name: otherParty })).toBeVisible();
  await noHorizontalOverflow(page);
  await shot(page, 'op-raid-plan', p);

  // set out (QA control; the booked hour is covered by milestone5.spec.ts and the server's own tests)
  await openView(page, '시각');
  await page.getByRole('button', { name: '개발용: 지금 출발' }).click();
  await expect(page).toHaveURL(/\/battle\//);
  const op = page.getByRole('region', { name: '작전' });
  // the party's own mission card (its name is also an <option> of the order form's target list)
  await expect(op.locator('strong').filter({ hasText: leadParty })).toBeVisible();
  const missions = op.locator('.op-status'); // the order form offers the same missions by name
  await expect(missions.getByText('보스 교전').first()).toBeVisible();
  await expect(missions.getByText('잡몹 정리').first()).toBeVisible();
  // live states carry an icon and a word, never colour alone
  await expect(op.locator('.op-state').first()).toContainText(/대기|이동·준비 중|수행 중|완료/);

  // the raid leader orders the second party to the rally point; it is relayed, then applied
  const form = op.locator('form.op-form');
  await form.getByLabel('대상 파티').selectOption({ label: otherParty });
  await form.getByLabel('임무', { exact: true }).selectOption('move');
  await expect(form.getByRole('button', { name: '명령 내리기' })).toBeDisabled();
  await expect(form.getByText('목적지가 필요한 임무입니다.')).toBeVisible();
  await form.getByLabel('목적지').selectOption({ label: '집결지' });
  await form.getByRole('button', { name: '명령 내리기' }).click();
  await expect(op.getByText('명령을 보냈습니다. 전달되면 전장에 반영됩니다.')).toBeVisible();
  await expect(op.getByText(`${otherParty}: 지정 위치로 이동 · 집결지`)).toBeVisible();
  await expect(missions.getByText('지정 위치로 이동').first()).toBeVisible();
  // a point can also be picked on the battlefield
  const canvas = page.getByRole('region', { name: '전장' }).locator('canvas');
  await expect(canvas).toHaveAttribute('aria-label', /전술 지점 8곳/);
  const box = (await canvas.boundingBox())!;
  await canvas.click({ position: { x: box.width * 0.25, y: box.height * 0.5 } });
  await form.getByLabel('대상 파티').selectOption({ label: leadParty });
  await form.getByLabel('임무', { exact: true }).selectOption('hold');
  await expect(form.getByLabel('목적지')).toHaveValue('point');
  await noHorizontalOverflow(page);
  if (page.viewportSize()!.width < 1024) {
    // on a narrow screen a press on 작전 brings the field and the whole command under it into one look, and they stay there
    await openView(page, '작전');
    const send = form.getByRole('button', { name: '명령 내리기' });
    await expect(canvas).toBeInViewport({ ratio: 0.95 });
    await expect(send).toBeInViewport({ ratio: 1 });
    const under = await page.evaluate(() => {
      const top = (q: string) => document.querySelector(q)!.getBoundingClientRect();
      return { bar: top('.abar').bottom, field: top('.bt-pin canvas').top, tabs: top('.bt-pin .views').bottom, form: top('form.op-form').top, send: top('form.op-form button[type=submit]').bottom, tabbar: (document.querySelector('.tabbar')?.getBoundingClientRect().height ? top('.tabbar').top : innerHeight) };
    });
    expect(under.field, 'the field starts under the status bar').toBeGreaterThanOrEqual(under.bar - 2);
    expect(under.form).toBeGreaterThanOrEqual(under.tabs - 1);
    expect(under.send, 'the button is over the tab bar').toBeLessThanOrEqual(under.tabbar);
    await page.screenshot({ path: `test-results/screens/${p}/op-battle-pinned.png` });
  }
  await shot(page, 'op-battle-raid-leader', p);
  // R1.5: the same overlays (zones, destinations, picked point) on the animated stage and on the tactical map
  const fieldRegion = page.getByRole('region', { name: '전장' });
  await expect(fieldRegion.getByRole('button', { name: '전투 화면' })).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(500);
  await fieldRegion.screenshot({ path: `test-results/screens/${p}/op-stage-overlay.png` });
  await fieldRegion.getByRole('button', { name: '전술 지도' }).click();
  await expect(fieldRegion.locator('canvas')).toHaveAttribute('aria-label', /전술 지점 8곳/);
  await fieldRegion.screenshot({ path: `test-results/screens/${p}/op-tactical-overlay.png` });
  // a point picked on the tactical map also feeds the order form
  const tbox = (await fieldRegion.locator('canvas').boundingBox())!;
  await fieldRegion.locator('canvas').click({ position: { x: tbox.width * 0.4, y: tbox.height * 0.3 } });
  await expect(form.getByLabel('목적지')).toHaveValue('point');
  await fieldRegion.getByRole('button', { name: '전투 화면' }).click();

  // the second leader may order only their own party; the order shows up for everyone
  await other.goto(page.url());
  const oop = other.getByRole('region', { name: '작전' });
  await expect(oop.getByText(`${otherParty}: 지정 위치로 이동 · 집결지`)).toBeVisible();
  const target = oop.locator('form.op-form').getByLabel('대상 파티');
  await expect(target.locator('option', { hasText: leadParty })).toBeDisabled();
  await expect(target).toHaveValue(/.+/);
  for (const secret of ['koboldLord', 'ruinKoboldSentinel', 'enemyClass', 'lordSweep', 'lordLeap']) expect(await other.content()).not.toContain(secret);
  await noHorizontalOverflow(other);
  await shot(other, 'op-battle-party-leader', p);
  await ctx.close();

  // the relay delay passes and the order is applied
  await page.waitForTimeout(2500);
  await page.reload();
  await expect(page.getByRole('region', { name: '작전' }).getByText('전달됨').first()).toBeVisible();
  await openView(page, '기록');
  await page.getByRole('region', { name: '전투 기록' }).getByRole('button', { name: '전술' }).click();
  await expect(page.getByRole('region', { name: '전투 기록' }).getByText(new RegExp(`${otherParty}에 명령 전달`))).toBeVisible();
  // leave the boss room free for the next raid on this shared server
  for (let i = 0; i < 2; i++) await page.request.post('/api/dev/battle-advance', { data: { battleId: page.url().split('/').pop(), seconds: 600 } });
  await page.reload();
});
