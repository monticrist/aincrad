import { expect, test } from '@playwright/test';
import { advancePinned, openSetting, openSpecies, openView, pickGround, pinOrigin, sidewaysScroll, goAlone } from './fixtures.ts';

/**
 * Pinned character and hunt (dev fixtures); later time skips continue from the activity's stored random state. Under this
 * one a minute of scouting shows the boar and its charge, and the way home is survived however long the steps in between take.
 */
const SCOUT_SEED = 10;

test('scout first, then set, save and clear a discovered species exception', async ({ page }, info) => {
  test.setTimeout(90_000); // some forty steps on one page: more than half a minute on a busy machine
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
  await goAlone(page);
  await expect(page.getByRole('region', { name: '현재 상태' }).getByText(name)).toBeVisible();
  await page.goto('/hunting');
  await openView(page, '몬스터별');
  const panel = page.getByRole('region', { name: '발견한 몬스터' });
  await expect(panel.getByText(/아직 발견한 몬스터/)).toBeVisible();
  await expect(panel.getByRole('combobox')).toHaveCount(0);
  await pickGround(page, '시작의 도시 서쪽 평원');
  await openSetting(page, '교전');
  await page.getByRole('radio', { name: '정보수집' }).check();
  await expect(page.getByRole('region', { name: '전투 운용' }).getByText(/지형과 몬스터를 더 자주/)).toBeVisible();
  await page.getByRole('button', { name: '사냥 시작' }).click();
  await expect(page.getByText('정보수집 중 · 시작의 도시 서쪽 평원').first()).toBeVisible();
  await openView(page, '몬스터별');
  const sighting = panel.getByRole('button', { name: /^프렌지 보어/ });
  await expect(page.getByRole('button', { name: '개발용: 1분 경과' })).toBeVisible();
  await advancePinned(page, 1, SCOUT_SEED);
  for (let i = 0; i < 4 && !await sighting.isVisible(); i++) {
    await Promise.all([page.waitForResponse(r => r.url().includes('/api/dev/advance')),
      page.getByRole('button', { name: '개발용: 1분 경과' }).click()]);
  }
  const boar = panel.getByRole('group', { name: '프렌지 보어' });
  await openSpecies(page, '프렌지 보어');
  await expect(boar).toBeVisible();
  await openView(page, '보고');
  await expect(page.getByRole('link', { name: /새 정보 [1-9].*신뢰도 상승/ })).toBeVisible();
  await openSpecies(page, '프렌지 보어');
  const mode = boar.getByRole('combobox', { name: '전투 방식' });
  const move = boar.getByRole('combobox', { name: '소드 스킬' });
  const usage = boar.getByRole('combobox', { name: '사용 성향' });
  await expect(move).toBeHidden();
  await boar.locator('details').filter({has: page.locator('.fact')}).locator('summary').click();
  await expect(boar.locator('.fact').first()).toBeVisible();
  await mode.selectOption('guard');
  await usage.selectOption('aggressive');
  await move.selectOption('slant');
  await expect(boar.getByRole('option', { name: /버티컬/ })).toHaveCount(0);
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.screenshot({ path: `test-results/screens/${project}/monster-rules.png`, fullPage: true });
  const apply = page.getByRole('button', { name: '운용 변경 적용' });
  await apply.click();
  await expect(page.getByText('지금부터 새 운용 방식이 적용됩니다.')).toBeVisible();
  await page.reload();
  await openSpecies(page, '프렌지 보어');
  await expect(mode).toHaveValue('guard');
  await expect(move).toHaveValue('slant');
  await expect(usage).toHaveValue('aggressive');
  await expect(page.getByRole('link', { name: '몬스터별 지정 1종' })).toBeVisible();
  await expect(apply).toHaveCount(0);
  const planner = boar.getByRole('region', { name: '프렌지 보어 타임테이블' });
  await planner.getByRole('button', { name: '돌진', exact: true }).click();
  await planner.getByRole('button', { name: '슬랜트 1번 첫 행동에 배치' }).click();
  await expect(planner.locator('.mtt-result')).toContainText('목표 구간 안');
  await planner.screenshot({ style: '.abar,.tabbar{visibility:hidden!important}', path: `test-results/screens/${project}/counter-guide.png` });
  const rail = planner.locator('.mtt-own');
  const dragTo = async (item: import('@playwright/test').Locator, fraction: number, inspect?: () => Promise<void>) => {
    await rail.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    const block = (await item.boundingBox())!, row = (await rail.boundingBox())!;
    if (info.project.use.hasTouch) {
      const session = await page.context().newCDPSession(page);
      const x = block.x + block.width / 2, y = block.y + block.height / 2;
      await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      for (let i = 1; i <= 8; i++) {
        await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{
          x: x + (row.x + row.width * fraction - x) * i / 8,
          y: y + (row.y + row.height / 2 - y) * i / 8,
        }] });
      }
      await inspect?.();
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await session.detach();
      return;
    }
    await page.mouse.move(block.x + block.width / 2, block.y + block.height / 2);
    await page.mouse.down();
    await page.mouse.move(row.x + row.width * fraction, row.y + row.height / 2, { steps: 12 });
    await inspect?.();
    await page.mouse.up();
  };
  const magnet = planner.getByRole('button', { name: '목표에 자동 맞춤' });
  const block = rail.locator('button').first();
  const origin = await planner.getByRole('slider').inputValue();
  const rect = (await rail.boundingBox())!, start = (await block.boundingBox())!;
  const span = parseFloat((await planner.locator('.mtt-axis span').last().innerText()));
  // Move just over half a tick early. Manual mode should move one tick, assistance should hold.
  const early = (start.x + start.width / 2 - rect.x) / rect.width - .165 / span;
  await dragTo(block, early, async () => {
    await expect(planner.locator('.mtt-align[data-drag=true][data-fit=true]')).toBeVisible();
    const pin = (await planner.locator('.mtt-impact').boundingBox())!;
    const line = (await planner.locator('.mtt-target').boundingBox())!;
    expect(line.width).toBeGreaterThanOrEqual(6);
    expect(Math.abs(pin.x + pin.width / 2 - line.x - line.width / 2)).toBeLessThan(1);
    await planner.screenshot({ style: '.abar,.tabbar{visibility:hidden!important}', path: `test-results/screens/${project}/guide-drag.png` });
  });
  await expect(planner.getByRole('slider')).toHaveValue(origin);
  await magnet.click();
  await dragTo(block, early, async () => {
    await expect(planner.locator('.mtt-result')).toContainText('빠름');
  });
  await expect(planner.getByRole('slider')).toHaveValue(String(Number(origin) - 250));
  await magnet.click();
  await planner.getByRole('button', { name: '순서 유지하고 첫 타격 맞추기' }).click();
  await expect(planner.getByRole('slider')).toHaveValue(origin);
  await block.press('ArrowLeft');
  await expect(planner.getByRole('slider')).toHaveValue(String(Number(origin) - 250));
  await block.press('ArrowRight');
  await expect(planner.getByRole('slider')).toHaveValue(origin);
  await planner.getByRole('button', { name: '+ 대기 0.5초' }).click();
  await planner.getByRole('button', { name: '2번 앞으로' }).click();
  await planner.getByRole('button', { name: '+ 평타' }).click();
  await planner.getByRole('slider').press('ArrowRight');
  await expect(planner.locator('li').nth(1)).toContainText('정시 시작');
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
  await planner.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await planner.screenshot({ path: `test-results/screens/${project}/species-timetable.png` });
  await expect(planner.locator('.mtt-result')).toContainText('늦음');
  const offset = await planner.getByRole('slider').inputValue();
  expect(Number(offset)).toBeGreaterThan(0);
  const slots = planner.getByRole('group', { name: '시간표 선택' });
  await slots.getByRole('button', { name: /3번/ }).click();
  await planner.getByRole('button', { name: '1번 복사' }).click();
  await planner.getByLabel('3번 사용 조건').selectOption('surrounded');
  await dragTo(rail.locator('button').last(), .82);
  const gap = await planner.getByLabel('3번 앞 간격').inputValue();
  expect(Number(gap)).toBeGreaterThan(0);
  await dragTo(planner.getByRole('button', { name: '+ 평타' }), .95);
  await expect(rail.locator('button')).toHaveCount(4);
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
  await planner.screenshot({ style: '.abar, .tabbar { visibility:hidden !important; }', path: `test-results/screens/${project}/drag-timetable.png` });
  await apply.click();
  await expect(page.getByText('지금부터 새 운용 방식이 적용됩니다.')).toBeVisible();
  await page.reload();
  await openSpecies(page, '프렌지 보어');
  await expect(planner.getByRole('slider')).toHaveValue(offset);
  await expect(planner.locator('li')).toHaveCount(3);
  await expect(planner.locator('li').first()).toContainText('대기');
  await slots.getByRole('button', { name: /3번/ }).click();
  await expect(planner.getByLabel('3번 사용 조건')).toHaveValue('surrounded');
  await expect(planner.getByLabel('3번 앞 간격')).toHaveValue(gap);
  await expect(rail.locator('button')).toHaveCount(4);
  await slots.getByRole('button', { name: /1번/ }).click();
  await planner.getByRole('button', { name: '시간표 해제' }).click();
  await expect(move).toHaveValue('slant');
  await mode.selectOption('scout');
  await expect(move).toBeHidden();
  await boar.getByRole('button', { name: '기본값으로' }).click();
  await apply.click();
  await expect(page.getByText('지금부터 새 운용 방식이 적용됩니다.')).toBeVisible();
  await page.reload();
  await openSpecies(page, '프렌지 보어');
  await expect(mode).toHaveValue('');
  await expect(move).toBeHidden();
  await page.request.post('/api/activity/stop');
  expect((await page.request.post('/api/dev/advance', { data: { minutes: 5 } })).ok()).toBe(true);
  await page.reload();
  await openSpecies(page, '프렌지 보어');
  await mode.selectOption('guard');
  await slots.getByRole('button', { name: /3번/ }).click();
  await planner.getByRole('button', { name: '내 타임테이블 만들기' }).click();
  await planner.getByLabel('3번 사용 조건').selectOption('ambush');
  await page.getByRole('button', { name: '시간표와 사냥 설정 저장' }).click();
  await expect(page.getByText('다음 사냥에 사용할 설정을 저장했습니다.')).toBeVisible();
  await page.reload();
  await openSpecies(page, '프렌지 보어');
  await expect(planner.getByLabel('3번 사용 조건')).toHaveValue('ambush');
  await expect(page.getByRole('button', {name: '사냥 시작'})).toBeVisible();
  await planner.getByLabel('3번 사용 조건').selectOption('cue:charge:prepare');
  await expect(planner.getByText(/판별 · 예측력/)).toBeVisible();
  await expect(planner.locator('option[value*="acidSpit"]')).toHaveCount(0);
  await page.getByRole('button', { name: '시간표와 사냥 설정 저장' }).click();
  await expect(page.getByText('다음 사냥에 사용할 설정을 저장했습니다.')).toBeVisible();
  await page.reload();
  await openSpecies(page, '프렌지 보어');
  await expect(planner.getByLabel('3번 사용 조건')).toHaveValue('cue:charge:prepare');
  await planner.screenshot({ style: '.abar,.tabbar{visibility:hidden!important}', path: `test-results/screens/${project}/read-charge.png` });
});

