/**
 * The training scene of the dashboard, moment by moment, to look at after a change to it (TrainingStage.tsx, trainingMotion.ts).
 *
 *   node --import tsx scripts/training-frames.mts [--base http://localhost:5180] [--out test-results/training]
 *
 * Needs a running web server with dev login. Makes three characters there: at a Sword Skill, at the basic attack and sparring.
 * Writes the page at 1366 and 390 wide and a sheet of 36 moments, 110 ms apart, for each.
 */
import { mkdirSync } from 'node:fs';
import { chromium, request } from '@playwright/test';
import { veteran } from '../tests/e2e/people.ts';

const arg = (name: string, or: string) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? or : process.argv[i + 1]!; };
const BASE = arg('base', 'http://localhost:5180'), OUT = arg('out', 'test-results/training');
const CASES = [
  ['skill', { skillId: 'oneHandedSword', swordSkillId: 'slant' }],
  ['basic', { skillId: 'oneHandedSword' }],
  ['spar', { skillId: 'oneHandedSword', opponentWeapon: 'spear' }],
] as const;
// as text: a function handed to the page would carry helpers of the compiler that the page does not know
const MOMENTS = `(async () => {
  const canvas = document.querySelector('.training-stage canvas'), out = [], began = performance.now();
  await new Promise((done) => {
    const frame = (now) => { if (now - began >= out.length * 110) out.push(canvas.toDataURL('image/jpeg', 0.8)); out.length < 36 ? requestAnimationFrame(frame) : done(); };
    requestAnimationFrame(frame);
  });
  return out;
})()`;

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });
await Promise.all(CASES.map(async ([name, order]) => {
  const api = await request.newContext({ baseURL: BASE });
  await veteran(api, `Train${name}`);
  const started = await api.post('/api/activity/start', { data: { type: 'training', ...order } });
  if (!started.ok()) throw new Error(`${name}: ${started.status()} ${await started.text()}`);
  for (const [width, height] of [[1366, 768], [390, 844]] as const) {
    const context = await browser.newContext({ baseURL: BASE, storageState: await api.storageState(), viewport: { width, height }, locale: 'ko-KR' });
    const page = await context.newPage();
    await page.goto('/');
    await page.locator('.training-stage canvas').waitFor();
    await page.screenshot({ path: `${OUT}/${name}-${width}.png` });
    if (width === 1366) {
      const moments = await page.evaluate<string[]>(MOMENTS);
      const sheet = await context.newPage();
      await sheet.setViewportSize({ width: 1600, height: 1100 });
      await sheet.setContent(`<body style="margin:0;display:grid;grid-template-columns:repeat(6,1fr);gap:2px;align-content:start">${moments.map((m) => `<img style="width:100%" src="${m}">`).join('')}`);
      await sheet.waitForTimeout(300);
      await sheet.screenshot({ path: `${OUT}/${name}-moments.png`, fullPage: true });
    }
    await context.close();
  }
}));
await browser.close();
console.log(`written to ${OUT}`);
