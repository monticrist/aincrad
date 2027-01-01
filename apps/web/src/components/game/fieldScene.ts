import type { MonsterSprite, StageView, WeaponType } from '@aincrad/shared';
import { drawOwnLook } from './foeArt.ts';
import type { Bearing, FoePose } from './foeMotion.ts';
import { drawSentinel, type axePose } from './sentinel.ts';

type Ctx = CanvasRenderingContext2D;
type Scene = StageView['scene'];
type Species = MonsterSprite;
type Point = { x: number; y: number };
const tau = 2 * Math.PI;
export function poly(c: Ctx, fill: string, ...xy: number[]) {
  c.fillStyle = fill;
  c.beginPath();
  for (let i = 0; i < xy.length; i += 2) c.lineTo(xy[i]!, xy[i + 1]!);
  c.closePath();
  c.fill();
}
export function oval(c: Ctx, fill: string, x: number, y: number, w: number, h: number, tilt = 0) {
  c.beginPath(); c.ellipse(x, y, w, h, tilt, 0, tau); c.fillStyle = fill; c.fill();
}
export function line(c: Ctx, color: string, width: number, ...xy: number[]) {
  c.beginPath(); c.lineWidth = width; c.strokeStyle = color; c.lineCap = 'round'; c.lineJoin = 'round';
  for (let i = 0; i < xy.length; i += 2) c.lineTo(xy[i]!, xy[i + 1]!);
  c.stroke();
}

export function fieldLayout(width: number, height: number) {
  const rx = Math.min(width * 0.485, height * 0.93);
  const ry = Math.min(height * 0.395, rx * 0.62);
  const x = width / 2, y = height * 0.52;
  const point = (u: number, v: number): Point => ({ x: x + (v + u) * rx / 2, y: y + (v - u) * ry / 2 });
  // Two staggered ranks in local coordinates. Mirror the formation for the opposing pack.
  const slots = [[-0.26, 0], [-0.23, -0.57], [-0.23, 0.57], [-0.72, -0.28], [-0.72, 0.28], [-0.71, -0.83], [-0.71, 0.83]];
  return {
    x, y, rx, ry, point, scale: Math.min(1.32, rx / 231),
    hunter(i: number) { const [u, v] = slots[i] ?? slots[0]!; return point(u!, v!); },
    enemy(i: number) { const [u, v] = slots[i] ?? slots[0]!; return point(-u!, v!); },
  };
}
type Layout = ReturnType<typeof fieldLayout>;

/** What the ground of a scene is made of: the open ground, the worn track across it and the slabs laid in the track. */
const PALE_SLABS = ['#d4c597', '#dacead', '#c9bb91'];
const GROUND: Record<Scene, { base: string; track: string; slabs: string[] }> = {
  meadow: { base: '#9cc767', track: '#f0cd89', slabs: PALE_SLABS },
  forest: { base: '#66976c', track: '#f0cd89', slabs: PALE_SLABS },
  ruins: { base: '#758e89', track: '#9aa5a4', slabs: ['#a4b0b0', '#8a9a99', '#9cacaf'] },
  crag: { base: '#a89a78', track: '#dcc9a2', slabs: ['#c3b69b', '#b3a58a', '#cdc2ab'] },
  marsh: { base: '#6f9a74', track: '#a3946b', slabs: ['#a38a62', '#937b56', '#b0976d'] },
};

// Bake the floor once. Its horizontal axis becomes the rising diagonal in the projection.
/** Baked 768² ground tile (cached by callers). Shared with the raid stage so both fields are the same ground. */
export function groundTexture(scene: Scene) {
  const tile = document.createElement('canvas');
  tile.width = tile.height = 768;
  const c = tile.getContext('2d')!;
  const { base, track, slabs } = GROUND[scene];
  let seed = 739;
  const rand = () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);
  c.fillStyle = base;
  c.fillRect(0, 0, 768, 768);
  for (let i = 0; i < 3600; i++) {
    const x = rand() * 768, y = rand() * 768, size = 3 + rand() ** 3 * 68;
    const color = rand() < 0.48 ? '#295d6020' : '#f4ffac20';
    for (const xx of [x, x < 384 ? x + 768 : x - 768])
      poly(c, color, xx, y, xx + size, y + 5, xx + size * 0.35, y + size * 0.66);
  }
  // Standing water on either side of the way through a marsh.
  if (scene === 'marsh') for (let i = 0; i < 26; i++) {
    const x = rand() * 768, y = (rand() < 0.5 ? 40 : 520) + rand() * 200, w = 26 + rand() * 46, h = 10 + rand() * 16;
    for (const xx of [x, x < 384 ? x + 768 : x - 768]) {
      oval(c, '#3f6b67', xx, y, w + 4, h + 4); oval(c, '#6fa7a8', xx, y, w, h); oval(c, '#c6e6dc66', xx - w * 0.25, y - h * 0.3, w * 0.45, h * 0.22);
    }
  }
  // A flagstone track, softened at both verges by moss, little flowers and grass.
  for (let i = 0; i < 1800; i++) {
    const x = rand() * 768, y = 384 + (rand() - 0.5) * 282;
    const a = (1 - Math.abs(y - 384) / 141) * 0.24;
    c.globalAlpha = a;
    oval(c, track, x, y, rand() * 30, rand() * 22);
  }
  c.globalAlpha = 1;
  for (let i = 0; i < 16; i++) for (let j = -3; j <= 3; j++) {
    if (rand() * 4 < Math.abs(j)) continue;
    const x = i * 48 + 3, y = 371 + j * 36 + rand() * 6;
    const w = 41 + rand() * 4, h = 26 + rand() * 7;
    poly(c, '#364d473d', x, y + 3, x + w, y + 3, x + w, y + h + 4, x, y + h + 4);
    poly(c, slabs[Math.floor(rand() * 3)]!, x, y + 5, x + 5, y, x + w, y + 2, x + w - 2, y + h - 4, x + w - 8, y + h, x, y + h);
    line(c, '#fff9cf85', 2, x, y + 4, x + 6, y + 1, x + w - 6, y + 2);
  }
  for (let i = 0; i < 4900; i++) {
    const x = rand() * 768, y = rand() * 768;
    if (Math.abs(y - 384) < 110 && rand() < 0.94) continue;
    if (scene === 'crag' && rand() < 0.72) continue; // little grows on the rock
    const h = 3 + rand() * 8;
    poly(c, rand() < 0.55 ? '#365e5060' : '#ebff968c', x, y, x - h, y - 3, x + 2, y - 2);
    if (rand() < 0.105) oval(c, rand() < 0.42 ? '#ffcc47' : '#fffcdc', x - 3, y - 3, 2.2, 2.4);
  }
  return tile;
}

