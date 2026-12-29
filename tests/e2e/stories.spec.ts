import { expect, test, type Page } from '@playwright/test';
import { advancePinned, openEntry, openView, pinOrigin, sidewaysScroll } from './fixtures.ts';

/**
 * Stories (A46, A47): heard of by walking about, carried on by ordinary hunts while nobody looks, decided by the player,
 * remembered in the town, and passed on by the notice board. A named monster comes only to whoever says to be after it.
 */
/** Strong enough, and rests between fights: the hunts last as long as the story needs. How a hunt goes is not the subject here. */
const LEVEL = 30;
const SCOUT = { engage: 'scout', scoutFocus: 'area' };
const CAREFUL = { potionAt: 60, disengageAt: 40, retreatAt: 25, crystalAt: null, swordSkills: 'balanced', rest: 'full', groupSearch: 'cautious' };
const noOverflow = async (page: Page) => expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
const post = async (page: Page, url: string, data: object = {}) => { const r = await page.request.post(url, { data }); expect(r.ok(), `${url} ${await r.text()}`).toBe(true); return r; };
const region = (page: Page, name: string) => page.getByRole('region', { name, exact: true });

/** Nobody answers at the gate here (A61): each of these goes out by itself, and hears of its stories by walking about. */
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
/** Hunts on, half an hour at a time, until a story has come to a step. */
async function until(page: Page, questId: string, step: string) {
  for (let i = 0; i < 24; i++) {
    const { quests } = await (await page.request.get('/api/quests')).json();
    if (quests.find((q: { id: string }) => q.id === questId)?.steps.at(-1)?.id === step) return;
    await post(page, '/api/dev/advance', { minutes: 30 });
  }
  throw new Error(`${questId} has not come to ${step}`);
}

/** Scouts its way to the shepherd of Razel, takes on his story and follows the tracks to where it forks. */
async function toTheBones(page: Page) {
  await hunt(page, 'f1-west-field', SCOUT);
  await post(page, '/api/dev/advance', { minutes: 40, rngState: 4242 });
  await home(page);
  await hunt(page, 'f1-wind-grassland', SCOUT);
  for (let i = 0; i < 6; i++) await post(page, '/api/dev/advance', { minutes: 20 });
  await home(page, 'f1-razel');
  await page.goto('/quests');
  await openView(page, '들은 이야기');
  await (await openEntry(page, '잿빛주둥이')).getByRole('button', { name: '의뢰 맡기' }).click();
  await expect(region(page, '잿빛주둥이')).toContainText('이야기가 시작되었습니다.');
  await hunt(page, 'f1-wind-grassland');
  await until(page, 'f1-grey-muzzle', 'bones');
  await page.goto('/quests');
}

