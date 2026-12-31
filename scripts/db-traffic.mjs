/**
 * How much goes between the server and its database: what a database outside the host's own network would count against its
 * free plan. In one process, on an embedded PostgreSQL whose answers are weighed as they come over the wire.
 *
 *   node --import tsx scripts/db-traffic.mjs [--players 1] [--minutes 5] [--lore 2] [--top 12]
 *
 * `--lore`: with everything known of that many floors, as after months.
 */
import { buildApp } from '../apps/server/src/app.ts';
import { loadConfig } from '../apps/server/src/config.ts';
import { openDb } from '../apps/server/src/db/client.ts';
import { seedWorld } from '../apps/server/src/db/seed.ts';
import { workerPass } from '../apps/server/src/worker.ts';
import { HUNTING_AREAS } from '../packages/game-data/src/index.ts';

const args = process.argv.slice(2), opt = (name, or) => (args.includes(`--${name}`) ? Number(args[args.indexOf(`--${name}`) + 1]) : or);
const PLAYERS = opt('players', 1), MINUTES = opt('minutes', 5), POLL = 15_000, WORKER = 15_000;
const COMPANIONS = ['npc-tank-1', 'npc-striker-1', 'npc-support-1', 'npc-striker-2', 'npc-tank-2'];
let clock = Date.now();
const handle = await openDb('pglite://memory');
await seedWorld(handle.db);
const lite = handle.db.$client;
let out = 0, into = 0, asks = 0, now = null;
/** what each question brought back, by its first words */
const byQuestion = new Map();
let weighing = false;
const parse = new TextDecoder();
for (const how of ['execProtocol', 'execProtocolStream']) {
  const run = lite[how].bind(lite);
  lite[how] = async (message, options) => {
    const answer = await run(message, options);
    into += message.length; asks++;
    if (message[0] === 80) now = parse.decode(message.subarray(5)).replaceAll('\0', ' ').trim(); // P: a new question
    for (const m of Array.isArray(answer) ? answer : answer.messages) {
      const n = (m.length ?? 0) + 1; // as PostgreSQL gives it: the kind in front is not counted
      out += n;
      if (now && weighing) byQuestion.set(now, (byQuestion.get(now) ?? 0) + n);
    }
    return answer;
  };
}
const app = await buildApp({ db: handle.db, config: loadConfig({ NODE_ENV: 'development', DATABASE_URL: 'pglite://memory', DEV_LOGIN: 'true', AUTH_RATE_MAX: '9999', RATE_MAX: '100000' }), now: () => new Date(clock) });
const spent = {};
async function weigh(what, run) {
  const [a, b, c] = [out, into, asks];
  const r = await run();
  const s = spent[what] ??= { times: 0, out: 0, into: 0, asks: 0 };
  s.times++; s.out += out - a; s.into += into - b; s.asks += asks - c;
  return r;
}
const send = async (method, url, payload, cookie) => {
  const res = await app.inject({ method, url, ...(payload && { payload }), headers: cookie ? { cookie } : {} });
  if (res.statusCode >= 400) throw new Error(`${url} ${res.statusCode} ${res.body.slice(0, 200)}`);
  return res;
};
/** Everything of the grounds up to a floor. */
const lore = (top) => Object.fromEntries(Object.values(HUNTING_AREAS).filter((a) => a.floor <= top).flatMap((a) => [
  ...a.map.flatMap((row, y) => [...row].map((_, x) => [`map:${a.id}:${x}.${y}`, 3])), [`map:${a.id}:visited`, 1],
  ...a.spawns.flatMap((s) => ['sighted', 'interval', 'defense', 'attack', 'pursuit'].map((f) => [`monster:${s.monsterId}:${f}`, 9])),
]));
const cookies = [];
for (let i = 0; i < PLAYERS; i++) {
  const cookie = `aincrad_session=${(await send('POST', '/api/auth/dev-login', { name: `w${i}` })).cookies[0].value}`, post = (url, body = {}) => send('POST', url, body, cookie);
  await post('/api/dev/origin', { seed: 100 + i });
  await post('/api/characters', { name: `W${i}`, startingWeapon: 'oneHandedSword' });
  await post('/api/dev/character', { level: 8, items: { healingPotion: 40 } });
  if (opt('lore', 0)) await post('/api/dev/knowledge', { counts: lore(opt('lore', 0)) });
  await post('/api/party', { name: `P${i}`, role: 'striker' });
  for (const npcId of COMPANIONS) await post('/api/party/hire', { npcId });
  const { policy } = { policy: (await send('GET', '/api/dashboard', undefined, cookie)).json().character.huntingPolicy };
  await post('/api/activity/start', { type: 'hunting', areaId: 'f1-west-field', policy, acknowledgeRisk: true });
  cookies.push(cookie);
}
const seen = cookies.map(() => undefined);
weighing = true;
for (let at = POLL; at <= MINUTES * 60_000; at += POLL) {
  clock += POLL;
  if (at % WORKER === 0) await weigh('worker', () => workerPass(handle.db, () => new Date(clock), (step, err) => console.error(step, err)));
  for (const [i, cookie] of cookies.entries()) {
    const body = (await weigh('page', () => send('GET', `/api/dashboard?interest=stage${seen[i] ? `&after=${seen[i]}` : ''}`, undefined, cookie))).json();
    seen[i] = body.stage?.cursor ?? body.character?.activity?.stage?.cursor;
  }
}
const kb = (n) => `${(n / 1024).toFixed(1)} KB`, hour = 3_600_000 / (MINUTES * 60_000);
for (const [what, s] of Object.entries(spent)) console.log(`${what.padEnd(8)} ${s.times} times, each ${kb(s.out / s.times)} out, ${kb(s.into / s.times)} in, ${(s.asks / s.times).toFixed(0)} messages; an hour ${(s.out * hour / 1048576).toFixed(1)} MB out`);
const all = Object.values(spent).reduce((n, s) => n + s.out, 0) * hour;
console.log(`${PLAYERS} at the screen: ${(all / 1048576).toFixed(1)} MB out of the database an hour, 5 GB last ${(5 * 1024 ** 3 / all).toFixed(0)} hours`);
console.log('the heaviest questions, all in all:');
for (const [q, n] of [...byQuestion].sort((a, b) => b[1] - a[1]).slice(0, opt('top', 12))) console.log(`  ${kb(n).padStart(10)}  ${q.replace(/"/g, '').slice(0, 150)} … ${q.replace(/"/g, '').match(/ from .{0,90}/)?.[0] ?? ''}`);
await app.close(); await handle.close();