export function prop(c: Ctx, scene: Scene, x: number, y: number, size: number, kind: number) {
  c.save(); c.translate(x, y); c.scale(size, size);
  oval(c, '#153d443b', 5, 1, 22, 7);
  if (kind === 0) {
    poly(c, '#547073', -16, 0, -13, -12, 1, -19, 12, -16, 19, -5, 11, 4, -7, 6);
    poly(c, '#8ea5a1', -16, 0, -13, -12, 1, -19, 7, -8, -4, 5);
    poly(c, '#d5d9c3', -13, -12, 1, -19, 12, -16, 7, -8);
  } else if (scene === 'ruins') {
    poly(c, '#48566a', -13, 0, -13, -38, 4, -51, 14, -44, 14, 0, 0, 7);
    poly(c, '#93a7b0', -13, 0, -13, -38, 0, -35, 0, 7);
    poly(c, '#d7ddd9', -13, -38, 4, -51, 14, -44, 0, -35);
    line(c, '#84efff', 2, 6, -32, 6, -15);
  } else if (scene === 'crag') {
    poly(c, '#6f624d', -17, 2, -15, -30, -3, -56, 5, -48, 16, -20, 18, 3, 2, 8);
    poly(c, '#a3947a', -17, 2, -15, -30, -3, -56, 0, -24, -4, 7);
    poly(c, '#e2d6bc', -15, -30, -3, -56, 5, -48, 0, -24);
  } else if (scene === 'marsh') {
    for (let i = 0; i < 7; i++) {
      const foot = -13 + i * 4.4, top = foot + (i % 3 - 1) * 5, h = 34 + (i * 7 % 5) * 5;
      line(c, i % 2 ? '#5f8a4c' : '#86a95a', 2.4, foot, 1, top, -h);
      if (i % 2) line(c, '#7a5130', 4.4, top, -h + 1, top - (i % 3 - 1) * 1.4, -h + 11);
    }
  } else {
    line(c, '#594638', 7, 0, -29, 0, 0);
    for (let i = 0; i < 3; i++) {
      const r = 27 - i * 5, b = -13 - i * 14;
      poly(c, i === 2 ? '#458568' : '#285951', -r, b, 0, b - 34, r, b - 2, 6, b + 6);
      poly(c, i === 2 ? '#91bd59' : '#519457', -r, b, 0, b - 34, 6, b + 6);
      poly(c, '#e2f48380', -r, b, 0, b - 34, -3, b - 11);
    }
  }
  c.restore();
}

/** Where what stands on a ground for good is, on the far side of the track: it goes by with the ground, once in two lengths of it. */
export function landmarkSpot(l: Layout, scroll: number): { at: Point; size: number } {
  const u = (((520 - scroll) % 1536) + 1536) % 1536 / 384 - 1;
  return { at: l.point(Math.min(1, u), -0.8), size: Math.max(0, Math.min(1, (1 - Math.abs(u)) * 7)) };
}
/** What a great beast of the field left standing where it fell (A76): the wisteria that took root, or two horns like the posts of a door. */
export function drawLandmark(c: Ctx, kind: 'tree' | 'horns', at: Point, size: number, now: number) {
  c.save(); c.translate(at.x, at.y); c.scale(size, size);
  oval(c, '#153d443b', 4, 1, kind === 'tree' ? 44 : 34, kind === 'tree' ? 12 : 8);
  if (kind === 'tree') wisteria(c, now);
  else for (const [x, lean] of [[-24, -9], [24, 9]] as const) {
    poly(c, '#7d725d', x - 11, 2, x - 7, -7, x + 8, -8, x + 12, 1, x, 5);
    // worn flat at the top, where it rubbed on the rock; a red cord for whoever goes through
    poly(c, '#a89a78', x - 8, 0, x + lean - 4, -84, x + lean + 4, -85, x + 8, 0);
    poly(c, '#efe5c9', x - 8, 0, x + lean - 4, -84, x + lean + 0.5, -84.5, x + 1, 0);
    poly(c, '#b5492f', x - 7 + lean * 0.45, -42, x + 7 + lean * 0.45, -43, x + 7 + lean * 0.42, -38, x - 7 + lean * 0.42, -37);
    line(c, '#b5492f', 1.6, x + 4 + lean * 0.45, -39, x + 6 + lean * 0.4 + Math.sin(now / 800 + x) * 1.5, -28);
  }
  c.restore();
}
/** It lies on its side under the turf, and the tree has the whole of it for its roots. */
function wisteria(c: Ctx, now: number) {
  oval(c, '#4d6b45', 2, -5, 33, 11); oval(c, '#6d8f55', -3, -9, 23, 6);
  for (const [x, tx, ty] of [[-10, -34, 2], [8, 34, 3], [0, -14, 6], [4, 18, 6]] as const) { c.beginPath(); c.lineWidth = 4; c.lineCap = 'round'; c.strokeStyle = '#4b3b30'; c.moveTo(0, -18); c.quadraticCurveTo(x, -8, tx, ty); c.stroke(); }
  c.strokeStyle = '#5c4a3b'; c.lineCap = 'round';
  for (const [w, x, y, bx, by, tx, ty] of [[10, 0, -8, -7, -34, 3, -56], [6, 2, -50, -14, -72, -38, -68], [6, 3, -52, 20, -76, 42, -68], [5, 2, -54, 2, -74, 8, -84]] as const) { c.beginPath(); c.lineWidth = w; c.moveTo(x, y); c.quadraticCurveTo(bx, by, tx, ty); c.stroke(); }
  for (const [x, y, w, h] of [[-32, -73, 20, 9], [-6, -83, 25, 12], [24, -80, 24, 11], [42, -70, 15, 8]] as const) oval(c, '#587a46', x, y, w, h);
  for (const [x, y, w, h] of [[-34, -77, 12, 5], [-9, -89, 15, 6], [21, -86, 14, 5]] as const) oval(c, '#86a75c', x, y, w, h);
  for (const [i, [x, y, n]] of ([[-48, -68, 5], [-37, -66, 7], [-25, -67, 6], [-13, -73, 7], [0, -74, 5], [13, -73, 7], [25, -71, 8], [37, -66, 6], [49, -65, 5]] as const).entries()) {
    const sway = Math.sin(now / 900 + i * 0.8) * 2.2;
    for (let j = 0; j < n; j++) oval(c, j % 2 ? '#b59bdc' : '#9276c2', x + sway * j / n, y + j * 4.6, 4.8 - j * 0.45, 3.4 - j * 0.24);
  }
}

