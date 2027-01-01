import { expect, test, type Page } from '@playwright/test';
import { advancePinned, openEntry, openView, pinOrigin, sidewaysScroll } from './fixtures.ts';

/**
 * Errands (A49): heard of on coming into a town with something of it in the pack, filled by ordinary hunts while nobody looks,
 * handed over by the player, and going on from there.
 */
/** Strong enough, and rests between fights: the hunts last as long as an errand needs. How a hunt goes is not the subject here. */
const LEVEL = 30;
const SCOUT = { engage: 'scout', scoutFocus: 'area' };
const CAREFUL = { potionAt: 60, disengageAt: 40, retreatAt: 25, crystalAt: null, swordSkills: 'balanced', rest: 'full', groupSearch: 'cautious' };
const noOverflow = async (page: Page) => expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
const post = async (page: Page, url: string, data: object = {}) => { const r = await page.request.post(url, { data }); expect(r.ok(), `${url} ${await r.text()}`).toBe(true); return r; };
const region = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const give = (page: Page, items: Record<string, number>) => post(page, '/api/dev/character', { items });

/** Nobody answers at the gate here (A61): each of these goes out by itself, and knows of nothing yet. */
async function enter(page: Page, prefix: string) {
  const id = Date.now().toString(36).slice(-6);
  await post(page, '/api/auth/dev-login', { name: `${prefix}-${id}` });
  await pinOrigin(page, 11);
  await post(page, '/api/characters', { name: `${prefix[0]!.toUpperCase()}${id}`, startingWeapon: 'oneHandedSword' });
  await post(page, '/api/dev/character', { level: LEVEL, items: { healingPotion: 40 } });
}
const hunt = (page: Page, areaId: string, policy: object = {}) => post(page, '/api/activity/start', { type: 'hunting', areaId, acknowledgeRisk: true, policy: { ...CAREFUL, ...policy } });
async function home(page: Page, town?: string) {
  await post(page, '/api/activity/stop', town ? { town } : {});
  for (let i = 0; i < 6; i++) {
    const { character } = await (await page.request.get('/api/dashboard')).json();
    if (!character.activity) return;
    await post(page, '/api/dev/advance', { minutes: 5 });
  }
  throw new Error('still on the way');
}
const shots = (info: { project: { name: string } }) => async (page: Page, name: string, fullPage = true) => {
  if (fullPage) await page.evaluate(() => scrollTo(0, 0));
  await page.screenshot({ path: `test-results/screens/${info.project.name}/${name}.png`, fullPage });
};

