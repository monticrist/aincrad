/**
 * How long, how full and how handy every page is, at the four sizes the design knows (docs/DESIGN.md, layout budget).
 *
 *   node --import tsx scripts/layout-report.mts --base http://localhost:5269 --out test-results/layout/after [--only hunting,party] [--size 1366]
 *
 * Needs a running web server with dev login on a database that may be filled (an in-memory one is best). It makes a
 * character on its first day and one with months behind it, opens every page with both, writes `report.json` and
 * `report.md`, and keeps two pictures of each: the first screen and the whole page.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium, request, type APIRequestContext, type Browser } from '@playwright/test';
import { fullParty, get, home, hunt, newcomer, post, veteran } from '../tests/e2e/people.ts';

const arg = (name: string, or: string) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? or : process.argv[i + 1]!; };
const BASE = arg('base', 'http://localhost:5269');
const OUT = arg('out', 'test-results/layout/now');
const ONLY = arg('only', '').split(',').filter(Boolean);
const WHO = arg('who', '').split(',').filter(Boolean);
const SIZES = [
  { name: '1920', width: 1920, height: 1080 }, { name: '1366', width: 1366, height: 768 },
  { name: '768', width: 768, height: 1024 }, { name: '390', width: 390, height: 844 },
].filter((s) => arg('size', s.name).split(',').includes(s.name));

/** Every page and what somebody most likely came there to do. Without a pattern it is a page to read. */
const PAGES: [name: string, path: string, act?: RegExp][] = [
  ['dashboard', '/', /^(이 성장 선택|성장 고르기|훈련 시작|사냥 준비|사냥하러 가기|사냥 화면|귀환 명령|활동 중단)$/],
  ['character', '/character', /^(이 성장 선택|성장 고르기)$/],
  ['hunting', '/hunting', /^(사냥 시작|귀환 명령)$/],
  ['report', '/hunting?view=report', /^(사냥 시작|귀환 명령)$/],
  ['doctrine', '/hunting#doctrine-swords', /^(사냥 시작|귀환 명령)$/],
  ['monsters', '/hunting?view=monsters', /^(사냥 시작|귀환 명령)$/],
  ['growth', '/character#growth', /^이 성장 선택$/],
  ['nature', '/character?view=nature'],
  ['understanding', '/character#familiarity'],
  ['mastery', '/character?view=mastery'],
  ['skills', '/skills', /단련하기$/],
  ['workshop', '/skills#workshop', /^(입문하기|작업 시작|장착하기|장착 해제)$/],
  ['equipment', '/equipment', /^(장착|해제)$/],
  ['inventory', '/inventory', /^(구입|장착|해제|판매)$/],
  ['shop', '/inventory#shop', /^구입$/],
  ['climb', '/climb', /레이드로 가기/],
  ['world', '/world'],
  ['quests', '/quests', /^(퀘스트 받기|완료 보고|의뢰 맡기|건네주기|맡기)$/],
  ['heard', '/quests?view=heard', /^(의뢰 맡기|따라가 보기)$/],
  ['errands', '/quests?view=errands', /^(건네주기|맡기)$/],
  ['board', '/quests?view=board'],
  ['bestiary', '/bestiary'],
  ['knowledge', '/knowledge'],
  ['effects', '/knowledge?view=effects'],
  ['archive', '/knowledge?view=all'],
  ['market', '/market', /^(입찰|경매 올리기)$/],
  ['info', '/market#info', /^(정보 구입|정보 올리기)$/],
  ['party', '/party', /^(파티 만들기|함께 사냥하러 가기)$/],
  ['hire', '/party#party-hire', /^(고용|함께 사냥하러 가기)$/],
  ['plans', '/party#npc-plan', /^(타임라인 적용|함께 사냥하러 가기)$/],
  ['tactics', '/party?view=tactics', /^(프리셋 적용|함께 사냥하러 가기)$/],
  ['raid', '/raid', /^(레이드 결성|파티로 참가|이 시각으로 예약|예약 취소)$/],
  ['booking', '/raid?view=time', /^(이 시각으로 예약|예약 취소)$/],
  ['missions', '/raid?view=plan'],
  ['orders', '/raid?view=tactics'],
  ['more', '/more'],
];

interface Row { who: string; page: string; size: string; screens: number; plates: number; buttons: number; fields: number; chars: number; act: boolean | null; inner: string[] }
const rows: Row[] = [];

