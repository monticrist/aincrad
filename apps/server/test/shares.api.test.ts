import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { getNpc } from '@aincrad/game-data';
import { npcShare } from '@aincrad/game-engine';
import type { AwayView, PartyResponse } from '@aincrad/shared';
import { activities } from '../src/db/schema.ts';
import { world } from './helpers/moving-world.ts';

/** Hired companions keep a share of the Col from every kill (A84). */
describe('what the hired companions keep', () => {
  let w: Awaited<ReturnType<typeof world>>;
  beforeAll(async () => { w = await world('Share'); });
  afterAll(() => w.close());
  const strong = { level: 12, hp: 1200, maxHp: 1200 };
  const TWO = ['npc-tank-1', 'npc-striker-1'], PCT = TWO.reduce((n, id) => n + npcShare(getNpc(id)!), 0);
  async function leader(name: string) {
    const p = await w.player(name);
    await p.post('/api/opening', { answer: 'alone' });
    await p.set(strong);
    await p.post('/api/party', { name, role: 'striker' });
    for (const npcId of TWO) await p.post('/api/party/hire', { npcId });
    return p;
  }

  it('is told before, is the same however often a hunt is settled, and adds up in the ledger', async () => {
    w.at(w.base, 1);
    const often = await leader('Often'), once = await leader('Once'), same = await often.row();
    const { party, npcs } = await often.get<PartyResponse>('/api/party');
    expect(party!.members.filter((m) => m.kind === 'npc').reduce((n, m) => n + m.share!, 0)).toBe(PCT);
    expect(party!.members.find((m) => m.isMe)!.share).toBeNull();
    expect(npcs.find((n) => n.id === TWO[0])!.share).toBe(npcShare(getNpc(TWO[0]!)!));
    for (const p of [often, once]) {
      await p.set({ attributes: same.attributes, familiarity: same.familiarity, rngSeed: same.rngSeed });
      await p.hunt();
      await w.db.update(activities).set({ rngState: 4711 }).where(eq(activities.characterId, p.id));
    }
    for (let i = 0; i < 20; i++) { w.later(0.2); await often.dash(); }
    await once.dash();
    for (const p of [often, once]) {
      const hunt = await p.col('hunt'), kept = -await p.col('share');
      expect(hunt).toBeGreaterThan(200);
      // both came along all the way: a part of everything, and what is less than a Col waits
      expect(kept).toBe(Math.floor(hunt * PCT / 100));
      const a = (await p.dash()).character!.activity!;
      expect(a.report!.shares).toBe(kept);
      expect(a.totals.col).toBe(hunt + await p.col('bounty') + await p.col('chest') - kept);
      expect((await p.row()).col).toBe(500 + a.totals.col!);
    }
    expect((await often.row()).col).toBe((await once.row()).col);
  }, 60_000);

  it('is not taken of a hunt that began without it, nor by whoever stood at the gate with a new character', async () => {
    const before = await leader('Before');
    await before.hunt();
    // as every hunt that was under way when shares came to be
    await w.db.update(activities).set({ state: sql`${activities.state} - 'shares'` }).where(eq(activities.characterId, before.id));
    const fresh = await w.player('Fresh');
    await fresh.post('/api/opening', { answer: 'together', acknowledgeRisk: true });
    await fresh.set({ ...strong, xp: 0 });
    w.later(2);
    for (const p of [before, fresh]) {
      const c = (await p.dash()).character!;
      expect(await p.col('hunt')).toBeGreaterThan(0);
      expect(await p.col('share')).toBe(0);
      expect(c.activity?.report!.shares ?? 0).toBe(0);
    }
  }, 60_000);

  it('is said again to whoever comes back', async () => {
    const p = await leader('Away');
    await p.hunt();
    await p.dash();
    w.later(5);
    await p.dash();
    const { away } = await p.get<{ away: AwayView | null }>('/api/away');
    expect(away!.sums.shares).toBe(-await p.col('share'));
    expect(away!.sums.shares).toBeGreaterThan(0);
  }, 60_000);
});
