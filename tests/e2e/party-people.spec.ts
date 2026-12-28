import { expect, test, type Browser, type Page } from '@playwright/test';
import { openEntry, openMembers, openView, sidewaysScroll } from './fixtures.ts';
import { hunt, newcomer, post } from './people.ts';

/**
 * Players finding each other, each in a window of their own (A56), and companions as people one gets to know (A53).
 * Everything the players do here they do on the page; only what is not the subject goes through the API.
 */
async function person(browser: Browser, name: string) {
  const { viewport, baseURL } = test.info().project.use;
  const ctx = await browser.newContext({ baseURL, viewport, locale: 'ko-KR' });
  const page = await ctx.newPage();
  return { page, name: await newcomer(page.request, name), api: page.request, close: () => ctx.close() };
}
const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/party-people/${test.info().project.name}-${name}.png` });
const region = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const row = (page: Page, where: string, text: string) => region(page, where).getByRole('listitem').filter({ hasText: text });

test('three players: a notice, a question, an invitation, a new leader', async ({ browser }) => {
  test.setTimeout(150_000);
  const [lead, asker, guest] = await Promise.all(['leada', 'asker', 'guest'].map((n) => person(browser, n))) as [Awaited<ReturnType<typeof person>>, Awaited<ReturnType<typeof person>>, Awaited<ReturnType<typeof person>>];
  const title = `조 ${lead.name.slice(-5)}`;

  // a party that wants to be asked
  await lead.page.goto('/party');
  const create = region(lead.page, '파티 만들기');
  await create.getByLabel('파티 이름').fill(title);
  await create.getByLabel('목적').selectOption({ label: '레이드 준비' });
  await create.getByLabel('들어오는 방법').selectOption({ label: '신청을 보고 정함' });
  await create.getByRole('button', { name: '파티 만들기' }).click();
  await expect(lead.page.getByText('파티를 만들었습니다.')).toBeVisible();
  await openView(lead.page, '사람 모으기');
  await openEntry(lead.page, '모집 공고');
  const notice = region(lead.page, '모집 공고');
  await notice.getByLabel('최소 레벨').selectOption({ label: 'Lv 3 이상' });
  await notice.getByLabel('모이는 사냥터').selectOption({ label: '시작의 도시 서쪽 평원' });
  await notice.getByRole('checkbox', { name: '방패병' }).check();
  await notice.getByRole('button', { name: '공고 바꾸기' }).click();
  await expect(lead.page.getByText('공고를 바꿨습니다.')).toBeVisible();
  await shot(lead.page, 'notice');

  // found by floor and purpose, with everything one wants to know before asking
  await asker.page.goto('/party');
  const mine = row(asker.page, '사람을 찾는 파티', title);
  await expect(mine).toContainText('레이드 준비');
  await expect(mine).toContainText('Lv 3 이상');
  await expect(mine).toContainText('찾는 역할 · 방패병');
  await expect(mine).toContainText('시작의 도시 서쪽 평원');
  await region(asker.page, '사람을 찾는 파티').getByLabel('목적').selectOption({ label: '탐색 · 이야기' });
  await expect(mine).toHaveCount(0);
  await region(asker.page, '사람을 찾는 파티').getByLabel('목적').selectOption({ label: '모두' });
  await region(asker.page, '사람을 찾는 파티').getByRole('radiogroup').getByText('방패병').click();
  await shot(asker.page, 'find');
  await mine.getByRole('button', { name: '신청하기' }).click();
  await expect(asker.page.getByText('신청을 보냈습니다.', { exact: false })).toBeVisible();
  await expect(mine.getByText('답을 기다리는 중')).toBeVisible();
  expect(await sidewaysScroll(asker.page)).toBeLessThanOrEqual(0);

  // the leader hears of it without a reload, wherever they are in the game
  await expect(lead.page.getByLabel(/답을 기다리는 신청·초대 1건/).locator('visible=true').first()).toBeVisible({ timeout: 25_000 });
  const asked = row(lead.page, '들어오려는 사람', asker.name);
  await expect(asked).toContainText('방패병');
  await shot(lead.page, 'asked');
  await asked.getByRole('button', { name: '수락' }).click();
  await expect(lead.page.getByText(new RegExp(`${asker.name}.*파티에 들어왔습니다`))).toBeVisible();

  // somebody who wants to be found, and is
  await guest.page.goto('/party');
  await region(guest.page, '사람을 찾는 파티').getByRole('button', { name: '알리기' }).click();
  await expect(guest.page.getByText('공격수 · 사냥 파티를 찾는 중')).toBeVisible();
  await openEntry(lead.page, '초대하기');
  const seeker = region(lead.page, '초대하기').getByRole('listitem').filter({ hasText: guest.name });
  await seeker.getByRole('button', { name: '초대' }).click({ timeout: 25_000 });
  await expect(lead.page.getByText(`${guest.name}에게 초대를 보냈습니다.`)).toBeVisible();
  await shot(lead.page, 'invite');
  const letter = row(guest.page, '나에게 온 초대', title);
  await expect(letter).toBeVisible({ timeout: 25_000 });
  await shot(guest.page, 'letter');
  await letter.getByRole('button', { name: '수락' }).click();
  await expect(guest.page.getByText('파티에 들어갔습니다.')).toBeVisible();

  // where the others are
  await hunt(asker.api, 'f1-west-field');
  await openMembers(lead.page);
  await expect(lead.page.getByText('시작의 도시 서쪽 평원에서 사냥 중')).toBeVisible({ timeout: 25_000 });
  await shot(lead.page, 'members');

  // the lead goes on by hand, then by itself
  const member = (page: Page, name: string) => page.locator('.pt-member').filter({ hasText: name });
  await member(lead.page, asker.name).getByRole('button', { name: '파티장 넘기기' }).click();
  await lead.page.getByRole('dialog').getByRole('button', { name: '파티장 넘기기' }).click();
  await expect(member(lead.page, asker.name).getByText('파티장', { exact: true })).toBeVisible();
  await expect(lead.page.getByRole('button', { name: '파티장 넘기기' })).toHaveCount(0);
  await asker.page.goto('/party');
  await asker.page.getByRole('button', { name: '파티 나가기' }).click();
  await expect(asker.page.getByRole('dialog')).toContainText(`${lead.name}에게 넘어가고`);
  await shot(asker.page, 'leave');
  await asker.page.getByRole('dialog').getByRole('button', { name: '파티 나가기' }).click();
  await expect(asker.page.getByText('파티를 나왔습니다.')).toBeVisible();
  await openMembers(guest.page);
  await expect(member(guest.page, lead.name).getByText('파티장', { exact: true })).toBeVisible({ timeout: 25_000 });
  await expect(member(guest.page, asker.name)).toHaveCount(0);
  await Promise.all([lead, asker, guest].map((p) => p.close()));
});

test('a companion is a stranger until one has gone out with them', async ({ browser }) => {
  test.setTimeout(90_000);
  const me = await person(browser, 'hirer');
  await post(me.api, '/api/party', { name: `고용 ${me.name.slice(-5)}`, role: 'striker' });
  await me.page.goto('/party?view=hire');
  const people = region(me.page, 'NPC 모험가 고용');
  await openEntry(me.page, '하린');
  const harin = people.getByRole('listitem').filter({ hasText: '하린' }).first();
  await expect(harin).toContainText(/Lv \d+~\d+쯤/);
  await expect(harin).toContainText('시작의 도시 사람');
  await expect(harin).toContainText('정확한 레벨과 능력은 모릅니다');
  await shot(me.page, 'stranger');
  // people of towns one has not found are not in the page at all
  expect(await me.page.content()).not.toMatch(/브람|npc-t-/);
  await harin.getByRole('button', { name: '고용', exact: true }).click();
  await expect(me.page.getByText('모험가를 고용했습니다.')).toBeVisible();
  await expect(harin).not.toContainText('쯤');
  await expect(harin).toContainText('이 사람은 함께 자라지 않습니다');
  await shot(me.page, 'known');
  expect(await sidewaysScroll(me.page)).toBeLessThanOrEqual(0);
  await me.page.reload();
  await expect(harin).not.toContainText('쯤');
  await me.close();
});