/** Read in the page itself. What is folded away or on another tab does not count: nobody has to look past it. */
const measure = (act: string | null) => {
  const main = document.querySelector('main') ?? document.body;
  const seen = (el: Element) => el.checkVisibility({ visibilityProperty: true }) && el.getBoundingClientRect().height > 0;
  const all = (sel: string) => [...main.querySelectorAll(sel)].filter(seen);
  const top = document.querySelector('.abar')?.getBoundingClientRect().bottom ?? 0;
  const bar = document.querySelector('.tabbar');
  const bottom = bar && seen(bar) ? bar.getBoundingClientRect().top : innerHeight;
  const label = (el: Element) => (el.textContent ?? '').replace(/\s+/g, ' ').trim();
  const pattern = act && new RegExp(act);
  const hits = pattern ? all('button, a').filter((el) => pattern.test(label(el))) : [];
  const handy = (el: Element) => { const r = el.getBoundingClientRect(); return r.top >= top - 1 && r.bottom <= bottom + 1; };
  return {
    height: document.documentElement.scrollHeight, view: innerHeight,
    plates: all('.plate').length, buttons: all('button, a.btn, summary').length, fields: all('input, select, textarea').length,
    chars: main.innerText.replace(/\s+/g, ' ').length, act: hits.length ? hits.some(handy) : null,
    // lists that scroll inside themselves: how much of each is out of sight
    inner: all('*').filter((el) => /auto|scroll/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight + 4)
      .map((el) => `${el.className.toString().split(' ')[0] || el.tagName}×${(el.scrollHeight / el.clientHeight).toFixed(1)}`),
  };
};

type State = Awaited<ReturnType<APIRequestContext['storageState']>>;
async function look(browser: Browser, who: string, state: State | undefined, pages: [string, string, RegExp?][]) {
  if (WHO.length && !WHO.includes(who)) return;
  // the four sizes side by side: most of the time goes into waiting for a page to settle
  await Promise.all(SIZES.map(async (size) => {
    const phone = size.width < 768;
    const ctx = await browser.newContext({
      baseURL: BASE, storageState: state, viewport: { width: size.width, height: size.height }, locale: 'ko-KR', colorScheme: 'dark',
      hasTouch: size.width < 1024, isMobile: phone,
    });
    await ctx.addInitScript('globalThis.__name = (f) => f'); // tsx names the functions it hands over
    const page = await ctx.newPage();
    for (const [name, path, act] of pages) {
      if (ONLY.length && !ONLY.includes(name)) continue;
      await page.goto(path);
      await page.locator('main h1, .login-form, form').first().waitFor({ timeout: 15_000 }).catch(() => undefined);
      await page.waitForLoadState('networkidle', { timeout: 20_000 }).catch(() => undefined); // what a page asks for after it has opened
      await page.waitForFunction(() => !document.querySelector('.skeleton'), undefined, { timeout: 15_000 }).catch(() => undefined);
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(300);
      const m = await page.evaluate(measure, act?.source ?? null);
      rows.push({ who, page: name, size: size.name, screens: +(m.height / size.height).toFixed(2), plates: m.plates, buttons: m.buttons, fields: m.fields, chars: m.chars, act: act ? m.act : null, inner: m.inner });
      const dir = `${OUT}/${size.name}`;
      mkdirSync(dir, { recursive: true });
      await page.screenshot({ path: `${dir}/${who}-${name}-first.png` });
      await page.screenshot({ path: `${dir}/${who}-${name}.png`, fullPage: true });
    }
    await ctx.close();
  }));
  console.log(`${who}: done`);
}

const wanted = (who: string) => !WHO.length || WHO.includes(who);
const person = async (make: (api: APIRequestContext) => Promise<unknown>) => {
  const api = await request.newContext({ baseURL: BASE });
  await make(api);
  return api;
};
const only = (...names: string[]) => PAGES.filter(([n]) => names.includes(n));