test('a story is heard of, goes on by itself, is decided and is passed on', async ({ page, browser }, info) => {
  test.setTimeout(150_000);
  const shot = async (p: Page, name: string, fullPage = true) => {
    if (fullPage) await p.evaluate(() => scrollTo(0, 0));
    await p.screenshot({ path: `test-results/screens/${info.project.name}/${name}.png`, fullPage });
  };
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const phone = info.project.name === 'mobile-390';
  await enter(page, 'tale');

  // a newcomer is told of none, by name or by number
  await page.goto('/quests');
  await expect(region(page, '제1층 공략 준비')).toBeVisible();
  await expect(page.locator('body')).not.toContainText('서문을 나간 아이');
  await openView(page, '들은 이야기');
  await expect(region(page, '들은 이야기')).toContainText('아직 들은 이야기가 없습니다.');
  await expect(page.locator('body')).not.toContainText('서문을 나간 아이');
  await expect(page.locator('.rail-badge, .tab-badge')).toHaveCount(0);
  await noOverflow(page);
  await shot(page, 'story-none');

  // back from a first walk outside the west gate, one hears of the child
  await hunt(page, 'f1-west-field');
  await post(page, '/api/dev/advance', { minutes: 15, rngState: 4242 });
  await home(page);
  await page.goto('/');
  await expect(page.getByText('새 이야기를 들음 · 「서문을 나간 아이」')).toBeVisible();
  await expect(region(page, '이야기')).toContainText('새로 들은 이야기 1개');
  await expect(page.locator(phone ? '.tab-badge' : '.rail-badge')).toHaveText('1');
  await page.goto('/quests');
  await openView(page, '들은 이야기');
  const heard = region(page, '들은 이야기');
  await expect(heard).toContainText('새로 들음');
  await expect(heard).toContainText('미오 · 시작의 도시');
  await noOverflow(page);
  await shot(page, 'story-heard');
  await heard.getByRole('button', { name: '의뢰 맡기' }).click();
  const tale = region(page, '서문을 나간 아이');
  await expect(tale.getByRole('heading', { name: '덤불 속의 목검' })).toBeInViewport();
  await expect(tale).toContainText('이야기가 시작되었습니다.');
  await expect(tale).toContainText('0/15분');
  await expect(tale).toContainText('자리를 비운 동안에도 이어집니다.');
  await expect(tale).not.toContainText('바위 위의 아이'); // that there is more is for later
  await expect(page.locator('.rail-badge, .tab-badge')).toHaveCount(0);
  await noOverflow(page);
  await shot(page, 'story-begun');

  // an ordinary hunt, the player away: two scenes by themselves, and a choice that waits
  await hunt(page, 'f1-west-field');
  await advancePinned(page, 120, 4242);
  await page.goto('/');
  const glance = region(page, '이야기');
  await expect(glance).toContainText('갈림길에서 고르기');
  await expect(glance).toContainText('내 차례');
  await expect(glance).toContainText('새 장면 2');
  await expect(page.locator('.abar')).toContainText('이야기 1');
  await expect(page.getByText('「서문을 나간 아이」 · 새 장면 「바위 위의 아이」')).toBeVisible();
  await noOverflow(page);
  await shot(page, 'story-dashboard');
  await glance.getByRole('link', { name: '서문을 나간 아이' }).click();
  await expect(tale.getByRole('heading', { name: '형이 서 있던 언덕' })).toBeVisible();
  await expect(tale.getByText('새 장면', { exact: true })).toHaveCount(2);
  await expect(tale.getByText(/풀밭에 솟은 바위 위에/)).toBeVisible(); // unread: open
  await expect(tale.getByText(/미오가 작은 목검을 내밀었다/)).toBeHidden(); // read before: folded
  await tale.getByText('덤불 속의 목검').click();
  await expect(tale.getByText(/미오가 작은 목검을 내밀었다/)).toBeVisible();
  await noOverflow(page);
  await shot(page, 'story-choice');

  await tale.getByRole('button', { name: '언덕까지 같이 간다' }).click();
  await expect(tale.getByRole('heading', { name: '언덕 위의 방패' })).toBeInViewport();
  await expect(tale).toContainText('고른 길: 언덕까지 같이 간다');
  const last = tale.getByRole('button', { name: '루카와 함께 들어가기' });
  await expect(last).toBeDisabled();
  await expect(tale).toContainText('시작의 도시에 서 있을 때 할 수 있습니다.');
  await noOverflow(page);
  await shot(page, 'story-away');
  await home(page);
  await page.reload();
  await last.click();
  await expect(tale.getByRole('heading', { name: '결말 「소리 내어 읽은 이름」' })).toBeInViewport();
  await expect(tale).toContainText('받은 것: 경험치 90 · 120 콜 · 회복 포션 2개');
  await noOverflow(page);
  await shot(page, 'story-ending');

  // what one knows is one's own to pass on; put up, it cannot be taken back
  await tale.getByText(/이 이야기에 대해 아는 정보 \d+개/).click();
  const put = tale.getByRole('button', { name: '게시판에 적기' });
  await expect(put).toBeEnabled();
  await put.click();
  const sure = page.getByRole('dialog', { name: '게시판에 적으면 거둘 수 없습니다' });
  await expect(sure).toContainText('내 이름과 함께');
  await shot(page, 'story-publish', false);
  await sure.getByRole('button', { name: '이름을 걸고 적기' }).click();
  await expect(tale).toContainText('게시판에 적었습니다.');
  await expect(put).toBeDisabled();

  // the town remembers; the archive and the market know of it
  await page.goto('/hunting');
  await expect(page.locator('.htown').first()).toContainText('서문 명판 앞에 낡은 방패가 기대어 있다.');
  await noOverflow(page);
  await shot(page, 'story-town');
  await page.goto('/quests');
  await openView(page, '끝난 이야기');
  await region(page, '끝난 이야기').getByText('서문을 나간 아이', { exact: true }).click();
  await expect(region(page, '끝난 이야기')).toContainText('고른 길: 언덕까지 같이 간다');
  await noOverflow(page);
  await shot(page, 'story-ended');
  await page.goto('/knowledge');
  await openView(page, '전체 목록');
  await expect(region(page, '이야기')).toContainText('아는 결말');
  await page.goto('/market#info');
  await page.getByLabel('대상').selectOption({ label: '서문을 나간 아이 이야기 · 6조각' });
  await noOverflow(page);

  // a stranger reads the board, or leaves it folded
  const other = await (await browser.newContext()).newPage();
  await other.setViewportSize(page.viewportSize()!);
  await enter(other, 'reader');
  await other.goto('/quests');
  await openView(other, '게시판');
  const board = region(other, '게시판');
  await expect(board).toContainText('적힌 이야기 1개 보기');
  await expect(board.getByRole('heading', { name: '서문을 나간 아이' })).toBeHidden();
  await board.getByText('적힌 이야기 1개 보기').click();
  await expect(board).toContainText('과정 4개 · 결말 1개');
  await board.getByRole('button', { name: '옮겨 적기' }).click();
  await expect(board).toContainText('내 기록에 옮겨 적었습니다.');
  await expect(board.getByRole('button', { name: '옮겨 적기' })).toBeDisabled();
  await openView(other, '들은 이야기');
  const now = region(other, '들은 이야기');
  await now.getByText('이 이야기에 대해 아는 정보 6개').click();
  await expect(now).toContainText('바위 위의 아이');
  await expect(now).toContainText('알려진 결말'); // none of one's own yet that the others could be other than
  await expect(now).toContainText('「소리 내어 읽은 이름」 · 경험치 90 · 120 콜 · 회복 포션 2개');
  await expect(now).not.toContainText('풀밭에 솟은 바위'); // what it takes, not what is seen there
  await noOverflow(other);
  await shot(other, 'story-board');
  expect(errors).toEqual([]);
});

