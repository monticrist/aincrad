import { expect, test, type Page } from '@playwright/test';
import { NPC_ADVENTURERS, TALES } from '../../packages/game-data/src/index.ts';
import { fullParty, home, hunt, newcomer, post } from './people.ts';

/**
 * An evening at the inn after a hunt with companions (A73): supper, one who stays up, and what one says to them. The rules are
 * tested in apps/server/test/evening.api.test.ts.
 */
const shot = (page: Page, project: string, name: string) => page.screenshot({ path: `test-results/screens/${project}/${name}.png` });
const oneScreen = async (page: Page, project: string) => {
  const { tall, wide, h, w } = await page.evaluate(() => ({ tall: document.documentElement.scrollHeight, wide: document.documentElement.scrollWidth, h: innerHeight, w: innerWidth }));
  expect(wide, 'nothing sticks out at the side').toBeLessThanOrEqual(w);
  expect(tall / h, 'how many screens it takes').toBeLessThanOrEqual(project.startsWith('desktop') ? 1.01 : 3);
};
const TEAM = NPC_ADVENTURERS.slice(0, 5);
const settled = (page: Page) => page.waitForTimeout(900);

/** Out with five companions for two hours; how the hunt goes is not the subject, so the character is far stronger than the ground. */
async function outWithFive(page: Page, tag: string, told: Record<string, number> = {}) {
  const api = page.request;
  await newcomer(api, tag);
  await post(api, '/api/dev/character', { level: 30, items: { healingPotion: 40 } });
  if (Object.keys(told).length) await post(api, '/api/dev/knowledge', { counts: told });
  await fullParty(api, '저녁 파티');
  await hunt(api, 'f1-west-field');
  await post(api, '/api/dev/advance', { minutes: 60, rngState: 4242 });
  await post(api, '/api/dev/advance', { minutes: 60 });
}

test('back from a hunt the companions sit at the inn, and one of them stays up', async ({ page }, info) => {
  const p = info.project.name;
  await outWithFive(page, 'evena');
  // out there one is told that somebody has something to say
  await page.goto('/hunting');
  await expect(page.getByText(/할 말이 있어 보입니다\. 마을로 돌아가면/)).toBeVisible();
  await shot(page, p, 'evening-road');
  await home(page.request);

  await page.goto('/');
  const waits = page.locator('#waiting').getByRole('listitem').filter({ hasText: '저녁상이 차려졌습니다' });
  await expect(waits).toContainText('동료 5명');
  await waits.getByRole('link', { name: '앉기' }).click();
  await expect(page.getByRole('heading', { level: 1, name: '여관의 저녁' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: '저녁 식탁' })).toBeVisible();
  await expect(page.locator('#evening .eve-said')).toHaveCount(3);
  for (const n of TEAM) await expect(page.locator('#evening-table')).toContainText(n.nameKo);
  // what they have to tell is not in the page before it is told
  const html = await page.content();
  for (const n of TEAM) for (const part of TALES[n.id]!.parts) expect(html).not.toContain(part.titleKo);
  await settled(page);
  await oneScreen(page, p);
  await shot(page, p, 'evening-table');

  await page.getByRole('button', { name: '더 앉아 있기' }).click();
  const title = page.locator('#evening h2');
  await expect(title).toBeFocused();
  const heading = (await title.textContent())!;
  expect(TEAM.some((n) => TALES[n.id]!.parts[0]!.titleKo === heading), heading).toBe(true);
  await settled(page);
  await oneScreen(page, p);
  await shot(page, p, 'evening-tale');

  // it is still there after a look elsewhere, and once one gets up nothing waits any more
  await page.reload();
  await expect(title).toHaveText(heading);
  await page.getByRole('link', { name: '자리에서 일어나기' }).click();
  await expect(page.locator('#waiting')).toBeVisible();
  await expect(page.locator('#waiting')).not.toContainText('저녁상');
  await expect(page.getByText(`의 이야기를 들음 · 「${heading}」`).first()).toBeVisible();
});

test('the last part asks something, and what was told stays on the card of whoever told it', async ({ page }, info) => {
  const p = info.project.name, who = TEAM[0]!, tale = TALES[who.id]!;
  await outWithFive(page, 'evenb', { [`npc:${who.id}:tale:1`]: 1, [`npc:${who.id}:tale:2`]: 1, ...Object.fromEntries(TEAM.slice(1).flatMap((n) => [1, 2, 3].map((i) => [`npc:${n.id}:tale:${i}`, 1]))) });
  await home(page.request);
  await page.goto('/evening');
  await page.getByRole('button', { name: '더 앉아 있기' }).click();
  await expect(page.getByRole('heading', { level: 2, name: tale.parts[2]!.titleKo })).toBeVisible();
  const answers = page.locator('#evening-say').getByRole('button');
  await expect(answers).toHaveCount(3);
  expect(await page.content()).not.toContain(tale.answers[0]!.replyKo.slice(0, 20));
  await settled(page);
  await oneScreen(page, p);
  await shot(page, p, 'evening-ask');
  await answers.first().click();
  await expect(page.locator('#evening')).toContainText(tale.answers[0]!.replyKo);
  await expect(page.locator('#evening-before')).toContainText(tale.parts[0]!.titleKo);
  await oneScreen(page, p);
  await shot(page, p, 'evening-said');

  await page.goto(`/party#adv-${who.id}`);
  const card = page.getByRole('region', { name: '들은 이야기' });
  await expect(card.locator('summary')).toHaveText(tale.parts.map((x) => x.titleKo));
  await card.locator('summary').last().click();
  await expect(card).toContainText(tale.answers[0]!.replyKo);
  await card.scrollIntoViewIfNeeded();
  await shot(page, p, 'evening-card');
});

test('without companions there is no evening, and the page says how there could be', async ({ page }, info) => {
  await newcomer(page.request, 'evec');
  await page.goto('/evening');
  await expect(page.getByText('지금은 함께 앉을 저녁이 없습니다.')).toBeVisible();
  await page.getByRole('link', { name: '사냥터 고르기' }).click();
  await expect(page).toHaveURL(/\/hunting$/);
  await shot(page, info.project.name, 'evening-none');
});
