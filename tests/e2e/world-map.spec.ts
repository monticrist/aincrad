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

/** names that lie on each other or run off the chart */
const crossed = (page: Page) => chart(page).evaluate((el) => {
  const inside = el.getBoundingClientRect();
  const all = [...el.querySelectorAll('.chart-place')].map((p) => ({ name: p.querySelector('.chart-name')!.textContent, parts: [...p.children].map((c) => c.getBoundingClientRect()) }));
  const cut = all.filter((p) => p.parts.some((r) => r.left < inside.left - 8 || r.right > inside.right + 8 || r.top < inside.top - 1 || r.bottom > inside.bottom + 1)).map((p) => `${p.name} leaves the chart`);
  return [...cut, ...all.flatMap((a, i) => all.slice(i + 1).filter((b) => a.parts.some((r) => b.parts.some((q) =>
    Math.min(r.right, q.right) - Math.max(r.left, q.left) > 2 && Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top) > 2))).map((b) => `${a.name} × ${b.name}`))];
});

test('a floor one knows all of: every place has room for its name, and opens', async ({ page }, info) => {
  await newcomer(page.request, 'mapa');
  await learn(page, Object.assign({}, ...GROUNDS.map((id, i) => ({ [`map:${id}:visited`]: 1, ...cells(id, 40 - i * 2) })), ...TOWNS.map((id) => ({ [id]: 1 }))));
  await page.goto('/world');
  await expect(chart(page).getByRole('button')).toHaveCount(21);
  await shot(page, 'map-floor', info.project.name);
  expect(await crossed(page)).toEqual([]);
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);

  for (const town of ['호른카 마을', '라젤 마을', '메다이 마을', '갈밭나루', '등잔골', '톨바나']) {
    await chart(page).getByRole('button', { name: new RegExp(`^${town}`) }).click();
    await expect(chart(page).getByRole('button', { name: new RegExp(`^${town}`) })).toHaveAttribute('aria-pressed', 'true');
    expect(await crossed(page), `with ${town} open`).toEqual([]);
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

test('the bestiary and the archive show a floor at a time, and a link finds its entry on any of them', async ({ page }) => {
  await newcomer(page.request, 'mapf');
  const floors = page.getByRole('group', { name: '볼 층' }), entry = (name: string) => page.getByRole('heading', { name: new RegExp(`^${name}`) });
  const met = (id: string, area: string) => ({ [`monster:${id}:sighted`]: 1, [`monster:${id}:habitat:${area}`]: 1 });
  await learn(page, met('frenzyBoar', 'f1-west-field'));
  for (const path of ['/bestiary', '/knowledge?view=all']) {
    await page.goto(path);
    await expect(page.getByRole('main').getByText('프렌지 보어').first()).toBeVisible();
    await expect(floors, 'with one floor there is nothing to choose').toHaveCount(0);
  }
  // one met a floor up, one only heard of, and the boss of this floor, whom its raid page names to whoever has seen it
  await learn(page, { ...met('tremblingCow', 'f2-savanna'), 'monster:treantSapling:sighted': 1, 'monster:koboldLord:sighted': 1 });
  await page.goto('/bestiary');
  await expect(floors.getByRole('button')).toHaveText(['제1층', '제2층', '서식지 모름']);
  await expect(floors.getByRole('button', { pressed: true })).toHaveText('제1층');
  for (const name of ['프렌지 보어', '일루팡 더 코볼트 로드']) await expect(entry(name)).toBeVisible();
  await expect(entry('트렘블링 카우')).toHaveCount(0);
  await floors.getByRole('button', { name: '제2층' }).click();
  await expect(entry('트렘블링 카우')).toBeVisible();
  await expect(entry('프렌지 보어')).toHaveCount(0);
  await floors.getByRole('button', { name: '서식지 모름' }).click();
  await expect(entry('트렌트 새플링')).toBeVisible();
  await page.goto('/bestiary#monster-tremblingCow');
  await expect(floors.getByRole('button', { pressed: true })).toHaveText('제2층');
  await expect(page.getByRole('region', { name: '트렘블링 카우', exact: true })).toBeVisible();

  await page.goto('/knowledge?view=all');
  const list = page.getByRole('region', { name: '몬스터 지식', exact: true });
  await expect(list).toContainText('프렌지 보어');
  await expect(list).not.toContainText('트렘블링 카우');
  await floors.getByRole('button', { name: '제2층' }).click();
  await expect(list).toContainText('트렘블링 카우');
  await expect(page.getByRole('region', { name: '이야기', exact: true })).toBeVisible();
});

// the floors above are wide since A54, A59 and A60; what lies on them is told by their ids alone here
for (const { floor, grounds, towns, open } of [
  { floor: 2, grounds: ['savanna', 'ledge-wood', 'east-crags', 'horn-gorge', 'labyrinth'], towns: ['marome', 'taran'], open: ['울바스', '마로메', '타란'] },
  { floor: 3, grounds: ['mist', 'thicket', 'goat-ridge', 'breathing-marsh', 'labyrinth'], towns: ['kiln-hollow', 'dessel'], open: ['줌푸트', '숯막골', '데셀'] },
  { floor: 4, grounds: ['bear-wood', 'sunken', 'otter-rapids', 'crescent-lake', 'labyrinth'], towns: ['sluice-dell', 'usco'], open: ['로비아', '수문골', '우스코'] },
  { floor: 5, grounds: ['undercity', 'stone-hall', 'root-stairs', 'niche-lane', 'labyrinth'], towns: ['moss-wall', 'mananarena'], open: ['카를루인', '이끼담', '마나레나'] },
]) {
  test(`floor ${floor}, all of it known: every place has room for its name`, async ({ page }, info) => {
    await newcomer(page.request, `map${'abcdef'[floor]}x`);
    await post(page.request, '/api/dev/floor', { frontier: floor });
    await post(page.request, '/api/travel', { floor });
    await learn(page, Object.assign({}, ...grounds.map((id, i) => ({ [`map:f${floor}-${id}:visited`]: 1, ...cells(`f${floor}-${id}`, 40 - i * 4) })), ...towns.map((id) => ({ [`town:f${floor}-${id}:place`]: 1 }))));
    await page.goto('/world');
    await expect(chart(page).getByRole('button')).toHaveCount(grounds.length + towns.length + 1);
    await shot(page, `map-floor-${floor}`, info.project.name);
    expect(await crossed(page)).toEqual([]);
    for (const town of open) {
      await chart(page).getByRole('button', { name: new RegExp(`^${town}`) }).click();
      await expect(page.getByRole('region', { name: town, exact: true })).toBeVisible();
      expect(await crossed(page), `with ${town} open`).toEqual([]);
    }
    expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
    await post(page.request, '/api/dev/floor', { frontier: 1 });
  });
}
