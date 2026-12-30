import { useEffect, useRef } from 'react';
import { fieldLayout, makeLandscape, paintSky } from './fieldScene.ts';
import { drawGate } from './gateArt.ts';
import { drawRig } from './hunterArt.ts';
import { defaultOutfit, lookFor, type Outfit } from './hunterRig.ts';

/** the wide scene and the narrow one: how near it is seen, and where in it the middle of the picture lies */
const WIDE = { zoom: 1.16, u: 0.3, v: 0 }, NARROW = { zoom: 1.45, u: 0.24, v: 0 };
/** a child of eleven beside grown people */
const CHILD = { size: 0.72, look: 2 };

/**
 * The character and the companion before the west gate (A61): the one asks, or the two part. `child`: they have brought back
 * whom they went out for. Only a picture; what is said stands beside it. Nobody holds a weapon while they talk.
 */
export function GateStage({ companion, outfit, child = false, label }: { companion: string; outfit: Outfit; child?: boolean; label: string }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { armor, cape, stance } = outfit;
  useEffect(() => {
    const wrap = wrapRef.current, canvas = canvasRef.current, ctx = canvas?.getContext('2d');
    if (!wrap || !canvas || !ctx) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const terrain = makeLandscape('meadow', false), theirs = lookFor(companion);
    let W = 0, H = 0, layout = fieldLayout(640, 300), view = WIDE, frame = 0, visible = true;

    const draw = (now: number) => {
      const clock = motion.matches ? 0 : now, { scale } = layout, mid = layout.point(view.u, view.v);
      const me = layout.point(-0.02, 0.1), them = layout.point(0.38, -0.06), kid = layout.point(0.3, 0.24);
      const toward = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.atan2(b.x - a.x, (b.y - a.y) / 0.6);
      paintSky(ctx, W, H, 'meadow', clock * 0.35);
      ctx.save();
      ctx.translate(W / 2, H * 0.73); ctx.scale(view.zoom, view.zoom); ctx.translate(-mid.x, -mid.y);
      terrain(ctx, layout, 0, 0);
      drawGate(ctx, layout, clock);
      const figure = { time: clock, reduced: motion.matches, combat: false, weapon: null };
      const people = [
        { at: me, draw: () => drawRig(ctx, me, scale, { ...figure, armor, cape, stance, look: 0, yaw: toward(me, them) }) },
        { at: them, draw: () => drawRig(ctx, them, scale, { ...figure, ...defaultOutfit(theirs), look: theirs, yaw: toward(them, child ? kid : me), phaseOffset: 2.1 }) },
        ...(child ? [{ at: kid, draw: () => drawRig(ctx, kid, scale * CHILD.size, { ...figure, ...defaultOutfit(CHILD.look), look: CHILD.look, yaw: toward(kid, them), phaseOffset: 4.4 }) }] : []),
      ];
      people.sort((a, b) => a.at.y - b.at.y).forEach((p) => p.draw());
      ctx.restore();
    };
    const resize = () => {
      W = wrap.clientWidth;
      if (!W) return;
      // what is said and asked below it stays on the same screen
      H = Math.round(Math.max(190, Math.min(300, W * 0.52, window.innerHeight * 0.3)));
      view = W < 560 ? NARROW : WIDE;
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
  }, [companion, armor, cape, stance, child]);
  return (
    <div className="stage gate-stage" ref={wrapRef}>
      <canvas ref={canvasRef} className="stage-canvas" role="img" aria-label={label} />
    </div>
  );
}
