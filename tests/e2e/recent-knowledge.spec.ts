import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { gotoNav, sidewaysScroll } from './fixtures.ts';

/**
 * The archive lists whatever an account has come to know since it last looked, of whatever kind, and leads to where that is
 * looked up. So the 새로 발견 marker never stands beside "nothing new". What an account knows is given to it here; how it
 * comes to know it belongs to the hunts, the stories, the towns and the raids. That the list adds up to the marker's count is
 * tested for every kind of knowledge in apps/server/test/recent-knowledge.api.test.ts.
 */
const NOTHING = '확인하지 않은 새 지식이 없습니다.';
const LORD = '일루팡 더 코볼트 로드';

let n = 0;
/** Signs a new account in, with a character that has not answered at the gate (A61): it knows of nothing yet. */
async function enter(api: APIRequestContext) {
  const id = Date.now().toString(36).slice(-6) + n++;
  await post(api, '/api/auth/dev-login', { name: `recent-${id}` });
  await post(api, '/api/characters', { name: `R${id}`, startingWeapon: 'oneHandedSword' });
}
async function post(api: APIRequestContext, url: string, data: object = {}) {
  const res = await api.post(url, { data });
  expect(res.ok(), `${url} ${await res.text()}`).toBe(true);
}
const learn = (api: APIRequestContext, counts: Record<string, number>) => post(api, '/api/dev/knowledge', { counts });
const look = (api: APIRequestContext) => post(api, '/api/knowledge/seen');

/** Opens the archive and returns, as text, what the server sent for it. */
async function archive(page: Page) {
  const [res] = await Promise.all([page.waitForResponse((r) => new URL(r.url()).pathname === '/api/knowledge'), page.goto('/world?view=known')]);
  await expect(recent(page)).toBeVisible();
  return res.text();
}
const recent = (page: Page) => page.getByRole('region', { name: '최근 달라진 지식', exact: true });
const rows = (page: Page) => recent(page).getByRole('listitem');
const marker = (page: Page) => recent(page).getByText('새로 발견', { exact: true });

async function nothingNew(page: Page) {
  await expect(recent(page)).toContainText(NOTHING);
  await expect(marker(page)).toHaveCount(0);
  await expect(rows(page)).toHaveCount(0);
}
/** The marker, and beside it exactly these entries: the kind of thing, its name, how much of it is new. */
async function listed(page: Page, entries: string[][]) {
  await expect(marker(page)).toBeVisible();
  await expect(recent(page)).not.toContainText(NOTHING);
  await expect(rows(page)).toHaveText(entries.map((e) => e.join('')));
}
async function shot(page: Page, name: string, project: string) {
  expect(await sidewaysScroll(page), 'page must not scroll sideways').toBeLessThanOrEqual(0);
  await page.screenshot({ path: `test-results/screens/${project}/${name}.png`, fullPage: true });
}

/** what alone is new, how it is listed, and what its link leads to: a story and an errand have their place on the page */
const ALONE = [
  { what: 'a story', name: 'story', learnt: { 'quest:f1-runaway:lead': 1, 'quest:f1-runaway:step:sword': 1 }, entry: ['이야기', '서문을 나간 아이', '새로 발견 2개'],
    to: '/quests#quest-f1-runaway', there: (page: Page) => expect(page.locator('#quest-f1-runaway')).toBeInViewport() },
  { what: 'an errand', name: 'errand', learnt: { 'errand:f1-thread:heard': 1 }, entry: ['의뢰', '첫 싸움에 입을 옷', '새로 발견 1개'],
    to: '/quests#errand-f1-thread', there: (page: Page) => expect(page.locator('#errand-f1-thread')).toBeInViewport() },
  { what: 'a town', name: 'town', learnt: { 'town:f1-razel:place': 1 }, entry: ['마을', '라젤 마을', '새로 발견 1개'],
    to: '/world#town-f1-razel', there: (page: Page) => expect(page.getByRole('region', { name: '라젤 마을', exact: true }).getByText('흙먼지 이는 벌판 끝')).toBeVisible() },
  { what: 'how a boss changes', name: 'boss', knows: { 'monster:koboldLord:sighted': 1 }, learnt: { 'monster:koboldLord:phase:guards': 1 }, entry: ['몬스터', LORD, '새로 발견 1개'],
    to: '/world#monster-koboldLord', there: (page: Page) => expect(page.getByRole('region', { name: LORD, exact: true }).getByText('단계 변화')).toBeVisible() },
];
for (const { what, name, knows, learnt, entry, to, there } of ALONE) {
  test(`${what} is listed when nothing else is new, and leads to where it is looked up`, async ({ page }, info) => {
    await enter(page.request);
    if (knows) await learn(page.request, knows);
    await look(page.request);
    await archive(page);
    await nothingNew(page);

    await learn(page.request, learnt);
    await archive(page);
    await listed(page, [entry]);
    await shot(page, `recent-${name}`, info.project.name);

    await rows(page).getByRole('link', { name: entry[1]!, exact: true }).click();
    await expect(page).toHaveURL(to);
    await there(page);
  });
}

