import { useEffect, useRef } from 'react';
import { drawRig } from './hunterArt.ts';
import { defaultOutfit, lookFor, type Outfit } from './hunterRig.ts';
import { byHearth, drawLight, drawRoom, drawSeat, drawTable, hearthAt, innLayout, placeAt, tableAt, type Point } from './innArt.ts';

/** people who sit do not need every frame; while the view goes over to the hearth every one is drawn */
const STILL_MS = 60, NEAR_MS = 700;
/** how much nearer the hearth is seen when only two are left */
const ZOOM = 1.62;

/**
 * An evening at the inn (A73): the player with their back to the viewer and the companions around the table, or, once the others
 * have gone to bed, the player and `teller` before the hearth. Only a picture; what is said stands beside it.
 */
export function InnStage({ outfit, people, teller, label }: { outfit: Outfit; /** without the player */ people: string[]; teller: string | null; label: string }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const who = useRef(teller), still = useRef<() => void>(() => undefined), near = useRef(teller ? 1 : 0);
  const { armor, cape, stance } = outfit, names = people.join('\n');
  useEffect(() => { who.current = teller; still.current(); }, [teller]);
  useEffect(() => {
    const wrap = wrapRef.current, canvas = canvasRef.current, ctx = canvas?.getContext('2d');
    if (!wrap || !canvas || !ctx) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const others = names ? names.split('\n') : [];
    let W = 0, H = 0, s = innLayout(640, 300), frame = 0, drawn = 0, last = 0, visible = true, moving = false;

    const draw = (clock: number) => {
      const reduced = motion.matches, t = reduced ? 0 : clock, dt = last ? Math.min(100, clock - last) : 0, to = who.current ? 1 : 0;
      last = clock;
      near.current = reduced ? to : near.current + Math.sign(to - near.current) * Math.min(Math.abs(to - near.current), dt / NEAR_MS);
      moving = near.current !== to;
      const q = near.current, ease = q * q * (3 - 2 * q), two = q > 0.5, fire = hearthAt(s), zoom = 1 + (ZOOM - 1) * ease;
      const eye = { x: W / 2 + (fire.x - 2 * s.k - W / 2) * ease, y: H / 2 + (fire.y + 2 * s.k - H / 2) * ease };
      ctx.clearRect(0, 0, W, H);
      ctx.save();
      ctx.translate(W / 2, H / 2); ctx.scale(zoom, zoom); ctx.translate(-eye.x, -eye.y);
      drawRoom(ctx, s, t);
      const sitting = two
        ? [{ name: '', at: byHearth(s, true), to: byHearth(s, false) }, { name: who.current ?? others[0] ?? '', at: byHearth(s, false), to: fire }]
        : ['', ...others].slice(0, 8).map((name, i) => ({ name, at: placeAt(s, i), to: tableAt(s) }));
      const jobs = sitting.map((p, i) => ({ y: p.at.y, draw: () => {
        const look = p.name ? lookFor(p.name) : 0, k = s.k * 0.92, seat: Point = { x: p.at.x, y: p.at.y - 4 * k };
        drawSeat(ctx, p.at, k);
        drawRig(ctx, seat, k, {
          ...(p.name ? { ...defaultOutfit(look), cape: 'none' as const } : { armor, cape, stance }), look,
          yaw: Math.atan2(p.to.x - p.at.x, (p.to.y - p.at.y) / 0.6) + (two && p.name ? Math.sin(t / 2300) * 0.3 : 0),
          weapon: null, time: t, sit: 1, combat: false, phaseOffset: i * 2.4, reduced,
        });
      } }));
      jobs.push({ y: tableAt(s).y, draw: () => drawTable(ctx, s, two ? 0 : sitting.length, t) });
      jobs.sort((a, b) => a.y - b.y).forEach((j) => j.draw());
      drawLight(ctx, s, t, q);
      ctx.restore();
    };
    const resize = () => {
      W = wrap.clientWidth;
      if (!W) return;
      H = Math.round(Math.max(190, Math.min(320, W * 0.5)));
      s = innLayout(W, H);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      canvas.style.height = `${H}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw(performance.now());
    };
    const tick = (clock: number) => {
      if (visible && !motion.matches && (moving || clock - drawn >= STILL_MS)) { drawn = clock; draw(clock); }
      frame = requestAnimationFrame(tick);
    };
    resize();
    const ro = new ResizeObserver(resize); ro.observe(wrap);
    const io = new IntersectionObserver(([entry]) => { visible = Boolean(entry?.isIntersecting); }); io.observe(wrap);
    still.current = () => { if (W) { moving = !motion.matches; draw(performance.now()); } };
    const redraw = () => still.current();
    motion.addEventListener('change', redraw);
    frame = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(frame); ro.disconnect(); io.disconnect(); motion.removeEventListener('change', redraw); };
  }, [names, armor, cape, stance]);
  return (
    <div className="stage training-stage" ref={wrapRef}>
      <canvas ref={canvasRef} className="stage-canvas" role="img" aria-label={label} />
    </div>
  );
}