/** Sky, distant hills and drifting clouds behind any field (shared by the hunting stage and the raid stage). */
export function paintSky(c: Ctx, w: number, h: number, scene: Scene, scroll: number) {
  const sky = c.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, scene === 'ruins' ? '#50718a' : '#7cbbd8');
  sky.addColorStop(0.52, '#dfefe3'); sky.addColorStop(1, '#89aeba');
  c.fillStyle = sky; c.fillRect(-10, -10, w + 20, h + 20);
  for (let j = 0; j < 3; j++) {
    c.beginPath(); c.moveTo(-10, h);
    for (let i = -2; i <= 24; i++) {
      const xx = i * w / 20;
      c.lineTo(xx, h * (0.34 + j * 0.14 + 0.10 * Math.sin(i * 0.65 + j * 7) + 0.04 * Math.cos(i * 2.1 + j)));
    }
    c.lineTo(w + 10, h + 10); c.lineTo(-10,h+10); c.fillStyle = ['#91baca83','#78a8b08c','#5e91958a'][j]!; c.fill();
  }
  for (let i = 0; i < 15; i++) {
    const cx = ((i * 321 - scroll * 0.021) % (w + 260) + w + 260) % (w + 260) - 130;
    oval(c, '#ffffff40', cx, (i * 79 % 100) / 100 * h, 95, 10 + i % 4 * 3, -0.07);
  }
}

/** The ground of a field under its sky; `sky: false` for a scene seen from nearer, which paints one of its own behind it. */
export function makeLandscape(scene: Scene, sky = true) {
  const texture = groundTexture(scene);
  return (c: Ctx, l: Layout, scroll: number, direction: number) => {
    const { x, y, rx, ry, point } = l;
    const w = x * 2, h = y / 0.52;
    if (sky) paintSky(c, w, h, scene, scroll);
    const deep = Math.min(23, ry * 0.14);
    poly(c, '#456657', x - rx, y, x, y + ry, x, y + ry + deep, x - rx, y + deep);
    poly(c, '#344853', x, y + ry, x + rx, y, x + rx, y + deep, x, y + ry + deep);
    for (const sign of [-1, 1]) for (let i = 0; i < 14; i++) {
      const a = i/14, b = (i+1)/14;
      const left = x+sign*rx*a, right = x+sign*rx*b, floor = y+ry*(1-a), next = y+ry*(1-b);
      poly(c, i % 3 ? '#ffffff13' : '#102b3b33',left,floor,right,next,right,next+deep*0.95,left,floor+deep);
      line(c, '#95bc68', 4, left, floor+2, right, next+2);
    }
    const offset = ((scroll % 768) + 768) % 768;
    c.save();
    c.transform(rx/768, -ry/768, rx/768, ry/768, x-rx, y);
    c.beginPath(); c.rect(0, 0, 768, 768); c.clip();
    c.drawImage(texture, -offset, 0); c.drawImage(texture, 768-offset-0.3, 0);
    c.restore();
    const sun = c.createLinearGradient(x-rx*0.4,y-ry,x+rx*0.6,y+ry);
    sun.addColorStop(0, '#fff8bb46'); sun.addColorStop(0.5, '#fffada05'); sun.addColorStop(1, '#17395a52');
    c.fillStyle = sun; c.beginPath(); c.moveTo(x-rx,y); c.lineTo(x,y-ry); c.lineTo(x+rx,y); c.lineTo(x,y+ry); c.closePath(); c.fill();
    c.strokeStyle='#f3ffca99'; c.lineWidth=1; c.stroke();
    for (const sign of [-1,1]) for (let i=0; i<8; i++) {
      const u = ((i*96 + sign*43 - offset + 1536)%768)/384-1;
      const p = point(u,sign*(0.84 + 0.055*Math.cos(i*5)));
      const size = Math.min(1,(1-Math.abs(u))*9) * l.scale * (i%2 ? 0.67 : 0.96);
      if (size > 0.01) prop(c, scene,p.x,p.y,size, i%3 === 0 || sign>0 && i%2 || scene==='meadow' && i%4 !== 2 ? 0 : 1);
    }
    if (!direction) return; // camping: nobody is on the way anywhere
    const arrow = point(0.77 * direction,0);
    c.save(); c.translate(arrow.x,arrow.y); c.rotate(-Math.atan2(ry,rx) + (direction<0 ? Math.PI : 0));
    for(let j=0;j<2;j++) {
      const dx = j*10;
      line(c,'#59573796',6,dx-6,-7,dx+2,0,dx-6,7);
      line(c,'#fffbca',3,dx-6,-7,dx+2,0,dx-6,7);
    }
    c.restore();
  };
}

export function drawSpecialBlade(c: Ctx, weapon: WeaponType | null, x: number, y: number, edge: string): boolean {
  if (weapon === 'scythe' || weapon === 'battleAxe') {
    line(c, '#674933', 3.5, -9, 14, x, y);
    c.save();
    c.translate(x, y);
    c.rotate(0.576);
    if (weapon === 'scythe') {
      c.fillStyle = edge;
      c.beginPath();
      c.moveTo(-3, 0);
      c.quadraticCurveTo(20, -4, 32, 20);
      c.quadraticCurveTo(17, 6, -3, 7);
      c.fill();
    } else {
      poly(c, edge, -5, 0, 13, -5, 18, 4, 16, 16, 3, 12, -5, 9);
      poly(c, '#708097', -4, 1, 10, -2, 14, 5, 13, 12, -4, 8);
    }
    line(c, '#dea55a', 3, -2, 9, 2, 9);
    c.restore();
  } else if (weapon === 'greatsword') {
    line(c, '#4e3f36', 4, -7, 11, 3, -5);
    poly(c, edge, -1, -6, x-7, y+4, x, y, x-1, y+9, 7, -1);
    line(c, '#8191ab', 2, 4, -6, x-4, y+6);
    line(c, '#d5993b', 3, -5, -9, 11, 1);
  } else if (weapon === 'curvedSword' || weapon === 'katana') {
    const curve = weapon === 'katana' ? 3 : 8;
    line(c, '#433745', 3, -5, 8, 3, -4);
    c.beginPath();
    c.moveTo(2, -4);
    c.quadraticCurveTo(x / 2 + curve, y / 2 + curve, x, y);
    c.quadraticCurveTo(x / 2 + curve * 0.35, y / 2, 0, -6);
    c.fillStyle = edge;
    c.fill();
    line(c, '#d5993b', 2.5, -2, -7, 7, -1);
  } else return false;
  return true;
}

