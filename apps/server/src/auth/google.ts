import { createHash, randomBytes } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { Config } from '../config.ts';

/**
 * Google OAuth 2.0 / OpenID Connect authorization-code flow with PKCE, state and nonce.
 * Endpoints are Google's published OIDC endpoints.
 */
const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const JWKS = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));

export const OAUTH_COOKIE = 'aincrad_oauth';

export interface OAuthPending {
  state: string;
  verifier: string;
  nonce: string;
}

const b64url = (buf: Buffer) => buf.toString('base64url');

export function redirectUri(config: Config) {
  return `${config.PUBLIC_ORIGIN}/api/auth/google/callback`;
}

export function beginGoogleLogin(config: Config): { url: string; pending: OAuthPending } {
  const pending: OAuthPending = { state: b64url(randomBytes(24)), verifier: b64url(randomBytes(48)), nonce: b64url(randomBytes(24)) };
  const challenge = b64url(createHash('sha256').update(pending.verifier).digest());
  const params = new URLSearchParams({
    client_id: config.GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri(config),
    response_type: 'code',
    scope: 'openid email profile',
    state: pending.state,
    nonce: pending.nonce,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    prompt: 'select_account',
  });
  return { url: `${AUTH_URL}?${params}`, pending };
}

export interface GoogleProfile {
  sub: string;
  email: string | null;
  name: string;
}

export async function completeGoogleLogin(config: Config, code: string, pending: OAuthPending): Promise<GoogleProfile> {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: config.GOOGLE_CLIENT_ID,
      client_secret: config.GOOGLE_CLIENT_SECRET,
      redirect_uri: redirectUri(config),
      grant_type: 'authorization_code',
      code_verifier: pending.verifier,
    }),
  });
  if (!res.ok) throw new Error(`token exchange failed: ${res.status}`);
  const body = (await res.json()) as { id_token?: string };
  if (!body.id_token) throw new Error('no id_token');
  const { payload } = await jwtVerify(body.id_token, JWKS, {
    issuer: ['https://accounts.google.com', 'accounts.google.com'],
    audience: config.GOOGLE_CLIENT_ID,
  });
  if (payload.nonce !== pending.nonce) throw new Error('nonce mismatch');
  if (typeof payload.sub !== 'string') throw new Error('no subject');
  const emailVerified = payload.email_verified === true;
  return {
    sub: payload.sub,
    email: emailVerified && typeof payload.email === 'string' ? payload.email : null,
    name: typeof payload.name === 'string' && payload.name ? payload.name.slice(0, 64) : '모험가',
  };
}
