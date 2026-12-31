import { createHash, timingSafeEqual } from 'node:crypto';
import { and, eq, gt, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { signInSchema, signUpSchema, type MeResponse } from '@aincrad/shared';
import type { AppContext } from '../app.ts';
import { beginGoogleLogin, completeGoogleLogin, OAUTH_COOKIE, type OAuthPending } from '../auth/google.ts';
import { hashPassword, passwordMatches, weakPassword } from '../auth/password.ts';
import { createPasswordAccount, createSession, destroySession, findPasswordAccount, linkGoogle, loginKey, upsertAccount, waysInto } from '../auth/sessions.ts';
import { auditLog } from '../db/schema.ts';
import { GameError } from '../errors.ts';
import { atTheDoor } from '../services/visits.ts';
import { audit } from '../services/events.ts';

const devLoginSchema = z.object({ name: z.string().trim().min(1).max(32), accessCode: z.string().max(64).optional() });

const digest = (v: string) => createHash('sha256').update(v).digest();
/** Constant-time comparison of the QA access code. */
function codeMatches(expected: string, given: string | undefined): boolean {
  return timingSafeEqual(digest(expected), digest(given ?? ''));
}

export async function authRoutes(app: FastifyInstance, ctx: AppContext) {
  const { db, config } = ctx;
  const authLimit = { config: { rateLimit: { max: ctx.config.AUTH_RATE_MAX, timeWindow: '1 minute' } } };

  app.get('/api/me', async (req): Promise<MeResponse> => {
    if (!req.account) atTheDoor(db, 'front', ctx.now());
    return {
      account: req.account && { ...req.account, ways: await waysInto(db, req.account.id) },
      devLoginAvailable: config.devLoginEnabled,
      googleLoginAvailable: config.googleEnabled,
      passwordLoginAvailable: config.passwordLoginEnabled,
      passwordSignUpAvailable: config.passwordSignUpEnabled,
      devAccessCodeRequired: config.devLoginEnabled && config.DEV_ACCESS_CODE !== '',
      contact: config.CONTACT_EMAIL ?? null,
    };
  });

  app.get('/api/auth/google/start', authLimit, async (req, reply) => {
    if (!config.googleEnabled) throw new GameError('not_found');
    const link = (req.query as { link?: string }).link === '1';
    if (link && !req.account) return reply.redirect('/login');
    const { url, pending } = beginGoogleLogin(config, link ? req.account!.id : undefined);
    reply.setCookie(OAUTH_COOKIE, JSON.stringify(pending), {
      httpOnly: true, sameSite: 'lax', secure: config.secureCookies, path: '/api/auth/google', maxAge: 600, signed: true,
    });
    return reply.redirect(url);
  });

  app.get('/api/auth/google/callback', authLimit, async (req, reply) => {
    if (!config.googleEnabled) throw new GameError('not_found');
    const q = z.object({ code: z.string().min(1).max(2048), state: z.string().min(1).max(256) }).safeParse(req.query);
    const raw = req.cookies[OAUTH_COOKIE];
    reply.clearCookie(OAUTH_COOKIE, { path: '/api/auth/google' });
    const unsigned = raw ? req.unsignCookie(raw) : null;
    if (!q.success || !unsigned?.valid || !unsigned.value) return reply.redirect('/login?error=oauth');
    let pending: OAuthPending;
    try {
      pending = JSON.parse(unsigned.value) as OAuthPending;
    } catch {
      return reply.redirect('/login?error=oauth');
    }
    const back = pending.link ? '/account?google=failed' : '/login?error=oauth';
    if (pending.state !== q.data.state) return reply.redirect(back);
    try {
      const subject = await completeGoogleLogin(config, q.data.code, pending);
      if (pending.link) {
        // whoever set out has to be whoever comes back
        if (req.account?.id !== pending.link) return reply.redirect(back);
        const how = await linkGoogle(db, pending.link, subject);
        if (how === 'linked') await db.transaction((tx) => audit(tx, pending.link!, 'auth.link', { provider: 'google' }, req.ip));
        return reply.redirect(`/account?google=${how}`);
      }
      const accountId = await upsertAccount(db, 'google', subject, '모험가');
      await createSession(db, config, reply, accountId);
      await db.transaction((tx) => audit(tx, accountId, 'auth.login', { provider: 'google' }, req.ip));
      return reply.redirect('/');
    } catch (err) {
      req.log.warn({ err }, 'google login failed');
      return reply.redirect(back);
    }
  });

  if (config.passwordLoginEnabled) {
    /** made from this address within a day; behind a proxy an address can be made up, so this slows somebody down and no more */
    const madeToday = async (ip: string) => {
      const [row] = await db.select({ n: sql<number>`count(*)::int` }).from(auditLog)
        .where(and(eq(auditLog.action, 'auth.register'), eq(auditLog.ip, ip), gt(auditLog.createdAt, new Date(Date.now() - 86_400_000))));
      return row!.n;
    };
    app.post('/api/auth/register', authLimit, async (req, reply) => {
      if (!config.passwordSignUpEnabled) throw new GameError('signup_closed');
      const parsed = signUpSchema.safeParse(req.body);
      if (!parsed.success) throw new GameError(parsed.error.issues.some((i) => i.path[0] === 'name') ? 'login_name_invalid' : 'password_length');
      const { name, password } = parsed.data;
      if (weakPassword(password, name)) throw new GameError('password_weak');
      if (await findPasswordAccount(db, name)) throw new GameError('login_taken'); // before the costly part
      if (await madeToday(req.ip) >= config.signUpsPerDay) throw new GameError('signup_limit');
      const accountId = await createPasswordAccount(db, name, await hashPassword(password));
      await createSession(db, config, reply, accountId);
      await db.transaction((tx) => audit(tx, accountId, 'auth.register', { provider: 'password' }, req.ip));
      return reply.code(201).send({ ok: true });
    });

    // Wrong passwords are counted by the name they are tried on: behind a proxy the address a request gives for itself can be
    // made up, so the limit per address does not stop anybody who guesses. A slot is taken first and given back on success.
    const guesses = app.createRateLimit({
      max: 10, timeWindow: '10 minutes', keyGenerator: (req: FastifyRequest) => `login:${loginKey((req.body as { name: string }).name)}`,
    });
    app.post('/api/auth/login', authLimit, async (req, reply) => {
      const parsed = signInSchema.safeParse(req.body);
      if (!parsed.success) throw new GameError('login_failed');
      const tries = await guesses(req);
      if (!tries.isAllowed && tries.isExceeded) throw new GameError('login_paused');
      const found = await findPasswordAccount(db, parsed.data.name);
      if (!await passwordMatches(parsed.data.password, found?.secretHash ?? null) || !found) throw new GameError('login_failed');
      await guesses(req, { refund: true });
      await createSession(db, config, reply, found.accountId);
      await db.transaction((tx) => audit(tx, found.accountId, 'auth.login', { provider: 'password' }, req.ip));
      return { ok: true };
    });
  }

  if (config.devLoginEnabled) {
    app.post('/api/auth/dev-login', authLimit, async (req, reply) => {
      const parsed = devLoginSchema.safeParse(req.body);
      if (!parsed.success) throw new GameError('invalid_request');
      if (config.DEV_ACCESS_CODE && !codeMatches(config.DEV_ACCESS_CODE, parsed.data.accessCode)) {
        throw new GameError('access_code_invalid');
      }
      const accountId = await upsertAccount(db, 'dev', parsed.data.name, parsed.data.name);
      await createSession(db, config, reply, accountId);
      await db.transaction((tx) => audit(tx, accountId, 'auth.login', { provider: 'dev' }, req.ip));
      return { ok: true };
    });
  }

  app.post('/api/auth/logout', async (req, reply) => {
    await destroySession(db, req, reply);
    return { ok: true };
  });
}