export function drawWasp(c: Ctx, { body, band, near, far } = { body: '#392e38', band: '#ecaa2f', near: '#ccebf9', far: '#a0d5e9' }) {
  oval(c, near, -6, -49, 16, 6, 0.8);
  oval(c, far, 9, -49, 18, 6, -0.7);
  poly(c, '#332632', -28, -32, -13, -37, -12, -28);
  oval(c, body, 2, -33, 19, 11);
  for (const x of [-7, 3, 12]) oval(c, band, x, -33, 3, 10, -0.12);
  oval(c, '#332632', -15, -35, 8, 8);
  oval(c, '#ffeb9d', -18, -37, 2, 2);
  line(c, '#463447', 2, -8, -27, -12, -19, -16, -17);
}

/* The shapes that came with the wider first floor. Like every foe they face left, stand at the origin and are ours. */
function drawBird(c: Ctx, step: number, now: number) {
  const beat = Math.sin(now / 130) * 5 + step * 8;
  line(c, '#6b5735', 2.2, -3, -17, -7, -6, -12, -5); line(c, '#6b5735', 2.2, 5, -17, 4, -6, -1, -4);
  poly(c, '#1d2435', 14, -29, 35, -21, 31, -31, 17, -37);
  poly(c, '#2b3550', 2, -34, 24, -55 - beat, 34, -38 - beat * 0.5, 15, -27);
  oval(c, '#28314a', 2, -28, 18, 10.5, -0.16);
  oval(c, '#3d4a6b', -2, -31, 13, 6, -0.2);
  poly(c, '#4e5d84', -4, -33, 9, -58 - beat, 25, -45 - beat * 0.6, 14, -26);
  poly(c, '#7e8fb8', -2, -35, 8, -53 - beat, 12, -40 - beat * 0.4);
  oval(c, '#28314a', -14, -37, 9, 8);
  poly(c, '#e0a845', -20, -40, -34, -33, -20, -32);
  oval(c, '#ffe08a', -16, -39, 2, 2);
}

function drawBeetle(c: Ctx, step: number) {
  for (const [i, x] of [-13, 0, 13].entries()) for (const side of [-1, 1]) {
    const swing = side * (i % 2 ? -1 : 1) * step * 3;
    line(c, '#2a2432', 3.4, x, -11, x + side * 5 + swing, -7, x + side * 7 + swing, -1);
  }
  oval(c, '#24324a', 5, -19, 23, 16);
  oval(c, '#3d5b86', 4, -22, 20, 12, -0.08);
  oval(c, '#86a9d1', -3, -28, 9, 4, -0.35);
  line(c, '#1b2639', 2, 0, -34, 9, -7);
  oval(c, '#2a2f45', -18, -17, 10, 9);
  poly(c, '#8c6b38', -25, -16, -32, -31, -44, -41, -39, -30, -44, -25, -32, -23, -11, -15);
  poly(c, '#d9b878', -23, -20, -31, -32, -44, -41, -37, -29, -30, -26, -13, -21);
  oval(c, '#ffce6b', -22, -18, 2, 2);
}

function drawWorm(c: Ctx, step: number, now: number) {
  const hump = 2 + Math.sin(now / 260) * 2 + Math.abs(step) * 5;
  const body = [[25, -6, 7], [16, -10 - hump * 0.6, 9], [5, -13 - hump, 10.5], [-6, -14 - hump * 0.5, 11.5]] as const;
  for (const [x, , r] of body) oval(c, '#2f5a38', x, -1.5, r * 0.4, 2.6);
  for (const [x, y, r] of body) {
    oval(c, '#3b7a43', x, y, r, r);
    oval(c, '#8fcb63', x - 1, y - r * 0.32, r * 0.72, r * 0.5);
  }
  oval(c, '#4c8f49', -17, -20, 12, 11);
  oval(c, '#a5d973', -18, -24, 7, 4, -0.2);
  poly(c, '#f0dfa3', -28, -18, -34, -12, -25, -13); poly(c, '#f0dfa3', -26, -14, -30, -7, -21, -11);
  oval(c, '#2a2016', -22, -22, 2.6, 2.6); oval(c, '#ffd97a', -22.6, -22.6, 1.1, 1.1);
}

function drawSlime(c: Ctx, step: number, now: number) {
  const sag = Math.sin(now / 320) * 2 + step * 3;
  const dome = (color: string, k: number) => {
    c.beginPath(); c.moveTo(-27 * k, 0);
    c.bezierCurveTo(-31 * k, (-19 + sag) * k, -17 * k, (-38 + sag) * k, 0, (-38 + sag) * k);
    c.bezierCurveTo(18 * k, (-38 + sag) * k, 31 * k, (-18 + sag) * k, 27 * k, 0);
    c.quadraticCurveTo(24 * k, 7 * k, 0, 7 * k); c.quadraticCurveTo(-24 * k, 7 * k, -27 * k, 0);
    c.closePath(); c.fillStyle = color; c.fill();
  };
  dome('#4a5a3f', 1); dome('#71875a', 0.9);
  oval(c, '#a9bd7d', -9, -25 + sag, 10, 6, -0.5);
  oval(c, '#e4efb8', -12, -28 + sag, 3.4, 2, -0.5);
  oval(c, '#3b462f', 12, -9, 5, 3); oval(c, '#3b462f', 5, -19 + sag, 3, 2);
  oval(c, '#232a1c', -14, -13, 2.6, 3.6); oval(c, '#232a1c', -4, -13, 2.6, 3.6);
}

