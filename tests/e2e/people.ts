import type { APIRequestContext } from '@playwright/test';
import { ERRANDS, FLOORS, habitsOf, HUNTING_AREAS, MONSTERS, NPC_ADVENTURERS, QUESTS, sightId, sightsOn } from '../../packages/game-data/src/index.ts';
import { answerAlone } from './fixtures.ts';

/**
 * Characters to look at whole pages with: somebody on their first day, and somebody with months behind them. How long a
 * page is depends on how much there is to put on it, so both have to be looked at (docs/DESIGN.md, layout budget).
 * Everything goes through the API and the dev-only routes; no rule is changed.
 */
const TOWN = 'f1-town-of-beginnings';
export const CAREFUL = { potionAt: 60, disengageAt: 40, retreatAt: 25, crystalAt: 15, swordSkills: 'balanced', restAt: 80, breakAt: 60, recoverIn: 'field' };

export async function post(api: APIRequestContext, url: string, data: object = {}) {
  const res = await api.post(url, { data });
  if (!res.ok()) throw new Error(`${url} ${res.status()} ${await res.text()}`);
  return res.json();
}
export const get = async (api: APIRequestContext, url: string) => (await api.get(url)).json();

let n = 0;
/** an account and a character on its first day, who has gone its own way at the gate */
export async function newcomer(api: APIRequestContext, prefix: string, seed = 11) {
  const name = await born(api, prefix, seed);
  await answerAlone(api);
  return name;
}

/** an account and a character that has only just come in: somebody stands before it at the gate (A61) */
export async function born(api: APIRequestContext, prefix: string, seed = 11) {
  const id = `${Date.now().toString(36).slice(-5)}${n++}`;
  await post(api, '/api/auth/dev-login', { name: `${prefix}-${id}` });
  await post(api, '/api/dev/origin', { seed });
  const name = `${prefix[0]!.toUpperCase()}${prefix.slice(1, 5)}${id}`;
  await post(api, '/api/characters', { name, startingWeapon: 'oneHandedSword' });
  return name;
}

/** Everything there is to know of the grounds and creatures of the floors up to `top` short of a boss, some of it surer than the rest. */
function lore(top = 1): Record<string, number> {
  const areas = Object.values(HUNTING_AREAS).filter((a) => a.floor <= top);
  const counts: Record<string, number> = {};
  const met = new Set<string>();
  areas.forEach((a, i) => {
    counts[`map:${a.id}:visited`] = 1;
    a.map.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) if ((x + y * 3 + i) % 4 !== 0) counts[`map:${a.id}:${x}.${y}`] = 1 + ((x + y) % 5);
    });
    for (const s of sightsOn(a.id)) { counts[`sight:${sightId(s)}`] = 1; counts[`map:${sightId(s)}`] ??= 1; }
    for (const m of a.spawns) {
      met.add(m.monsterId);
      counts[`monster:${m.monsterId}:habitat:${a.id}`] = 2 + (i % 5);
    }
  });
  // whoever gets to a floor knows the town at its gate
  for (const f of Object.values(FLOORS)) if (f.floor <= top) for (const t of f.towns.slice(1)) counts[`town:${t.id}:place`] = 1;
  [...met].forEach((id, i) => {
    const m = MONSTERS[id]!;
    const often = 1 + ((i * 3) % 11);
    for (const fact of ['sighted', 'interval', 'defense', 'pursuit']) counts[`monster:${id}:${fact}`] = often;
    counts[`monster:${id}:attack`] = often * 3;
    for (const a of habitsOf(m)) counts[`monster:${id}:ability:${a.id}`] = often;
    for (const d of m.drops ?? []) counts[`monster:${id}:drop:${d.itemId}`] = often;
  });
  for (const q of QUESTS) if (q.lead && q.floor <= top) counts[`quest:${q.id}:lead`] = 1;
  for (const e of ERRANDS) if (e.floor <= top) counts[`errand:${e.id}:heard`] = 1;
  return counts;
}

