import { createHash, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { signInSchema, signUpSchema, type MeResponse } from '@aincrad/shared';
import type { AppContext } from '../app.ts';
import { beginGoogleLogin, completeGoogleLogin, OAUTH_COOKIE, type OAuthPending } from '../auth/google.ts';
import { hashPassword, passwordMatches, weakPassword } from '../auth/password.ts';
import { createPasswordAccount, createSession, destroySession, findPasswordAccount, loginKey, upsertAccount } from '../auth/sessions.ts';
import { GameError } from '../errors.ts';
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

  app.get('/api/me', async (req): Promise<MeResponse> => ({
    account: req.account,
    devLoginAvailable: config.devLoginEnabled,
    googleLoginAvailable: config.googleEnabled,
    passwordLoginAvailable: config.passwordLoginEnabled,
    devAccessCodeRequired: config.devLoginEnabled && config.DEV_ACCESS_CODE !== '',
  }));

  app.get('/api/auth/google/start', authLimit, async (_req, reply) => {
    if (!config.googleEnabled) throw new GameError('not_found');
    const { url, pending } = beginGoogleLogin(config);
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
    if (pending.state !== q.data.state) return reply.redirect('/login?error=oauth');
    try {
      const profile = await completeGoogleLogin(config, q.data.code, pending);
      const accountId = await upsertAccount(db, 'google', profile.sub, profile.name, profile.email);
      await createSession(db, config, reply, accountId);
      await db.transaction((tx) => audit(tx, accountId, 'auth.login', { provider: 'google' }, req.ip));
      return reply.redirect('/');
    } catch (err) {
      req.log.warn({ err }, 'google login failed');
      return reply.redirect('/login?error=oauth');
    }
  });

  if (config.passwordLoginEnabled) {
    app.post('/api/auth/register', authLimit, async (req, reply) => {
      const parsed = signUpSchema.safeParse(req.body);
      if (!parsed.success) throw new GameError(parsed.error.issues.some((i) => i.path[0] === 'name') ? 'login_name_invalid' : 'password_length');
      const { name, password } = parsed.data;
      if (weakPassword(password, name)) throw new GameError('password_weak');
      if (await findPasswordAccount(db, name)) throw new GameError('login_taken'); // before the costly part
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
      const accountId = await upsertAccount(db, 'dev', parsed.data.name, parsed.data.name, null);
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