function drawElemental(c: Ctx, now: number) {
  const turn = now / 620;
  c.save(); c.globalAlpha *= 0.55;
  for (let i = 0; i < 3; i++) {
    c.beginPath(); c.lineWidth = 3 - i * 0.6; c.strokeStyle = ['#c9b083', '#e3cf9f', '#a58e66'][i]!;
    c.ellipse(0, -7 - i * 11, 24 - i * 3, 6, 0, turn + i, turn + i + 4.2); c.stroke();
  }
  c.restore();
  oval(c, '#e9a13b', 0, -31, 10, 11); oval(c, '#fff0b8', -1, -33, 5, 5.5);
  for (let i = 0; i < 5; i++) {
    const a = turn * 0.6 + i * tau / 5, x = Math.cos(a) * 19, y = -30 + Math.sin(a) * 12, r = 7 + i % 2 * 3;
    poly(c, '#6b5b45', x - r, y + r * 0.3, x - r * 0.4, y - r, x + r * 0.8, y - r * 0.5, x + r, y + r * 0.6, x, y + r);
    poly(c, '#b7a27a', x - r, y + r * 0.3, x - r * 0.4, y - r, x + r * 0.8, y - r * 0.5, x, y);
  }
}

/** Cattle of the second floor: the hump over the shoulder, the dewlap, the horns and the tufted tail tell them from a boar. */
function drawCattle(c: Ctx, step: number) {
  cattleLegs(c, '#3f2c26', step);
  tail(c, '#3f2c26', '#2b1d1a', step);
  cattleBody(c, '#7a4b34', '#4d3128', '#a56a45');
  // the far horn behind the head, the near one before it
  horn(c, '#8f8468', 4, -22, -37, -19, -47, -27, -52);
  cattleHead(c, '#7a4b34', '#4d3128', '#c39a78');
  horn(c, '#e9dfc2', 4.6, -17, -37, -10, -46, -17, -54);
}
function cattleLegs(c: Ctx, dark: string, step: number) {
  for (const i of [-1, 1]) for (const side of [-1, 1]) {
    const x = 3 + i * 13 + side * 3;
    line(c, dark, 5.4, x, -18, x + side * step * 5, -7); line(c, '#1f1614', 5.6, x + side * step * 5, -4, x - 1 + side * step * 6, -1.5);
  }
}
function tail(c: Ctx, coat: string, tuft: string, step: number) {
  c.beginPath(); c.lineWidth = 2.6; c.lineCap = 'round'; c.strokeStyle = coat;
  c.moveTo(25, -31); c.quadraticCurveTo(35, -28, 32 + step * 2, -13); c.stroke();
  oval(c, tuft, 32 + step * 2, -10, 3, 5.5, 0.15);
}
function cattleBody(c: Ctx, coat: string, dark: string, lit: string) {
  oval(c, dark, 5, -22, 23, 12.5);
  oval(c, coat, 6, -26, 22, 12);
  poly(c, coat, -20, -28, -15, -41, -6, -45, 5, -38, 24, -36, 26, -26, 0, -20);
  poly(c, lit, -15, -38, -7, -44, 4, -37, 20, -35, 8, -32, -6, -34);
  // the dewlap hangs from the throat to between the forelegs
  poly(c, dark, -22, -24, -8, -27, -4, -14, -10, -9, -17, -14);
}
export function cattleHead(c: Ctx, coat: string, dark: string, muzzle: string) {
  poly(c, dark, -10, -38, -3, -41, -6, -33);
  poly(c, coat, -11, -38, -24, -39, -30, -27, -34, -18, -27, -13, -19, -17, -9, -26);
  oval(c, muzzle, -30.5, -17, 6, 5, 0.5);
  oval(c, '#2b1d1a', -33, -17.5, 1.6, 1.3);
  oval(c, '#ffd58a', -22.5, -30, 2, 1.7);
}
export function horn(c: Ctx, color: string, width: number, ...[x, y, bx, by, tx, ty]: [number, number, number, number, number, number]) {
  // thick at the root and pointed at the tip
  c.beginPath(); c.moveTo(x - width / 2, y + 1);
  c.quadraticCurveTo(bx - width / 2, by, tx, ty);
  c.quadraticCurveTo(bx + width / 2, by + width / 2, x + width / 2, y + 1);
  c.closePath(); c.fillStyle = color; c.fill();
}

/** The bull whose horns reach from one wall of a canyon to the other; `hurt`: the near one is broken off. */
function drawBullLord(c: Ctx, step: number, hurt: boolean) {
  cattleLegs(c, '#231c22', step);
  tail(c, '#231c22', '#120e12', step);
  // it holds the far horn straight out behind the head, like a beam
  beam(c, '#9b927e', '#6f6656', -19, -39, 40, -58, 3.4);
  cattleBody(c, '#40363f', '#231c22', '#665763');
  // stone dust of the walls on the back, and old scars
  poly(c, '#8d8377', -13, -41, -7, -45, 3, -39, -5, -39); poly(c, '#8d8377', 10, -37, 20, -36, 14, -33);
  line(c, '#8a5a52', 1.4, 2, -29, 9, -23); line(c, '#8a5a52', 1.4, 7, -30, 13, -25);
  cattleHead(c, '#40363f', '#231c22', '#82736c');
  if (hurt) {
    beam(c, '#efe5c9', '#a89a78', -16, -38, -25, -42, 4.4, true);
    poly(c, '#d8c9a6', -24, -45, -30, -46, -27, -43, -31, -42, -26, -40, -28, -38, -22, -39);
  } else beam(c, '#efe5c9', '#a89a78', -16, -38, -62, -46, 4.4);
}
/** A horn as straight as a door bolt: worn flat at the end where it has rubbed on the rock. */
function beam(c: Ctx, color: string, shade: string, x: number, y: number, tx: number, ty: number, w: number, stump = false) {
  const lift = stump ? 0 : 5, mx = (x + tx) / 2, my = (y + ty) / 2 + lift;
  c.beginPath(); c.moveTo(x, y - w); c.quadraticCurveTo(mx, my - w * 0.8, tx, ty - w * 0.45);
  c.lineTo(tx, ty + w * 0.45); c.quadraticCurveTo(mx, my + w * 0.8, x, y + w); c.closePath(); c.fillStyle = shade; c.fill();
  c.beginPath(); c.moveTo(x, y - w); c.quadraticCurveTo(mx, my - w * 0.8, tx, ty - w * 0.45);
  c.lineTo(tx, ty); c.quadraticCurveTo(mx, my + w * 0.15, x, y + w * 0.2); c.closePath(); c.fillStyle = color; c.fill();
}

