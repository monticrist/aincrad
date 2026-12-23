import { createHash, randomBytes } from 'node:crypto';
import { and, eq, gt, lt } from 'drizzle-orm';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Config } from '../config.ts';
import type { Db } from '../db/client.ts';
import { accounts, authIdentities, sessions } from '../db/schema.ts';
import { GameError } from '../errors.ts';

export const SESSION_COOKIE = 'aincrad_session';
const SESSION_DAYS = 30;

const hash = (token: string) => createHash('sha256').update(token).digest('hex');

export interface SessionAccount {
  id: string;
  displayName: string;
  role: 'player' | 'admin';
}

export async function upsertAccount(
  db: Db, provider: 'google' | 'dev', subject: string, displayName: string, email: string | null,
): Promise<string> {
  return db.transaction(async (tx) => {
    const [existing] = await tx.select().from(authIdentities)
      .where(and(eq(authIdentities.provider, provider), eq(authIdentities.subject, subject))).limit(1);
    if (existing) return existing.accountId;
    const [acc] = await tx.insert(accounts).values({ displayName, email }).returning({ id: accounts.id });
    await tx.insert(authIdentities).values({ provider, subject, accountId: acc!.id });
    return acc!.id;
  });
}

/** Names that read alike are one: the same letters in another case or width, or the same Hangul in other code points. */
export const loginKey = (name: string) => name.normalize('NFKC').trim().toLowerCase();

/** A new account with a password. Whoever is first has the name, also when two ask in the same moment. */
export async function createPasswordAccount(db: Db, name: string, secretHash: string): Promise<string> {
  return db.transaction(async (tx) => {
    const [acc] = await tx.insert(accounts).values({ displayName: name, email: null }).returning({ id: accounts.id });
    const [identity] = await tx.insert(authIdentities).values({ provider: 'password', subject: loginKey(name), accountId: acc!.id, secretHash })
      .onConflictDoNothing().returning({ accountId: authIdentities.accountId });
    if (!identity) throw new GameError('login_taken'); // takes the account back out as well
    return identity.accountId;
  });
}

export async function findPasswordAccount(db: Db, name: string): Promise<{ accountId: string; secretHash: string | null } | null> {
  const [row] = await db.select({ accountId: authIdentities.accountId, secretHash: authIdentities.secretHash }).from(authIdentities)
    .where(and(eq(authIdentities.provider, 'password'), eq(authIdentities.subject, loginKey(name)))).limit(1);
  return row ?? null;
}

export async function createSession(db: Db, config: Config, reply: FastifyReply, accountId: string, now = new Date()) {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(now.getTime() + SESSION_DAYS * 86_400_000);
  await db.insert(sessions).values({ tokenHash: hash(token), accountId, expiresAt });
  reply.setCookie(SESSION_COOKIE, token, {
    httpOnly: true, sameSite: 'lax', secure: config.secureCookies, path: '/', expires: expiresAt,
  });
}

export async function destroySession(db: Db, req: FastifyRequest, reply: FastifyReply) {
  const token = req.cookies[SESSION_COOKIE];
  if (token) await db.delete(sessions).where(eq(sessions.tokenHash, hash(token)));
  reply.clearCookie(SESSION_COOKIE, { path: '/' });
}

export async function resolveSession(db: Db, req: FastifyRequest, now = new Date()): Promise<SessionAccount | null> {
  const token = req.cookies[SESSION_COOKIE];
  if (!token || token.length > 128) return null;
  const [row] = await db.select({ id: accounts.id, displayName: accounts.displayName, role: accounts.role })
    .from(sessions).innerJoin(accounts, eq(accounts.id, sessions.accountId))
    .where(and(eq(sessions.tokenHash, hash(token)), gt(sessions.expiresAt, now))).limit(1);
  return row ?? null;
}

export async function purgeExpiredSessions(db: Db, now = new Date()) {
  await db.delete(sessions).where(lt(sessions.expiresAt, now));
}

export function requireAccount(req: FastifyRequest): SessionAccount {
  if (!req.account) throw new GameError('unauthorized');
  return req.account;
}

declare module 'fastify' {
  interface FastifyRequest {
    account: SessionAccount | null;
  }
}
