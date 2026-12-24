/**
 * Browser tests at several window sizes at the same time, each with a server and a database of its own. Prints only what failed.
 *
 *   node scripts/e2e-side-by-side.mjs                                      every test at the four sizes (about 11 minutes)
 *   node scripts/e2e-side-by-side.mjs "desktop-1366:1:stories errands" "mobile-390:2:layout.spec"
 *                                                                          <project>:<slot 1 to 4>:<which tests>
 *
 * Do not edit files of apps/web while it runs: the pages under test would reload. The whole output: test-results/side-<slot>.log
 */
import { spawn } from 'node:child_process';
import { mkdirSync, openSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const jobs = process.argv.slice(2);
if (!jobs.length) jobs.push('desktop-1920:1', 'desktop-1366:2', 'tablet-768:3', 'mobile-390:4');
mkdirSync('test-results', { recursive: true });
const cache = resolve('node_modules/.cache/playwright'); // the system's temporary folder may be full

const codes = await Promise.all(jobs.map(async (job, i) => {
  await new Promise((go) => setTimeout(go, i * 4000)); // they do not all build at once
  const [project, slot, args = ''] = job.split(':');
  const log = `test-results/side-${slot}.log`, fd = openSync(log, 'w');
  const child = spawn(process.execPath, ['node_modules/@playwright/test/cli.js', 'test', `--project=${project}`, ...args.split(' ').filter(Boolean)],
    { env: { PWTEST_CACHE_DIR: cache, ...process.env, E2E_SLOT: slot }, stdio: ['ignore', fd, fd] });
  const code = await new Promise((done) => child.on('exit', done));
  const told = readFileSync(log, 'utf8').split('\n').filter((l) => /^ {2}\d+\) |\d+ (passed|failed|skipped|flaky)|Error:|Locator:|^\s+> \d+ \|/.test(l));
  console.log([`== ${project} exit ${code}`, ...new Set(told.map((l) => l.slice(0, 220)))].join('\n'));
  return code;
}));
process.exit(codes.some(Boolean) ? 1 : 0);
