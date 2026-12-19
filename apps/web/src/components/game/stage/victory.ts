import { LAST_ATTACK, smooth01, type LastAttackPlan } from './lastAttack.ts';
import type { Viewport } from './projection.ts';
import { wordmark } from './victoryWordmark.ts';

let lettering: Path2D | undefined;

function diamond(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  g.beginPath();
  g.moveTo(x, y - r); g.lineTo(x + r * .68, y);
  g.lineTo(x, y + r); g.lineTo(x - r * .68, y);
  g.closePath();
  g.fill();
}

/** All timing comes from the replay head so seeking and pausing also freeze the highlights. */
export function paintVictory(g: CanvasRenderingContext2D, vp: Viewport, font: string, plan: LastAttackPlan, age: number) {
  const t = plan.reduced ? LAST_ATTACK.resultMs : age;
  const w = Math.min(680, vp.w * .76, vp.h * 1.42);
  const h = w * wordmark.height / wordmark.width;
  const edge = h * .5 + Math.max(10, h * .26);
  const labelSize = Math.max(11, Math.min(15, w * .027));
  const band = edge + labelSize * 5;
  const open = smooth01(t / 400);
  const gold = '#ffd487';
  g.save();
  g.translate(vp.w / 2, vp.h * .43);
  const shade = g.createLinearGradient(0, -band, 0, band);
  shade.addColorStop(0, '#0b142500');
  shade.addColorStop(.25, '#101827ad');
  shade.addColorStop(.5, '#121728db');
  shade.addColorStop(.75, '#101827ad');
  shade.addColorStop(1, '#0b142500');
  g.globalAlpha = smooth01(t / 230);
  g.fillStyle = shade;
  g.fillRect(-vp.w / 2, -band, vp.w, band * 2);

  g.fillStyle = gold;
  g.shadowColor = '#ffae39';
  g.shadowBlur = 6;
  for (const side of [-1, 1]) {
    g.save();
    g.scale(side, 1);
    const tip = w * .556 * open;
    for (const y of [-edge, edge]) {
      g.beginPath();
      g.moveTo(0, y - .9); g.lineTo(tip, y); g.lineTo(0, y + .9); g.fill();
      diamond(g, tip, y, 4);
    }
    diamond(g, tip, 0, h * .175);
    diamond(g, tip + h * .16, 0, h * .08);
    g.restore();
  }
  // The last sparks travel out beyond the rules, leaving a still frame at the end.
  if (!plan.reduced) {
    for (let i = 0; i < 48; i++) {
      const f = (i * .618034 + (plan.seed % 997) / 997) % 1;
      const p = (t - 140 - 350 * f) / (1100 + (i % 7) * 145);
      if (p <= 0 || p >= 1) continue;
      g.globalAlpha = Math.sin(Math.PI * p) * .86;
      diamond(g, w * (f - .5) * (1 + p * .36), (i % 2 ? 1 : -1) * (edge + p * (38 + i % 9 * 9)), 1 + i % 4);
    }
  }

  g.globalAlpha = smooth01((t - 100) / 270);
  g.save();
  const scale = w / wordmark.width * (1 + .12 * (1 - smooth01((t - 100) / 410)));
  g.scale(scale, scale);
  g.translate(-wordmark.x - wordmark.width / 2, -wordmark.y - wordmark.height / 2);
  lettering ??= new Path2D(wordmark.path);
  const silver = g.createLinearGradient(0, wordmark.y, 0, wordmark.y + wordmark.height);
  silver.addColorStop(0, '#fff5c9');
  silver.addColorStop(.45, '#ffffff');
  silver.addColorStop(.51, '#ffe0a1');
  silver.addColorStop(1, '#ffb347');
  g.shadowBlur = 12;
  g.fillStyle = silver;
  g.fill(lettering);
  const sweep = (t - 410) / 840;
  if (sweep > 0 && sweep < 1) {
    const x = (sweep * 1.4 - .2) * wordmark.width;
    const light = g.createLinearGradient(x - 480, -520, x + 480, -180);
    light.addColorStop(0, '#ffffff00'); light.addColorStop(.5, '#ffffff'); light.addColorStop(1, '#ffffff00');
    g.fillStyle = light;
    g.fill(lettering);
  }
  g.restore();

  g.shadowColor = '#000b';
  g.shadowBlur = 4;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `600 ${labelSize}px ${font}`;
  g.fillStyle = '#fff4d7';
  g.fillText('B O S S   D E F E A T E D', 0, -edge - labelSize * 1.4, w);
  g.globalAlpha = smooth01((t - 430) / 350);
  g.font = `600 ${labelSize + 2}px ${font}`;
  g.fillText(`LAST ATTACK    ·    ${plan.attackerName}`, 0, edge + labelSize * 1.55, w);
  g.restore();
}
