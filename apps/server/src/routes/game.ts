import type { FastifyInstance } from 'fastify';
import { asc, count, eq } from 'drizzle-orm';
import { z } from 'zod';
import {
  chooseGrowthSchema, slotSkillSchema, startActivitySchema, type DashboardResponse,
} from '@aincrad/shared';
import type { AppContext } from '../app.ts';
import { requireAccount } from '../auth/sessions.ts';
import { accountKnowledge, worldFloors } from '../db/schema.ts';
import { GameError } from '../errors.ts';
import { devAdvance, settleAccount, startActivity, stopActivity } from '../services/activity.ts';
import { buildCharacterView, chooseGrowth, createCharacter, findLivingCharacter, setSkillSlot } from '../services/characters.ts';

function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const r = schema.safeParse(body);
  if (!r.success) throw new GameError('invalid_request');
  return r.data;
}

export async function gameRoutes(app: FastifyInstance, ctx: AppContext) {
  const { db, now } = ctx;
  const mutateLimit = { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } };

  async function dashboard(accountId: string): Promise<DashboardResponse> {
    const t = now();
    await settleAccount(db, accountId, t);
    const ch = await findLivingCharacter(db, accountId);
    const [floors, knowledge] = await Promise.all([
      db.select({ floor: worldFloors.floor, state: worldFloors.state }).from(worldFloors).orderBy(asc(worldFloors.floor)),
      db.select({ n: count() }).from(accountKnowledge).where(eq(accountKnowledge.accountId, accountId)),
    ]);
    const frontier = floors.filter((f) => f.state !== 'locked').reduce((m, f) => Math.max(m, f.floor), 1);
    return {
      character: ch ? await buildCharacterView(db, ch, t) : null,
      world: { frontier, floors: floors.filter((f) => f.floor <= frontier + 1) },
      knowledge: { fragments: Number(knowledge[0]?.n ?? 0) },
    };
  }

  app.get('/api/dashboard', async (req) => dashboard(requireAccount(req).id));

  app.post('/api/characters', mutateLimit, async (req, reply) => {
    const account = requireAccount(req);
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (typeof body.name !== 'string' || typeof body.startingWeapon !== 'string') throw new GameError('invalid_request');
    await createCharacter(db, account.id, body as never, req.ip);
    reply.code(201);
    return dashboard(account.id);
  });

  app.post('/api/character/growth', mutateLimit, async (req) => {
    const account = requireAccount(req);
    const { choiceId, optionIndex } = parse(chooseGrowthSchema, req.body);
    await settleAccount(db, account.id, now());
    await chooseGrowth(db, account.id, choiceId, optionIndex, now());
    return dashboard(account.id);
  });

  app.post('/api/character/skills/slot', mutateLimit, async (req) => {
    const account = requireAccount(req);
    const { skillId, slot } = parse(slotSkillSchema, req.body);
    await settleAccount(db, account.id, now());
    await setSkillSlot(db, account.id, skillId, slot);
    return dashboard(account.id);
  });

  app.post('/api/activity/start', mutateLimit, async (req) => {
    const account = requireAccount(req);
    await startActivity(db, account.id, parse(startActivitySchema, req.body), now());
    return dashboard(account.id);
  });

  app.post('/api/activity/stop', mutateLimit, async (req) => {
    const account = requireAccount(req);
    await stopActivity(db, account.id, now());
    return dashboard(account.id);
  });

  if (ctx.config.devLoginEnabled) {
    app.post('/api/dev/advance', async (req) => {
      const account = requireAccount(req);
      const { minutes } = parse(z.object({ minutes: z.number().int().min(1).max(60 * 24 * 7) }), req.body);
      await devAdvance(db, account.id, minutes);
      return dashboard(account.id);
    });
  }
}
