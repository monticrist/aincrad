import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { and, eq } from 'drizzle-orm';
import type { DashboardResponse } from '@aincrad/shared';
import { BALANCE, enhancePlan, enhancedWeapon, getEncounter, getItem } from '@aincrad/game-data';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDb } from '../src/db/client.ts';
import { seedWorld } from '../src/db/seed.ts';
import { auditLog, battles, characters, characterSkills, inventoryItems, parties } from '../src/db/schema.ts';
import { loadHuntState } from '../src/services/activity.ts';
import { launch } from '../src/services/battle.ts';
import { grantItem } from '../src/services/inventory.ts';

const config = loadConfig({
  NODE_ENV: 'test', DEV_LOGIN: 'true', PUBLIC_ORIGIN: 'http://localhost:5173', SESSION_SECRET: 'test-secret-test-secret',
} as NodeJS.ProcessEnv);
const t = new Date('2026-12-01T00:00:00Z').getTime();
let app: FastifyInstance;
let handle: Awaited<ReturnType<typeof openDb>>;
beforeAll(async () => {
  handle = await openDb('pglite://memory');
  await seedWorld(handle.db);
  app = await buildApp({ db: handle.db, config, now: () => new Date(t) });
});
afterAll(async () => { await app.close(); await handle.close(); });

/** a character with an iron sword in hand, Col and scrap; `smithing`: proficiency, slotted */
async function smith(name: string, { col = 100_000, scrap = 200, smithing }: { col?: number; scrap?: number; smithing?: number } = {}) {
  const res = await app.inject({ method: 'POST', url: '/api/auth/dev-login', payload: { name } });
  const cookie = `aincrad_session=${res.cookies.find((x) => x.name === 'aincrad_session')!.value}`;
  const post = (url: string, payload: unknown = {}) => app.inject({ method: 'POST', url, payload: payload as object, headers: { cookie } });
  expect((await post('/api/characters', { name, startingWeapon: 'oneHandedSword' })).statusCode).toBe(201);
  const me = async () => ((await app.inject({ method: 'GET', url: '/api/dashboard', headers: { cookie } })).json() as DashboardResponse).character!;
  const { id } = await me();
  const [row] = await handle.db.update(characters).set({ col, level: 6 }).where(eq(characters.id, id)).returning();
  await handle.db.transaction(async (tx) => {
    if (scrap) await grantItem(tx, id, 'koboldScrap', scrap);
    await grantItem(tx, id, 'ironSword', 1);
    if (smithing !== undefined) await tx.insert(characterSkills).values({ characterId: id, skillId: 'smithing', slot: 1, proficiency: smithing });
  });
  const sword = async () => (await me()).inventory.find((i) => i.itemId === 'ironSword')!;
  const { id: swordId } = await sword();
  await post('/api/inventory/equip', { inventoryId: swordId });
  const scraps = async () => (await me()).inventory.find((i) => i.itemId === 'koboldScrap')?.quantity ?? 0;
  const enhance = async (over: Record<string, unknown> = {}) =>
    post('/api/character/life', { kind: 'enhance', id: swordId, by: smithing === undefined ? 'town' : 'self', extra: false, used: (await sword()).enhance!.used, ...over });
  return { id, accountId: row!.accountId, post, me, sword, swordId, scraps, enhance };
}