test('everything new stands together, by kind, until one has looked', async ({ page }, info) => {
  await enter(page.request);
  await learn(page.request, {
    'monster:koboldLord:sighted': 1, 'monster:koboldLord:phase:guards': 1, 'monster:koboldLord:break:lordCleave': 1, 'monster:frenzyBoar:sighted': 1,
    'errand:f1-thread:heard': 1, 'errand:f1-plaster:heard': 1, 'quest:f1-letters:lead': 1, 'quest:f1-runaway:lead': 1, 'quest:f1-runaway:step:sword': 1,
    'town:f1-razel:place': 1, 'town:f1-horunka:place': 1, 'map:f1-west-field:visited': 1, 'map:f1-west-field:1.1': 1, 'map:f1-west-field:2.1': 1,
  });
  await archive(page);
  await expect(page.getByText('지식 조각 14개')).toBeVisible();
  await listed(page, [
    ['지도', '시작의 도시 서쪽 평원', '새로 발견 3개'],
    ['마을', '호른카 마을', '새로 발견 1개'], ['마을', '라젤 마을', '새로 발견 1개'],
    ['이야기', '서문을 나간 아이', '새로 발견 2개'], ['이야기', '마지막 한 통', '새로 발견 1개'],
    ['의뢰', '첫 싸움에 입을 옷', '새로 발견 1개'], ['의뢰', '붙이는 약', '새로 발견 1개'],
    ['몬스터', '프렌지 보어', '새로 발견 1개'], ['몬스터', LORD, '새로 발견 3개'],
  ]);
  await expect(rows(page).getByRole('link')).toHaveCount(9);
  await shot(page, 'recent-all', info.project.name);

  // whoever follows it to the map is still looking; whoever then turns to something else has looked
  const looked = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/knowledge/seen');
  await rows(page).getByRole('link', { name: '시작의 도시 서쪽 평원' }).click();
  await expect(page).toHaveURL('/world#map-f1-west-field');
  // beside the list its page says how much; on a narrow page the line it opens from says that there is something
  const ground = page.locator('#map-f1-west-field');
  await expect(ground.getByRole('region', { name: '시작의 도시 서쪽 평원' })).toBeVisible();
  await expect(ground.getByText(/^새로 발견( 2개)?$/).first()).toBeVisible();
  await gotoNav(page, '퀘스트');
  await looked;
  await archive(page);
  await nothingNew(page);
});

test('what one knows of things one has not come upon is listed without a name, and leads nowhere', async ({ page }, info) => {
  await enter(page.request);
  await learn(page.request, {
    'monster:koboldLord:phase:guards': 1, 'monster:littleNepenthes:ability:fruit': 1, 'map:f1-nepent-grove:1.1': 1, 'map:f1-labyrinth-halls:1.1': 1,
    'quest:f1-runaway:step:rock': 1, 'quest:f1-letters:lead': 1,
  });
  const sent = await archive(page);
  await listed(page, [
    ['지도', '이름 모를 땅', '새로 발견 2개'], ['이야기', '마지막 한 통', '새로 발견 1개'], ['이야기', '아직 듣지 못한 이야기', '새로 발견 1개'],
    ['몬스터', '아직 확인하지 못한 몬스터', '새로 발견 2개'],
  ]);
  await expect(rows(page).getByRole('link')).toHaveText(['마지막 한 통']);
  const shown = await page.getByRole('main').innerHTML();
  for (const trace of ['koboldLord', LORD, 'epenthes', '네펜', 'nepent', 'labyrinth-halls', '미궁 하층', 'f1-runaway', '서문을 나간 아이', 'phase', '단계 변화']) {
    expect(sent, `the answer tells of ${trace}`).not.toContain(trace);
    expect(shown, `the page tells of ${trace}`).not.toContain(trace);
  }
  await shot(page, 'recent-unnamed', info.project.name);
});