/** The old boar on whose back a wisteria has taken root: in flower, bare, and with its roots down to the ground. */
function drawBoarLord(c: Ctx, step: number, now: number, how: 'boarLord' | 'boarLordBare' | 'boarLordRooted') {
  drawQuadruped(c, 'beast', step);
  // moss where the bristles were, the trunk that grew out of it, and the clusters hanging from its boughs
  poly(c, '#4d6b45', -14, -36, -4, -40, 10, -37, 23, -31, 14, -29, -2, -31);
  c.lineCap = 'round'; c.strokeStyle = '#5c4a3b';
  c.beginPath(); c.lineWidth = 5; c.moveTo(4, -33); c.quadraticCurveTo(0, -45, 7, -54); c.stroke();
  c.beginPath(); c.lineWidth = 3; c.moveTo(6, -52); c.quadraticCurveTo(-6, -62, -21, -57); c.stroke();
  c.beginPath(); c.moveTo(6, -52); c.quadraticCurveTo(18, -64, 32, -55); c.stroke();
  if (how === 'boarLordBare') {
    for (const [x, y, tx, ty] of [[-10, -61, -16, -70], [-17, -59, -27, -63], [7, -53, 5, -70], [6, -62, 14, -72], [19, -61, 26, -70], [27, -58, 38, -60]] as const) line(c, '#5c4a3b', 1.8, x, y, tx, ty);
    for (const [x, y] of [[-21, -56], [-3, -56], [13, -57], [31, -54]] as const) line(c, '#7b6a58', 1.3, x, y, x + step, y + 8);
    return;
  }
  if (how === 'boarLordRooted') for (const [x, by, tx, ty] of [[-6, -18, -17, 1], [2, -14, -2, 4], [12, -16, 15, 3], [21, -20, 27, 0]] as const) {
    c.beginPath(); c.lineWidth = 3.4; c.strokeStyle = '#4b3b30'; c.moveTo(x * 0.5 + 4, -35); c.quadraticCurveTo(x + 6, by, tx, ty); c.stroke();
  }
  for (const [x, y, w, h] of [[-13, -61, 11, 6], [3, -65, 13, 7], [20, -61, 13, 6.5]] as const) oval(c, '#587a46', x, y, w, h);
  for (const [x, y, w, h] of [[-15, -63, 7, 3], [1, -68, 8, 3.5], [18, -64, 8, 3]] as const) oval(c, '#86a75c', x, y, w, h);
  for (const [i, [x, y, n]] of ([[-21, -56, 4], [-11, -56, 5], [0, -58, 4], [13, -57, 5], [23, -56, 5], [31, -54, 3]] as const).entries()) {
    const sway = Math.sin(now / 700 + i) * 1.6 + step * 1.5;
    // it buds anew where it means to stay
    for (let j = 0; j < (how === 'boarLordRooted' ? 2 : n); j++) oval(c, j % 2 ? '#a88bd0' : '#8a6cb8', x + sway * j / n, y + j * 4.1, 3.9 - j * 0.6, 2.9 - j * 0.3);
  }
}

/** The body colour of a kind of foe, for figures too small to draw (the combat stage's lowest level of detail). */
export const BODY_COLOR: Record<Species, string> = {
  beast: '#834837', goat: '#b3a58c', canine: '#536983', bird: '#28314a', plant: '#225b47', humanoid: '#663c36',
  insect: '#dc9825', beetle: '#3d5b86', worm: '#3b7a43', slime: '#71875a', elemental: '#b7a27a',
  bullman: '#6f4634', bullguard: '#6f7883', ringer: '#8d6a48', drover: '#7c4e3b', netter: '#a8765a', gladiator: '#a8765a', champion: '#8b3640', sneak: '#454d63',
  looter: '#7c9a55', tagger: '#66804c', slinger: '#a8674a', snarer: '#6f8a5f', greybeard: '#7e8676',
  spotted: '#b8352f', longhorn: '#35535a', gadfly: '#55525a', buffalo: '#4d4b50', fightingBull: '#5a2a26', bronzeBird: '#a87f3e', mould: '#ded9c6',
  mole: '#51474d', newt: '#5a919c', bat: '#4d3f4b', heron: '#7f93a6', cork: '#8d7255', greatPlant: '#8d2944', boulders: '#7a7f89', ox: '#5b3b2e', oneHorn: '#8f8a80',
  woodWolf: '#6f6353', jackal: '#c08a4e', greyMuzzle: '#6f7782', greenWasp: '#7fae3f', paleWasp: '#dfeaf2',
  hare: '#b97846', potTurtle: '#475052', marmot: '#947e5e', broomTail: '#62594b', stoneMonkey: '#81715f', kite: '#a95f3a', vineSnake: '#747843', mantis: '#89954b', porcupine: '#48403b', shieldKobold: '#795239',
  antelope: '#c99a62', dungBeetle: '#2f3048', vulture: '#b8713f', lynx: '#b59a76', bullfrog: '#6f7a45', raccoonDog: '#7d6d5c', magpie: '#22262f', wildAss: '#c7a67a',
  cattle: '#7a4b34', bullLord: '#40363f', bullLordHurt: '#40363f', boarLord: '#834837', boarLordBare: '#834837', boarLordRooted: '#834837',
};

/** Draws one of the newer shapes; false for those drawn by the caller. */
export function drawCreature(c: Ctx, sprite: Species, step: number, now: number, bearing: Bearing = { tell: 0, bare: false }): boolean {
  if (sprite === 'bird') drawBird(c, step, now);
  else if (sprite === 'beetle') drawBeetle(c, step);
  else if (sprite === 'worm') drawWorm(c, step, now);
  else if (sprite === 'slime') drawSlime(c, step, now);
  else if (sprite === 'elemental') drawElemental(c, now);
  else if (sprite === 'cattle') drawCattle(c, step);
  else if (sprite === 'bullLord' || sprite === 'bullLordHurt') drawBullLord(c, step, sprite === 'bullLordHurt');
  else if (sprite === 'boarLord' || sprite === 'boarLordBare' || sprite === 'boarLordRooted') drawBoarLord(c, step, now, sprite);
  else return drawOwnLook(c, sprite, step, now, bearing, ({ coat, dark, lit }, shade) => { cattleLegs(c, shade, step); tail(c, shade, '#17100f', step); cattleBody(c, coat, dark, lit); });
  return true;
}

/** Coat, shade and light of the four-legged foes. */
const COATS = {
  beast: { coat: '#834837', dark: '#492e30', lit: '#b46b46', muzzle: '#ab7363' },
  canine: { coat: '#536983', dark: '#344358', lit: '#93a6b9', muzzle: '#d5d4cc' },
  goat: { coat: '#b3a58c', dark: '#5f5546', lit: '#e8dfca', muzzle: '#d9ccb2' },
};