const browser = await chromium.launch({ channel: 'chrome' });
try {
  if (wanted('visitor')) {
    await look(browser, 'visitor', undefined, [['login', '/', /^로그인$/]]);
    const nobody = await person(async (api) => { await post(api, '/api/auth/dev-login', { name: `nobody-${Date.now().toString(36)}` }); await post(api, '/api/dev/origin', { seed: 11 }); });
    await look(browser, 'visitor', await nobody.storageState(), [['create', '/', /^아인크라드에 들어간다$/]]);
  }
  if (wanted('fresh')) await look(browser, 'fresh', await (await person((api) => newcomer(api, 'fresh'))).storageState(), PAGES);
  if (wanted('grown')) {
    // three hours on the training ground: choices wait to be made
    const api = await person(async (a) => { await newcomer(a, 'grown'); await post(a, '/api/activity/start', { type: 'training', skillId: 'oneHandedSword', swordSkillId: 'slant' }); await post(a, '/api/dev/advance', { minutes: 180 }); });
    await look(browser, 'grown', await api.storageState(), only('dashboard', 'character', 'growth'));
  }
  if (wanted('veteran')) {
    // what others have put up for sale, then somebody with everything
    for (let i = 0; i < 3; i++) await person(async (a) => {
      await newcomer(a, 'seller');
      await post(a, '/api/dev/character', { level: 6, items: { healingPotion: 9, ironSword: 1, boarHide: 12 } });
      const bag = (await get(a, '/api/dashboard')).character.inventory as { id: string; itemId: string }[];
      for (const [itemId, quantity, startPrice] of [['healingPotion', 3, 20], ['ironSword', 1, 180], ['boarHide', 6, 30]] as const) {
        await post(a, '/api/market/auctions', { inventoryItemId: bag.find((x) => x.itemId === itemId)!.id, quantity, startPrice: startPrice + i, buyoutPrice: null, hours: 24 });
      }
      await post(a, '/api/dev/knowledge', { counts: { 'monster:frenzyBoar:sighted': 3, 'monster:frenzyBoar:attack': 5, 'map:f1-west-field:visited': 1, 'map:f1-west-field:1.1': 2 } });
      await post(a, '/api/market/info', { subjectKind: 'monster', subjectId: 'frenzyBoar', price: 12 + i });
    });
    const api = await person(async (a) => { const name = await veteran(a, 'veteran'); await fullParty(a, `${name} 일행`); });
    await look(browser, 'veteran', await api.storageState(), PAGES);
  }
  if (wanted('hunter')) {
    const api = await person(async (a) => { const name = await veteran(a, 'hunter'); await fullParty(a, `${name} 일행`); await hunt(a, 'f1-horunka-forest'); await post(a, '/api/dev/advance', { minutes: 150, rngState: 4242 }); });
    await look(browser, 'hunter', await api.storageState(), only('dashboard', 'hunting', 'report', 'doctrine', 'monsters', 'equipment', 'party', 'hire', 'plans', 'tactics'));
    await home(api).catch(() => undefined);
  }
  if (wanted('raider') || wanted('battle')) {
    // eight parties of six, the size a floor boss is meant for
    const lead = await person(async (a) => { const name = await veteran(a, 'raider'); await fullParty(a, `${name} 본대`); await post(a, '/api/raid', { name: '제1층 공략대' }); });
    const { raid } = await get(lead, '/api/raid');
    for (let i = 2; i <= 8; i++) await person(async (a) => {
      await newcomer(a, 'mate', 11 + i);
      await post(a, '/api/dev/character', { level: 12, items: { healingPotion: 9 } });
      await fullParty(a, `공략 ${i}파티`);
      await post(a, `/api/raid/${raid.id}/join`);
    });
    const { timetable } = await get(lead, '/api/raid');
    const startsAt = new Date(Date.parse(timetable.from) + 4 * timetable.slotMinutes * 60_000).toISOString();
    await post(lead, '/api/raid/book', { startsAt, acknowledgeRisk: true });
    const state = await lead.storageState();
    await look(browser, 'raider', state, only('raid', 'booking', 'missions', 'orders', 'party', 'dashboard'));
    if (wanted('battle')) {
      const { battleId } = await post(lead, '/api/dev/raid-depart');
      await look(browser, 'battle', state, [['battle', `/battle/${battleId}`, /^명령 내리기$/]]);
      for (let i = 0; i < 3; i++) await post(lead, '/api/dev/battle-advance', { battleId, seconds: 600 }).catch(() => undefined);
      await look(browser, 'battle', state, [['report', `/battle/${battleId}`]]);
    }
  }
} finally {
  await browser.close();
}

mkdirSync(OUT, { recursive: true });
// a part measured again takes the place of what was known of it; runs side by side need a folder each
const same = (a: Row, b: Row) => a.who === b.who && a.page === b.page && a.size === b.size;
if (existsSync(`${OUT}/report.json`)) rows.unshift(...(JSON.parse(readFileSync(`${OUT}/report.json`, 'utf8')) as Row[]).filter((r) => !rows.some((x) => same(x, r))));
writeFileSync(`${OUT}/report.json`, JSON.stringify(rows, null, 1));
const cell = (r?: Row) => (r ? `${r.screens.toFixed(1)} · ${r.plates}/${r.buttons + r.fields} · ${r.act === null ? '–' : r.act ? 'O' : 'X'}` : '');
const keys = [...new Set(rows.map((r) => `${r.who} ${r.page}`))];
const NAMES = ['1920', '1366', '768', '390'];
const md = ['| 화면 | ' + NAMES.join(' | ') + ' |', '|---|' + NAMES.map(() => '---|').join(''),
  ...keys.map((k) => `| ${k} | ${NAMES.map((s) => cell(rows.find((r) => `${r.who} ${r.page}` === k && r.size === s))).join(' | ')} |`)].join('\n');
writeFileSync(`${OUT}/report.md`, `화면 수 · 판/조작 요소 · 핵심 행동이 첫 화면에 보이는지\n\n${md}\n`);
console.log(md);
