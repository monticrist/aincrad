import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDb } from '../src/db/client.ts';

/** The built page as the server gives it out: the same for every address of the game, with a full address for the picture of a shared link. */
let app: FastifyInstance, handle: Awaited<ReturnType<typeof openDb>>;
const dist = mkdtempSync(join(tmpdir(), 'aincrad-page-'));
beforeAll(async () => {
  writeFileSync(join(dist, 'index.html'), readFileSync(resolve(import.meta.dirname, '../../web/index.html')));
  writeFileSync(join(dist, 'share.jpg'), 'a picture');
  mkdirSync(join(dist, 'assets'));
  writeFileSync(join(dist, 'assets/main-1a2b.js'), 'void 0;');
  handle = await openDb('pglite://memory');
  app = await buildApp({ db: handle.db, now: () => new Date(), config: loadConfig({ NODE_ENV: 'test', PUBLIC_ORIGIN: 'https://game.example', SESSION_SECRET: 'test-secret-test-secret', WEB_DIST: dist } as NodeJS.ProcessEnv) });
});
afterAll(async () => { await app.close(); await handle.close(); rmSync(dist, { recursive: true }); });

it('is there at every address of the game, asked for anew each time', async () => {
  const first = await app.inject('/');
  expect(first.statusCode).toBe(200);
  for (const url of ['/i/abcdefgh', '/hunting', '/index.html', '/world?view=news']) {
    const res = await app.inject(url);
    expect([res.statusCode, res.headers['content-type'], res.headers['cache-control']], url).toEqual([200, 'text/html; charset=utf-8', 'no-cache']);
    expect(res.body, url).toBe(first.body);
  }
  expect((await app.inject('/api/nothing')).statusCode).toBe(404);
});

it('shows its picture beside a shared link, by its full address', async () => {
  const { body } = await app.inject('/i/abcdefgh');
  expect(body).toContain('<meta property="og:image" content="https://game.example/share.jpg" />');
  expect(body).toContain('property="og:title"');
  expect((await app.inject('/share.jpg')).headers['cache-control']).toBe('no-cache');
  expect((await app.inject('/assets/main-1a2b.js')).headers['cache-control']).toContain('immutable');
});
