import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('./helpers/restart-process.ts', import.meta.url));

function run(phase: 'write' | 'resume', url: string) {
  // Each process owns a fresh Node/WASM runtime, exactly as in a real server restart.
  // No shell, no production database, and no suppression of native exit failures.
  const result = spawnSync(process.execPath, ['--import', 'tsx', script, phase, url], {
    cwd: process.cwd(), encoding: 'utf8', timeout: 30_000, windowsHide: true,
    env: { ...process.env, NODE_ENV: 'test' },
  });
  const diagnostic = [
    `restart phase=${phase} status=${result.status} signal=${result.signal} node=${process.version}`,
    result.error?.stack, result.stdout, result.stderr,
  ].filter(Boolean).join('\n');
  expect(result.error, diagnostic).toBeUndefined();
  expect(result.status, diagnostic).toBe(0);
  expect(result.stdout, diagnostic).toContain(`restart:${phase}:complete`);
}

describe('on-disk settlement integrity', () => {
  it('resumes offline progression after a server restart (on-disk database)', () => {
    // Keep the disposable DB on the same drive as the checkout instead of an
    // OS temp directory with a potentially different filesystem or path encoding.
    const dir = mkdtempSync(join(process.cwd(), '.aincrad-restart-'));
    const url = `pglite://${join(dir, 'db').replaceAll('\\', '/')}`;
    try {
      run('write', url);
      run('resume', url);
    } finally {
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  }, 90_000);
});
