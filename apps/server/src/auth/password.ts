import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

/**
 * scrypt with the smallest setting OWASP recommends for a small server: 16 MiB a hash, so a machine of 512 MB copes. The numbers
 * are kept with every hash; raising them here leaves the old passwords valid.
 */
const COST = { N: 2 ** 14, r: 8, p: 5 };
const KEY_BYTES = 32;

/** One hash at a time: they take most of a small server's second, and a rush of sign-ins must not take the game down with it. */
let queue: Promise<unknown> = Promise.resolve();
function derive(password: string, salt: Buffer, cost: typeof COST): Promise<Buffer> {
  const run = () => new Promise<Buffer>((resolve, reject) => {
    // the same password typed on another keyboard can arrive as other code points (Hangul above all)
    scrypt(password.normalize('NFKC'), salt, KEY_BYTES, { ...cost, maxmem: 256 * cost.N * cost.r }, (err, key) => (err ? reject(err) : resolve(key)));
  });
  const mine = queue.then(run, run);
  queue = mine.catch(() => undefined);
  return mine;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt, COST);
  return ['scrypt', COST.N, COST.r, COST.p, salt.toString('base64url'), key.toString('base64url')].join('$');
}

const NOBODY = `scrypt$${COST.N}$${COST.r}$${COST.p}$${randomBytes(16).toString('base64url')}$${randomBytes(KEY_BYTES).toString('base64url')}`;

/** An unknown name (`null`) takes as long as a wrong password, so the time an answer takes does not tell which names exist. */
export async function passwordMatches(password: string, stored: string | null): Promise<boolean> {
  const [, N, r, p, salt, key] = (stored ?? NOBODY).split('$');
  const expected = Buffer.from(key!, 'base64url');
  const given = await derive(password, Buffer.from(salt!, 'base64url'), { N: Number(N), r: Number(r), p: Number(p) });
  return stored !== null && timingSafeEqual(expected, given);
}

/** What everybody tries first. Length does the rest: no rules about signs and digits. */
const COMMON = new Set([
  '12345678', '123456789', '1234567890', '87654321', '11111111', '00000000', '12341234', '123123123', '1q2w3e4r', '1q2w3e4r5t',
  'qwertyui', 'qwerty123', 'qwertyuiop', 'asdfasdf', 'password', 'password1', 'password123', 'iloveyou', 'aincrad1', 'swordart',
  'swordartonline', 'linkstart',
]);
export function weakPassword(password: string, loginName: string): boolean {
  const p = password.toLowerCase();
  return COMMON.has(p) || p.includes(loginName.toLowerCase()) && p.length < loginName.length + 4 || new Set(p).size < 3;
}