/** Boar, wolf and goat share a body; ears, tail, tusks and horns tell them apart. */
export function drawQuadruped(c: Ctx, sprite: 'beast' | 'canine' | 'goat', step: number, own?: { coat: string; dark: string; lit: string; muzzle: string }) {
  const wolf = sprite === 'canine', goat = sprite === 'goat', lean = wolf || goat;
  const { coat, dark, lit, muzzle } = own ?? COATS[sprite];
  for (const i of [-1,1]) for (const side of [-1,1]) {
    const x = i * 14+side*3;
    line(c,dark,goat?4:5,x,-17,x+side*step*5,-5,x-2+side*step*6,-2);
  }
  line(c,dark,wolf?6:2,17,-19,27,-22,30,wolf?-30:-19);
  oval(c,dark,2,-19,23,lean?10:15);
  oval(c,coat,4,-23,22,lean?10:14);
  poly(c,lit,-16,-27,-16,-38,-10,-34,-8,-41,3,-35,13,-35,21,-30,10,-30,-2,-24);
  if (goat) {
    // the far horn, behind the head
    c.beginPath(); c.lineWidth = 5; c.lineCap = 'round'; c.strokeStyle = '#4c4337'; c.arc(-3,-37,11,Math.PI*1.05,Math.PI*0.25); c.stroke();
  }
  oval(c,coat,-15,-21,13,14,-0.5);
  poly(c,dark,-24,-26,-29,wolf?-45:-35,-17,-30,-5,-29,-2,wolf?-46:-36,0,-22,-13,-15,-19,-12,-27,-18);
  poly(c,lit,-22,-28,-14,-29,-7,-23,-19,-21);
  oval(c,muzzle,-23,-15,8,6);
  oval(c,dark,-27,-16,4.3,3);
  line(c,'#ffca76',2.3,-19,-21,-15,-23);
  if (sprite === 'beast') poly(c,'#fff6d1',-19,-10,-11,-15,-12,-21,-16,-16,-23,-14);
  if (goat) {
    c.beginPath(); c.lineWidth = 6.5; c.strokeStyle = '#6d6150'; c.arc(-9,-38,12,Math.PI*1.02,Math.PI*0.3); c.stroke();
    c.beginPath(); c.lineWidth = 2; c.strokeStyle = '#cbbd9f'; c.arc(-9,-39,13,Math.PI*1.08,Math.PI*1.85); c.stroke();
    poly(c,'#e8dfca',-24,-11,-20,-1,-17,-11);
  }
}

export function drawFoe(c: Ctx, at: Point, scale: number, sprite: Species, now: number, flash: boolean, moving: boolean, lift=0, recoil=0,
  footprint?: { w: number; h: number }, sentinel?:ReturnType<typeof axePose>, variant?: 'fruit' | 'flower', pose?: FoePose, grown = 0) {
  c.save(); c.translate(at.x,at.y); c.scale(scale,scale);
  // the ground shadow: the sprite's own size, or (combat stage) the body's real footprint in this figure's units
  if (footprint) oval(c,'#29334561',0,1,footprint.w,footprint.h);
  else oval(c,'#29334561',0,1,26-lift*0.3,7-lift*0.09);
  const step = moving ? Math.sin(now/58) : 0;
  c.translate(0,-Math.abs(step)*3 + Math.cos(now/245)-lift);
  c.rotate(recoil*0.19+(pose?.turn ?? 0));
  c.scale((1+recoil*0.10)*(pose ? pose.long*pose.face : 1),(1-recoil*0.10)*(pose ? 2-pose.long : 1));
  if (sentinel) drawSentinel(c,sentinel,step,flash);
  else if (sprite === 'insect') {
    drawWasp(c);
  } else if (sprite === 'plant') {
    for (const side of [-1,1]) {
      oval(c,'#225b47',side*10,-9,18,6,-side*0.47);
      line(c,'#377f56',5,0,-3,side*3,-25,-4,-36);
    }
    oval(c,'#ad3a50',-5,-42,17,19,0.35);
    oval(c,'#512543',-10,-48,15,8,0.44);
    line(c,'#ffcb83',3,-23,-50,-10,-42,0,-42);
    oval(c,'#f1866a',1,-34,4,3);
    if (variant) {
      line(c,'#477f35',3,3,-54,10,-63);
      if (variant === 'fruit') {
        oval(c,'#811b32',11,-63,9,9);
        oval(c,'#fb4034',11,-65,7,7);
        oval(c,'#fff2aa',8,-68,2,2);
      } else {
        for (let i = 0; i < 5; i++) {
          const a = i * tau / 5;
          oval(c,'#fff4df',10+7*Math.cos(a),-63+7*Math.sin(a),6,4,a);
        }
        oval(c,'#ffc244',10,-63,4,4);
      }
    }
  } else if (sprite === 'humanoid') {
    line(c,'#333348',7,-8,0,-8,-16,8,-18,13,0);
    poly(c,'#663c36',-14,-37,10,-34,13,-13,-8,-11);
    poly(c,'#677481',-15,-30,6,-34,14,-23,-3,-16,-13,-18);
    line(c,'#635049',5,-16,-14,-26,-40);
    poly(c,'#c2c4be',-35,-38,-20,-45,-15,-37,-30,-30);
    oval(c,'#a46444',-4,-42,12,12);
    poly(c,'#894936',-9,-48,-19,-59,2,-50,11,-61,7,-43);
    oval(c,'#ffd07f',-10,-43,2,1.5);
  } else if (!drawCreature(c, sprite, step, now, { tell: pose?.tell ?? 0, bare: pose?.bare ?? false, grown })) {
    drawQuadruped(c, sprite === 'canine' || sprite === 'goat' ? sprite : 'beast', step);
  }
  if (flash) oval(c,'#ffefbf88',-1,-22,25,18);
  c.restore();
}

/* ---------------------------------------------------------------- shared impact effects (hunting + raid stages) */

/** Short directional smear behind a dashing fighter (belongs to the dash, not the retreat). (dx, dy) = unit vector toward the target. */
export function drawDashTrail(c: Ctx, at: Point, dx: number, dy: number, trail: number, skill: boolean, scale: number) {
  c.save(); c.globalAlpha=trail*0.65; c.strokeStyle=skill?'#b8faff':'#fff9e5'; c.lineWidth=2*scale;
  for(let j=0;j<3;j++){const y=at.y-(12+j*8)*scale;c.beginPath();c.moveTo(at.x-dx*9*scale,y-dy*9*scale);c.lineTo(at.x-dx*(28+j*8)*scale,y-dy*(28+j*8)*scale);c.stroke();}
  c.restore();
}

