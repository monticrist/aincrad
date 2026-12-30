import { expect, test } from '@playwright/test';
import type { RaidEveView } from '../../packages/shared/src/index.ts';
import { sidewaysScroll } from './fixtures.ts';
import { bookSoon, fullParty, get, newcomer, post } from './people.ts';

/** The night before a raid sets out (A71). */
test('on the eve of a raid one sits by the fire, hears the others, leaves a line, and finds it again afterwards', async ({ page, playwright, baseURL }, info) => {
  test.setTimeout(120_000);
  const shot = (name: string, fullPage = true) => page.screenshot({ path: `test-results/screens/${info.project.name}/${name}.png`, fullPage });
  const noOverflow = async () => expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
  const api = page.request, name = await newcomer(api, 'eve');
  await post(api, '/api/dev/character', { level: 10, items: { healingPotion: 10 }, stories: ['f1-strategy', 'f1-medicine'] });
  await fullParty(api, `${name} 파티`);
  await post(api, '/api/raid', { name: `${name} 공략대` });
  const { raid } = await get(api, '/api/raid');
  // somebody else's party comes along, and so does a town
  const friend = await playwright.request.newContext({ baseURL }), friendName = await newcomer(friend, 'pal');
  await post(friend, '/api/dev/character', { level: 10, items: { healingPotion: 10 } });
  await post(friend, '/api/party', { name: '새벽을 기다리는 일행', role: 'tank' });
  await post(friend, `/api/raid/${raid.id}/join`);
  await post(api, '/api/raid/town', { town: 'f1-horunka', along: true });

  // no hour, no eve
  await page.goto('/raid');
  await expect(page.getByRole('tab', { name: '편성' })).toBeVisible();
  await expect(page.getByRole('tab', { name: '전야' })).toHaveCount(0);

  await bookSoon(api);

  // the front page calls one to the fire
  await page.goto('/');
  await expect(page.getByText('레이드 출발 전야입니다. 함께 갈 사람들이 불가에 모였습니다.')).toBeVisible();
  await page.getByRole('link', { name: '불가로' }).click();
  const eve = page.getByRole('region', { name: '출발 전야' }), fire = eve.getByRole('region', { name: `${name} 파티` });
  await expect(fire).toContainText('바렌');
  await expect(fire).toContainText('맞는 건 내가 할게.');
  await expect(eve.getByRole('img', { name: new RegExp(`${name} 파티의 모닥불에 6명.*멀리 불 2개`) })).toBeVisible();
  await noOverflow();
  // only what is true of one is there to say; in one column the lines unfold under one's own name
  const wide = page.viewportSize()!.width >= 1024;
  await shot('eve-first', false);
  if (!wide) await eve.getByRole('button', { name: '한마디 남기기' }).click();
  await expect(eve.getByRole('button', { name: '다 같이 들어가서, 다 같이 나오자.' })).toBeVisible();
  await expect(eve.getByRole('button', { name: '저 문은 한 번 열어 봤어.' })).toHaveCount(0);
  if (!wide) await shot('eve-lines', false);

  const words = '무서워. 그래도 같이 갈게.', line = eve.getByRole('button', { name: words });
  await line.click();
  await expect(fire.locator('[data-me]')).toContainText(words);
  if (wide) await expect(line).toHaveAttribute('aria-pressed', 'true');
  else await expect(line).toHaveCount(0);
  await expect(fire.locator('[data-me]')).toBeInViewport();
  await shot('eve-said', false);

  // one walks along to the others
  await post(friend, '/api/raid/words', { line: 'sky' });
  await page.reload();
  await eve.getByRole('button', { name: '다음 불가' }).click();
  const other = eve.getByRole('region', { name: '새벽을 기다리는 일행' });
  await expect(other).toContainText(friendName);
  await expect(other).toContainText('문이 열리면 위층 하늘부터 볼래.');
  await eve.getByRole('button', { name: '다음 불가' }).click();
  await expect(eve.getByRole('region', { name: '호른카 마을 사람들' })).toContainText('함께 온 사람');
  await noOverflow();
  await shot('eve-town', false);
  await eve.getByRole('button', { name: '다음 불가' }).click();
  await expect(fire).toBeVisible();

  // what was said is heard, so the front page calls no more
  await page.goto('/');
  await expect(page.getByRole('link', { name: '준비 보기' })).toBeVisible();
  await expect(page.getByRole('link', { name: '불가로' })).toHaveCount(0);

  // afterwards the report says it again; whether one lived to read it is not what is looked at here
  const alive = await get(api, '/api/dashboard');
  const { battleId } = await post(api, '/api/dev/raid-depart');
  for (const seconds of [600, 180]) await post(api, '/api/dev/battle-advance', { battleId, seconds });
  if ((await get(api, '/api/dashboard')).death) {
    await page.goto('/');
    await expect(page.getByRole('figure', { name: '떠나기 전에 남긴 말' })).toContainText(words);
    await noOverflow();
    await shot('eve-death', false);
  }
  await page.route('**/api/dashboard*', (r) => r.fulfill({ json: { ...alive, departure: null } }));
  await page.goto(`/battle/${battleId}`);
  const kept = page.getByRole('region', { name: '떠나기 전에 한 말' });
  await expect(kept).toContainText(words);
  await expect(kept).toContainText('문이 열리면 위층 하늘부터 볼래.');
  await kept.scrollIntoViewIfNeeded();
  await noOverflow();
  await shot('eve-report', false);
  await friend.dispose();
});

