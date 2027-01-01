import type { MonsterSprite } from '@aincrad/shared';
import { clamp01, smooth, type Point } from './combatMotion.ts';
import { BODY_COLOR } from './fieldScene.ts';
import { FALL_MS, HOP_MS, mix, TIMES, type FoeMove } from './foeMotion.ts';

/** What a foe's move leaves beside its body (A86, A89): what flies, what is heard, where a blow has gone by. */
const oval = (c: CanvasRenderingContext2D, fill: string, x: number, y: number, w: number, h: number) => { c.fillStyle = fill; c.beginPath(); c.ellipse(x, y, w, h, 0, 0, 2 * Math.PI); c.fill(); };
const along = (a: Point, b: Point, k: number, rise = 0): Point => ({ x: mix(a.x, b.x, k), y: mix(a.y, b.y, k) - rise * 4 * k * (1 - k) });
const ring = (c: CanvasRenderingContext2D, color: string, width: number, x: number, y: number, w: number, h: number, tilt: number) => { c.beginPath(); c.lineWidth = width; c.strokeStyle = color; c.ellipse(x, y, w, h, tilt, 0, 2 * Math.PI); c.stroke(); };
const stone = (c: CanvasRenderingContext2D, x: number, y: number, size: number) => { oval(c, '#545a61', x, y, 5.4 * size, 5 * size); oval(c, '#a8aeb2', x - 1.4 * size, y - 1.6 * size, 2.8 * size, 2.2 * size); };
/** a long bone with two knobs at each end, turned by a */
const bone = (c: CanvasRenderingContext2D, x: number, y: number, a: number, size: number) => {
  const u = Math.cos(a) * size, v = Math.sin(a) * size;
  for (const [tone, w] of [['#8c8168', 6], ['#eadfc2', 4.2]] as const) {
    c.beginPath(); c.strokeStyle = tone; c.lineWidth = w * size; c.moveTo(x - 11 * u, y - 11 * v); c.lineTo(x + 11 * u, y + 11 * v); c.stroke();
    for (const i of [-1, 1]) for (const j of [-1, 1]) oval(c, tone, x + 12.5 * i * u - 2.8 * j * v, y + 12.5 * i * v + 2.8 * j * u, w * 0.72 * size, w * 0.72 * size);
  }
};
/** dust thrown up at a place on the ground: k from 0 to 1 */
const dust = (c: CanvasRenderingContext2D, at: Point, k: number, size: number, tone = '#cdb48a') => {
  if (k <= 0 || k >= 1) return;
  c.globalAlpha = 0.75 * (1 - k);
  for (const i of [-1, 0, 1]) oval(c, tone, at.x + i * (7 + 13 * k) * size, at.y - (2 + (i ? 4 : 9) * k) * size, (3 + 4.5 * k) * size, (2.2 + 3 * k) * size);
  c.globalAlpha = 1;
};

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
      if (look !== 'ringer') stone(c, p.x, p.y, scale);
      else { const spin = Math.sin(now / 42), w = (3.5 + 12 * Math.abs(spin)) * scale; ring(c, '#7b6632', 4.4 * scale, p.x, p.y, w, 13 * scale, 0.25); ring(c, '#d9bd6e', 2 * scale, p.x, p.y - scale, w, 13 * scale, 0.25); }
    }
  } else if (m.how === 'kick') {
    // one stone for every time its hooves go out behind it
    const k = (now - launch) / Math.max(1, m.at - launch), p = along({ x: at.x - 44 * scale, y: at.y - 25 * scale }, chest, k, 8 * scale);
    if (k > 0 && k < 1) { stone(c, p.x, p.y, 0.95 * scale); stone(c, p.x + 9 * scale, p.y + 5 * scale, 0.45 * scale); }
    dust(c, { x: at.x - 20 * scale, y: at.y }, (now - launch) / 340, 0.8 * scale);
  } else if (m.how === 'drop') {
    const k = (now - launch) / Math.max(1, m.at - launch), crown: Point = { x: to.x, y: to.y - 50 * scale }, s = (now - m.at) / 620;
    if (k > 0 && k < 1) bone(c, to.x, mix(at.y - 74 * scale, crown.y, k * k), 0.25 + 1.5 * k, scale);
    // it is in pieces, and they lie about until they have been picked up
    else if (s >= 0 && s < 1) for (const [i, [x, far]] of ([[-19, 15], [-7, 24], [9, 21], [20, 13]] as const).entries()) {
      const f = clamp01(s * 2.4), q = along(crown, { x: to.x + x * scale, y: to.y + (i % 2 ? 3 : -2) * scale }, f, far * scale), a = i * 1.3 + 5 * f;
      c.globalAlpha = 1 - clamp01((s - 0.7) / 0.3); c.strokeStyle = '#eadfc2'; c.lineWidth = 3.4 * scale; c.beginPath();
      c.moveTo(q.x - 4 * Math.cos(a) * scale, q.y - 3 * Math.sin(a) * scale); c.lineTo(q.x + 4 * Math.cos(a) * scale, q.y + 3 * Math.sin(a) * scale); c.stroke();
    }
  } else if (m.how === 'roll') {
    dust(c, { x: to.x + 14 * scale, y: to.y }, (now - m.at) / 380, 1.1 * scale, '#a98a55');
  } else if (m.how === 'runby') {
    for (let j = 0; j < 4; j++) dust(c, along(at, to, j * 0.25), (now - launch - j * 55) / 420, 0.7 * scale);
  } else if (m.how === 'bound') {
    // the dust of every landing
    const n = Math.floor((now - m.from) / HOP_MS);
    if (n > 0 && now < m.at) dust(c, at, (now - m.from - n * HOP_MS) / 300, 0.75 * scale);
    for (let j = 0; j < 4; j++) dust(c, { x: at.x + j * 11 * scale, y: at.y }, (now - m.at - j * 70) / 380, 0.8 * scale);
  } else if (m.how === 'topple') {
    dust(c, at, (now - m.from - FALL_MS * 0.8) / 420, 1.1 * scale, '#b9ab92');
  } else if (m.how === 'burst') {
    // spores on all sides at once, and most of them where somebody has stirred the air
    const k = (now - m.at) / (stay + 260);
    if (k > 0 && k < 1) for (let j = 0; j < 22; j++) {
      const a = j * 2.4, out = (0.4 + (j % 5) * 0.15) * smooth(k * 1.5), from: Point = { x: at.x, y: at.y - 24 * scale };
      const p = j % 3 ? along(from, { x: chest.x + Math.cos(a) * 22 * scale, y: chest.y + Math.sin(a) * 18 * scale }, clamp01(k * 2.2 - (j % 7) * 0.05), 8 * scale) : { x: from.x + Math.cos(a) * 62 * out * scale, y: from.y + Math.sin(a) * 34 * out * scale };
      c.globalAlpha = 0.9 * (1 - smooth(k)); oval(c, j % 2 ? '#f6f3e6' : BODY_COLOR[look], p.x, p.y, (2.6 + (j % 4)) * scale, (2.3 + (j % 4)) * scale);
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
