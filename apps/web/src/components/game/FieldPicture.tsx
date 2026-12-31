import { useEffect, useRef } from 'react';
import type { StageView } from '@aincrad/shared';
import { fieldLayout, makeLandscape, paintSky } from './fieldScene.ts';

type Ctx = CanvasRenderingContext2D;
type Scene = StageView['scene'];
/** the ground of a scene takes a while to paint, and several pictures stand on the same */
const grounds = new Map<Scene, ReturnType<typeof makeLandscape>>();
const groundOf = (scene: Scene) => grounds.get(scene) ?? grounds.set(scene, makeLandscape(scene, false)).get(scene)!;

/**
 * Something standing on its ground, as a picture and no more: what is known of it stands beside it as text. `draw` paints it with its
 * foot at x, y, in a picture H high. `lift`: how far the ground makes room above, as a share of the height. Without `alive` it is
 * painted once and stays as it is.
 */
export function FieldPicture({ scene, label, className, height, lift, draw, alive = false }: {
  scene: Scene; label: string; className: string; height: (width: number) => number; lift: number;
  draw: (c: Ctx, x: number, y: number, H: number, clock: number) => void; alive?: boolean;
}) {
  const wrapRef = useRef<HTMLDivElement>(null), canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const wrap = wrapRef.current, canvas = canvasRef.current, ctx = canvas?.getContext('2d');
    if (!wrap || !canvas || !ctx) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)'), terrain = groundOf(scene);
    let W = 0, H = 0, layout = fieldLayout(640, 300), frame = 0, visible = true;
    const still = () => !alive || motion.matches;
    const paint = (now: number) => {
      const clock = still() ? 0 : now, at = layout.point(0.04, 0.1);
      paintSky(ctx, W, H, scene, clock * 0.35);
      ctx.save();
      ctx.translate(0, H * lift);
      terrain(ctx, layout, 150, 0);
      draw(ctx, at.x, at.y, H, clock);
      ctx.restore();
    };
    const resize = () => {
      W = wrap.clientWidth;
      if (!W) return;
      H = Math.round(height(W));
      layout = fieldLayout(W, H);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      canvas.style.height = `${H}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      paint(performance.now());
    };
    const tick = (now: number) => { if (visible && !still()) paint(now); frame = requestAnimationFrame(tick); };
    resize();
    const ro = new ResizeObserver(resize); ro.observe(wrap);
    if (!alive) return () => ro.disconnect();
    const io = new IntersectionObserver(([entry]) => { visible = Boolean(entry?.isIntersecting); }); io.observe(wrap);
    const stop = () => paint(performance.now());
    motion.addEventListener('change', stop);
    frame = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(frame); ro.disconnect(); io.disconnect(); motion.removeEventListener('change', stop); };
  }, [scene, height, lift, draw, alive]);
  return <div ref={wrapRef} className={className}><canvas ref={canvasRef} className="stage-canvas" role="img" aria-label={label} /></div>;
}