test('an errand is heard of, fills while one is away, is handed over and goes on', async ({ page }, info) => {
  test.setTimeout(150_000);
  const shot = shots(info);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await enter(page, 'helper');
  const board = region(page, '되풀이 의뢰');
  const card = board.locator('li').filter({ has: page.getByRole('heading', { name: '첫 싸움에 입을 옷' }) });

  // a newcomer is told how one comes to hear of them, and of none by name or number
  await page.goto('/quests');
  await openView(page, '의뢰');
  await expect(board).toContainText('아직 들은 의뢰가 없습니다.');
  await expect(page.locator('body')).not.toContainText('재단사');
  await noOverflow(page);
  await shot(page, 'errand-none');

  // back in town with something somebody has a use for
  await give(page, { wormSilk: 2 });
  await hunt(page, 'f1-west-field', SCOUT);
  await post(page, '/api/dev/advance', { minutes: 5, rngState: 4242 });
  await home(page);
  await page.goto('/');
  await expect(page.getByText('시장 골목의 재단사가 말을 걸어옴 · 「첫 싸움에 입을 옷」')).toBeVisible();
  await expect(board).toContainText('새로 들은 의뢰 1개');
  await page.goto('/quests');
  await openView(page, '의뢰');
  await expect(card).toContainText('새로 들음');
  await expect(card).toContainText('시장 골목의 재단사 · 시작의 도시');
  await expect(card).toContainText('2/10');
  await expect(card).toContainText('보답: 한 묶음에 90 콜');
  await noOverflow(page);
  await shot(page, 'errand-heard');
  await card.getByRole('button', { name: '맡기' }).click();
  await expect(card).toContainText('의뢰를 맡았습니다.');
  await expect(card.getByRole('button', { name: '건네주기' })).toHaveCount(0); // nothing to hand over yet
  const words = card.getByRole('button', { name: '부탁한 말' });
  await expect(card.getByText(/처음 나가는 사람들 옷은/)).toBeHidden(); // read once: folded
  await words.click();
  await expect(words).toHaveAttribute('aria-expanded', 'true');
  await expect(card.getByText(/처음 나가는 사람들 옷은/)).toBeVisible();

  // an ordinary hunt, the player away: it fills by itself, and can wait
  await hunt(page, 'f1-west-field');
  await advancePinned(page, 480, 4242);
  await page.goto('/');
  // it is in the record of these eight hours; the front page shows the latest few lines of that, and the rest at a touch
  const told = page.getByText('「첫 싸움에 입을 옷」에 건넬 것이 모임 · 시작의 도시'), rest = page.getByRole('button', { name: /^지난 기록 \d+개 더 보기$/ });
  await expect(told.or(rest).first()).toBeVisible();
  if (!await told.isVisible()) await rest.click();
  await expect(told).toBeVisible();
  await expect(board).toContainText(/그린 웜의 실 \d+묶음/);
  await expect(board).toContainText('시작의 도시에서 건네줄 수 있음');
  await expect(page.locator('.abar')).not.toContainText('건네줄 의뢰');
  await noOverflow(page);
  await shot(page, 'errand-dashboard');
  await board.getByRole('link', { name: '첫 싸움에 입을 옷' }).click();
  await expect(card).toBeInViewport();
  const hand = card.getByRole('button', { name: '건네주기' });
  await expect(hand).toBeDisabled();
  await expect(card).toContainText('시작의 도시에 서 있을 때 건네줄 수 있습니다.');
  await expect(card).toContainText('얻을 수 있는 곳: 시작의 도시 서쪽 평원');
  await noOverflow(page);
  await shot(page, 'errand-away');

  // home again: the bar says that something can be handed over, and one press does it
  await home(page);
  await page.goto('/');
  await expect(board).toContainText('여기서 건네줄 수 있음');
  await page.locator('.abar').getByRole('link', { name: '건네줄 의뢰 1' }).click();
  await expect(card).toBeInViewport();
  await shot(page, 'errand-full');
  const { errands } = (await (await page.request.get('/api/dashboard')).json()).quests;
  await hand.click();
  await expect(card).toContainText(`건네주었습니다. 받은 것: ${errands[0].lots * 90} 콜`);
  await expect(card).toContainText(`${errands[0].items[0].have - errands[0].lots * 10}/10`);
  await expect(hand).toHaveCount(0);
  await expect(card.getByRole('heading').getByRole('button')).toBeFocused(); // the button is gone, the place is not lost
  await expect(card.getByText(/재단사는 실 한 가닥을 이로 끊으려다 포기했다/)).toBeVisible(); // something new to say: open
  await expect(card.getByText(/어제 한 사람이 조끼를 들고 왔어요/)).toBeVisible();
  await expect(page.locator('.abar')).not.toContainText('건네줄 의뢰');
  await noOverflow(page);
  await shot(page, 'errand-handed');

  // it goes on by itself; put down, it is out of the way until one takes it on again
  await give(page, { wormSilk: 10 });
  await page.reload();
  await expect(hand).toBeEnabled();
  await card.getByRole('button', { name: '내려놓기' }).click();
  await expect(card).toContainText('모은 재료는 배낭에 그대로 있습니다.');
  await expect(page.locator('.abar')).not.toContainText('건네줄 의뢰');
  await card.getByRole('button', { name: '맡기' }).click();
  await expect(hand).toBeEnabled();

  // the pack says what something is wanted for before one sells it, and the ground and the town say where it goes on
  await page.goto('/inventory');
  await page.locator('.saom-list').getByRole('button', { name: /그린 웜의 실/ }).click();
  await expect(page.locator('.saom-info')).toContainText('「첫 싸움에 입을 옷」 의뢰 재료 · 1묶음');
  await noOverflow(page);
  await shot(page, 'errand-pack', false);
  await page.goto('/hunting');
  await expect(page.locator('.htown').first()).toContainText('건네줄 의뢰 · 「첫 싸움에 입을 옷」 1묶음');
  await expect(page.locator('.hloc').filter({ hasText: '서쪽 평원' }).first()).toContainText('의뢰 재료 · 그린 웜의 실 1묶음');
  await noOverflow(page);
  await shot(page, 'errand-grounds');
  expect(errors).toEqual([]);
});

