/** A rock that comes apart in layers under bare hands (A69), in the scene of TrainingStage. */
type Ctx = CanvasRenderingContext2D;
type Point = { x: number; y: number };
type P = readonly [number, number];

/** Each layer from the outside in: its outline from the foot on the left round to the foot on the right, and the edges of its face. */
const LAYERS: readonly { rim: readonly P[]; a: P; b: P; foot: readonly [P, P]; tones: readonly string[]; edge: string }[] = [
  { rim: [[-102, 0], [-112, -58], [-80, -122], [-22, -156], [48, -149], [98, -100], [112, -36], [102, 0]], a: [-34, -90], b: [40, -94], foot: [[-42, 0], [54, 0]],
    tones: ['#8b8f7e', '#a9ab95', '#bdbea6', '#8e9184', '#5f665f', '#7b8073'], edge: '#4c534c' },
  { rim: [[-76, 0], [-82, -52], [-56, -100], [-10, -128], [42, -121], [76, -78], [84, -28], [78, 0]], a: [-20, -74], b: [32, -78], foot: [[-26, 0], [40, 0]],
    tones: ['#75828b', '#93a1a9', '#aab7bd', '#788690', '#47545f', '#64727c'], edge: '#35424d' },
  { rim: [[-48, 0], [-52, -36], [-34, -70], [-2, -88], [32, -82], [52, -52], [56, -20], [50, 0]], a: [-12, -54], b: [24, -56], foot: [[-14, 0], [28, 0]],
    tones: ['#5b5566', '#776f84', '#8f879b', '#5e586b', '#312f3d', '#494556'], edge: '#23222d' },
];
/** Cracks run out from where the fist lands, one after another. */
const CRACKS: readonly (readonly P[])[] = [
  [[0, 0], [-11, -16], [-7, -34], [-21, -56], [-17, -78]], [[0, 0], [17, -13], [20, -33], [37, -52], [34, -80]], [[0, 0], [-19, 4], [-31, -6], [-52, 1], [-70, -7]],
  [[0, 0], [19, 6], [34, -3], [57, 6], [82, -2]], [[0, 0], [-6, 18], [3, 30], [-4, 50]], [[0, 0], [15, 19], [28, 25], [38, 48]], [[0, 0], [-17, 15], [-27, 29], [-41, 34]],
];
/** what has come off lies at its foot, two pieces for every layer */
const RUBBLE: readonly (readonly [number, number, number])[] = [[-118, 10, 1.1], [112, 12, 1.2], [-86, 20, 0.8], [84, 22, 0.75]];

function shape(c: Ctx, fill: string, points: readonly P[]) {
  c.fillStyle = fill; c.beginPath();
  for (const [x, y] of points) c.lineTo(x, y);
  c.closePath(); c.fill();
}
/** the first `share` of a broken line */
function run(c: Ctx, points: readonly P[], share: number) {
  let left = share * (points.length - 1);
  c.beginPath(); c.moveTo(points[0]![0], points[0]![1]);
  for (let i = 1; i < points.length && left > 0; i++, left--) {
    const [x, y] = points[i]!, [px, py] = points[i - 1]!, k = Math.min(1, left);
    c.lineTo(px + (x - px) * k, py + (y - py) * k);
  }
  c.stroke();
}

/** Drawn this much smaller than it is written down: twice as tall as who stands before it. */
export const ROCK_SIZE = 0.54;
/** How far its left foot is from the middle, at scale 1: the smaller it gets, the nearer one steps. */
export const rockReach = (layer: number): number => -LAYERS[Math.min(LAYERS.length, layer) - 1]!.rim[1]![0] * ROCK_SIZE;

/** `share`: how far the layer one is at is cracked; `struck`: 1 as the fist lands, falling to 0. */
export function drawRock(c: Ctx, at: Point, scale: number, layer: number, share: number, struck: number) {
  const l = LAYERS[Math.min(LAYERS.length, layer) - 1]!, r = l.rim, k = scale * ROCK_SIZE, from: P = [l.a[0] - 10, l.a[1] * 0.62];
  c.save(); c.translate(at.x, at.y); c.scale(k, k);
  c.lineJoin = 'round'; c.lineCap = 'round';
  c.beginPath(); c.ellipse(6, 3, r[6]![0] * 1.14, 17, 0, 0, Math.PI * 2); c.fillStyle = '#17233755'; c.fill();
  c.save(); c.translate(struck * 1.6, 0);
  const faces = [[r[0]!, r[1]!, r[2]!, l.a, l.foot[0]], [r[2]!, r[3]!, l.a], [r[3]!, r[4]!, l.b, l.a], [r[4]!, r[5]!, l.b], [l.b, r[5]!, r[6]!, r[7]!, l.foot[1]], [l.a, l.b, l.foot[1], l.foot[0]]];
  faces.forEach((f, i) => shape(c, l.tones[i]!, f));
  c.strokeStyle = l.edge; c.lineWidth = 2.6;
  c.beginPath(); for (const [x, y] of r) c.lineTo(x, y); c.closePath(); c.stroke();
  c.save(); c.clip(); c.translate(from[0], from[1]);
  CRACKS.forEach((p, i) => {
    const out = Math.min(1, Math.max(0, share * CRACKS.length - i));
    if (!out) return;
    c.save(); c.translate(1.6, 1.8); c.strokeStyle = '#ffffff59'; c.lineWidth = 2; run(c, p, out); c.restore();
    c.strokeStyle = '#1c1a22'; c.lineWidth = 3.4; run(c, p, out);
  });
  c.restore();
  if (struck > 0) {
    // dust and splinters where the fist lands
    c.save(); c.translate(from[0], from[1]); c.globalAlpha = struck;
    for (let i = 0; i < 7; i++) {
      const a = Math.PI * (0.72 + i * 0.12), d = 14 + (1 - struck) * (26 + (i % 3) * 9);
      shape(c, i % 2 ? l.tones[2]! : l.tones[0]!, [[Math.cos(a) * d, -Math.sin(a) * d], [Math.cos(a) * d + 6, -Math.sin(a) * d + 2], [Math.cos(a) * d + 2, -Math.sin(a) * d + 6]]);
    }
    c.beginPath(); c.ellipse(-2, 0, 9 + (1 - struck) * 16, 7 + (1 - struck) * 12, 0, 0, Math.PI * 2); c.fillStyle = '#efe6cf88'; c.fill();
    c.restore();
  }
  c.restore();
  RUBBLE.slice(0, (Math.min(LAYERS.length, layer) - 1) * 2).forEach(([x, y, size], i) => {
    const t = LAYERS[i >> 1]!.tones;
    c.save(); c.translate(x, y); c.scale(size, size);
    shape(c, '#17233744', [[-22, 3], [24, 3], [18, 8], [-16, 8]]);
    shape(c, t[5]!, [[-20, 3], [-15, -15], [2, -21], [6, 4]]); shape(c, t[4]!, [[2, -21], [18, -12], [22, 4], [6, 4]]); shape(c, t[2]!, [[-15, -15], [2, -21], [18, -12], [4, -9]]);
    c.restore();
  });
  c.restore();
}