/** Months in: every ground and creature known, a story ended, others under way, errands, a full party, a full pack, presets. */
export async function veteran(api: APIRequestContext, prefix: string) {
  const name = await newcomer(api, prefix);
  await post(api, '/api/dev/character', { level: 12, items: {
    ironSword: 1, leatherCoat: 1, ironRapier: 1, ironMace: 1, shortSpear: 1, clothTunic: 1, healingPotion: 24, teleportCrystal: 3,
    boarMeat: 14, boarHide: 9, wormSilk: 23, beetleShell: 9, waspSting: 17, wolfFang: 6, nepenthesSap: 11, koboldScrap: 12, goatHorn: 4,
    dustCrystal: 2, oreShard: 7, crowFeather: 3, trapCord: 1, emberSkewer: 5, saltTrout: 2, riverTrout: 4,
  } });
  // weapon skills come with the weapon; the good sword and the coat stay on
  const bag = async () => (await get(api, '/api/dashboard')).character.inventory as { id: string; itemId: string }[];
  for (const itemId of ['ironRapier', 'ironMace', 'shortSpear', 'ironSword', 'leatherCoat']) {
    await post(api, '/api/inventory/equip', { inventoryId: (await bag()).find((i) => i.itemId === itemId)!.id });
  }
  for (const id of ['cooking', 'fishing']) await post(api, '/api/character/life', { kind: 'learn', id });

  // a story lived to its end: a walk past the west gate, the choice at the fork, and home
  await post(api, '/api/dev/knowledge', { counts: { 'quest:f1-runaway:lead': 1 } });
  await post(api, '/api/quests/f1-runaway/accept');
  await hunt(api, 'f1-west-field');
  await post(api, '/api/dev/advance', { minutes: 120, rngState: 4242 });
  const story = async (id: string) => (await get(api, '/api/quests')).quests.find((q: { id: string }) => q.id === id);
  const fork = (await story('f1-runaway')).steps.at(-1);
  await post(api, '/api/quests/f1-runaway/advance', { branch: fork.branches?.[0]?.id ?? 'together' });
  await home(api, TOWN);
  if ((await story('f1-runaway')).status !== 'done') await post(api, '/api/quests/f1-runaway/advance');

  await post(api, '/api/dev/knowledge', { counts: lore() });
  await post(api, '/api/quests/f1-strategy/accept');
  await post(api, '/api/quests/f1-strategy/advance');
  await post(api, '/api/quests/f1-strategy/advance', { branch: 'supply' });
  await post(api, '/api/quests/f1-strategy/advance');
  for (const id of ['f1-fisher', 'f1-supply', 'f1-forge']) await post(api, `/api/quests/${id}/accept`);
  for (const id of ['f1-thread', 'f1-clappers']) await post(api, `/api/errands/${id}/take`);
  await post(api, '/api/dev/character', { ways: ['heavy', 'riposte', 'sweep', 'stand'], chests: true });
  return name;
}

/**
 * The same person years later: the floors up to `top` are open and known as well as the first, and one stands on the highest. The
 * world is everybody's: put it back with `/api/dev/floor {frontier: 1}`.
 */
export async function climbed(api: APIRequestContext, top: number) {
  await post(api, '/api/dev/floor', { frontier: top });
  await post(api, '/api/dev/knowledge', { counts: lore(top) });
  await post(api, '/api/dev/character', { chests: true });
  await post(api, '/api/travel', { floor: top });
}

/** a party of six: its leader and five hired companions, with two presets of its own */
export async function fullParty(api: APIRequestContext, name: string) {
  await post(api, '/api/party', { name: name.slice(0, 20), role: 'striker' });
  for (const npc of NPC_ADVENTURERS.slice(0, 5)) await post(api, '/api/party/hire', { npcId: npc.id });
  await post(api, '/api/presets', { name: '기본형' });
  await post(api, '/api/party/directive', { category: 'defense', directiveId: 'guard' }).catch(() => undefined);
  await post(api, '/api/presets', { name: '수비형' });
}

/** a raid of eight parties of six, the size a floor boss is meant for: `lead` has a party and opens it, `others` are seven people more */
export async function fullRaid(lead: APIRequestContext, others: APIRequestContext[]) {
  await post(lead, '/api/raid', { name: '제1층 공략대' });
  const { raid } = await get(lead, '/api/raid');
  for (const [i, api] of others.entries()) {
    await newcomer(api, 'mate', 13 + i);
    await post(api, '/api/dev/character', { level: 12, items: { healingPotion: 9 } });
    await fullParty(api, `공략 ${i + 2}파티`);
    await post(api, `/api/raid/${raid.id}/join`);
  }
}

/** books the first free hour: near enough that the raid's eve (A71) begins with it */
export async function bookSoon(api: APIRequestContext) {
  const { timetable } = await get(api, '/api/raid');
  const taken = new Set(timetable.booked.map((b: { startsAt: string }) => Date.parse(b.startsAt)));
  let at = Date.parse(timetable.from);
  while (taken.has(at)) at += timetable.slotMinutes * 60_000;
  await post(api, '/api/raid/book', { startsAt: new Date(at).toISOString(), acknowledgeRisk: true });
}

export const hunt = (api: APIRequestContext, areaId: string, policy: object = {}) =>
  post(api, '/api/activity/start', { type: 'hunting', areaId, acknowledgeRisk: true, policy: { ...CAREFUL, ...policy } });

export async function home(api: APIRequestContext, town?: string) {
  await post(api, '/api/activity/stop', town ? { town } : {});
  for (let i = 0; i < 8; i++) {
    if (!(await get(api, '/api/dashboard')).character.activity) return;
    await post(api, '/api/dev/advance', { minutes: 5 });
  }
  throw new Error('still on the way');
}