test('several errands side by side, and one of a companion’s telling', async ({ page, browser }, info) => {
  test.setTimeout(150_000);
  const shot = shots(info);
  await enter(page, 'porter');
  const board = region(page, '되풀이 의뢰');
  // two people of the first town, one at a time, then one in Razel
  await give(page, { wormSilk: 14, beetleShell: 3, waspSting: 31, dustCrystal: 1 });
  await hunt(page, 'f1-west-field', SCOUT);
  await post(page, '/api/dev/advance', { minutes: 40, rngState: 4242 });
  await home(page);
  await hunt(page, 'f1-wind-grassland', SCOUT);
  for (let i = 0; i < 6; i++) await post(page, '/api/dev/advance', { minutes: 20 });
  await home(page, 'f1-town-of-beginnings');
  await page.goto('/quests');
  await openView(page, '의뢰');
  await expect(board.getByRole('heading', { level: 3 }).locator('.fold-name')).toHaveText(['첫 싸움에 입을 옷', '밤을 도는 딱따기']);
  for (const name of ['첫 싸움에 입을 옷', '밤을 도는 딱따기']) await (await openEntry(page, name)).getByRole('button', { name: '맡기' }).click();
  await hunt(page, 'f1-wind-grassland', SCOUT);
  await post(page, '/api/dev/advance', { minutes: 20 });
  await home(page, 'f1-razel');
  await page.goto('/quests');
  await openView(page, '의뢰');
  await (await openEntry(page, '밤번의 담요')).getByRole('button', { name: '맡기' }).click();
  await expect(board.locator('li').filter({ hasText: '밤번의 담요' })).toContainText('여기서 건네줄 수 있음');
  await expect(board.locator('li').filter({ hasText: '밤번의 담요' })).toContainText('모두 건네면 340 콜');
  await openEntry(page, '첫 싸움에 입을 옷');
  await expect(board.locator('li').filter({ hasText: '첫 싸움에 입을 옷' })).toContainText('시작의 도시에 서 있을 때 건네줄 수 있습니다.');
  await noOverflow(page);
  await shot(page, 'errand-several');
  await page.goto('/');
  // on a narrow screen two of them, and how many more there are
  const narrow = page.viewportSize()!.width < 1024;
  await expect(board.getByRole('listitem')).toHaveCount(narrow ? 2 : 3);
  if (narrow) await expect(board).toContainText('의뢰 1개 더 진행 중');
  await expect(board.getByRole('listitem').first()).toContainText('밤번의 담요'); // what can be done here comes first
  await noOverflow(page);
  await shot(page, 'errand-several-dashboard');

  // what a companion was told of is known to the party; taken on, it is one's own
  const { party } = await (await post(page, '/api/party', { name: '짐꾼들', role: 'tank' })).json();
  const other = await (await browser.newContext()).newPage();
  await other.setViewportSize(page.viewportSize()!);
  await enter(other, 'listener');
  await post(other, `/api/party/${party.id}/join`, { role: 'striker' });
  await other.goto('/quests');
  await openView(other, '의뢰');
  await openEntry(other, '첫 싸움에 입을 옷');
  const theirs = region(other, '되풀이 의뢰').locator('li').filter({ hasText: '첫 싸움에 입을 옷' });
  const told = theirs.getByText(/^동료 P.*의 정보$/);
  await expect(told).toBeVisible();
  await noOverflow(other);
  await shot(other, 'errand-told');
  await theirs.getByRole('button', { name: '맡기' }).click();
  await expect(told).toHaveCount(0);
  await expect(theirs).toContainText('0/10');
});
