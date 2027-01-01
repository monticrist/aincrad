import type { MonsterSprite } from '@aincrad/shared';
import { clamp01, smooth, type Point } from './combatMotion.ts';
import { BODY_COLOR } from './fieldScene.ts';
import { mix, TIMES, type FoeMove } from './foeMotion.ts';

/** What a foe's move leaves beside its body (A86): what flies, what is heard, where a blow has gone by. */
const oval = (c: CanvasRenderingContext2D, fill: string, x: number, y: number, w: number, h: number) => { c.fillStyle = fill; c.beginPath(); c.ellipse(x, y, w, h, 0, 0, 2 * Math.PI); c.fill(); };
const along = (a: Point, b: Point, k: number, rise = 0): Point => ({ x: mix(a.x, b.x, k), y: mix(a.y, b.y, k) - rise * 4 * k * (1 - k) });

/** A stone in the air, a spray, the sound of a call, the trace of a sweep and the coils round whom a grip holds. `at` and `to`: where the foe and its target stand. */
export function drawFoeMove(c: CanvasRenderingContext2D, m: FoeMove, now: number, at: Point, to: Point, scale: number, look: MonsterSprite, still = false) {
  const [strike, stay] = TIMES[m.how], launch = Math.max(m.from, m.at - strike), landed = now >= m.at;
  const head: Point = { x: at.x - 12 * scale, y: at.y - 40 * scale }, chest: Point = { x: to.x, y: to.y - 26 * scale };
  c.save(); c.lineCap = 'round';
  if (m.how === 'wrap' && m.after !== undefined && m.cut === undefined && now < m.at + stay) {
    // it lies round its target, and draws tighter with every squeeze
    const tight = still ? 0 : 1 - clamp01((now - (landed ? m.at : m.after)) / 260);
    for (const [j, y] of [8, 18, 28].entries()) for (const [width, tone] of [[9, '#343b28'], [7.5, '#747843'], [2.2, '#959454']] as const) {
      c.beginPath(); c.lineWidth = width * scale; c.strokeStyle = tone;
      c.ellipse(to.x, to.y - y * scale, (17 - j - 3 * tight) * scale, (6.5 - tight) * scale, 0.1, 0, Math.PI); c.stroke();
    }
  }
  if (still || m.cut !== undefined) { c.restore(); return; }
  if (m.how === 'throw') {
    const home = m.back !== undefined && now >= m.at, k = home ? (now - m.at) / Math.max(1, m.back! - m.at) : (now - launch) / Math.max(1, m.at - launch);
    if (k > 0 && k < 1) {
      const p = home ? along(chest, head, k, 30 * scale) : along({ x: at.x + 2 * scale, y: at.y - 56 * scale }, chest, k, 13 * scale);
      oval(c, '#545a61', p.x, p.y, 5.4 * scale, 5 * scale); oval(c, '#a8aeb2', p.x - 1.4 * scale, p.y - 1.6 * scale, 2.8 * scale, 2.2 * scale);
    }
  } else if (m.how === 'spray') {
    const k = (now - launch) / (m.at - launch + 190);
    if (k > 0 && k < 1) for (let j = 0; j < 9; j++) {
      const u = clamp01(k * 1.5 - j * 0.05), p = along(head, { x: chest.x + ((j * 7) % 9 - 4) * 4 * scale, y: chest.y + ((j * 5) % 9 - 4) * 4 * scale }, u, 5 * scale);
      c.globalAlpha = u ? 1 - clamp01((k - 0.62) / 0.38) : 0;
      oval(c, BODY_COLOR[look], p.x, p.y, (4.2 - (j % 3)) * scale, (3.6 - (j % 3)) * scale);
    }
  } else if (m.how === 'call') {
    for (let j = 0; j < 3; j++) {
      const r = (now - m.at) / 480 - j * 0.22;
      if (r <= 0 || r >= 1) continue;
      c.globalAlpha = 1 - r; c.strokeStyle = '#fff3cf'; c.lineWidth = 2.6 * scale; c.beginPath(); c.arc(head.x, head.y, (10 + 34 * r) * scale, Math.PI * 0.72, Math.PI * 1.28); c.stroke();
    }
  } else if (m.how === 'hold' && landed && now < m.at + 210) {
    // both blades have crossed where its target stands
    c.globalAlpha = 1 - (now - m.at) / 210; c.strokeStyle = '#f4f0d8'; c.lineWidth = 3.4 * scale;
    for (const i of [-1, 1]) { c.beginPath(); c.moveTo(chest.x + 19 * i * scale, chest.y - 19 * scale); c.quadraticCurveTo(chest.x + 7 * i * scale, chest.y + 7 * scale, chest.x - 17 * i * scale, chest.y + 13 * scale); c.stroke(); }
  } else if ((m.how === 'sweep' || m.how === 'whirl') && now >= launch) {
    const d = clamp01((now - launch) / Math.max(1, m.at - launch)), a = Math.atan2((to.y - at.y) / 0.42, to.x - at.x), b = clamp01((now - m.at) / (stay + 120));
    c.globalAlpha = 0.85 * (1 - b); c.strokeStyle = '#fff3cf'; c.lineWidth = 5 * scale; c.beginPath();
    c.ellipse(at.x, at.y - 6 * scale, 42 * scale, 17 * scale, 0, a + 1.25 - 2.5 * smooth(d), a + 1.25); c.stroke();
  }
  c.restore();
}
