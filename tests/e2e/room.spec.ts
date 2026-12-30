import { expect, test } from '@playwright/test';
import { sidewaysScroll } from './fixtures.ts';
import { newcomer } from './people.ts';

/** The room one stays in while nothing else goes on (A74). */
test('at rest one is seen in one\'s room, and every thing in it says how it came there', async ({ page }, info) => {
  const shot = (name: string) => page.screenshot({ path: `test-results/screens/${info.project.name}/${name}.png` });
  await newcomer(page.request, 'Room');
  await page.goto('/');
  const now = page.getByRole('region', { name: '현재 활동' }).or(page.locator('#activity'));
  await expect(page.getByText('여관 다락방에서 쉬는 중')).toBeVisible();
  await expect(page.locator('.room-line')).toContainText('짐은 아직 가방 하나뿐이다.');
  await expect(page.locator('.room-things')).toHaveCount(0);
  await expect(now.first().getByRole('link', { name: '사냥터 고르기' })).toBeInViewport({ ratio: 1 });
  await page.clock.setFixedTime(new Date(2026, 11, 31, 22));
  await page.waitForTimeout(200);
  await shot('room-empty');

  // a full life: what the server sends once all of it has happened
  const real = await (await page.request.get('/api/room')).json();
  const thing = (kind: string, n: number, nameKo: string, textKo: string) => ({ kind, n, nameKo, textKo });
  const things = [
    thing('notes', 7, '이야기 쪽지', '끝까지 본 이야기 7편. 마지막은 「서문을 나간 아이」, 업고 돌아왔다.'), thing('plan', 1, '작전 사본', '공략 회의에서 접어 온 종이.'),
    thing('map', 5, '핀 꽂은 지도', '내 발로 찾아간 마을 5곳에 핀을 꽂았다. 마지막 핀은 톨바나.'), thing('chest', 3, '빈 상자', '낙석 틈의 상자. 모두 3개를 열었고, 버리기 아까워 들고 왔다.'),
    thing('stone', 2, '바위 조각', '맨손으로 깬 바위의 2겹째 조각.'), thing('horn', 4, '우두머리의 뿔', '쓰러뜨린 우두머리 4마리. 마지막은 프렌지 보어.'), thing('banner', 1, '찢어진 깃발', '제1층 보스 앞에 들고 섰던 깃발.'),
    thing('candle', 1, '타다 남은 초', '레이드 전날 밤에 켰던 초.'), thing('poster', 2, '끝난 벽보', '여럿이 함께 넘긴 일 2건.'), thing('cup', 3, '짝 안 맞는 잔', '밤늦도록 이야기를 들려준 사람이 두고 간 잔. 바렌, 리안, 미오.'),
    thing('ribbon', 1, '케이크 리본', '혼자 다 먹은 케이크의 리본.'), thing('plate', 2, '이름 새긴 나무판', '여울, 서리. 먼저 간 사람의 이름이다.'),
  ];
  let look = 'attic';
  await page.clock.setFixedTime(new Date(2026, 11, 31, 13));
  await page.route('**/api/room', (r) => r.fulfill({ json: { ...real, look, things } }));
  await page.reload();
  await expect(page.locator('.room-things button')).toHaveCount(things.length);
  await expect(page.getByRole('link', { name: '사냥터 고르기' })).toBeInViewport({ ratio: 1 });
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
  await shot('room-full');
  const cup = page.getByRole('button', { name: /짝 안 맞는 잔/ });
  await cup.click();
  await expect(cup).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.room-line')).toContainText('바렌, 리안, 미오');
  await page.waitForTimeout(500);
  await shot('room-thing');
  await cup.click();
  await expect(page.locator('.room-line')).toContainText('천장이 낮아서');
  // the picture answers to the finger as well: somewhere in it there is the notice board
  const scene = page.locator('#activity canvas'), box = (await scene.boundingBox())!;
  await scene.click({ position: { x: box.width / 2 + 14 * Math.max(box.width / 470, box.height / 235), y: box.height * 0.47 - 41 * Math.max(box.width / 470, box.height / 235) } });
  await expect(page.locator('.room-line')).toContainText('끝까지 본 이야기 7편');

  // training is one step away, folded under it
  await expect(page.getByRole('button', { name: '훈련 시작' })).toHaveCount(0);
  await page.getByRole('button', { name: /훈련장에서 단련/ }).click();
  await expect(page.getByRole('button', { name: '훈련 시작' })).toBeVisible();

  // the other rooms, and the hours in their windows
  if (info.project.name === 'desktop-1366') for (const [i, other] of ['loft', 'stone', 'farm', 'water', 'tree', 'inn'].entries()) {
    look = other;
    await page.clock.setFixedTime(new Date(2026, 11, 31, [13, 13, 18, 18, 13, 22][i]));
    await page.reload();
    await expect(page.locator('.room-things button')).toHaveCount(things.length);
    await scene.screenshot({ path: `test-results/screens/${info.project.name}/room-${look}.png` });
  }
});
