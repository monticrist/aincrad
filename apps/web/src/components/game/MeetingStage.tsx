import { useEffect, useRef } from 'react';
import { paintSky } from './fieldScene.ts';
import { drawRig } from './hunterArt.ts';
import { defaultOutfit, lookFor, type Cape, type Outfit, type RigInput } from './hunterRig.ts';
import { drawPanels, drawSteps, drawTown, seatScale, seats, speakerAt, squareLayout } from './meetingArt.ts';

/** how the scene stands: everybody listens, the board is read out, two get up and argue, the player speaks, all rise */
export type MeetingBeat = 'door' | 'known' | 'apart' | 'said' | 'over';
/** a frame every so often is enough for people who sit; while somebody gets up every one is drawn */
const STILL_MS = 70, RISE_MS = 420;
/** People come in what they wear on the road, so that those who sit side by side can be told apart from behind. */
const CLOAKS: readonly Cape[] = ['none', 'teal', 'none', 'ivory', 'red'];

/**
 * The meeting on Tolbana's square (A72), from the top of the steps: whoever speaks before the map, the player and their party in the
 * nearest row, the people of the towns in those below. Only a picture; what is said and who is there stands beside it.
 */
export function MeetingStage({ outfit, mates, others, speakers, beat, lines, label }: {
  outfit: Outfit; /** the player's party, without the player */ mates: string[]; others: string[];
  speakers: { chair: string; bold: string; wary: string }; beat: MeetingBeat; /** how many lines the board has */ lines: number; label: string;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const now = useRef({ beat, lines }), still = useRef<() => void>(() => undefined);
  const { armor, cape, stance } = outfit, near = mates.join('\n'), below = others.filter((n) => n !== speakers.bold && n !== speakers.wary).join('\n');
  const { chair, bold, wary } = speakers;
  useEffect(() => { now.current = { beat, lines }; still.current(); }, [beat, lines]);
  useEffect(() => {
    const wrap = wrapRef.current, canvas = canvasRef.current, ctx = canvas?.getContext('2d');
    if (!wrap || !canvas || !ctx) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const party = near ? near.split('\n') : [], crowd = below ? below.split('\n') : [];
    let W = 0, H = 0, s = squareLayout(640, 300), frame = 0, drawn = 0, last = 0, visible = true, moving = false, board = 0, shown = 0;
    interface One { name: string; me?: boolean; arms?: RigInput['weapon']; at: { x: number; y: number; row: number }; up: number }
    let people: One[] = [];

    const seat = () => {
      const all = seats(s), top = all.filter((x) => x.row === 2), rest = all.filter((x) => x.row < 2);
      // the two who will argue sit at the ends of the lowest row, where they are seen
      const low = rest.filter((x) => x.row === 0).sort((a, b) => a.x - b.x), left = low[1]!, right = low.at(-2)!;
      const free = [...rest.filter((x) => x !== left && x !== right), ...top.slice(party.length + 1)];
      const up = new Map(people.map((p) => [p.name, p.up]));
      people = [
        { name: '', me: true, at: top[0]! }, ...party.slice(0, 5).map((name, i) => ({ name, at: top[i + 1]! })),
        { name: bold, arms: 'spear' as const, at: left }, { name: wary, arms: 'battleAxe' as const, at: right },
        ...crowd.slice(0, free.length).map((name, i) => ({ name, at: free[i]! })),
      ].map((p) => ({ ...p, up: up.get(p.name) ?? 0 }));
    };
    const draw = (clock: number) => {
      const reduced = motion.matches, t = reduced ? 0 : clock, dt = last ? Math.min(100, clock - last) : 0, { beat, lines } = now.current;
      last = clock;
      const near = (v: number, to: number, ms: number) => (reduced || Math.abs(to - v) < 0.004 ? to : v + Math.sign(to - v) * Math.min(Math.abs(to - v), dt / ms));
      const was = board + shown + people.reduce((n, p) => n + p.up, 0);
      board = near(board, beat === 'known' ? 1 : 0, 600);
      shown = near(shown, beat === 'door' ? 0 : 1, 1500);
      const stands = (p: One) => beat === 'over' || (p.name === bold || p.name === wary ? beat === 'apart' : p.me ? beat === 'said' : false);
      for (const p of people) p.up = near(p.up, stands(p) ? 1 : 0, RISE_MS);
      moving = Math.abs(was - (board + shown + people.reduce((n, p) => n + p.up, 0))) > 0.001;

      paintSky(ctx, W, H * 0.9, 'meadow', t * 0.35);
      drawTown(ctx, s, t); drawSteps(ctx, s); drawPanels(ctx, s, lines, shown);
      const chairAt = speakerAt(s, board), talking = beat !== 'apart' && beat !== 'over', gesture = reduced || !talking ? 0 : Math.max(0, Math.sin(t / 620) * Math.sin(t / 1470));
      const jobs = people.map((p, i) => ({ y: p.at.y, draw: () => {
        const look = p.me ? 0 : lookFor(p.name), to = chairAt;
        drawRig(ctx, p.at, seatScale(s, p.at.row), {
          ...(p.me ? { armor, cape, stance } : { ...defaultOutfit(look), cape: CLOAKS[i % CLOAKS.length]! }), look, yaw: Math.atan2(to.x - p.at.x, (to.y - p.at.y) / 0.6),
          weapon: p.arms && p.up > 0.5 ? p.arms : null, time: t, sit: 1 - p.up, combat: false, phaseOffset: i * 2.4, reduced,
        });
      } }));
      jobs.push({ y: chairAt.y, draw: () => {
        const look = lookFor(chair);
        drawRig(ctx, chairAt, s.k * 0.82, {
          ...defaultOutfit(look), look, yaw: beat === 'known' ? -0.5 : Math.sin(t / 2600) * 0.35, weapon: null, time: t, combat: false, reduced,
          motion: { reach: gesture * 0.5, lift: 0, swing: 0, lean: gesture * 0.2, squash: 0, trail: 0 },
        });
      } });
      jobs.sort((a, b) => a.y - b.y).forEach((j) => j.draw());
      // the light of a late afternoon over all of it
      ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = '#ffe3bd'; ctx.fillRect(0, 0, W, H); ctx.restore();
    };
    const resize = () => {
      W = wrap.clientWidth;
      if (!W) return;
      H = Math.round(Math.max(190, Math.min(330, W * 0.5)));
      s = squareLayout(W, H);
      seat();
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
    still.current = () => { if (W) draw(performance.now()); };
    const redraw = () => still.current();
    motion.addEventListener('change', redraw);
    frame = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(frame); ro.disconnect(); io.disconnect(); motion.removeEventListener('change', redraw); };
  }, [near, below, chair, bold, wary, armor, cape, stance]);
  return (
    <div className="stage training-stage" ref={wrapRef}>
      <canvas ref={canvasRef} className="stage-canvas" role="img" aria-label={label} />
    </div>
  );
}