/** How a Sword Skill moves (game-data `SkillMotionKind`): its trail and the slash it leaves on the target. */
export type SkillMotion = 'thrust' | 'horizontal' | 'vertical' | 'diagonal' | 'rotation' | 'lungeThrust' | 'lungeSlash';

/**
 * The blade's arc across a struck target (ground point `p`), fading over `life` ms. A Sword Skill's own motion shapes
 * it: a thrust leaves a short piercing line, a horizontal cut a flat wide arc, a vertical cut a falling line, a
 * rotation a full ring; a diagonal (and any basic blow) the slanted arc.
 */
export function drawSlashArc(c: Ctx, p: Point, age: number, skill: boolean, scale: number, life = 230, motion: SkillMotion | null = null) {
  if (age < 0 || age >= life) return;
  c.save(); c.globalAlpha=1-age/life;
  c.strokeStyle=skill?'#fff7b0':'#f0ffff'; c.lineWidth=skill?6:3;
  const y=p.y-22*scale, r=33*scale;
  c.beginPath();
  switch (skill ? motion : null) {
    case 'thrust': case 'lungeThrust': c.moveTo(p.x-r*0.9,y+r*0.12); c.lineTo(p.x+r*0.9,y-r*0.12); break;
    case 'horizontal': c.ellipse(p.x,y,r*1.35,r*0.38,0,-2.9,0.25); break;
    case 'vertical': c.moveTo(p.x+r*0.08,y-r*1.05); c.lineTo(p.x-r*0.08,y+r*0.75); break;
    case 'rotation': c.ellipse(p.x,y+r*0.25,r*1.3,r*0.45,0,0,tau); break;
    default: c.arc(p.x,y,r,-2.4,0.7);
  }
  c.stroke();
  c.restore();
}

/**
 * The trail of a committed Sword Skill behind (and around) the fighter, by its motion: a thrust's single narrow
 * line, a lunge's long streaks, a horizontal or rotating cut's flat arc around the body, a vertical or diagonal cut's
 * falling stroke. (dx, dy) = unit screen vector toward the target.
 */
export function drawSkillTrail(c: Ctx, at: Point, dx: number, dy: number, trail: number, motion: SkillMotion, scale: number) {
  c.save(); c.globalAlpha=trail*0.65; c.strokeStyle='#b8faff'; c.lineWidth=2*scale;
  const y0=at.y-20*scale;
  c.beginPath();
  switch (motion) {
    case 'thrust':
      c.lineWidth=1.6*scale; c.moveTo(at.x-dx*8*scale,y0-dy*8*scale); c.lineTo(at.x-dx*40*scale,y0-dy*40*scale); break;
    case 'lungeThrust': case 'lungeSlash':
      for(let j=0;j<3;j++){const y=at.y-(12+j*8)*scale;c.moveTo(at.x-dx*9*scale,y-dy*9*scale);c.lineTo(at.x-dx*(46+j*10)*scale,y-dy*(46+j*10)*scale);}
      break;
    case 'horizontal':
      c.lineWidth=2.4*scale; c.ellipse(at.x+dx*10*scale,y0,34*scale,10*scale,0,Math.PI*0.15,Math.PI*0.95); break;
    case 'rotation':
      c.lineWidth=2.4*scale; c.ellipse(at.x,y0+6*scale,38*scale,12*scale,0,0,tau); break;
    case 'vertical':
      c.moveTo(at.x+dx*14*scale,at.y-46*scale); c.lineTo(at.x+dx*18*scale,at.y-6*scale); break;
    case 'diagonal':
      c.moveTo(at.x+dx*4*scale-12*scale,at.y-44*scale); c.lineTo(at.x+dx*20*scale+10*scale,at.y-8*scale); break;
  }
  c.stroke();
  c.restore();
}

/** A held (armed) Sword Skill: a thin ring of the technique's light at the fighter's feet, steady while it waits. */
export function drawArmedMark(c: Ctx, at: Point, color: string, scale: number, now: number) {
  c.save(); c.globalAlpha=0.55+0.1*Math.sin(now/240); c.strokeStyle=color; c.lineWidth=1.5*scale;
  c.setLineDash([5*scale,4*scale]);
  c.beginPath(); c.ellipse(at.x,at.y+1*scale,15*scale,5*scale,0,0,tau); c.stroke();
  c.restore();
}

/** Game-style outlined text: the outline is the scene's text colour, so coloured fills read on any backdrop. */
/** how light a `#rrggbb` is, 0 to 1 */
const lightness = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return (0.299 * (n >> 16 & 255) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255)) / 255;
};
/** Of the two inks the one further from the fill: dark letters get a light edge and light ones a dark edge, in either theme. */
const edgeFor = (fill: string, ink: { ivory: string; night: string }) => {
  if (![fill, ink.ivory, ink.night].every((x) => /^#[0-9a-f]{6}$/i.test(x))) return fill === ink.ivory ? ink.night : ink.ivory;
  const at = lightness(fill);
  return Math.abs(lightness(ink.ivory) - at) > Math.abs(lightness(ink.night) - at) ? ink.ivory : ink.night;
};
export function outlinedText(c: Ctx, text: string, x: number, y: number, fill: string, width: number, ink: { ivory: string; night: string }) {
  c.lineJoin = 'round';
  c.lineWidth = width;
  c.strokeStyle = edgeFor(fill, ink);
  c.strokeText(text, x, y);
  c.fillStyle = fill;
  c.fillText(text, x, y);
}

/** A floating number/call: pops in large, settles, then rises and fades over `life` ms. */
export function drawFloater(c: Ctx, text: string, x: number, y: number, age: number, color: string, size: number, font: string,
  ink: { ivory: string; night: string }, reduced = false, life = 1100) {
  if (age < 0 || age >= life) return;
  const k = age / life;
  const popK = reduced ? 1 : 1 + 0.6 * Math.max(0, 1 - age / 110);
  c.save();
  c.textAlign = 'center';
  c.globalAlpha = 1 - k * k;
  c.font = `700 ${Math.round(size * popK)}px ${font}`;
  outlinedText(c, text, x, y - (reduced ? 0 : (1 - (1 - k) ** 3) * 26), color, size >= 20 ? 3 : 2, ink);
  c.restore();
}
