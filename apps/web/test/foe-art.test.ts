import { describe, expect, it } from 'vitest';
import { MONSTERS, SIGHTS } from '@aincrad/game-data';
import { MONSTER_BODIES, MONSTER_LOOKS, type MonsterSprite } from '@aincrad/shared';
import { BODY_COLOR, drawFoe } from '../src/components/game/fieldScene.ts';
import type { FoePose } from '../src/components/game/foeMotion.ts';
import { drawSight } from '../src/components/game/sightArt.ts';

/** A canvas that writes down what is done to it: what was drawn, whether it is left as it was found, and whether every number was one. */
function paper() {
  const done: string[] = [], wrong: string[] = [], set: Record<string, unknown> = { globalAlpha: 1, lineWidth: 1 };
  let open = 0, least = 0;
  const c = new Proxy(set, {
    get: (own, key: string) => key in own ? own[key] : (...args: unknown[]) => {
      if (key === 'save') open++;
      if (key === 'restore') least = Math.min(least, --open);
      if (args.some((a) => typeof a === 'number' && !Number.isFinite(a))) wrong.push(`${key} ${args.join(' ')}`);
      done.push(`${key} ${args.map((a) => (typeof a === 'number' ? a.toFixed(3) : typeof a)).join(' ')}`);
      return { addColorStop() {} };
    },
    set: (own, key: string, value) => { own[key] = value; done.push(`${key} ${String(value)}`); return true; },
  }) as unknown as CanvasRenderingContext2D;
  return { c, done, wrong, balanced: () => open === 0 && least === 0 };
}
const pose = (tell: number, bare = false): FoePose => ({ tell, bare, turn: 0, long: 1, face: 1 }) as FoePose;
const draw = (look: MonsterSprite, { tell = 0, bare = false, moving = false, now = 1000, grown = 0 } = {}) => {
  const p = paper();
  drawFoe(p.c, { x: 100, y: 100 }, 1, look, now, false, moving, 0, 0, undefined, undefined, undefined, pose(tell, bare), grown);
  return p;
};
const ALL = [...MONSTER_BODIES, ...MONSTER_LOOKS] as MonsterSprite[];

describe('the pictures of the foes', () => {
  it('each is drawn at rest, on its way, winding up and bare, and leaves the canvas as it was', () => {
    for (const look of ALL) for (const moving of [false, true]) for (const tell of [0, 0.37, 1]) for (const bare of [false, true]) for (const now of [0, 777, 123_456]) {
      const p = draw(look, { tell, bare, moving, now, grown: 4 });
      expect(p.done.length, look).toBeGreaterThan(20);
      expect(p.wrong, look).toEqual([]);
      expect(p.balanced(), look).toBe(true);
    }
  });

  it('no look falls back to the boar, which is what an unknown one is drawn as', () => {
    const boar = draw('beast').done.join('\n');
    for (const look of MONSTER_LOOKS) expect(draw(look).done.join('\n'), look).not.toBe(boar);
    for (const look of ALL) expect(BODY_COLOR[look], look).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('those with a move of their own show by their bodies that it is coming (A86, A89)', () => {
    const telling = ['hare', 'marmot', 'broomTail', 'stoneMonkey', 'kite', 'vineSnake', 'mantis', 'porcupine',
      'antelope', 'dungBeetle', 'vulture', 'lynx', 'bullfrog', 'raccoonDog', 'magpie', 'wildAss', 'spotted', 'ringer', 'gladiator', 'mould'] as const;
    for (const look of telling) {
      expect(draw(look, { tell: 1 }).done, look).not.toEqual(draw(look).done);
      expect(draw(look, { tell: 1 }).done, look).not.toEqual(draw(look, { tell: 0.5 }).done);
      // and it is worn by somebody
      expect(Object.values(MONSTERS).some((m) => m.art === look), look).toBe(true);
    }
  });

  it('a ball that has been rolled is larger than one that has not', () => {
    const size = (grown: number) => draw('dungBeetle', { grown }).done;
    for (const grown of [1, 2, 3, 4]) expect(size(grown), `${grown}`).not.toEqual(size(grown - 1));
  });
});

describe('the pictures of the places', () => {
  it('each thing one stops at is drawn, and no two kinds of it alike', () => {
    const looks = [...new Set(Object.values(SIGHTS).map((s) => s.look))], seen = new Set<string>();
    for (const look of looks) {
      const p = paper();
      drawSight(p.c, look, 50, 90, 90);
      expect(p.done.length, look).toBeGreaterThan(8);
      expect(p.wrong, look).toEqual([]);
      expect(p.balanced(), look).toBe(true);
      seen.add(p.done.join('\n'));
    }
    expect(seen.size).toBe(looks.length);
  });
});
