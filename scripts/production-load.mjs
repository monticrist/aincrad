/**
 * Does a small server keep up? A full raid with players watching, and players coming back after a night's hunting,
 * while the host asks every few seconds whether the server is alive (as Render does: no answer in 5 s counts as down,
 * a minute of that restarts it).
 *
 *   node scripts/production-load.mjs http://localhost:8787 [--watchers 3] [--seconds 120] [--nights 1] [--together 4] [--raid-only | --nights-only]
 *
 * The server has to run with the development sign-in (DEV_LOGIN=true, NODE_ENV=development, WEB_DIST for the page):
 * nobody can be made level 9 or sent into a boss room at once in production. Everything else is the production build.
 */
const args = process.argv.slice(2);
const opt = (name, or) => (args.includes(`--${name}`) ? Number(args[args.indexOf(`--${name}`) + 1]) : or);
const base = new URL(args[0]).origin;
const WATCHERS = opt('watchers', 3), SECONDS = opt('seconds', 120), NIGHTS = opt('nights', 1), TOGETHER = opt('together', 4);
const COMPANIONS = ['npc-tank-1', 'npc-striker-1', 'npc-support-1', 'npc-striker-2', 'npc-tank-2'];
const pause = (ms) => new Promise((next) => { setTimeout(next, ms); });

