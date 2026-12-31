import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify, { type FastifyInstance, type FastifyReply } from 'fastify';
import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import { sql } from 'drizzle-orm';
import type { Config } from './config.ts';
import type { Db } from './db/client.ts';
import { resolveSession } from './auth/sessions.ts';
import { GameError, mapDbError } from './errors.ts';
import { authRoutes } from './routes/auth.ts';
import { gameRoutes } from './routes/game.ts';
import { raidLabRoutes } from './routes/raidLab.ts';

export interface AppContext {
  db: Db;
  config: Config;
  /** Injectable clock (tests advance time without sleeping). */
  now: () => Date;
}

/** LAN QA: the page and the API share one host (the Vite proxy keeps the Host header), so same-host origins are safe. */
function sameHost(origin: string, host: string | undefined): boolean {
  try {
    return Boolean(host) && new URL(origin).host === host;
  } catch {
    return false;
  }
}

export async function buildApp(ctx: AppContext, opts: { logger?: boolean } = {}): Promise<FastifyInstance> {
  const app = Fastify({
    logger: opts.logger ? { level: 'info', redact: ['req.headers.cookie'] } : false,
    trustProxy: ctx.config.NODE_ENV === 'production',
    bodyLimit: 64 * 1024,
    // longer than the proxy in front keeps a connection at rest: one that is closed while the proxy is about to use it ends in a 502
    keepAliveTimeout: 120_000,
  });

  await app.register(cookie, { secret: ctx.config.SESSION_SECRET });
  await app.register(rateLimit, {
    global: true, max: ctx.config.RATE_MAX, timeWindow: '1 minute',
    // per verified account when signed in (the onRequest session hook runs before route-level limits), so testers
    // behind one router (LAN QA) do not share a budget; per IP otherwise. An unverified cookie never picks the key.
    keyGenerator: (req) => (req.account ? `acc:${req.account.id}` : `ip:${req.ip}`),
  });

  app.decorateRequest('account', null);

  // CSRF defence in depth: SameSite=Lax cookies + JSON-only bodies + Origin check on mutations.
  const allowedOrigin = new URL(ctx.config.PUBLIC_ORIGIN).origin;
  app.addHook('onRequest', async (req) => {
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.url.startsWith('/api/')) {
      const origin = req.headers.origin;
      if (origin && origin !== allowedOrigin && !(ctx.config.ALLOW_LAN && sameHost(origin, req.headers.host))) {
        throw new GameError('origin_mismatch');
      }
    }
    if (req.url.startsWith('/api/')) req.account = await resolveSession(ctx.db, req, ctx.now());
    if (req.account && ctx.config.ADMIN_ACCOUNTS.includes(req.account.id)) req.account.role = 'admin';
  });

  app.setErrorHandler((err, req, reply) => {
    // two at the same moment for a thing there is one of: the slower one's insert is refused by the database itself
    const known = err instanceof GameError ? err : mapDbError(err);
    if (known) return reply.code(known.status).send({ error: known.code, message: known.message });
    const status = (err as { statusCode?: number }).statusCode ?? 500;
    if (status === 429) return reply.code(429).send({ error: 'rate_limited', message: 'rate limited' });
    if (status >= 400 && status < 500) return reply.code(status).send({ error: 'invalid_request', message: 'invalid request' });
    req.log.error({ err }, 'unhandled error');
    return reply.code(500).send({ error: 'internal', message: 'internal error' });
  });

  app.get('/api/health', async (_req, reply) => {
    try {
      await ctx.db.execute(sql`select 1`);
      return { ok: true, time: ctx.now().toISOString() };
    } catch {
      return reply.code(503).send({ ok: false });
    }
  });

  await authRoutes(app, ctx);
  await gameRoutes(app, ctx);
  raidLabRoutes(app, ctx.config);

  // Production: serve the built SPA from the same origin. The path is the same from src and from the bundled dist. In
  // development the pages come from Vite, and an older build must not answer in its place.
  const webDist = ctx.config.WEB_DIST ? resolve(process.cwd(), ctx.config.WEB_DIST)
    : ctx.config.NODE_ENV === 'production' ? resolve(dirname(fileURLToPath(import.meta.url)), '../../web/dist') : null;
  if (webDist && existsSync(resolve(webDist, 'index.html'))) {
    const hashed = resolve(webDist, 'assets') + sep;
    // whoever shows a link to the game (a messenger) takes the picture only from a full address
    const page = readFileSync(resolve(webDist, 'index.html'), 'utf8').replace('content="/share.jpg"', `content="${ctx.config.PUBLIC_ORIGIN}/share.jpg"`);
    const sendPage = (reply: FastifyReply) => reply.code(200).header('cache-control', 'no-cache').type('text/html; charset=utf-8').send(page);
    app.get('/', (_req, reply) => sendPage(reply));
    await app.register(fastifyStatic, {
      root: webDist, wildcard: false, cacheControl: false, index: false, globIgnore: ['index.html'],
      // The build puts a hash into the name of everything under assets/: such a file never changes. The rest is asked for again.
      setHeaders: (reply, path) => { void reply.header('cache-control', path.startsWith(hashed) ? 'public, max-age=31536000, immutable' : 'no-cache'); },
    });
    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith('/api/')) return reply.code(404).send({ error: 'not_found', message: 'not found' });
      return sendPage(reply);
    });
  } else {
    app.setNotFoundHandler((_req, reply) => reply.code(404).send({ error: 'not_found', message: 'not found' }));
  }

  return app;
}
