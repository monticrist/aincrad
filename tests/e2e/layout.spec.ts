import { expect, test } from '@playwright/test';
import { sidewaysScroll } from './fixtures.ts';
import { fullParty, post, veteran } from './people.ts';

/**
 * The layout budget of docs/DESIGN.md §9, for a character with months behind it (the fullest pages there are): on a wide screen a
 * page is as high as the window, on a narrow one at most three screens, and what one came to do is on the first of them.
 */
const PAGES: [path: string, act?: RegExp][] = [
  ['/', /^(훈련 시작|사냥터 고르기|성장 고르기)$/], ['/hunting', /^사냥 시작$/], ['/hunting?view=report'], ['/hunting?view=monsters'], ['/hunting#doctrine-swords'],
  ['/character'], ['/character?view=nature'], ['/character#familiarity'], ['/character?view=mastery'],
  // on a phone the technique opens a dialog with the training button
  ['/skills', /단련하기$|^슬랜트/], ['/skills#workshop'], ['/skills?view=workshop&enhance=first', /^\+\d 강화/], ['/equipment', /^(장착|해제)$/], ['/inventory', /^(구입|장착|해제|판매)$/], ['/inventory#shop', /^구입$/],
  ['/inventory?view=shop'], ['/world?view=news'], ['/quests'], ['/quests?view=heard'], ['/quests?view=errands'], ['/quests?view=board'], ['/climb'], ['/world'], ['/bestiary'],
  ['/knowledge'], ['/knowledge?view=effects'], ['/knowledge?view=all'],
  ['/party', /^파티 만들기$/], ['/party#party-hire'], ['/raid', /^(레이드 결성|파티 꾸리기)$/], ['/market'], ['/market#info'],
];

test('every page keeps to the layout budget', async ({ page }) => {
  test.setTimeout(180_000);
  await veteran(page.request, 'Budget');
  // as much going on in the world as there ever is at once
  await post(page.request, '/api/dev/world', {
    going: ['f1-boar-drive', 'f1-crow-bells'], won: ['f1-rockfall'], lost: ['f1-howling'], trader: 'f1-town-of-beginnings', thanks: { id: 'f1-keep-fires', kills: 64 },
    pressure: { 'f1-reed-marsh': 90, 'f1-east-pass': 55, 'f1-barren-terrace': 82 },
  });
  const { width, height } = page.viewportSize()!;
  const wide = width >= 1024;
  const look = async (pages: typeof PAGES) => { for (const [path, act] of pages) {
    await page.goto(path);
    await expect(page.locator('main .board')).toBeVisible();
    await expect(page.locator('main .skeleton')).toHaveCount(0);
    await expect.poll(async () => (await page.evaluate(() => document.documentElement.scrollHeight)) / height,
      { message: `${path}: screens` }).toBeLessThanOrEqual(wide ? 1.01 : 3);
    expect(await sidewaysScroll(page), `${path}: scrolls sideways`).toBeLessThanOrEqual(0);
    if (!act) continue;
    // the first screen: under the status bar and, on a phone, over the tab bar
    const seen = () => page.evaluate((pattern) => {
      const top = document.querySelector('.abar')?.getBoundingClientRect().bottom ?? 0;
      const bar = document.querySelector('.tabbar')?.getBoundingClientRect();
      const bottom = bar?.height ? bar.top : innerHeight;
      return [...document.querySelectorAll('main button, main a')].some((el) => {
        const r = el.getBoundingClientRect();
        return new RegExp(pattern).test((el.textContent ?? '').replace(/\s+/g, ' ').trim()) && r.height > 0 && r.top >= top - 1 && r.bottom <= bottom + 1;
      });
    }, act.source);
    await expect.poll(seen, { message: `${path}: ${act} on the first screen` }).toBe(true);
  } };
  await look(PAGES);
  // with a way of fighting to choose (A67), wherever it says so
  await post(page.request, '/api/dev/character', { level: 14, grow: true });
  await look([['/character#growth', /^싸움법 고르기/], ['/']]);
  // the same character as the leader of a full party
  await fullParty(page.request, '여섯이 함께');
  await look([['/party', /^함께 사냥하러 가기$/], ['/party?view=people'], ['/party#party-notice'], ['/party?view=hire'], ['/party?view=plans']]);
});
