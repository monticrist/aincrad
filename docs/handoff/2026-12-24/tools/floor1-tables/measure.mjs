// measure.mjs <out dir> <set…> [--max 10] [--again]: runs the sets (see jobs.mjs) from the worktree one stands in, a process a job, below normal
// priority. Another starts only while the computer has room, so that what others run is not held up; at least two keep going.
// A job whose result is there already is left out (--again repeats it). Results: <out dir>/<set>/<name>.txt; tables.mjs reads them.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import { jobs } from './jobs.mjs';
const kit = dirname(fileURLToPath(import.meta.url)), args = process.argv.slice(2), at = args.indexOf('--max'), max = at < 0 ? 10 : Number(args.splice(at, 2)[1]);
const again = args.includes('--again'), [out, ...sets] = args.filter((a) => a !== '--again');
const todo = sets.flatMap((set) => jobs(set, kit).map((j) => ({ ...j, file: `${out}/${set}/${j.name}.txt`, dir: `${out}/${set}` }))).filter((j) => again || !existsSync(j.file));
const times = () => os.cpus().reduce(([i, t], c) => [i + c.times.idle, t + Object.values(c.times).reduce((a, b) => a + b, 0)], [0, 0]);
let last = times(), running = 0, next = 0, failed = 0; const began = Date.now(), took = {};
const start = (j) => {
  running++; mkdirSync(j.dir, { recursive: true });
  const t = Date.now(), p = spawn(process.execPath, j.stdin ? ['--import', 'tsx', '--input-type=module', '-', ...j.args.map(String)] : ['--import', 'tsx', j.script, ...j.args.map(String)], { env: { ...process.env, ...j.env } });
  try { os.setPriority(p.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch {}
  const said = [], err = []; p.stdout.on('data', (d) => said.push(d)); p.stderr.on('data', (d) => err.push(d)); p.stdin.end(j.stdin ? readFileSync(j.stdin) : '');
  p.on('close', (code) => { running--; took[j.name] = (Date.now() - t) / 1000; const text = Buffer.concat(said).toString();
    if (!code) { writeFileSync(`${j.file}.part`, text); renameSync(`${j.file}.part`, j.file); } // only what is finished gets the name of a result
    else { failed++; writeFileSync(`${j.file}.failed`, text + Buffer.concat(err)); console.log(`!! ${j.name} (${code}): ${Buffer.concat(err).toString().split('\n').filter((l) => /Error|not done/.test(l)).slice(0, 2).join(' | ')}`); } });
};
const tick = () => {
  const now = times(), busy = 1 - (now[0] - last[0]) / Math.max(1, now[1] - last[1]); last = now;
  if (next < todo.length && (running < 2 || (running < max && busy < 0.88))) start(todo[next++]);
  if (next >= todo.length && !running) { console.log(`${todo.length} jobs, ${failed} failed, ${((Date.now() - began) / 1000).toFixed(0)}s; slowest: ${Object.entries(took).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([n, s]) => `${n} ${s.toFixed(0)}s`).join(', ')}`); process.exit(failed ? 1 : 0); }
  setTimeout(tick, 400);
};
tick();
