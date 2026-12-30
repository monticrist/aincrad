import { expect, test, type Locator, type Page } from '@playwright/test';
import { goAlone, pinOrigin, sidewaysScroll } from './fixtures.ts';

/** Making a character: drawing until it pleases, what a status does, what a weapon asks for (docs/CHARACTER_ORIGINS.md, 6 and 7). */
const enter = async (page: Page, seed?: number) => {
  const user = `make-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  await page.goto('/');
  await page.getByLabel('개발용 표시 이름').fill(user.slice(0, 20));
  await page.getByRole('button', { name: '개발용 로그인' }).click();
  await expect(page.getByRole('heading', { name: '새 캐릭터' })).toBeVisible();
  if (seed !== undefined) { await pinOrigin(page, seed); await page.reload(); }
  // who goes in is seen first; every status is one press away
  await expect(page.locator('.create-origin canvas')).toBeVisible();
  await stats(page);
  await expect(page.locator('.attr-row')).toHaveCount(19);
};
const stats = (page: Page) => page.getByRole('tab', { name: '능력치' }).click();
const fight = (page: Page, weapon: string) => page.getByRole('tab', { name: weapon }).click();
const row = (page: Page, name: string) => page.locator('.attr-row').filter({ has: page.locator('dt').getByText(name, { exact: true }) });
const values = (page: Page) => page.locator('.attr-row dd.num').allInnerTexts();
const reroll = (page: Page) => page.getByRole('button', { name: '다시 뽑기' });
const news = (page: Page) => page.locator('.create-news');
const tip = (page: Page) => page.getByRole('tooltip');
const pick = (page: Page, weapon: string) => page.locator('.weapon-opt').filter({ has: page.getByText(weapon, { exact: true }) }).click();
/** The middle of a part of the screen: the whole row opens the explanation, so what lies on top there is the row's own button. */
const middle = async (l: Locator) => { await l.scrollIntoViewIfNeeded(); const b = (await l.boundingBox())!; return [b.x + b.width / 2, b.y + b.height / 2] as const; };
const point = async (page: Page, l: Locator) => { const [x, y] = await middle(l); await page.mouse.move(x, y); };
const tap = async (page: Page, l: Locator) => { const [x, y] = await middle(l); await page.touchscreen.tap(x, y); };
const inside = async (page: Page, l: Locator) => {
  const b = (await l.boundingBox())!, v = page.viewportSize()!;
  expect(b.x).toBeGreaterThanOrEqual(0);
  expect(b.y).toBeGreaterThanOrEqual(0);
  expect(b.x + b.width).toBeLessThanOrEqual(v.width);
  expect(b.y + b.height).toBeLessThanOrEqual(v.height);
};

test('one draws until it pleases, and what was shown is what is made', async ({ page }, info) => {
  const shot = (name: string, fullPage = true) => page.screenshot({ path: `test-results/screens/${info.project.name}/${name}.png`, fullPage });
  await enter(page, 7);
  await page.getByRole('tab', { name: '성향' }).click();
  await expect(page.locator('.origin-features dt')).toHaveCount(4);
  await expect(page.getByText('영구히 사망합니다')).toBeInViewport({ ratio: 1 });
  await page.waitForTimeout(500);
  await shot('create', false);
  await shot('create-full');
  // one screen on a PC, two on a phone, and the way in is on the first
  const tall = await page.evaluate(() => document.documentElement.scrollHeight / innerHeight);
  expect(tall).toBeLessThanOrEqual(info.project.name.startsWith('desktop') ? 1.01 : 2);
  await expect(page.getByRole('button', { name: '아인크라드에 들어간다' })).toBeInViewport();
  await stats(page);
  await shot('create-stats', false);
  if (info.project.name === 'desktop-1366') {
    // the low window of a laptop and the narrowest one with two columns: the way in is there as well, whatever view is open
    const size = page.viewportSize()!;
    for (const [width, height] of [[1366, 608], [1024, 768]] as const) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(300);
      expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeLessThanOrEqual(1);
      await expect(page.getByRole('button', { name: '아인크라드에 들어간다' })).toBeInViewport({ ratio: 1 });
      await expect(page.getByText('영구히 사망합니다')).toBeInViewport({ ratio: 1 });
      expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
      await shot(`create-${width}x${height}`, false);
    }
    await page.setViewportSize(size);
  }
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);

  // Before a weapon is chosen the recommended one stands in, and it is said when that changes.
  await page.getByLabel('이름', { exact: true }).fill(`M${Date.now().toString(36).slice(-7)}`);
  const seen = new Set([(await values(page)).join()]);
  let followed = false;
  for (let i = 0; i < 12 && !(followed && i >= 3); i++) {
    const before = await page.locator('.weapon-opt[data-on] strong').innerText(), was = (await values(page)).join();
    await reroll(page).click();
    await expect.poll(async () => (await values(page)).join()).not.toBe(was);
    seen.add((await values(page)).join());
    const now = await page.locator('.weapon-opt[data-on] strong').innerText();
    expect(now).toBe(await page.locator('.weapon-opt strong').first().innerText());
    await expect(news(page)).toContainText('새로 뽑았습니다.');
    if (now !== before) { followed = true; await expect(news(page)).toContainText(`시작 무기도 추천에 맞춰 ${now}`); }
    else await expect(news(page)).not.toContainText('바꿨습니다');
  }
  expect(followed).toBe(true);
  expect(seen.size).toBeGreaterThanOrEqual(4);

  // A weapon one chose oneself stays, and so does the name.
  const name = await page.getByLabel('이름', { exact: true }).inputValue();
  await pick(page, '대낫');
  const was = (await values(page)).join();
  await reroll(page).click();
  await expect.poll(async () => (await values(page)).join()).not.toBe(was);
  await expect(news(page)).toContainText('고른 무기는 대낫 그대로입니다.');
  await expect(page.locator('.weapon-opt[data-on]')).toContainText('대낫');
  expect(name).not.toBe('');
  await expect(page.getByLabel('이름', { exact: true })).toHaveValue(name);
  await shot('create-rerolled');

  // With the keyboard the button keeps its place, so one may press on.
  await reroll(page).focus();
  const pressed = (await values(page)).join();
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await values(page)).join()).not.toBe(pressed);
  await expect(reroll(page)).toBeFocused();

  // Drawn anew in another window: nobody becomes a character they were not shown.
  const elsewhere = await (await page.request.post('/api/characters/origin', { headers: { origin: new URL(page.url()).origin } })).json();
  await page.getByRole('button', { name: '아인크라드에 들어간다' }).click();
  await expect(page.locator('.create-foot').getByRole('alert')).toBeVisible();
  await expect(row(page, '근력').locator('dd.num')).toHaveText(String(elsewhere.attributes.strength));
  await expect(page.locator('.weapon-opt[data-on]')).toContainText('대낫');

  await page.getByRole('button', { name: '아인크라드에 들어간다' }).click();
  await goAlone(page);
  await expect(page.getByRole('region', { name: '현재 상태' }).getByText(name)).toBeVisible();
  const made = (await (await page.request.get('/api/dashboard')).json()).character;
  expect(made.attributes).toEqual(elsewhere.attributes);
  expect((await page.request.post('/api/characters/origin', { headers: { origin: new URL(page.url()).origin } })).status()).toBe(409);
});

test('a status says what it does under the mouse, the keyboard and the finger', async ({ page }, info) => {
  await enter(page, 7);
  const strength = row(page, '근력');
  const value = await strength.locator('dd.num').innerText();
  if (info.project.name.startsWith('desktop')) {
    // on the name and on the number
    for (const part of ['dt', 'dd.num']) {
      await point(page, strength.locator(part));
      await expect(tip(page)).toHaveCount(1);
      await expect(tip(page)).toContainText('공격 간격을 줄입니다');
      await expect(tip(page)).toContainText('공격력 자체는 오르지 않습니다.');
      await expect(tip(page)).toContainText('특히 어울리는 무기');
      await expect(tip(page)).toContainText(new RegExp(`근력 ${value} · 평균`));
      await inside(page, tip(page));
      await page.screenshot({ path: `test-results/screens/${info.project.name}/create-tip.png` });
      await page.mouse.move(2, 2);
      await expect(tip(page)).toHaveCount(0);
    }
    // the pointer may go over from one row to the next: never two at once
    for (const n of ['민첩성', '지구력', '공간 인지']) {
      await point(page, row(page, n).locator('dd.num'));
      await expect(tip(page)).toHaveCount(1);
      await expect(tip(page)).toContainText(n);
      await inside(page, tip(page));
    }
    await page.mouse.move(2, 2);
  } else {
    await tap(page, strength.locator('dd.num'));
    await expect(tip(page)).toContainText('공격 간격을 줄입니다');
    await inside(page, tip(page));
    await page.screenshot({ path: `test-results/screens/${info.project.name}/create-tip.png` });
    await tap(page, row(page, '지구력').locator('dt'));
    await expect(tip(page)).toHaveCount(1);
    await expect(tip(page)).toContainText('최대 HP가 늘어납니다');
    await tap(page, page.getByRole('heading', { name: '타고난 능력과 성향' }));
    await expect(tip(page)).toHaveCount(0);
  }
  // the keyboard: focus opens it and names it, Escape closes it, Tab goes on to the next
  await page.getByRole('tab', { name: '능력치' }).focus();
  await page.keyboard.press('Tab');
  const first = strength.getByRole('button');
  await expect(first).toBeFocused();
  await expect(tip(page)).toContainText('근력');
  await expect(first).toHaveAttribute('aria-describedby', (await tip(page).getAttribute('id'))!);
  await page.keyboard.press('Escape');
  await expect(tip(page)).toHaveCount(0);
  await page.keyboard.press('Tab');
  await expect(tip(page)).toHaveCount(1);
  await expect(tip(page)).toContainText('민첩성');
  await inside(page, tip(page));
  // every status has its explanation
  for (const r of await page.locator('.attr-row').all()) {
    await r.getByRole('button').focus();
    await expect(tip(page)).toContainText(await r.getByRole('button').innerText());
    expect(await tip(page).getByRole('listitem').count()).toBeGreaterThan(0);
    await inside(page, tip(page));
  }
});

test('a chosen weapon marks the statuses it leans on, in the table itself', async ({ page }, info) => {
  await enter(page, 7);
  const core = () => page.locator('.attr-row[data-mark="core"] dt').allInnerTexts();
  await pick(page, '단검');
  const dagger = await core();
  expect(dagger).toContain('민첩성');
  expect(dagger).not.toContain('근력');
  // word and icon, not colour alone
  await expect(row(page, '민첩성').locator('.attr-mark')).toHaveText('핵심');
  await expect(row(page, '민첩성').locator('.attr-mark svg')).toBeVisible();
  await expect(row(page, '근력').locator('.attr-mark')).toHaveText('도움');
  const guide = page.locator('.weapon-guide');
  await fight(page, '단검으로 싸우기');
  await expect(guide.getByRole('heading', { name: '단검으로 싸우기' })).toBeVisible();
  await expect(guide).toContainText('낄 수 없음');
  await page.screenshot({ path: `test-results/screens/${info.project.name}/create-dagger.png`, fullPage: true });

  await pick(page, '양손도끼');
  await expect(guide.getByRole('heading', { name: '양손도끼로 싸우기' })).toBeVisible();
  const besides = await guide.locator('.guide-core li').allInnerTexts();
  await stats(page);
  const axe = await core();
  expect(axe).toContain('근력');
  expect(axe).not.toEqual(dagger);
  // the same statuses, with the character's own values, beside the weapon
  expect(besides).toHaveLength(axe.length);
  for (const name of axe) {
    const value = await row(page, name).locator('dd.num').innerText();
    expect(besides.some((t) => t.includes(name) && t.includes(value) && /높음|보통|낮음/.test(t))).toBe(true);
  }
  // every weapon names the Sword Skill it brings
  await fight(page, '양손도끼로 싸우기');
  for (const w of await page.locator('.weapon-opt').all()) {
    await w.click();
    await expect(guide).toContainText(/첫 소드 스킬 ‘[^’]+’/);
  }
  await pick(page, '양손도끼');
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `test-results/screens/${info.project.name}/create-axe.png`, fullPage: true });
});
