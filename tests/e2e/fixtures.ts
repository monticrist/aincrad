import { expect, type APIRequestContext, type Locator, type Page } from '@playwright/test';

/**
 * Dev-only QA fixtures (server routes exist only with DEV_LOGIN). They pin randomness; they never change rules:
 * - the origin of the next character (attributes, features, character seed), before it is created;
 * - the hunt's random state, together with the dev time skip, before any bout has been settled.
 * apps/server/test/dev-fixture.api.test.ts checks the server side of both.
 */
export async function pinOrigin(page: Page, seed: number) {
  expect((await page.request.post('/api/dev/origin', { data: { seed } })).ok()).toBe(true);
}

/** A new character is asked along at the gate (A61): it says that it goes alone, on the page and without one. */
export const goAlone = (page: Page) => page.getByRole('button', { name: '혼자 먼저 둘러본다' }).click();
export async function answerAlone(api: APIRequestContext) {
  const res = await api.post('/api/opening', { data: { answer: 'alone' } });
  if (!res.ok()) throw new Error(`/api/opening ${res.status()} ${await res.text()}`);
}

/** Skip time on the current activity from a pinned random state, then show the settled result. */
export async function advancePinned(page: Page, minutes: number, rngState: number) {
  const res = await page.request.post('/api/dev/advance', { data: { minutes, rngState } });
  expect(res.ok(), await res.text()).toBe(true);
  await page.reload();
}

/**
 * By how much the page is wider than the screen it was opened on: over 0, it scrolls sideways. Measured against the size asked
 * for, because a phone widens its own `innerWidth` to a page that is too wide, and a comparison with that finds nothing.
 */
export const sidewaysScroll = (page: Page) =>
  page.evaluate((width) => document.documentElement.scrollWidth - width, page.viewportSize()!.width);

/**
 * Text pressed into a column of a few letters, because what stands beside it took the room (a long reason under a button, a
 * fixed column in a narrow window). The page is no longer for it where columns scroll, so its height does not tell.
 */
export const squeezedText = (page: Page) => page.evaluate(() => {
  const found: string[] = [], range = document.createRange(), texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let t = texts.nextNode(); t; t = texts.nextNode()) {
    const text = (t.textContent ?? '').replace(/\s+/g, ' ').trim(), el = t.parentElement;
    if (text.length < 5 || !el || el.closest('option, script, style, svg, .sr-only') || !el.checkVisibility({ visibilityProperty: true })) continue;
    range.selectNodeContents(t);
    const lines = new Set([...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0).map((r) => Math.round(r.top / 4))).size;
    if (lines >= 3 && text.length / lines < 6) found.push(`${text.slice(0, 40)} (${lines} lines)`);
  }
  return found;
});

/** The rows of a list that other people fill: in one column it stands there with its first few, so open the rest before looking for one. */
export async function allRows(list: Locator) {
  await expect(list.getByRole('listitem').first()).toBeVisible();
  const more = list.getByRole('button', { name: /더 보기$/ });
  if (await more.count()) await more.click();
  return list.getByRole('listitem');
}

/** The page groups of the phone's tab bar; on wider screens the rail names every page itself. */
const GROUPS: Record<string, readonly string[]> = {
  성장: ['캐릭터', '스킬', '장비', '인벤토리'], 세계: ['퀘스트', '등반', '월드맵·도감'], 교류: ['파티', '레이드', '거래소'],
};

/** To a page by the menu: the rail, or on a phone the tab of its group and then its name above the page. */
export async function gotoNav(page: Page, label: string) {
  const rail = page.getByRole('navigation', { name: '주 메뉴' }).getByRole('link', { name: new RegExp(`^${label}`) });
  if (await rail.isVisible()) return rail.click();
  const group = Object.keys(GROUPS).find((g) => GROUPS[g]!.includes(label));
  await page.getByRole('navigation', { name: '하단 메뉴' }).getByRole('link', { name: new RegExp(`^${group ?? label}`) }).click();
  if (group) await page.locator('.strip').getByRole('link', { name: label, exact: true }).click();
}

/** One of the views of a page: `openView(page, '보고')`. */
export async function openView(page: Page, name: string) {
  const tab = page.getByRole('tab', { name: new RegExp(`^${name}`) });
  await tab.click();
  await expect(tab).toHaveAttribute('aria-selected', 'true');
}

/** Who is in the party: beside every view on a wide screen, a view of its own on a narrow one. */
export async function openMembers(page: Page) {
  if (await page.getByRole('tab', { name: /^파티원/ }).count()) await openView(page, '파티원');
}

async function unfold(page: Page, title: string) {
  const head = page.locator('.fold-title').getByRole('button', { name: new RegExp(`^${title}`) });
  if (await head.getAttribute('aria-expanded') !== 'true') await head.click();
  const body = page.locator('.fold-body').and(page.getByRole('region', { name: title, exact: true }));
  await expect(body).toBeVisible();
  return body;
}
/** One entry of a list with details, e.g. a story: `openEntry(page, '사흘')`. */
export const openEntry = unfold;
/** The controls of one part of how a hunt is fought, e.g. `openSetting(page, '소드 스킬')`. */
export async function openSetting(page: Page, title: string) {
  await openView(page, '운용');
  return unfold(page, title);
}
/** The rules for one species met on the chosen ground. */
export async function openSpecies(page: Page, name: string) {
  await openView(page, '몬스터별');
  return unfold(page, name);
}

/** Choose a hunting ground. On a narrow screen the grounds of a town further off stand behind a button of that town. */
export async function pickGround(page: Page, name: string) {
  await openView(page, '사냥터');
  // by what the ground is called, not by what is said in its row: another may tell that it opens the way to this one
  const ground = page.locator('.hloc').filter({ has: page.locator('.hloc-name', { hasText: name }) });
  await expect(ground).toHaveCount(1);
  if (!await ground.isVisible()) await page.locator('.htown').filter({ has: ground }).locator('.htown-fold').click();
  await page.getByRole('radio', { name }).check();
}

/** goes to the meeting before the first boss from the floor's main quest, hears it out and says nothing (A72) */
export async function attendMeeting(page: Page) {
  await page.getByRole('link', { name: '회의에 참석하기' }).click();
  for (let i = 0; i < 2; i++) await page.getByRole('button', { name: '계속 듣기' }).click();
  await page.getByRole('button', { name: '듣기만 한다' }).click();
  await page.getByText('회의를 마쳤습니다.').waitFor();
}

/** at rest the training stands folded under the room (A74) */
export async function openTraining(page: Page) {
  const fold = page.getByRole('button', { name: /훈련장에서 단련/ });
  await fold.waitFor();
  if (await fold.getAttribute('aria-expanded') !== 'true') await fold.click();
}
