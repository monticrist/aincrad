import { expect, test, type Page } from '@playwright/test';
import { fullParty, newcomer, post } from './people.ts';

/**
 * The meeting before the first boss (A72): the floor's main quest ends in a scene of a few acts, the player says something or only
 * listens, and what was said stays in the town and comes back by the fire. What nobody has found out is not in it.
 */
const SECRETS = ['koboldLord', 'ruinKobold', '일루팡', '도약 내려찍기', '무기 교체'];
const noSecrets = async (page: Page, secrets = SECRETS) => { const html = await page.content(); for (const s of secrets) expect(html, s).not.toContain(s); };
const shot = (page: Page, project: string, name: string) => page.screenshot({ path: `test-results/screens/${project}/${name}.png` });

/** Brings a new character to the door of the meeting; `items` pay for the way of supplies. */
async function invited(page: Page, tag: string) {
  const api = page.request;
  await newcomer(page.request, tag);
  await post(api, '/api/dev/character', { level: 6, items: { healingPotion: 9 } });
  await post(api, '/api/quests/f1-strategy/accept');
  await post(api, '/api/quests/f1-strategy/advance');
  await post(api, '/api/quests/f1-strategy/advance', { branch: 'supply' });
}
const oneScreen = async (page: Page, project: string) => {
  const { tall, wide, h, w } = await page.evaluate(() => ({ tall: document.documentElement.scrollHeight, wide: document.documentElement.scrollWidth, h: innerHeight, w: innerWidth }));
  expect(wide, 'nothing sticks out at the side').toBeLessThanOrEqual(w);
  expect(tall / h, 'how many screens it takes').toBeLessThanOrEqual(project.startsWith('desktop') ? 1.01 : 3);
};

test('the meeting is played act by act, and what one says stays in the town', async ({ page }, info) => {
  const p = info.project.name;
  await invited(page, `meeta-${p}`);

  // the first page calls one there
  await page.goto('/');
  await page.locator('#waiting').getByRole('link', { name: '참석하기' }).click();
  await expect(page.getByRole('heading', { level: 1, name: '톨바나 공략 회의' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: '문을 찾은 이야기' })).toBeVisible();
  // the world is everybody's: other tests may have sent a raid in and lost it
  await expect(page.getByText(/그 뒤로 (저 문 안에 들어간 공략대는 아직 없습니다|공략대가 \d+번 들어갔습니다)/)).toBeVisible();
  await expect(page.getByText('사람들이 띄엄띄엄 앉아 있다.')).toBeVisible();
  await expect(page.locator('#meeting-benches')).toContainText('톨바나');
  await noSecrets(page);
  await oneScreen(page, p);
  await shot(page, p, 'meeting-door');

  await page.getByRole('button', { name: '계속 듣기' }).click();
  await expect(page.getByRole('heading', { level: 2, name: '아는 것과 모르는 것' })).toBeFocused();
  await expect(page.locator('#meeting')).toContainText('회복 포션이 놓여 있다');
  await expect(page.locator('#meeting-board')).toContainText('아직 아무것도 적혀 있지 않습니다.');
  await noSecrets(page);
  await shot(page, p, 'meeting-blank');

  await page.getByRole('button', { name: '계속 듣기' }).click();
  await expect(page.getByRole('heading', { level: 2, name: '모르는 것이 나오면' })).toBeVisible();
  await page.waitForTimeout(700);
  await oneScreen(page, p);
  await shot(page, p, 'meeting-apart');
  // one can go back to what was said before
  await page.getByRole('button', { name: '앞 이야기' }).click();
  await expect(page.getByRole('heading', { level: 2, name: '아는 것과 모르는 것' })).toBeVisible();
  await page.getByRole('button', { name: '계속 듣기' }).click();

  await page.getByRole('button', { name: '“옆에 앉은 사람 이름부터 물읍시다.”' }).click();
  await expect(page.getByRole('heading', { level: 2, name: '옆 사람의 이름' })).toBeVisible();
  await expect(page.locator('#meeting')).toContainText('옆에 앉은 사람 이름부터 물읍시다.');
  await expect(page.getByText('경험치 100')).toBeVisible();
  await page.waitForTimeout(700);
  await oneScreen(page, p);
  await shot(page, p, 'meeting-over');

  // it stays: on the page, in the town, and as the way to a raid
  await page.reload();
  await expect(page.getByRole('heading', { level: 2, name: '옆 사람의 이름' })).toBeVisible();
  const { towns } = await (await page.request.get('/api/hunting/areas')).json() as { towns: { id: string; traces?: string[] }[] };
  expect(towns.find((t) => t.id === 'f1-tolbana')?.traces ?? []).toContain('광장의 공략 지도 뒷면에 사람 이름이 빼곡히 적혀 있다.');
  await page.getByRole('link', { name: '공략대 꾸리러 가기' }).click();
  await expect(page).toHaveURL(/\/raid$/);
});

