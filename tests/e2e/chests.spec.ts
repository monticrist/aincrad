import { expect, test, type Page } from '@playwright/test';
import { sidewaysScroll } from './fixtures.ts';
import { hunt, newcomer, post } from './people.ts';

/** Chests (A68): what the map shows of them, and the decision about a sealed one. The rules are tested in apps/server/test/chests.api.test.ts. */
const shot = (page: Page, name: string, project: string) => page.screenshot({ path: `test-results/screens/${project}/${name}.png` });
const whole = (area: string) => Object.fromEntries([[`map:${area}:visited`, 1], ...Array.from({ length: 40 }, (_, i) => [`map:${area}:${i % 8}.${Math.floor(i / 8)}`, 3])]);
const KEEP = 'f1-fallen-keep';

test('a chest shows on the map with its cell, and a sealed one waits for a decision', async ({ page }, info) => {
  await newcomer(page.request, 'chest');
  await post(page.request, '/api/dev/character', { level: 8, items: { healingPotion: 10 } });
  await post(page.request, '/api/dev/knowledge', { counts: whole(KEEP) });
  await hunt(page.request, KEEP);
  await page.goto('/');
  const waiting = page.locator('#waiting').getByRole('listitem').filter({ hasText: '성채 문장이 찍힌 상자' });
  await expect(waiting).toContainText('봉인된 상자를 찾았습니다');
  await waiting.getByRole('link', { name: '정하기' }).click();

  const ground = page.getByRole('region', { name: '무너진 성채터', exact: true });
  const chests = ground.locator('.kn-chests').getByRole('listitem'), sealed = chests.filter({ hasText: '성채 문장이 찍힌 상자' });
  await expect(chests).toHaveCount(2);
  await expect(ground.locator('.map-chest')).toHaveCount(2);
  await expect(sealed).toContainText('봉인됨 · 정하지 않음');
  await sealed.scrollIntoViewIfNeeded();
  await shot(page, 'chest-ground', info.project.name);
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);

  await sealed.getByRole('button', { name: '열러 가기' }).click();
  const ask = page.getByRole('dialog', { name: '봉인된 상자를 엽니다' });
  await expect(ask).toContainText('함께 사냥하는 인원보다 1마리 많이');
  await expect(ask).toContainText('지금 혼자이니 2마리입니다.');
  await expect(ask).toContainText('사망은 되돌릴 수 없습니다');
  await expect(ask.getByRole('button', { name: '취소' })).toBeFocused();
  await shot(page, 'chest-ask', info.project.name);
  await ask.getByRole('button', { name: '취소' }).click();
  await expect(sealed).toContainText('정하지 않음');

  await sealed.getByRole('button', { name: '열러 가기' }).click();
  await ask.getByRole('button', { name: '위험을 이해하고 열러 가기' }).click();
  await expect(sealed).toContainText('열러 가는 중');
  await sealed.getByRole('button', { name: '그만두기' }).click();
  await expect(sealed).toContainText('두고 옴');
  await page.goto('/');
  await expect(page.locator('#waiting')).toBeVisible();
  await expect(page.locator('#waiting')).not.toContainText('성채 문장이 찍힌 상자');
});

test('an open chest keeps what was written in it', async ({ page }, info) => {
  await newcomer(page.request, 'opened');
  // strong enough that how the hunt goes is not the subject
  await post(page.request, '/api/dev/character', { level: 30, items: { healingPotion: 30 } });
  await post(page.request, '/api/dev/knowledge', { counts: whole('f1-west-field') });
  await hunt(page.request, 'f1-west-field');
  await post(page.request, '/api/dev/advance', { minutes: 60, rngState: 4242 });
  for (let i = 0; i < 5; i++) await post(page.request, '/api/dev/advance', { minutes: 60 });
  await page.goto('/world#map-f1-west-field');
  const ground = page.getByRole('region', { name: '시작의 도시 서쪽 평원', exact: true });
  const chest = ground.locator('.kn-chests').getByRole('listitem');
  // beside the map it stands there; under it, on a narrow page, one line says that it is open
  const line = ground.getByRole('button', { name: '상자 1개 · 모두 열었음' });
  await expect(chest.or(line)).toBeVisible();
  if (await line.isVisible()) { await expect(chest).toHaveCount(0); await line.click(); }
  await expect(chest).toContainText('홀로 선 나무 밑의 상자');
  await expect(chest).toContainText('열었음');
  await expect(chest).toContainText('뒤에 오는 사람은 이걸 마시고 걸어라');
  await chest.scrollIntoViewIfNeeded();
  await shot(page, 'chest-open', info.project.name);
});
