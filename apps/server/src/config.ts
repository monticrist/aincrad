import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';

/** A field left empty in a hosting form means the same as one that is not there. */
const optionalUrl = z.preprocess((v) => (v === '' ? undefined : v), z.string().url().optional());

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(8787),
  HOST: z.string().default('0.0.0.0'),
  /** Address the browser uses. On Render it may be left out: the platform names the service's own address. */
  PUBLIC_ORIGIN: optionalUrl,
  RENDER_EXTERNAL_URL: optionalUrl,
  DATABASE_URL: z.string().default('pglite://./data/pglite'),
  SESSION_SECRET: z.string().min(16).default('dev-only-insecure-session-secret'),
  GOOGLE_CLIENT_ID: z.string().optional().default(''),
  GOOGLE_CLIENT_SECRET: z.string().optional().default(''),
  DEV_LOGIN: z.string().optional().transform((v) => v === 'true'),
  /** Accounts with a name and a password of their own. On unless switched off, so that a new server can be played at once. */
  PASSWORD_LOGIN: z.string().optional().transform((v) => v !== 'false'),
  /**
   * Whether new accounts of that kind can still be made. Left empty: until there is Google to sign in with. Whoever has one signs in
   * with it either way, and can tie it to Google.
   */
  PASSWORD_SIGNUP: z.string().optional().transform((v) => (v ? v !== 'false' : null)),
  /** accounts with a password made from one address in a day; empty: a few in production */
  SIGNUPS_PER_DAY: z.preprocess((v) => (v === '' ? undefined : v), z.coerce.number().int().min(1).optional()),
  /** whoever runs the game: the numbers of their accounts, with commas between them. They get to see the report (/report) */
  ADMIN_ACCOUNTS: z.string().optional().transform((v) => (v ?? '').split(',').map((id) => id.trim().toLowerCase()).filter(Boolean)),
  /** where players write to: everybody can read it on /privacy */
  CONTACT_EMAIL: z.preprocess((v) => (typeof v === 'string' ? v.trim() || undefined : v), z.string().email().optional()),
  /** login attempts per IP per minute (raised only for the isolated E2E server) */
  AUTH_RATE_MAX: z.coerce.number().int().min(1).max(10000).default(20),
  /** requests per client per minute (a client = a signed-in session, else an IP; several QA testers may share one IP) */
  RATE_MAX: z.coerce.number().int().min(10).max(100000).default(600),
  WORKER_INTERVAL_MS: z.coerce.number().int().min(1000).default(15000),
  WEB_DIST: z.string().optional(),
  /** QA on the local network: accept requests whose Origin matches the Host they were sent to (e.g. http://192.168.0.10:5180). */
  ALLOW_LAN: z.string().optional().transform((v) => v === 'true'),
  /** When set, dev login requires this code (keeps strangers on the same network out during QA). */
  DEV_ACCESS_CODE: z.string().optional().default(''),
});

export type Config = Omit<z.infer<typeof envSchema>, 'PUBLIC_ORIGIN'> & {
  PUBLIC_ORIGIN: string; devLoginEnabled: boolean; googleEnabled: boolean; passwordLoginEnabled: boolean; passwordSignUpEnabled: boolean; signUpsPerDay: number; secureCookies: boolean;
};

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  for (const candidate of [resolve(process.cwd(), '.env'), resolve(process.cwd(), '../../.env')]) {
    if (env === process.env && existsSync(candidate)) {
      process.loadEnvFile(candidate);
      break;
    }
  }
  const parsed = envSchema.parse(env);
  const isProd = parsed.NODE_ENV === 'production';
  const publicOrigin = parsed.PUBLIC_ORIGIN ?? parsed.RENDER_EXTERNAL_URL;
  if (isProd) {
    if (!publicOrigin) throw new Error('PUBLIC_ORIGIN must be set in production (the address players open)');
    if (parsed.DEV_LOGIN) throw new Error('DEV_LOGIN=true is refused in production');
    if (parsed.SESSION_SECRET.startsWith('dev-only') || parsed.SESSION_SECRET.length < 32) {
      throw new Error('SESSION_SECRET must be a strong secret (32+ chars) in production');
    }
    if (parsed.DATABASE_URL.startsWith('pglite:')) throw new Error('Production requires PostgreSQL (postgres://)');
  }
  const PUBLIC_ORIGIN = publicOrigin ?? 'http://localhost:5180', googleEnabled = Boolean(parsed.GOOGLE_CLIENT_ID && parsed.GOOGLE_CLIENT_SECRET);
  return {
    ...parsed,
    PUBLIC_ORIGIN,
    devLoginEnabled: !isProd && parsed.DEV_LOGIN === true,
    passwordLoginEnabled: parsed.PASSWORD_LOGIN,
    passwordSignUpEnabled: parsed.PASSWORD_LOGIN && (parsed.PASSWORD_SIGNUP ?? !googleEnabled),
    signUpsPerDay: parsed.SIGNUPS_PER_DAY ?? (isProd ? 5 : 1000),
    googleEnabled,
    secureCookies: PUBLIC_ORIGIN.startsWith('https://'),
  };
}