test('whoever only listens has been there as well; the board holds what the account knows and no more', async ({ page }, info) => {
  const p = info.project.name;
  await invited(page, `meetb-${p}`);
  await post(page.request, '/api/dev/knowledge', { counts: { 'monster:koboldLord:sighted': 1, 'monster:koboldLord:ability:lordCleave': 3, 'monster:koboldLord:ability:lordSweep': 1 } });
  await page.goto('/quests');
  await page.getByRole('link', { name: '회의에 참석하기' }).click();
  await page.getByRole('button', { name: '계속 듣기' }).click();
  await expect(page.locator('#meeting-board')).toContainText('전방 휩쓸기');
  await expect(page.locator('#meeting-board')).toContainText('회전 베기');
  await noSecrets(page, ['koboldLord', 'ruinKobold', '도약 내려찍기', '무기 교체', '수직 내려치기']);
  await page.waitForTimeout(1700);
  await shot(page, p, 'meeting-board');
  await page.getByRole('button', { name: '계속 듣기' }).click();
  await page.getByRole('button', { name: '듣기만 한다' }).click();
  await expect(page.getByRole('heading', { level: 2, name: '정해진 것' }).first()).toBeVisible();
  await expect(page.locator('#meeting')).toContainText('남을 사람은 불을 켜 둔다');
  await page.getByRole('link', { name: '퀘스트로 돌아가기' }).click();
  await expect(page.getByRole('link', { name: '회의에서 정한 것 보기' })).toBeVisible();
});

test('before the quest has got there, the page says what is missing', async ({ page }, info) => {
  await newcomer(page.request, `meetc-${info.project.name}`);
  await page.goto('/meeting');
  await expect(page.getByText('아직 회의가 열리지 않았습니다.')).toBeVisible();
});

test('the steps fill with those who stand by the player', async ({ page }, info) => {
  const p = info.project.name, api = page.request;
  await newcomer(api, `meetd-${p}`);
  await post(api, '/api/dev/character', {
    level: 8, items: { healingPotion: 9 }, stories: ['f1-runaway', 'f1-medicine', 'f1-grey-muzzle', 'f1-three-days', 'f1-post', 'f1-tally', 'f1-windmill', 'f1-witness'],
  });
  await fullParty(api, `계단조 ${p.slice(0, 6)}`);
  await post(api, '/api/quests/f1-strategy/accept');
  await post(api, '/api/quests/f1-strategy/advance');
  await post(api, '/api/quests/f1-strategy/advance', { branch: 'supply' });
  await page.goto('/meeting');
  await expect(page.getByText('돌계단이 사람으로 찼다.')).toBeVisible();
  await expect(page.locator('#meeting-benches li')).toHaveCount(8);
  await oneScreen(page, p);
  await page.waitForTimeout(400);
  await shot(page, p, 'meeting-full');
});
