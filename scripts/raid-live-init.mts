// Writes the battle a real server creates for a full floor-1 raid (8 players, 40 companions, through the API on an
// in-memory database), so balance is measured on what players will actually fight.
// Usage: [WEAPON=ironSword] [ARMOR=leatherCoat] [CRYSTAL=1] node --import tsx scripts/raid-live-init.mts <level> <proficiency> <out.json> [roster=1]
// PLAYERS=1 TOWNS=7   one player's party and that many towns (A64), the last ones on the road up first; with CREW everybody's career is taken from the file
// CREW=file.json:id,id,…   other companions than the first floor's six, as scripts/career-trials.mjs saved them (OUT=…)
// The same roster at two levels is the same eight people, later in their careers (level-up packages chosen in turn).
import { readFileSync, writeFileSync } from 'node:fs';
import { and, eq } from 'drizzle-orm';
import { BALANCE, COMPANY_TOWNS, COMPANY_WORDS, QUESTS, getNpc } from '@aincrad/game-data';
import { PARTY6, Rng, applyGrowth, generateGrowthOptions, maxHpFor, startingAttributes } from '@aincrad/game-engine';
import { buildApp } from '../apps/server/src/app.ts';
import { loadConfig } from '../apps/server/src/config.ts';
import { openDb } from '../apps/server/src/db/client.ts';
import { seedWorld } from '../apps/server/src/db/seed.ts';
import { battles, characterQuests, characters, characterSkills, inventoryItems, npcCareers } from '../apps/server/src/db/schema.ts';
import { grantItem } from '../apps/server/src/services/inventory.ts';

const [level, proficiency, out, roster = '1'] = process.argv.slice(2);
const config = loadConfig({ NODE_ENV: 'test', DEV_LOGIN: 'true', PUBLIC_ORIGIN: 'http://localhost:5173', SESSION_SECRET: 'test-secret-test-secret' } as NodeJS.ProcessEnv);
const handle = await openDb('pglite://memory');
await seedWorld(handle.db);
const app = await buildApp({ db: handle.db, config, now: () => new Date('2026-12-01T00:00:00Z') });
const must = async (r: Promise<{ statusCode: number; body: string; json(): any }>) => { const x = await r; if (x.statusCode >= 300) throw new Error(`${x.statusCode} ${x.body}`); return x.json(); };
const [crewFile, crewIds] = (process.env.CREW ?? '').split(/:(?=npc-)/);
const crew = crewIds?.split(',') ?? PARTY6;
if (crewFile) {
  const saved = JSON.parse(readFileSync(crewFile, 'utf8'));
  const due = new Date('2027-12-01T00:00:00Z');
  for (const id of process.env.TOWNS ? Object.keys(saved) : crew) {
    if (saved[id].activity === 'dead') continue;
    const career = { ...saved[id], activity: 'town' };
    await handle.db.insert(npcCareers).values({ npcId: id, career, nextAt: due, updatedAt: due }).onConflictDoUpdate({ target: npcCareers.npcId, set: { career, nextAt: due } });
  }
}
const players: { id: string; get: (url: string) => Promise<any>; post: (url: string, payload?: object) => Promise<any> }[] = [];
for (let i = 0; i < +(process.env.PLAYERS ?? 8); i++) {
  const login = await app.inject({ method: 'POST', url: '/api/auth/dev-login', payload: { name: `live${i}` } });
  const headers = { cookie: `aincrad_session=${login.cookies.find((x) => x.name === 'aincrad_session')!.value}` };
  const get = (url: string) => must(app.inject({ method: 'GET', url, headers }) as never);
  const post = (url: string, payload: object = {}) => must(app.inject({ method: 'POST', url, payload, headers }) as never);
  await post('/api/characters', { name: `live${i}`, startingWeapon: 'oneHandedSword' });
  const id = (await get('/api/dashboard')).character.id as string;
  const rng = new Rng(+roster * 1000 + i);
  let attributes = startingAttributes('oneHandedSword', rng);
  for (let l = 2; l <= +level!; l++) { const o = generateGrowthOptions(rng); attributes = applyGrowth(attributes, o[(i + l) % o.length]!); }
  const hp = maxHpFor(+level!, attributes);
  await handle.db.update(characters).set({ attributes, level: +level!, maxHp: hp, hp, col: 100_000 }).where(eq(characters.id, id));
  await handle.db.update(characterSkills).set({ proficiency: +proficiency! }).where(eq(characterSkills.characterId, id));
  await handle.db.transaction((tx) => grantItem(tx, id, 'healingPotion', 10));
  if (process.env.CRYSTAL) await handle.db.transaction((tx) => grantItem(tx, id, 'teleportCrystal', +process.env.CRYSTAL!));
  for (const [slot, itemId] of [['weapon', process.env.WEAPON], ['armor', process.env.ARMOR]] as const) {
    if (itemId) await handle.db.update(inventoryItems).set({ itemId }).where(and(eq(inventoryItems.characterId, id), eq(inventoryItems.equippedSlot, slot)));
  }
  await post('/api/party', { name: `P${i}`, role: 'striker' });
  await post('/api/dev/knowledge', { counts: Object.fromEntries(crew.map((id) => [`town:${getNpc(id)!.home}:place`, 1])) });
  for (const npcId of crew) await post('/api/party/hire', { npcId });
  players.push({ id, get, post });
}
const lead = players[0]!;
await lead.post('/api/quests/f1-strategy/accept');
await lead.post('/api/quests/f1-strategy/advance');
await lead.post('/api/quests/f1-strategy/advance', { branch: 'supply' });
await lead.post('/api/quests/f1-strategy/advance');
const raid = (await lead.post('/api/raid', { name: 'live' })).raid;
for (const p of players.slice(1)) await p.post(`/api/raid/${raid.id}/join`);
for (const town of [...COMPANY_TOWNS].reverse().slice(0, +(process.env.TOWNS ?? 0))) {
  const questId = QUESTS.find((q) => q.giver?.town === town && COMPANY_WORDS[q.id])!.id, at = new Date('2026-12-01T00:00:00Z');
  await handle.db.insert(characterQuests).values({ characterId: lead.id, questId, step: 'end', status: 'done', startedAt: at, updatedAt: at });
  await lead.post('/api/raid/town', { town, along: true });
}
const { battleId } = await lead.post('/api/dev/raid-depart');
const [b] = await handle.db.select().from(battles).where(eq(battles.id, battleId));
// the boss health factor it was made with goes along: raid-tune scales from it, whatever the balance says later
writeFileSync(out!, JSON.stringify({ bossHp: BALANCE.combat.calibration.pacing.bossHp, init: b!.init }));
const allies = b!.init.combatants.filter((c) => c.side === 'ally');
console.log(b!.rulesVersion, b!.init.maxTicks, `${allies.length} allies`, `player hp ${allies.find((c) => c.kind === 'player')!.maxHp}`, `npc hp ${allies.filter((c) => c.kind === 'npc').slice(0, 5).map((c) => c.maxHp)}`,
  `boss hp ${b!.init.combatants.find((c) => c.monsterId === 'koboldLord')!.maxHp}`, `knowledge ${Object.keys(b!.init.knowledge).length}`);
await app.close();
await handle.close();
