import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import { buildApp } from '../../src/app.ts';
import { loadConfig } from '../../src/config.ts';
import { openDb } from '../../src/db/client.ts';
import { seedWorld } from '../../src/db/seed.ts';
import { characters } from '../../src/db/schema.ts';
import { settleOverdue } from '../../src/services/activity.ts';

const [phase, url] = process.argv.slice(2);
assert(phase === 'write' || phase === 'resume');
if (typeof url !== 'string' || !url.startsWith('pglite://') || !url.includes('.aincrad-restart-')) {
  throw new Error('Only disposable test databases are permitted');
}
const start = new Date('2026-12-01T00:00:00Z');
// The pending character origin revealed before the restart, kept beside the disposable database.
const originFile = url.slice('pglite://'.length).replace(/\/db$/, '/origin.json');
const config = loadConfig({
  NODE_ENV: 'test', DEV_LOGIN: 'true', PUBLIC_ORIGIN: 'http://localhost:5173',
  SESSION_SECRET: 'test-secret-test-secret',
} as NodeJS.ProcessEnv);
async function pendingOrigin(app: FastifyInstance) {
  const login = await app.inject({ method: 'POST', url: '/api/auth/dev-login', payload: { name: 'origin-restart' } });
  assert.equal(login.statusCode, 200, login.body);
  const c = login.cookies.find(x => x.name === 'aincrad_session')!;
  const res = await app.inject({ method: 'GET', url: '/api/characters/origin', headers: { cookie: `aincrad_session=${c.value}` } });
  assert.equal(res.statusCode, 200, res.body);
  return res.body;
}
const mark = (stage: string) => console.log(`restart:${phase}:${stage}`);
mark('open');
const handle = await openDb(url);
mark('opened');
try {
  if (phase === 'write') {
    await seedWorld(handle.db);
    mark('seeded');
    const app = await buildApp({ db: handle.db, config, now: () => start });
    try {
      const login = await app.inject({ method: 'POST', url: '/api/auth/dev-login', payload: { name: 'restart' } });
      assert.equal(login.statusCode, 200, login.body);
      const c = login.cookies.find(x => x.name === 'aincrad_session');
      assert(c?.httpOnly);
      const cookie = `aincrad_session=${c.value}`;
      const create = await app.inject({ method: 'POST', url: '/api/characters', headers: { cookie },
        payload: { name: 'Restarter', startingWeapon: 'spear' } });
      assert.equal(create.statusCode, 201, create.body);
      const activity = await app.inject({ method: 'POST', url: '/api/activity/start', headers: { cookie },
        payload: { type: 'training', skillId: 'spear', swordSkillId: 'spearLineThrust' } });
      assert.equal(activity.statusCode, 200, activity.body);
      mark('activity-started');
      writeFileSync(originFile, await pendingOrigin(app));
      mark('origin-revealed');
    } finally {
      await app.close();
      mark('app-closed');
    }
  } else {
    const later = new Date(start.getTime() + 120 * 60_000);
    assert.equal(await settleOverdue(handle.db, later), 1);
    assert.equal(await settleOverdue(handle.db, later), 0);
    const [row] = await handle.db.select().from(characters).where(eq(characters.name, 'Restarter'));
    assert(row);
    assert(row.level >= 2);
    assert.equal(row.familiarity.weapons.spear?.use?.seen, 120);
    assert.equal(row.familiarity.swordSkills?.spearLineThrust?.seen, 120);
    mark('settled');
    const app = await buildApp({ db: handle.db, config, now: () => later });
    try {
      assert.equal(await pendingOrigin(app), readFileSync(originFile, 'utf8'));
      mark('origin-kept');
    } finally {
      await app.close();
    }
  }
} finally {
  mark('close');
  await handle.close();
  mark('closed');
}
mark('complete');
