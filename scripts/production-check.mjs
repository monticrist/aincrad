/**
 * Is a server that runs in production in order? Asks from outside, the way a player's browser does.
 *
 *   node scripts/production-check.mjs https://aincrad-game.onrender.com
 *       changes nothing there; waits up to three minutes for a server that sleeps
 *   node scripts/production-check.mjs http://localhost:8787 --play --state check.json
 *       also makes an account and a character and sends them hunting, then writes down how to come back.
 *       For a server of one's own that is thrown away afterwards: the character stays in the world.
 *   node scripts/production-check.mjs http://localhost:8787 --again --state check.json
 *       after a restart: the same account, the same character, and the hunt that went on
 */
import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const stateFile = args[args.indexOf('--state') + 1];
if (!args[0]?.startsWith('http') || ((flag('play') || flag('again')) && !flag('state'))) {
  console.error('usage: node scripts/production-check.mjs <address> [--play | --again] [--state <file>]');
  process.exit(2);
}
const base = new URL(args[0]).origin;

let failures = 0;
const check = (what, ok, seen) => {
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok || seen === undefined ? '' : ` — ${typeof seen === 'string' ? seen : JSON.stringify(seen)}`}`);
  return ok;
};

let cookie = '';
async function ask(method, path, body, headers = {}) {
  const res = await fetch(base + path, {
    method, redirect: 'manual', signal: AbortSignal.timeout(60_000),
    headers: { ...(body !== undefined && { 'content-type': 'application/json' }), ...(cookie && { cookie }), ...(method !== 'GET' && { origin: base }), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const session = res.headers.getSetCookie().find((c) => c.startsWith('aincrad_session='));
  if (session) cookie = session.split(';')[0];
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* a page */ }
  return { status: res.status, headers: res.headers, session, text, json };
}

/** A free server sleeps and takes about a minute to wake; until then its host answers with a page of its own. */
async function awake() {
  const from = Date.now();
  for (;;) {
    let last;
    try {
      const r = await ask('GET', '/api/health');
      if (r.json?.ok) return check(`answers, and reaches its database (after ${((Date.now() - from) / 1000).toFixed(1)} s)`, true);
      last = `${r.status} ${r.text.slice(0, 120)}`;
    } catch (err) {
      last = String(err.cause?.code ?? err.message);
    }
    if (Date.now() - from > 180_000) return check('answers, and reaches its database', false, last);
    await new Promise((next) => { setTimeout(next, 3000); });
  }
}

async function look() {
  const page = await ask('GET', '/');
  check('serves the game\'s page', page.status === 200 && page.text.includes('<title>AINCRAD</title>'), `${page.status} ${page.text.slice(0, 120)}`);
  check('the page is asked for anew each time', page.headers.get('cache-control') === 'no-cache', page.headers.get('cache-control'));
  const assets = [...page.text.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]);
  check('the page names its script and its styles', assets.some((a) => a.endsWith('.js')) && assets.some((a) => a.endsWith('.css')), assets);
  for (const a of assets) {
    const r = await ask('GET', a);
    check(`${a} is there and may be kept`, r.status === 200 && /immutable/.test(r.headers.get('cache-control') ?? '') && !r.text.startsWith('<!doctype'), `${r.status} ${r.headers.get('cache-control')}`);
  }
  check('an address inside the game leads to the page', (await ask('GET', '/climb')).text === page.text);
  const me = (await ask('GET', '/api/me')).json;
  check('there is a way in', me?.account === null && (me.passwordLoginAvailable || me.googleLoginAvailable), me);
  console.log(`     password accounts: ${me?.passwordLoginAvailable ? 'yes' : 'no'}, Google: ${me?.googleLoginAvailable ? 'yes' : 'no'}`);
  const shortcuts = [['/api/auth/dev-login', { name: 'nobody' }], ['/api/dev/advance', { minutes: 1 }], ['/api/dev/character', { level: 2 }], ['/api/dev/raid-lab/run', {}]];
  const open = [];
  for (const [path, body] of shortcuts) { const r = await ask('POST', path, body); if (r.status !== 404) open.push(`${path} ${r.status}`); }
  check('has none of the test shortcuts', me?.devLoginAvailable === false && open.length === 0, open);
  check('tells nothing without signing in', (await ask('GET', '/api/dashboard')).status === 401);
  // The server takes orders only from the address it believes to be its own (PUBLIC_ORIGIN): a wrong one locks everybody out.
  check('accepts what this address sends', (await ask('POST', '/api/auth/logout', {})).status === 200);
  check('refuses what another site sends', (await ask('POST', '/api/auth/logout', {}, { origin: 'https://elsewhere.example' })).status === 403);
}

const dashboard = async () => (await ask('GET', '/api/dashboard')).json;
const bouts = (d) => d?.character?.activity?.totals?.bouts ?? 0;

async function play() {
  const name = `check-${randomBytes(4).toString('hex')}`, password = randomBytes(18).toString('base64url'), hero = `C${randomBytes(4).toString('hex')}`;
  const made = await ask('POST', '/api/auth/register', { name, password });
  check('makes an account', made.status === 201, `${made.status} ${made.text.slice(0, 200)}`);
  check('the session cookie is out of reach of scripts and other sites', /HttpOnly/i.test(made.session ?? '') && /SameSite=Lax/i.test(made.session ?? '')
    && (/Secure/i.test(made.session ?? '') || !base.startsWith('https:')), made.session?.replace(/=[^;]+/, '=…'));
  const born = await ask('POST', '/api/characters', { name: hero, startingWeapon: 'oneHandedSword' });
  check('makes a character', born.status === 201, `${born.status} ${born.text.slice(0, 200)}`);
  const { areas } = (await ask('GET', '/api/hunting/areas')).json;
  const policy = (await dashboard()).character.huntingPolicy;
  const off = await ask('POST', '/api/activity/start', { type: 'hunting', areaId: areas[0].id, policy, acknowledgeRisk: true });
  check(`goes hunting (${areas[0].nameKo ?? areas[0].id})`, off.status === 200, `${off.status} ${off.text.slice(0, 200)}`);
  let d = await dashboard();
  for (let i = 0; i < 30 && bouts(d) < 1; i++) { await new Promise((next) => { setTimeout(next, 2000); }); d = await dashboard(); }
  check('fights while one waits', bouts(d) >= 1, d?.character?.activity);
  writeFileSync(stateFile, JSON.stringify({ name, password, hero, bouts: bouts(d) }));
  await ask('POST', '/api/auth/logout', {});
  check('signs out', (await ask('GET', '/api/me')).json?.account === null);
}

async function again() {
  const was = JSON.parse(readFileSync(stateFile, 'utf8'));
  const back = await ask('POST', '/api/auth/login', { name: was.name.toUpperCase(), password: was.password });
  check('signs in to the account made before', back.status === 200, `${back.status} ${back.text.slice(0, 200)}`);
  const d = await dashboard();
  check('finds the same character', d?.character?.name === was.hero, d?.character?.name);
  check('the hunt went on meanwhile', bouts(d) > was.bouts || d?.character?.recentEvents?.length > 0, { before: was.bouts, now: bouts(d) });
  check('refuses a wrong password', (await ask('POST', '/api/auth/login', { name: was.name, password: 'not this one' })).json?.error === 'login_failed');
}

console.log(base);
if (await awake()) {
  await look();
  if (flag('play')) await play();
  if (flag('again')) await again();
}
console.log(failures ? `${failures} failed` : 'all in order');
process.exitCode = failures ? 1 : 0;
