import { expect, test, type Page } from '@playwright/test';
import { gotoNav, sidewaysScroll } from './fixtures.ts';
import { newcomer, post } from './people.ts';

/**
 * The world map: what one knows of a floor, drawn where it lies, and what a link to one of its places opens. That the server
 * sends nothing of the places one does not know is tested in apps/server/test/recent-knowledge.api.test.ts as well.
 */
const shot = (page: Page, name: string, project: string) => page.screenshot({ path: `test-results/screens/${project}/${name}.png` });
const chart = (page: Page) => page.getByRole('group', { name: /^제\d층 지도$/ });
const cells = (area: string, n = 40) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`map:${area}:${i % 8}.${Math.floor(i / 8)}`, 1 + (i % 3) * 2]));
const learn = (page: Page, counts: Record<string, number>) => post(page.request, '/api/dev/knowledge', { counts });
const GROUNDS = ['west-field', 'north-plain', 'east-pass', 'horunka-forest', 'labyrinth-outskirts', 'wind-grassland', 'barren-terrace', 'nepent-grove', 'reed-marsh',
  'fallen-keep', 'mist-lake', 'dim-mine', 'windmill-vale', 'labyrinth-halls'].map((id) => `f1-${id}`);
const TOWNS = ['horunka', 'razel', 'medai', 'tolbana', 'reed-ferry', 'lamp-dell'].map((id) => `town:f1-${id}:place`);

