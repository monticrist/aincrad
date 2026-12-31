import { expect, test, type Page } from '@playwright/test';
import { openEntry, openView, sidewaysScroll, squeezedText } from './fixtures.ts';
import { climbed, get, home, hunt, newcomer, post } from './people.ts';

/** Stories that begin at a place one has come upon (A78): from its mark on the map to what stays behind in a town. */
const NORTH = 'f1-north-plain', ARENA = 'f2-arena';
const SCOUT = { engage: 'scout', scoutFocus: 'area' };
const whole = (area: string) => Object.fromEntries([[`map:${area}:visited`, 1], ...Array.from({ length: 40 }, (_, i) => [`map:${area}:${i % 8}.${Math.floor(i / 8)}`, 3])]);
const region = (page: Page, name: string) => page.getByRole('region', { name, exact: true });

async function until(page: Page, id: string, step: string) {
  for (let i = 0; i < 30; i++) {
    const { quests } = await get(page.request, '/api/quests');
    if (quests.find((q: { id: string }) => q.id === id)?.steps.at(-1)?.id === step) return;
    await post(page.request, '/api/dev/advance', { minutes: 20 });
  }
  throw new Error(`${id} has not come to ${step}`);
}

test('a scribble on a signpost turns into a story of two bakers', async ({ page }, info) => {
  test.setTimeout(150_000);
  const shot = async (name: string) => {
    await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({ path: `test-results/screens/${info.project.name}/${name}.png`, fullPage: true });
    expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
    expect(await squeezedText(page)).toEqual([]);
  };
  await newcomer(page.request, 'sign');
  await post(page.request, '/api/dev/character', { level: 30, items: { healingPotion: 40 } });
  await post(page.request, '/api/dev/knowledge', { counts: whole(NORTH) });
  await page.goto('/quests');
  await expect(page.locator('body')).not.toContainText('이정표의 말다툼');

  // come upon on an ordinary hunt: the place, and what begins there
  await hunt(page.request, NORTH, SCOUT);
  await post(page.request, '/api/dev/advance', { minutes: 60, rngState: 4242 });
  for (let i = 0; i < 6; i++) await post(page.request, '/api/dev/advance', { minutes: 60 });
  await page.goto('/world');
  await page.goto(`/world#map-${NORTH}`);
  const sign = region(page, '북문 대평원').locator('.kn-sights').getByRole('listitem').filter({ hasText: '큰길의 이정표' });
  await expect(sign).toContainText('톨바나 가는 길을 알았다');
  await shot('found-place');
  await sign.getByRole('link', { name: /이정표의 말다툼/ }).click();
  const heard = region(page, '이정표의 말다툼');
  await expect(heard).toBeVisible();
  await expect(heard).toContainText('‘먹어 보고 말할 것.’');
  await shot('found-heard');
  await heard.getByRole('button', { name: '따라가 보기' }).click();
  await expect(heard.getByRole('heading', { name: '두 사람의 글씨' })).toBeInViewport();

  // the hunt that is under way carries it on; looking alone keeps nothing off the road
  await until(page, 'f1-signpost', 'dawn');
  await home(page.request);
  await hunt(page.request, NORTH);
  await until(page, 'f1-signpost', 'loaf');
  await home(page.request, 'f1-tolbana');
  await page.goto('/quests#quest-f1-signpost');
  await page.reload();
  await heard.getByRole('button', { name: '빵 내려놓기' }).click();
  await expect(heard).toContainText('“소금이 좋네요. 분하게.”');
  await shot('found-fork');
  await heard.getByRole('button', { name: '따뜻한 빵을 날라 준다' }).click();
  await hunt(page.request, NORTH);
  await home(page.request, 'f1-town-of-beginnings');
  await page.reload();
  await heard.getByRole('button', { name: '뛰어 들어가기' }).click();
  await expect(heard.getByRole('heading', { name: '결말 「한 줄짜리 답장」' })).toBeInViewport();
  await expect(heard).toContainText('받은 것: 240 콜 · 크림 바른 검은 빵 3개');
  await shot('found-ending');
});

test('whoever waits in the arena is met by whoever asks for it', async ({ page }, info) => {
  test.setTimeout(150_000);
  await newcomer(page.request, 'forty');
  await post(page.request, '/api/dev/character', { level: 30, items: { healingPotion: 40, ironSword: 1, leatherCoat: 1 } });
  try {
    await climbed(page.request, 2);
    await page.goto('/quests');
    await openView(page, '들은 이야기');
    await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({ path: `test-results/screens/${info.project.name}/found-list.png`, fullPage: true });
    const tale = await openEntry(page, '마흔 번째');
    await tale.getByRole('button', { name: '따라가 보기' }).click();
    await hunt(page.request, ARENA, SCOUT);
    await until(page, 'f2-fortieth', 'bettor');
    await home(page.request);
    await hunt(page.request, ARENA);
    await until(page, 'f2-fortieth', 'choose');
    await page.goto('/quests#quest-f2-fortieth');
    await page.reload();
    const mine = region(page, '마흔 번째');
    await mine.getByRole('button', { name: '마흔 번째 상대가 된다' }).click();
    await mine.getByRole('button', { name: '쫓아 나서기' }).click();
    await page.getByRole('dialog').getByRole('button', { name: '위험을 이해하고 쫓기' }).click();
    await expect(mine).toContainText('쫓는 중입니다.');
    await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({ path: `test-results/screens/${info.project.name}/found-duel.png`, fullPage: true });
    await until(page, 'f2-fortieth', 'bow');
    await page.reload();
    await expect(mine).toContainText('이긴 쪽에 열리는 문');
    expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
  } finally {
    await post(page.request, '/api/dev/floor', { frontier: 1 });
  }
});