test('a named monster is met by whoever goes after it', async ({ page }, info) => {
  test.setTimeout(150_000);
  await enter(page, 'hunter');
  await toTheBones(page);
  const tale = region(page, '잿빛주둥이');
  await tale.getByRole('button', { name: '늑대를 쓰러뜨린다' }).click();
  await expect(tale).toContainText('아직 쫓지 않음');
  await expect(tale).toContainText('내 차례');
  await tale.getByRole('button', { name: '쫓아 나서기' }).click();
  const sure = page.getByRole('dialog', { name: '이름 붙은 적을 쫓습니다' });
  await expect(sure).toContainText('사망은 되돌릴 수 없습니다.');
  await page.screenshot({ path: `test-results/screens/${info.project.name}/story-quarry-confirm.png` });
  await sure.getByRole('button', { name: '위험을 이해하고 쫓기' }).click();
  await expect(tale).toContainText('쫓는 중입니다.');
  await expect(tale.getByRole('button', { name: '그만 쫓기' })).toBeVisible();
  await noOverflow(page);
  await page.evaluate(() => scrollTo(0, 0));
  await page.screenshot({ path: `test-results/screens/${info.project.name}/story-quarry.png`, fullPage: true });
  // the ground it lives on says so, wherever one looks
  await page.goto('/hunting');
  await openView(page, '보고');
  await expect(region(page, '이야기')).toContainText('쫓는 중');
  await until(page, 'f1-grey-muzzle', 'pelt');
  await page.goto('/quests');
  await expect(tale.getByRole('heading', { name: '가벼운 가죽' })).toBeVisible();
  await expect(page.locator('body')).not.toContainText('늙은 보초'); // the way not taken
});

test('a creature spared for a story is walked around for as long as it lasts', async ({ page }, info) => {
  test.setTimeout(150_000);
  await enter(page, 'watcher');
  await toTheBones(page);
  const tale = region(page, '잿빛주둥이');
  await tale.getByRole('button', { name: '늑대를 두고 벌집을 지켜본다' }).click();
  await expect(tale.getByRole('heading', { name: '늙은 보초' })).toBeInViewport();
  await expect(tale).toContainText('0/30분');
  await expect(tale).toContainText('해치지 않기로 한 상대와는 싸우지 않고 지나갑니다.');
  // the hunting page says why one species is left alone, and only there
  await page.goto('/hunting');
  await openView(page, '몬스터별');
  const note = page.locator('.monster-note').filter({ hasText: '「잿빛주둥이」 이야기가 이어지는 동안 이 몬스터와는 싸우지 않고 지나갑니다.' });
  await expect(note).toHaveCount(1);
  await note.scrollIntoViewIfNeeded();
  await expect(note).toBeVisible();
  await noOverflow(page);
  await page.screenshot({ path: `test-results/screens/${info.project.name}/story-spared.png` });
  await until(page, 'f1-grey-muzzle', 'report');
  await page.reload();
  await expect(page.getByRole('region', { name: '발견한 몬스터' })).toBeVisible();
  await expect(note).toHaveCount(0);
  await openView(page, '보고');
  await expect(region(page, '이야기')).toContainText('라젤의 토비아에게 본 것을 말하기');
});

test('a story against time says so before one takes it on', async ({ page }, info) => {
  test.setTimeout(150_000);
  const shot = (name: string) => page.screenshot({ path: `test-results/screens/${info.project.name}/${name}.png`, fullPage: true });
  await enter(page, 'rescuer');
  await hunt(page, 'f1-east-pass', SCOUT);
  await post(page, '/api/dev/advance', { minutes: 40, rngState: 4242 });
  await home(page);
  await hunt(page, 'f1-reed-marsh', SCOUT);
  for (let i = 0; i < 3; i++) await post(page, '/api/dev/advance', { minutes: 20 });
  await home(page, 'f1-medai');
  await page.goto('/quests');
  await openView(page, '들은 이야기');
  const heard = await openEntry(page, '사흘');
  await expect(heard).toContainText('권장 레벨 5 · 2명 파티');
  await expect(heard).toContainText('맡은 뒤 72시간 안에');
  await noOverflow(page);
  await shot('story-limit');
  await heard.getByRole('button', { name: '의뢰 맡기' }).click();
  const tale = region(page, '사흘');
  await expect(tale).toContainText('이 시간이 지나면 이야기가 다르게 흘러갑니다.');
  await noOverflow(page);
  await shot('story-limit-begun');
});