test('eight fires are no longer a page than one, and whoever is missing is remembered at one\'s own', async ({ page }, info) => {
  test.setTimeout(60_000);
  const api = page.request, name = await newcomer(api, 'eves');
  await post(api, '/api/dev/character', { level: 10, items: { healingPotion: 10 }, stories: ['f1-strategy'] });
  await fullParty(api, `${name} 파티`);
  await post(api, '/api/raid', { name: `${name} 공략대` });
  const lines = ['돌아와서 마저 이야기하자.', '문이 열리면 위층 하늘부터 볼래.', '무서워. 그래도 같이 갈게.', '(말없이 장작을 하나 더 넣었다)', null, '보스는 처음이야. 옆에 있어 줘.'];
  await page.route('**/api/raid', async (route) => {
    const response = await route.fetch(), body = await response.json();
    const people = (f: number) => lines.map((saidKo, i) => ({ nameKo: f + i ? `Wanderer${f}${i}` : name, isMe: f + i === 0, saidKo: f + i ? saidKo : null }));
    const eve: RaidEveView = {
      fires: Array.from({ length: 8 }, (_, f) => ({ id: `p${f}`, name: f ? `새벽을 기다리는 일행 ${f}` : `${name} 파티`, isMine: f === 0, people: people(f) })),
      lines: ['다 같이 들어가서, 다 같이 나오자.', '저 문은 한 번 열어 봤어. 이번에는 지나가자.', '먼저 간 사람이 있어. 그 몫까지 걷고 올게.', ...lines.slice(0, 4)].map((textKo, i) => ({ id: `l${i}`, textKo: textKo! })),
      mine: null, missing: [{ name: 'Evelyn', saidKo: '마을 사람들까지 와 줬어. 다 같이 데리고 돌아가야지.' }, { name: 'Marrow', saidKo: null }],
    };
    await route.fulfill({ response, json: { ...body, raid: { ...body.raid, eve } } });
  });
  await page.goto('/raid');
  const eve = page.getByRole('region', { name: '출발 전야' });
  await expect(eve).toContainText('불 8개 · 48명');
  await expect(eve).toContainText('지난번에 함께 앉았던 사람');
  await expect(eve).toContainText('Marrow아무 말도 남기지 않았습니다.');
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
  const { width, height } = page.viewportSize()!, tall = await page.evaluate(() => document.documentElement.scrollHeight);
  expect(tall, 'height of the page').toBeLessThanOrEqual(height * (width >= 1024 ? 1.15 : 3));
  await page.screenshot({ path: `test-results/screens/${info.project.name}/eve-full.png`, fullPage: true });
  await post(api, '/api/raid/leave');
});
