import { useEffect, useRef, type MouseEvent } from 'react';
import type { RoomThing, RoomView, WeaponType } from '@aincrad/shared';
import { drawRig } from './hunterArt.ts';
import type { Outfit } from './hunterRig.ts';
import { drawLight, drawPicked, drawRoom, drawTable, drawThings, drawWeapon, hourOf, roomLayout, seatAt, tableAt, thingAt } from './roomArt.ts';

/** somebody who sits does not need every frame */
const STILL_MS = 60;
/** how much of the window's height the scene takes: what one can do next is to be seen under it */
const SHARE = 0.27;

/**
 * The character at rest in the room it stays in (A74), its weapon by the bed and around it what it has brought home. The window shows
 * the player's own hour. A thing can be pointed at; whoever sits there turns to it. Everything in it is also a button beside the
 * scene, so nothing depends on hitting the picture.
 */
export function RoomStage({ room, outfit, weapon, picked, onPick, label }: {
  room: RoomView; outfit: Outfit; weapon: WeaponType | null; picked: RoomThing['kind'] | null; onPick: (kind: RoomThing['kind'] | null) => void; label: string;
}) {
  const wrapRef = useRef<HTMLDivElement>(null), canvasRef = useRef<HTMLCanvasElement>(null);
  const seen = useRef({ room, picked }), again = useRef<() => void>(() => undefined), size = useRef(roomLayout(640, 220));
  const { armor, cape, stance } = outfit;
  useEffect(() => { seen.current = { room, picked }; again.current(); }, [room, picked]);
  useEffect(() => {
    const wrap = wrapRef.current, canvas = canvasRef.current, ctx = canvas?.getContext('2d');
    if (!wrap || !canvas || !ctx) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let W = 0, frame = 0, drawn = 0, last = 0, asked = 0, yaw: number | null = null, visible = true;

    const draw = (clock: number) => {
      const s = size.current, { room: r, picked: p } = seen.current, t = motion.matches ? 0 : clock, dt = last ? Math.min(200, clock - last) : 0;
      last = clock;
      const hour = hourOf(new Date()), seat = seatAt(s), to = p ? thingAt(s, p) : tableAt(s), k = s.k * 0.95;
      const want = Math.atan2(to.x - seat.x, (to.y - seat.y) / 0.6) + (p ? 0 : Math.sin(t / 3100) * 0.35);
      if (yaw === null || motion.matches) yaw = want;
      else { const d = Math.atan2(Math.sin(want - yaw), Math.cos(want - yaw)); yaw += d * Math.min(1, dt / 260); }
      ctx.clearRect(0, 0, s.w, s.h);
      drawRoom(ctx, s, r.look, hour, t);
      drawThings(ctx, s, r.things, false, t);
      if (weapon) drawWeapon(ctx, s, weapon);
      drawTable(ctx, s);
      drawThings(ctx, s, r.things, true, t);
      ctx.save(); ctx.translate(seat.x, seat.y); ctx.scale(k, k);
      ctx.fillStyle = '#2a1d1550'; ctx.beginPath(); ctx.ellipse(0, 3, 13, 4.4, 0, 0, 2 * Math.PI); ctx.fill();
      ctx.fillStyle = '#5d3f2a'; ctx.fillRect(-9, -3, 3, 7); ctx.fillRect(6, -3, 3, 7);
      ctx.fillStyle = '#8a6242'; ctx.beginPath(); ctx.ellipse(0, -3, 12, 4.4, 0, 0, 2 * Math.PI); ctx.fill(); ctx.restore();
      drawRig(ctx, { x: seat.x, y: seat.y - 4 * k }, k, { armor, cape, stance, look: 0, yaw, weapon: null, time: t, sit: 1, combat: false, reduced: motion.matches });
      drawLight(ctx, s, hour, r.look, t);
      if (p) drawPicked(ctx, s, p, t);
    };
    const resize = () => {
      W = wrap.clientWidth;
      if (!W) return;
      const H = Math.round(Math.max(140, Math.min(window.innerHeight * SHARE, W * 0.44))), dpr = Math.min(2, window.devicePixelRatio || 1);
      size.current = roomLayout(W, H);
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      canvas.style.height = `${H}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw(performance.now());
    };
    const tick = (clock: number) => {
      if (visible && !motion.matches && clock - drawn >= STILL_MS) { drawn = clock; draw(clock); }
      frame = requestAnimationFrame(tick);
    };
    resize();
    const ask = () => { cancelAnimationFrame(asked); asked = requestAnimationFrame(resize); };
    const ro = new ResizeObserver(ask); ro.observe(wrap);
    window.addEventListener('resize', ask);
    const io = new IntersectionObserver(([entry]) => { visible = Boolean(entry?.isIntersecting); }); io.observe(wrap);
    again.current = () => { if (W) draw(performance.now()); };
    const still = () => again.current();
    motion.addEventListener('change', still);
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame); cancelAnimationFrame(asked); ro.disconnect(); io.disconnect();
      window.removeEventListener('resize', ask); motion.removeEventListener('change', still);
    };
  }, [weapon, armor, cape, stance]);
  const point = (e: MouseEvent) => {
    const b = e.currentTarget.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
    const near = room.things.map((t) => { const p = thingAt(size.current, t.kind); return { kind: t.kind, d: Math.hypot(p.x - x, p.y - y) / Math.max(p.r, 14) }; }).sort((a, z) => a.d - z.d)[0];
    onPick(near && near.d < 1.3 && near.kind !== picked ? near.kind : null);
  };
  return (
    <div className="stage training-stage" ref={wrapRef}>
      <canvas ref={canvasRef} className="stage-canvas" role="img" aria-label={label} onClick={point} />
    </div>
  );
}
