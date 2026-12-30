import { useEffect, useRef } from 'react';
import { campFocus, campJobs, campLight, campSeat, hearth, type CampScene } from './campArt.ts';
import { fieldLayout, makeLandscape } from './fieldScene.ts';
import { drawRig } from './hunterArt.ts';
import { defaultOutfit, lookFor, type Outfit } from './hunterRig.ts';

const CAMP: CampScene = { known: true, settling: false, stress: true, fishing: false, cooking: true };
/** how near one's own fire is seen; the others burn around it, along the far edge of the ground */
const ZOOM = 1.34;
const AFAR: readonly (readonly [number, number])[] = [[0.02, -0.74], [0.46, -0.78], [0.8, 0.3], [-0.44, -0.72], [0.8, -0.24], [0.76, 0.76], [-0.82, -0.6]];
const FAR = 0.36;
type Point = { x: number; y: number };

/** Somebody at a fire too far off to make out: a dark shape with the light on it. */
function shape(c: CanvasRenderingContext2D, at: Point, k: number, lit: number) {
  c.save(); c.translate(at.x, at.y); c.scale(k, k);
  for (const [fill, dx] of [['#101b2a', 0], ['#e6a25c', lit]] as const) {
    if (!dx && fill !== '#101b2a') continue;
    c.globalAlpha = dx ? 0.5 : 1; c.fillStyle = fill;
    c.beginPath(); c.ellipse(dx * 1.4, -6, dx ? 2.6 : 6.6, dx ? 5 : 7.4, 0, 0, 2 * Math.PI); c.fill();
    c.beginPath(); c.arc(dx * 1.2, -16.5, dx ? 2.2 : 4.6, 0, 2 * Math.PI); c.fill();
  }
  c.restore();
}

/**
 * The night before a raid (A71): one party around its fire, and a fire further off for every other party that goes.
 * Only a picture: who is there and what they said stands beside it. `outfit` is what the player wears.
 */
export function EveStage({ outfit, people, others, label }: { outfit: Outfit; people: { name: string; me: boolean }[]; /** how many sit at each of the other fires */ others: number[]; label: string }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { armor, cape, stance } = outfit;
  const who = people.map((p) => (p.me ? '' : p.name)).join('\n'), fires = others.join();
  useEffect(() => {
    const wrap = wrapRef.current, canvas = canvasRef.current, ctx = canvas?.getContext('2d');
    if (!wrap || !canvas || !ctx) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const terrain = makeLandscape('meadow');
    // the player's own place carries no name
    const names = who.split('\n'), n = names.length, far = fires ? fires.split(',').map(Number) : [];
    let W = 0, H = 0, layout = fieldLayout(640, 300), frame = 0, visible = true;

    const draw = (now: number) => {
      const reduced = motion.matches, clock = reduced ? 0 : now, { scale } = layout, fire = campFocus(layout, 0, n, CAMP);
      ctx.save();
      ctx.translate(W / 2, H * 0.62); ctx.scale(ZOOM, ZOOM); ctx.translate(-fire.x, -fire.y);
      terrain(ctx, layout, 0, 0);
      ctx.save();
      ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = '#35507e';
      ctx.fillRect(fire.x - W, fire.y - H, W * 2, H * 2);
      ctx.restore();
      campLight(ctx, layout, CAMP, 1, W, H);
      const jobs = campJobs(ctx, layout, 'meadow', CAMP, campSeat(layout, 0, n), scale, clock);
      far.forEach((people, i) => {
        const spot = AFAR[i];
        if (!spot) return;
        const at = layout.point(...spot), k = scale * FAR;
        jobs.push({ y: at.y, draw: () => {
          const light = ctx.createRadialGradient(at.x, at.y, 0, at.x, at.y, 46 * k);
          light.addColorStop(0, '#ffb45fb0'); light.addColorStop(1, '#ffb45f00');
          ctx.save(); ctx.translate(at.x, at.y); ctx.scale(1, 0.55); ctx.translate(-at.x, -at.y);
          ctx.fillStyle = light; ctx.beginPath(); ctx.arc(at.x, at.y, 46 * k, 0, 2 * Math.PI); ctx.fill(); ctx.restore();
          const seats = Array.from({ length: people }, (_, j) => {
            const a = (j / people) * 2 * Math.PI + 0.5;
            return { x: at.x + Math.cos(a) * 30 * k, y: at.y + Math.sin(a) * 14 * k };
          });
          for (const s of seats.filter((s) => s.y <= at.y)) shape(ctx, s, k, Math.sign(at.x - s.x));
          hearth(ctx, at, k, true, clock + i * 400);
          for (const s of seats.filter((s) => s.y > at.y)) shape(ctx, s, k, 0);
        } });
      });
      for (let i = 0; i < n; i++) {
        const at = campSeat(layout, i, n), focus = campFocus(layout, i, n, CAMP), look = names[i] ? lookFor(names[i]!) : 0;
        jobs.push({ y: at.y, draw: () => drawRig(ctx, at, scale, {
          ...(names[i] ? defaultOutfit(look) : { armor, cape, stance }), look, yaw: Math.atan2(focus.x - at.x, (focus.y - at.y) / 0.6), weapon: null,
          time: clock, sit: 1, combat: false, phaseOffset: i * 2.4, reduced,
        }) });
      }
      jobs.sort((a, b) => a.y - b.y).forEach((j) => j.draw());
      ctx.restore();
    };

    const resize = () => {
      W = wrap.clientWidth;
      if (!W) return;
      H = Math.round(Math.max(190, Math.min(290, W * 0.62)));
      layout = fieldLayout(W, H);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      canvas.style.height = `${H}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw(performance.now());
    };
    const tick = (now: number) => {
      if (visible && !motion.matches) draw(now);
      frame = requestAnimationFrame(tick);
    };
    resize();
    const ro = new ResizeObserver(resize); ro.observe(wrap);
    const io = new IntersectionObserver(([entry]) => { visible = Boolean(entry?.isIntersecting); }); io.observe(wrap);
    const still = () => draw(performance.now());
    motion.addEventListener('change', still);
    frame = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(frame); ro.disconnect(); io.disconnect(); motion.removeEventListener('change', still); };
  }, [who, fires, armor, cape, stance]);
  return (
    <div className="stage training-stage" ref={wrapRef}>
      <canvas ref={canvasRef} className="stage-canvas" role="img" aria-label={label} />
    </div>
  );
}
