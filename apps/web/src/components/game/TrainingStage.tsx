import { useEffect, useRef } from 'react';
import type { WeaponType } from '@aincrad/shared';
import { skillSpace } from '@aincrad/game-data/public';
import { clearanceFor, contactPoint } from './combatMotion.ts';
import { drawDashTrail, drawSlashArc, fieldLayout, makeLandscape } from './fieldScene.ts';
import { drawRig } from './hunterArt.ts';
import { defaultOutfit, type Outfit } from './hunterRig.ts';
import { sampleHunterPrepVisual } from './swordSkillPrep.ts';
import { drawRock, rockReach } from './rockArt.ts';
import { drawTrainingYard, drawTrainingPost } from './trainingArt.ts';
import { drillAt, drillOf } from './trainingMotion.ts';

/** who stands opposite in a sparring bout: nobody in particular */
const PARTNER_LOOK = 3;
/** how near the scene is seen: two people and what stands between them, not a whole field */
const ZOOM = 1.85;
/** in reduced motion the guard is held still */
const STILL = 0;

/**
 * The character at practice, for as long as the training runs: against a wooden post alone, against a partner in
 * sparring, with bare hands against a rock (A69). Only a picture (see trainingMotion.ts); what the training earned is
 * written beside it.
 */
export function TrainingStage({ weapon, technique, opponent, rock, outfit, share, label }: {
  weapon: WeaponType | null; technique?: string; opponent?: WeaponType; outfit: Outfit; label: string;
  /** how much of the window's height it may take where a button stands beside or under it */
  share?: number;
  /** the layer one is at and how far it is cracked; a blow lands every so often, the last one `sinceMs` ago */
  rock?: { layer: number; share: number; everyMs: number; sinceMs: number };
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { armor, cape, stance } = outfit;
  // how far it is cracked moves on while the scene plays
  const stone = useRef(rock);
  stone.current = rock;
  const everyMs = rock?.everyMs;
  useEffect(() => {
    const wrap = wrapRef.current, canvas = canvasRef.current, ctx = canvas?.getContext('2d');
    if (!wrap || !canvas || !ctx) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const terrain = makeLandscape(everyMs ? 'crag' : 'meadow');
    const mine = drillOf(technique), theirs = drillOf(undefined);
    const style = technique ? skillSpace(technique).motion : null;
    let W = 0, H = 0, layout = fieldLayout(640, 300), frame = 0, visible = true;
    const began = performance.now() - (stone.current?.sinceMs ?? 0);

    const draw = (now: number) => {
      const reduced = motion.matches;
      const { scale } = layout, from = layout.point(-0.27, 0), to = layout.point(0.27, 0);
      // in sparring the two take turns
      const round = everyMs ?? mine.ms + (opponent ? theirs.ms : 0);
      // a rock is struck once in a while: the fist lands as one more blow is counted
      const at = reduced ? STILL : (now - began + (everyMs ? mine.contacts[0]! : 0)) % round;
      const my = drillAt(mine, at < mine.ms ? at : 0), other = drillAt(theirs, at < mine.ms ? 0 : at - mine.ms);
      const prep = my.charge === null ? null : sampleHunterPrepVisual(technique, undefined, weapon, my.charge, now);
      ctx.save();
      ctx.translate(W / 2, H * (everyMs ? 0.74 : 0.65)); ctx.scale(ZOOM, ZOOM); ctx.translate(-(from.x + to.x) / 2, -(from.y + to.y) / 2);
      terrain(ctx, layout, 0, 0);
      if (!everyMs) drawTrainingYard(ctx, layout);
      const me = contactPoint(from, to, prep ? 0 : my.pose.reach, everyMs ? rockReach(stone.current!.layer) : clearanceFor(weapon), scale);
      const foe = contactPoint(to, from, other.pose.reach, clearanceFor(opponent), scale);
      me.x -= other.struck * 10 * scale; me.y += other.struck * 4 * scale;
      if (opponent) { foe.x += my.struck * 10 * scale; foe.y -= my.struck * 4 * scale; }
      const yaw = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.atan2(b.x - a.x, (b.y - a.y) / 0.6);
      const dx = to.x - from.x, dy = to.y - from.y, d = Math.hypot(dx, dy) || 1;
      const clock = reduced ? 0 : now;
      const jobs = [
        { y: foe.y, draw: () => {
          if (everyMs) return drawRock(ctx, foe, scale, stone.current!.layer, stone.current!.share, my.struck);
          if (!opponent) return drawTrainingPost(ctx, foe, scale, my.struck);
          drawRig(ctx, foe, scale, {
            ...defaultOutfit(PARTNER_LOOK), look: PARTNER_LOOK, yaw: yaw(to, from), weapon: opponent, time: clock, combat: true, phaseOffset: 2.4,
            motion: other.pose, action: other.cycle, parry: my.struck > 0, reduced, style: null,
          });
        } },
        { y: me.y, draw: () => {
          if (!prep && my.pose.trail > 0) drawDashTrail(ctx, me, dx / d, dy / d, my.pose.trail, Boolean(technique), scale);
          drawRig(ctx, me, scale, {
            armor, cape, stance, look: 0, yaw: yaw(from, to), weapon, time: clock, combat: true, reduced, prep, charge: Boolean(prep),
            parry: other.struck > 0, action: prep ? undefined : my.cycle, style: prep || my.cycle ? style : null,
            motion: prep ? { reach: 0, lift: 0, swing: 0, lean: prep.lean, squash: 0.04 * prep.progress, trail: 0 } : my.pose,
          });
        } },
      ];
      jobs.sort((a, b) => a.y - b.y).forEach((j) => j.draw());
      if (!reduced && !everyMs) {
        for (const c of mine.contacts) drawSlashArc(ctx, to, my.t - c, Boolean(technique), scale, 230, style);
        if (opponent) for (const c of theirs.contacts) drawSlashArc(ctx, from, other.t - c, false, scale);
      }
      ctx.restore();
    };

    const resize = () => {
      W = wrap.clientWidth;
      if (!W) return;
      H = Math.round(share ? Math.max(150, Math.min(window.innerHeight * share, W * 0.66)) : Math.max(190, Math.min(300, W * 0.66)));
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
    // a frame later: the scene sets its own height, which would call the observer again at once
    let asked = 0;
    const ask = () => { cancelAnimationFrame(asked); asked = requestAnimationFrame(resize); };
    const ro = new ResizeObserver(ask); ro.observe(wrap);
    window.addEventListener('resize', ask);
    const io = new IntersectionObserver(([entry]) => { visible = Boolean(entry?.isIntersecting); }); io.observe(wrap);
    const still = () => draw(performance.now());
    motion.addEventListener('change', still);
    frame = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(frame); cancelAnimationFrame(asked); window.removeEventListener('resize', ask); ro.disconnect(); io.disconnect(); motion.removeEventListener('change', still); };
  }, [weapon, technique, opponent, everyMs, armor, cape, stance, share]);
  return (
    <div className="stage training-stage" ref={wrapRef}>
      <canvas ref={canvasRef} className="stage-canvas" role="img" aria-label={label} />
    </div>
  );
}
