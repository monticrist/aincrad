import type { fieldLayout } from './fieldScene.ts';

type Ctx = CanvasRenderingContext2D;
type Point = { x: number; y: number };

function shape(c: Ctx, fill: string, ...xy: number[]) {
  c.fillStyle = fill; c.beginPath();
  for (let i = 0; i < xy.length; i += 2) c.lineTo(xy[i]!, xy[i + 1]!);
  c.closePath(); c.fill();
}
function stroke(c: Ctx, color: string, width: number, ...xy: number[]) {
  c.strokeStyle = color; c.lineWidth = width; c.lineCap = 'round'; c.beginPath();
  for (let i = 0; i < xy.length; i += 2) c.lineTo(xy[i]!, xy[i + 1]!);
  c.stroke();
}

/** The yard on the open ground: trodden earth, its ring, a fence behind and a rack of practice blades. */
export function drawTrainingYard(c: Ctx, l: ReturnType<typeof fieldLayout>) {
  const { x, y, rx, ry, point, scale } = l;
  c.save();
  c.beginPath(); c.ellipse(x, y, rx * 0.6, ry * 0.6, 0, 0, Math.PI * 2); c.fillStyle = '#d9bd86'; c.fill();
  c.lineWidth = 3 * scale; c.strokeStyle = '#b3945f'; c.stroke();
  c.beginPath(); c.ellipse(x, y, rx * 0.46, ry * 0.46, 0, 0, Math.PI * 2); c.lineWidth = 1.5 * scale; c.strokeStyle = '#f4e3b8'; c.stroke();
  // the fence stands along the two far edges
  const posts = [...Array.from({ length: 5 }, (_, i) => point(-0.86 + i * 0.43, -0.86)), ...Array.from({ length: 4 }, (_, i) => point(0.86, -0.43 + i * 0.43))];
  for (let i = 1; i < posts.length; i++) for (const h of [11, 20]) {
    const a = posts[i - 1]!, b = posts[i]!;
    stroke(c, '#7a5a3c', 3.4 * scale, a.x, a.y - h * scale, b.x, b.y - h * scale);
    stroke(c, '#b98d5d', 1.4 * scale, a.x, a.y - (h + 0.8) * scale, b.x, b.y - (h + 0.8) * scale);
  }
  for (const p of posts) { stroke(c, '#5e432c', 5 * scale, p.x, p.y, p.x, p.y - 26 * scale); stroke(c, '#a57c50', 2 * scale, p.x - scale, p.y - 1, p.x - scale, p.y - 26 * scale); }
  const r = point(0.62, -0.66);
  c.translate(r.x, r.y); c.scale(scale, scale);
  for (const [dx, tilt] of [[-9, -2], [0, 1], [9, 3]] as const) {
    stroke(c, '#d9e2e6', 2.4, dx, 1, dx + tilt, -27); stroke(c, '#6b4a30', 3, dx + tilt, -27, dx + tilt * 1.25, -34); stroke(c, '#c79a4c', 2, dx + tilt - 4, -27, dx + tilt + 4, -27);
  }
  stroke(c, '#5e432c', 3.4, -16, 3, -16, -17); stroke(c, '#5e432c', 3.4, 16, 3, 16, -17); stroke(c, '#8f6841', 3.4, -17, -16, 17, -16);
  c.restore();
}

/** A practice post: a stake with a crossbar, bound in straw. `sway` 0…1 leans it away from the blow. */
export function drawTrainingPost(c: Ctx, at: Point, scale: number, sway: number) {
  c.save(); c.translate(at.x, at.y); c.scale(scale, scale);
  c.beginPath(); c.ellipse(0, 1, 13, 5, 0, 0, Math.PI * 2); c.fillStyle = '#17233755'; c.fill();
  shape(c, '#7a5a3c', -8, 1, 0, -4, 8, 1, 0, 5);
  c.rotate(sway * 0.2);
  stroke(c, '#5e432c', 6, 0, 0, 0, -46); stroke(c, '#5e432c', 5, -15, -31, 15, -36);
  stroke(c, '#a57c50', 2, -14, -32, 14, -37);
  shape(c, '#c9a14f', -8, -9, 8, -9, 10, -24, 9, -38, -9, -38, -10, -24);
  shape(c, '#e7c878', -8, -9, -1, -9, 0, -38, -9, -38, -10, -24);
  for (const h of [-15, -24, -33]) stroke(c, '#8a5a34', 2.2, -9.5, h, 9.5, h);
  c.beginPath(); c.ellipse(0, -46, 7.5, 8, 0, 0, Math.PI * 2); c.fillStyle = '#d8b563'; c.fill();
  c.beginPath(); c.ellipse(-2, -47, 4.5, 6, 0, 0, Math.PI * 2); c.fillStyle = '#efd68d'; c.fill();
  stroke(c, '#8a5a34', 2.2, -6, -40, 6, -40);
  c.restore();
}
