import { expect, test, type Page } from '@playwright/test';
import { sidewaysScroll, squeezedText } from './fixtures.ts';
import { climbed, fullParty, fullRaid, get, hunt, post, veteran } from './people.ts';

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

async function lookAt(page: Page, pages: typeof PAGES) {
  const { width, height } = page.viewportSize()!;
  for (const [path, act] of pages) {
    await page.goto(path);
    await expect(page.locator('main .board')).toBeVisible();
    await expect(page.locator('main .skeleton')).toHaveCount(0);
    await expect.poll(async () => (await page.evaluate(() => document.documentElement.scrollHeight)) / height,
      { message: `${path}: screens` }).toBeLessThanOrEqual(width >= 1024 ? 1.01 : 3);
    expect(await sidewaysScroll(page), `${path}: scrolls sideways`).toBeLessThanOrEqual(0);
    expect(await squeezedText(page), `${path}: text without room at ${width}px`).toEqual([]);
    if (!act) continue;
    // the first screen: under the status bar and, on a phone, over the tab bar
    const seen = () => page.evaluate((pattern) => {
      const top = document.querySelector('.abar')?.getBoundingClientRect().bottom ?? 0;
      const bar = document.querySelector('.tabbar')?.getBoundingClientRect();
      const bottom = bar?.height ? bar.top : innerHeight;
      return [...document.querySelectorAll('main button, main a')].some((el) => {
        const r = el.getBoundingClientRect();
        if (!new RegExp(pattern).test((el.textContent ?? '').replace(/\s+/g, ' ').trim()) || !r.height || r.top < top - 1 || r.bottom > bottom + 1) return false;
        // nor cut off by the column it scrolls in
        for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
          const c = p.getBoundingClientRect();
          if (getComputedStyle(p).overflowY !== 'visible' && (r.top < c.top - 1 || r.bottom > c.bottom + 1)) return false;
        }
        return true;
      });
    }, act.source);
    await expect.poll(seen, { message: `${path}: ${act} on the first screen` }).toBe(true);
  }
}

test('every page keeps to the layout budget', async ({ page }) => {
  test.setTimeout(240_000);
  const full = page.viewportSize()!;
  const look = async (pages: typeof PAGES) => {
    await lookAt(page, pages);
    if (full.width !== 1366) return;
    // what such a laptop leaves under the browser's own bars
    await page.setViewportSize({ width: 1366, height: 608 });
    await lookAt(page, pages);
    await page.setViewportSize(full);
  };
  await veteran(page.request, 'Budget');
  // as much going on in the world as there ever is at once
  await post(page.request, '/api/dev/world', {
    going: ['f1-boar-drive', 'f1-crow-bells'], won: ['f1-rockfall'], lost: ['f1-howling'], trader: 'f1-town-of-beginnings', thanks: { id: 'f1-keep-fires', kills: 64 },
    pressure: { 'f1-reed-marsh': 90, 'f1-east-pass': 55, 'f1-barren-terrace': 82 },
  });
  await look(PAGES);
  // with a way of fighting to choose (A67), wherever it says so
  await post(page.request, '/api/dev/character', { level: 14, grow: true });
  await look([['/character#growth', /^싸움법 고르기/], ['/']]);
  // the same character as the leader of a full party
  await fullParty(page.request, '여섯이 함께');
  const party: typeof PAGES = [['/party', /^함께 사냥하러 가기$/], ['/party?view=people'], ['/party#party-notice'], ['/party?view=hire'], ['/party?view=plans']];
  await look(party);
  // out hunting with all of them: much cannot be done until one is back, and every button says why
  await hunt(page.request, 'f1-horunka-forest');
  await post(page.request, '/api/dev/advance', { minutes: 150, rngState: 4242 });
  const field: typeof PAGES = [['/', /^귀환 명령$/], ['/hunting', /^귀환 명령$/], ['/hunting?view=report', /^귀환 명령$/], ['/equipment'], ['/inventory?view=shop'], ['/skills?view=workshop'], ['/quests?view=errands'], ['/market']];
  await look(field);
  // and while they rest: there is more to tell about that than about a fight
  const rests = async () => Boolean((await get(page.request, '/api/dashboard')).character.activity.camp);
  for (let i = 0; i < 90 && !(await rests()); i++) await post(page.request, '/api/dev/advance', { minutes: 1 });
  expect(await rests()).toBe(true);
  await look(field.slice(0, 2));
  // a window that does not fill the screen: the narrowest that still gets two columns
  if (full.width !== 1366) return;
  await page.setViewportSize({ width: 1024, height: 768 });
  await lookAt(page, [...field, ...party.slice(3), ['/bestiary'], ['/knowledge'], ['/knowledge?view=effects'], ['/world'], ['/quests'], ['/character']]);
});

test('nor do the pages grow with the floors one knows', async ({ page }) => {
  test.setTimeout(120_000);
  await veteran(page.request, 'Budget');
  await climbed(page.request, 5);
  try {
    await lookAt(page, [
      ['/'], ['/hunting', /^사냥 시작$/], ['/hunting?view=monsters'], ['/world'], ['/bestiary'], ['/knowledge?view=effects'], ['/knowledge?view=all'],
      ['/quests'], ['/quests?view=heard'], ['/quests?view=errands'], ['/climb'], ['/market#info'],
    ]);
  } finally { await post(page.request, '/api/dev/floor', { frontier: 1 }); }
});

test('a raid of eight parties keeps to it as well', async ({ page, playwright, baseURL }) => {
  test.setTimeout(120_000);
  const name = await veteran(page.request, 'Budget');
  await fullParty(page.request, `${name} 본대`);
  const others = await Promise.all(Array.from({ length: 7 }, () => playwright.request.newContext({ baseURL })));
  await fullRaid(page.request, others);
  await lookAt(page, [['/raid', /^레이드 해산$/], ['/raid?view=time', /^이 시각으로 예약$/], ['/raid?view=plan'], ['/raid?view=tactics']]);
  // nobody else is to find it on the list
  await post(page.request, '/api/raid/leave');
  await Promise.all(others.map((o) => o.dispose()));
});