describe('enhancing a weapon (A51)', () => {
  it('takes exactly what it said, one try at a time, until the blade bears no more', async () => {
    const p = await smith('Anvil', { smithing: 400 });
    for (let used = 0; used < 6; used++) {
      const before = await p.sword(), had = { col: (await p.me()).col, scrap: await p.scraps(), prof: (await p.me()).skills.find((s) => s.skillId === 'smithing')!.proficiency };
      const plan = enhancePlan({ ...before.enhance! }, had.prof, used % 2 === 1)!;
      expect((await p.enhance({ extra: used % 2 === 1 })).statusCode).toBe(200);
      const after = await p.sword(), up = after.enhance!.level - before.enhance!.level;
      expect(after.enhance!.used).toBe(used + 1);
      expect(plan.drops ? [1, -1] : [1, 0]).toContain(up);
      expect(after.weapon!.atk).toBeCloseTo(enhancedWeapon(getItem('ironSword')!, after.enhance!.level).atk);
      expect(after.nameKo).toBe(after.enhance!.level ? `${getItem('ironSword')!.nameKo} +${after.enhance!.level}` : getItem('ironSword')!.nameKo);
      expect((await p.me()).col).toBe(had.col - plan.col);
      expect(await p.scraps()).toBe(had.scrap - plan.inputs.koboldScrap!);
      expect((await p.me()).skills.find((s) => s.skillId === 'smithing')!.proficiency).toBeGreaterThan(had.prof);
    }
    const col = (await p.me()).col;
    expect((await p.enhance()).json().error).toBe('enhance_spent');
    expect((await p.me()).col).toBe(col);
    // every try is on record, with what was asked for it
    const log = await handle.db.select().from(auditLog).where(and(eq(auditLog.accountId, p.accountId), eq(auditLog.action, 'life.enhance')));
    expect(log).toHaveLength(6);
    expect(log.reduce((sum, l) => sum + Number(l.detail.cost), 0)).toBe(100_000 - col);
  });

  it('an order counts once, however often and however fast it is sent', async () => {
    const p = await smith('Twice');
    const cost = enhancePlan({ line: 'shop', floor: 1, level: 0, used: 0 }, null)!;
    const all = await Promise.all([0, 1, 2, 3].map(() => p.enhance({ used: 0 })));
    expect(all.map((r) => r.statusCode).sort()).toEqual([200, 409, 409, 409]);
    expect(all.filter((r) => r.statusCode === 409).every((r) => r.json().error === 'enhance_stale')).toBe(true);
    expect((await p.sword()).enhance!.used).toBe(1);
    expect((await p.me()).col).toBe(100_000 - cost.col);
    expect(await p.scraps()).toBe(200 - cost.inputs.koboldScrap!);
  });

  it('refuses without Col, material, skill or standing in town, and then nothing at all has changed', async () => {
    const poor = await smith('Poor', { col: 10 });
    expect((await poor.enhance()).json().error).toBe('insufficient_col');
    const bare = await smith('Bare', { scrap: 0 });
    expect((await bare.enhance()).json().error).toBe('insufficient_items');
    expect((await bare.me()).col).toBe(100_000);
    expect((await bare.enhance({ by: 'self' })).json().error).toBe('skill_not_slotted');
    const novice = await smith('Novice', { smithing: 0 });
    await handle.db.update(inventoryItems).set({ enhance: 1, enhanceUsed: 1 }).where(eq(inventoryItems.id, novice.swordId));
    expect((await novice.enhance()).json().error).toBe('smithing_low');
    // the smith in town stops where the risk begins
    await handle.db.update(inventoryItems).set({ enhance: BALANCE.enhance.town.upTo, enhanceUsed: 4 }).where(eq(inventoryItems.id, novice.swordId));
    expect((await novice.enhance({ by: 'town' })).json().error).toBe('enhance_beyond_town');
    // neither somebody else's weapon, nor something that is none
    expect((await poor.enhance({ id: bare.swordId, used: 0 })).json().error).toBe('not_found');
    const coat = (await bare.me()).inventory.find((i) => i.armor)!;
    expect((await bare.enhance({ id: coat.id, used: 0 })).json().error).toBe('not_equippable');
    for (const p of [poor, bare]) expect((await p.sword()).enhance).toMatchObject({ level: 0, used: 0 });
    const away = await smith('Away');
    expect((await away.post('/api/activity/start', { type: 'hunting', areaId: 'f1-west-field', policy: { potionAt: 50, disengageAt: 40, retreatAt: 25, crystalAt: null, swordSkills: 'balanced' }, acknowledgeRisk: true })).statusCode).toBe(200);
    expect((await away.enhance()).json().error).toBe('not_in_town');
  });

  it('is what the weapon strikes with, in the field and in a raid', async () => {
    const p = await smith('Edge');
    await handle.db.update(inventoryItems).set({ enhance: 4, enhanceUsed: 5 }).where(eq(inventoryItems.id, p.swordId));
    const atk = enhancedWeapon(getItem('ironSword')!, 4).atk;
    expect(atk).toBeGreaterThan(getItem('ironSword')!.weapon!.atk);
    const [ch] = await handle.db.select().from(characters).where(eq(characters.id, p.id));
    expect((await loadHuntState(handle.db, ch!, null))!.state.weapon.atk).toBe(atk);
    const hitting = async () => {
      const [team] = await handle.db.select().from(parties).where(eq(parties.leaderCharacterId, p.id));
      const id = await handle.db.transaction((tx) => launch(tx, p.accountId, [team!], getEncounter('f1-e1')!, null, new Date(t)));
      const [b] = await handle.db.select().from(battles).where(eq(battles.id, id));
      await handle.db.delete(battles).where(eq(battles.id, id));
      return b!.init.combatants[0]!.atk;
    };
    await p.post('/api/party', { name: '날', role: 'striker' });
    const sharp = await hitting();
    await handle.db.update(inventoryItems).set({ enhance: 0, enhanceUsed: 5 }).where(eq(inventoryItems.id, p.swordId));
    expect(sharp).toBeGreaterThan(await hitting());
  });
});