test('NPC field command is offered, accepted and revoked without transferring party ownership', async ({page}, info) => {
  const project = info.project.name;
  const post = (url:string, data:object) => page.request.post('/api/' + url, {data});
  await post('auth/dev-login', {name:'cmd-' + project + '-' + Date.now()});
  await pinOrigin(page, 3);
  expect((await post('characters',{name:'Cmd'+ Math.floor(Math.random()*1e7),startingWeapon:'oneHandedSword'})).ok()).toBe(true);
  expect((await post('party',{name:'사냥대',role:'striker'})).ok()).toBe(true);
  expect((await post('party/hire',{npcId:'npc-tank-1'})).ok()).toBe(true);
  await page.goto('/party');
  await openView(page, '동료 운용');
  const field = page.getByRole('region', {name:'사냥 지휘'});
  await field.getByLabel('현장 지휘관').selectOption('npc-tank-1');
  await expect(field.getByText('바렌의 제안')).toBeVisible();
  await field.getByRole('button',{name:'제안 수락'}).click();
  await expect(field.getByText('수락함')).toBeVisible();
  await page.reload();
  await expect(field.getByText('수락함')).toBeVisible();
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
  await field.screenshot({style:'.abar,.tabbar{visibility:hidden!important}',path:`test-results/screens/${project}/field-command.png`});
  await field.getByRole('button',{name:'거절하고 내 전술 유지'}).click();
  await expect(field.getByText('거절함')).toBeVisible();
  await field.getByLabel('현장 지휘관').selectOption('');
  await expect(field.getByText('바렌의 제안')).toHaveCount(0);
});
