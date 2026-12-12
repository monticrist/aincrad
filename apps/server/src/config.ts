import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(8787),
  HOST: z.string().default('0.0.0.0'),
  PUBLIC_ORIGIN: z.string().url().default('http://localhost:5180'),
  DATABASE_URL: z.string().default('pglite://./data/pglite'),
  SESSION_SECRET: z.string().min(16).default('dev-only-insecure-session-secret'),
  GOOGLE_CLIENT_ID: z.string().optional().default(''),
  GOOGLE_CLIENT_SECRET: z.string().optional().default(''),
  DEV_LOGIN: z.string().optional().transform((v) => v === 'true'),
  WORKER_INTERVAL_MS: z.coerce.number().int().min(1000).default(15000),
  WEB_DIST: z.string().optional(),
});

export type Config = z.infer<typeof envSchema> & { devLoginEnabled: boolean; googleEnabled: boolean; secureCookies: boolean };

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  for (const candidate of [resolve(process.cwd(), '.env'), resolve(process.cwd(), '../../.env')]) {
    if (env === process.env && existsSync(candidate)) {
      process.loadEnvFile(candidate);
      break;
    }
  }
  const parsed = envSchema.parse(env);
  const isProd = parsed.NODE_ENV === 'production';
  if (isProd) {
    if (parsed.DEV_LOGIN) throw new Error('DEV_LOGIN=true is refused in production');
    if (parsed.SESSION_SECRET.startsWith('dev-only') || parsed.SESSION_SECRET.length < 32) {
      throw new Error('SESSION_SECRET must be a strong secret (32+ chars) in production');
    }
    if (parsed.DATABASE_URL.startsWith('pglite:')) throw new Error('Production requires PostgreSQL (postgres://)');
  }
  return {
    ...parsed,
    devLoginEnabled: !isProd && parsed.DEV_LOGIN === true,
    googleEnabled: Boolean(parsed.GOOGLE_CLIENT_ID && parsed.GOOGLE_CLIENT_SECRET),
    secureCookies: parsed.PUBLIC_ORIGIN.startsWith('https://'),
  };
}