test('a newcomer sees the town one starts in and the ways out of it, and nothing that says there is more', async ({ page }, info) => {
  await newcomer(page.request, 'mapn');
  const [res] = await Promise.all([page.waitForResponse((r) => new URL(r.url()).pathname === '/api/knowledge'), page.goto('/world')]);
  await expect(chart(page).getByRole('button', { name: /^시작의 도시(?! 서쪽)/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(chart(page).getByText('지금 여기')).toHaveCount(1);
  await expect(chart(page).getByRole('button', { name: /^시작의 도시 서쪽 평원.*약 \d+분/ })).toBeVisible();
  const sent = await res.text(), shown = await page.getByRole('main').innerHTML();
  for (const trace of ['톨바나', 'f1-tolbana', '라젤', 'f1-razel', '갈밭나루', '등잔골', '미궁 하층', 'f1-mist-lake', '바람결', 'f1-wind']) {
    expect(sent, `the answer tells of ${trace}`).not.toContain(trace);
    expect(shown, `the page tells of ${trace}`).not.toContain(trace);
  }
  await shot(page, 'map-newcomer', info.project.name);
});

test('a floor one knows all of: every place has room for its name, and opens', async ({ page }, info) => {
  await newcomer(page.request, 'mapa');
  await learn(page, Object.assign({}, ...GROUNDS.map((id, i) => ({ [`map:${id}:visited`]: 1, ...cells(id, 40 - i * 2) })), ...TOWNS.map((id) => ({ [id]: 1 }))));
  await page.goto('/world');
  await expect(chart(page).getByRole('button')).toHaveCount(21);
  const crossed = () => chart(page).evaluate((el) => {
    const inside = el.getBoundingClientRect();
    const all = [...el.querySelectorAll('.chart-place')].map((p) => ({ name: p.querySelector('.chart-name')!.textContent, parts: [...p.children].map((c) => c.getBoundingClientRect()) }));
    const cut = all.filter((p) => p.parts.some((r) => r.left < inside.left - 8 || r.right > inside.right + 8 || r.top < inside.top - 1 || r.bottom > inside.bottom + 1)).map((p) => `${p.name} leaves the chart`);
    return [...cut, ...all.flatMap((a, i) => all.slice(i + 1).filter((b) => a.parts.some((r) => b.parts.some((q) =>
      Math.min(r.right, q.right) - Math.max(r.left, q.left) > 2 && Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top) > 2))).map((b) => `${a.name} × ${b.name}`))];
  });
  await shot(page, 'map-floor', info.project.name);
  expect(await crossed()).toEqual([]);
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);

  for (const town of ['호른카 마을', '라젤 마을', '메다이 마을', '갈밭나루', '등잔골', '톨바나']) {
    await chart(page).getByRole('button', { name: new RegExp(`^${town}`) }).click();
    await expect(chart(page).getByRole('button', { name: new RegExp(`^${town}`) })).toHaveAttribute('aria-pressed', 'true');
    expect(await crossed(), `with ${town} open`).toEqual([]);
  }
  await expect(page.getByRole('region', { name: '톨바나', exact: true })).toContainText('골짜기에 풍차가 늘어선 마을');
  await shot(page, 'map-town', info.project.name);
  await chart(page).getByRole('button', { name: /^풍차 골짜기/ }).click();
  const vale = page.getByRole('region', { name: '풍차 골짜기', exact: true });
  await expect(vale).toContainText('칸 탐사');
  // the list beside it has come along
  await expect(page.getByRole('heading', { name: /^풍차 골짜기/ }).first()).toBeInViewport();
  await shot(page, 'map-ground', info.project.name);
  await vale.getByRole('button', { name: '톨바나 자리 보기' }).click();
  await expect(chart(page).getByRole('button', { name: /^톨바나/ })).toHaveAttribute('aria-pressed', 'true');
});

test('a link from the archive opens the place, which is still marked as new until one turns to something else', async ({ page }) => {
  await newcomer(page.request, 'mapl');
  await post(page.request, '/api/knowledge/seen');
  await learn(page, { 'town:f1-horunka:place': 1, 'map:f1-north-plain:visited': 1, 'map:f1-north-plain:1.1': 1, 'monster:frenzyBoar:sighted': 1 });
  let told = 0;
  page.on('request', (r) => { if (new URL(r.url()).pathname === '/api/knowledge/seen') told++; });
  const main = page.getByRole('main');
  const entry = (name: string) => main.locator('.fold').filter({ has: page.getByRole('heading', { name: new RegExp(`^${name}`) }) });

  await page.goto('/knowledge');
  await main.getByRole('link', { name: '호른카 마을', exact: true }).click();
  await expect(page.getByRole('region', { name: '호른카 마을', exact: true })).toBeVisible();
  await expect(entry('호른카 마을').getByText('새로 발견', { exact: true }).first()).toBeVisible();
  await page.goBack();
  await main.getByRole('link', { name: '북문 대평원', exact: true }).click();
  await expect(page.getByRole('region', { name: '북문 대평원', exact: true })).toBeInViewport();
  await expect(entry('북문 대평원').getByText('새로 발견', { exact: true }).first()).toBeVisible();
  await page.goBack();
  await main.getByRole('link', { name: '프렌지 보어', exact: true }).click();
  await expect(page.getByRole('region', { name: '프렌지 보어', exact: true }).getByText('새로 발견').first()).toBeVisible();
  expect(told, 'nothing counts as looked at while one is still looking').toBe(0);

  const seen = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/knowledge/seen');
  await gotoNav(page, '퀘스트');
  await seen;
  await page.goto('/world');
  await expect(chart(page)).toBeVisible();
  await expect(main.getByText('새로 발견')).toHaveCount(0);
});

test('looking at the monsters alone does not make the news of the map go away', async ({ page }) => {
  await newcomer(page.request, 'mapk');
  await post(page.request, '/api/knowledge/seen');
  await learn(page, { 'town:f1-horunka:place': 1, 'monster:frenzyBoar:sighted': 1 });
  await page.goto('/bestiary');
  await expect(page.getByRole('region', { name: '프렌지 보어', exact: true })).toBeVisible();
  await gotoNav(page, '퀘스트');
  await expect(page).toHaveURL(/quests/);
  await page.goto('/knowledge');
  await expect(page.getByRole('main').getByRole('link', { name: '호른카 마을', exact: true })).toBeVisible();
});