async function send(method, path, body, cookie) {
  const t0 = performance.now();
  const res = await fetch(base + path, {
    method, headers: { ...(body && { 'content-type': 'application/json' }), ...(cookie && { cookie }) }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(280_000),
  });
  const text = await res.text();
  const ms = performance.now() - t0;
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${text.slice(0, 200)}`);
  return { json: JSON.parse(text), ms, cookie: res.headers.getSetCookie()[0]?.split(';')[0], bytes: Number(res.headers.get('content-length') ?? text.length) };
}

const spread = (list) => {
  const s = [...list].sort((a, b) => a - b), at = (q) => s[Math.min(s.length - 1, Math.floor(q * s.length))] ?? NaN;
  return `half under ${(at(0.5) / 1000).toFixed(2)} s, 95 % under ${(at(0.95) / 1000).toFixed(2)} s, slowest ${((s.at(-1) ?? NaN) / 1000).toFixed(2)} s (${s.length})`;
};

/** The host's own question, all the way through. */
const beats = [];
let beating = true, down = 0, longestDown = 0;
const heart = (async () => {
  while (beating) {
    const t0 = performance.now();
    let ok = false;
    try { ok = (await fetch(`${base}/api/health`, { signal: AbortSignal.timeout(5000) })).ok; } catch { /* too late */ }
    beats.push(performance.now() - t0);
    down = ok ? 0 : down + (performance.now() - t0) + 1000;
    longestDown = Math.max(longestDown, down);
    await pause(1000);
  }
})();

const tag = Date.now().toString(36).slice(-5);
async function player(i, level) {
  const { cookie } = await send('POST', '/api/auth/dev-login', { name: `load${tag}${i}` });
  const post = async (path, body = {}) => (await send('POST', path, body, cookie)).json;
  const get = (path) => send('GET', path, undefined, cookie);
  await post('/api/dev/origin', { seed: 100 + i });
  await post('/api/characters', { name: `L${tag}${i}`, startingWeapon: 'oneHandedSword' });
  await post('/api/dev/character', { level, items: { healingPotion: 40 } });
  await post('/api/party', { name: `P${tag}${i}`, role: 'striker' });
  for (const npcId of COMPANIONS) await post('/api/party/hire', { npcId });
  return { get, post };
}

console.log(base, `node ${process.version}`);
let failed = false;
const verdict = (what, ok) => { if (!ok) failed = true; console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); };

if (!args.includes('--raid-only')) {
  const hunter = async (i) => {
    const p = await player(50 + i, 8);
    const policy = (await p.get('/api/dashboard')).json.character.huntingPolicy;
    await p.post('/api/activity/start', { type: 'hunting', areaId: 'f1-west-field', policy, acknowledgeRisk: true });
    return p;
  };
  /** Comes back after eight hours: the answer holds everything the night came to. */
  const back = async (p) => {
    const t0 = performance.now();
    const d = await p.post('/api/dev/advance', { minutes: 8 * 60 });
    const ms = performance.now() - t0;
    console.log(`     back after 8 hours with five companions: ${(ms / 1000).toFixed(1)} s, ${d.character?.activity?.totals?.bouts ?? 'no'} bouts`);
    return ms;
  };
  const alone = [];
  for (let i = 0; i < NIGHTS; i++) alone.push(await back(await hunter(i)));
  // the page says what is going on after a few seconds, so the wait may be long, but not without end
  verdict(`a night of hunting is worked out within a minute (${spread(alone)})`, Math.max(...alone) < 60_000);
  if (TOGETHER > 0) {
    console.log(`     ${TOGETHER} at the same moment, as after a night on which the server slept:`);
    const all = [];
    for (let i = 0; i < TOGETHER; i++) all.push(await hunter(NIGHTS + i));
    const waits = await Promise.all(all.map(back));
    verdict(`each of them gets an answer (${spread(waits)})`, waits.length === TOGETHER);
  }
}

if (!args.includes('--nights-only')) {
  const players = [];
  for (let i = 0; i < 8; i++) players.push(await player(i, 9));
  const [lead] = players;
  await lead.post('/api/quests/f1-strategy/accept');
  await lead.post('/api/quests/f1-strategy/advance');
  await lead.post('/api/quests/f1-strategy/advance', { branch: 'supply' });
  await lead.post('/api/quests/f1-strategy/advance');
  const { raid } = await lead.post('/api/raid', { name: `raid ${tag}` });
  for (const p of players.slice(1)) await p.post(`/api/raid/${raid.id}/join`);
  const { battleId } = await lead.post('/api/dev/raid-depart');
  console.log(`     48 in the boss room, ${WATCHERS} watching for ${SECONDS} s`);
  const polls = [], ages = [], size = [];
  let ended = null;
  const began = performance.now(), until = began + SECONDS * 1000;
  await Promise.all(players.slice(0, WATCHERS).map(async (p) => {
    let since = 0;
    while (performance.now() < until && !ended) {
      const { json: v, ms, bytes } = await p.get(`/api/battles/${battleId}?since=${since}`);
      polls.push(ms); size.push(bytes);
      if (v.status !== 'running') { ended = v.status; break; }
      since = v.currentTick;
      // how old the picture is once it arrives
      ages.push({ at: performance.now() - began, age: Date.now() - Date.parse(v.startedAt) - v.currentTick * v.tickMs });
      await pause(1000);
    }
  }));
  if (ended) console.log(`     it ended: ${ended}`);
  console.log(`     ${(size.reduce((n, x) => n + x, 0) / size.length / 1024).toFixed(1)} KB an answer`);
  // At first the server is slow, because nothing of the fight has been compiled yet, and falls behind. One that is fast enough
  // has caught up after a minute and stays there; one that is not falls behind further and further.
  const between = (from, to) => ages.filter((x) => x.at >= from * 1000 && x.at < to * 1000).map((x) => x.age), oldest = (list) => (list.length ? Math.max(...list) : Infinity);
  console.log(`     the oldest picture in each 15 s: ${Array.from({ length: Math.ceil(SECONDS / 15) }, (_, i) => between(i * 15, i * 15 + 15)).map((x) => (x.length ? (oldest(x) / 1000).toFixed(1) : '-')).join('  ')}`);
  verdict(`the raid can be watched (${spread(polls)})`, [...polls].sort((a, b) => a - b)[Math.floor(polls.length / 2)] < 2000);
  verdict(`the picture is no older than 15 s while the server warms up (${spread(between(0, 60))})`, oldest(between(0, 60)) < 15_000);
  if (SECONDS > 60 && !ended) verdict(`and no older than 5 s from then on (${spread(between(60, Infinity))})`, oldest(between(60, Infinity)) < 5000);
}

beating = false;
await heart;
verdict(`the host gets its answer in time: down for ${(longestDown / 1000).toFixed(0)} s at most (${spread(beats)})`, longestDown < 15_000);
process.exitCode = failed ? 1 : 0;
