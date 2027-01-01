import { describe, expect, it } from 'vitest';
import type { StageBoutView, StageEventView } from '@aincrad/shared';
import { closestFight, hooksOf, taleOf } from '../src/lib/moment.ts';

/** A recorded bout told as a scene (A62): what is said is what the record says, about whoever came nearest to a death. */
const mate = (name: string, hp = 100) => ({ name, hp, maxHp: 100 }) as NonNullable<StageBoutView['party']>[number];
const bout = (ev: StageEventView[], over: Partial<StageBoutView> = {}): StageBoutView =>
  ({ at: '2026-12-30T00:00:00.000Z', phase: 'hunting', dur: 15_000, h0: 100, maxHp: 100, ev, ...over }) as StageBoutView;
const met = (t: number, name = '프렌지 보어', more: object = {}) => ({ t, k: 'enc', name, sprite: 'boar', amb: false, ...more }) as StageEventView;
const blow = (t: number, dmg: number, h: number, ability: string | null = null) => ({ t, k: 'mon', res: 'hit', dmg, ability, h }) as StageEventView;
const onMate = (t: number, tgt: number, dmg: number, ah: number, h = 100) => ({ t, k: 'mon', res: 'hit', dmg, ability: null, h, tgt, ah }) as StageEventView;
const kill = (t: number, h: number) => ({ t, k: 'kill', h, effort: 1, col: 1, drops: [], xp: 1 }) as StageEventView;
const hit = (t: number, skill: string | null = null) => ({ t, k: 'hit', dmg: 9, skill, m: 0 }) as StageEventView;
const said = (b: StageBoutView) => taleOf(b)!.beats.map((x) => x.k);

describe('the worst moment of an absence, told', () => {
  it('says who came at them, how often and how hard they were hit, what helped and how it ended', () => {
    const tale = taleOf(bout([
      met(0, '프렌지 보어', { pack: 3, others: [{ name: '프렌지 보어', sprite: 'boar' }, { name: '그린 웜', sprite: 'worm' }], amb: true }), blow(1000, 30, 70, '돌진'), { t: 2000, k: 'mon', res: 'evade', dmg: 0, ability: null, h: 70 },
      { t: 3000, k: 'flank', side: 2, dmg: 48, h: 22 }, { t: 3500, k: 'switch', from: 0, to: 1, cover: 1 }, { t: 4000, k: 'aid', i: 1, h: 22 },
      { t: 6000, k: 'ally', i: 1, skill: '버티컬', dmg: 40, m: 0 }, kill(6000, 40),
    ], { party: [mate('미오')] }))!;
    expect(tale).toMatchObject({ who: '나', low: 0.22, t: 3000, turn: { k: 'cover', by: '미오' } });
    expect(tale.beats).toEqual([
      { t: 0, hp: 1, k: 'met', foes: [{ name: '프렌지 보어', n: 2 }, { name: '그린 웜', n: 1 }], amb: true, camp: false },
      { t: 3000, hp: 0.22, k: 'hurt', n: 2, foe: '그린 웜', ability: null, dmg: 48 },
      { t: 3500, hp: 0.22, k: 'cover', by: '미오' }, { t: 4000, hp: 0.22, k: 'aid', by: '미오' },
      { t: 6000, hp: 0.4, k: 'won', by: '미오', skill: '버티컬', foe: '프렌지 보어', last: false },
    ]);
  });

  it('of several blows in one instant the last counts, and the lowest HP of the fight is the one told', () => {
    const tale = taleOf(bout([met(0), { t: 500, k: 'flank', side: 1, dmg: 30, h: 70 }, { t: 500, k: 'flank', side: 2, dmg: 40, h: 30 }, { t: 700, k: 'potion', h: 30 }, hit(900, '슬랜트'), kill(900, 27)]))!;
    expect(tale.beats[1]).toMatchObject({ k: 'hurt', n: 2, dmg: 40, hp: 0.3 });
    expect(tale.low).toBe(0.27);
    expect(tale.turn).toMatchObject({ k: 'drank' });
    expect(tale.beats.at(-1)).toMatchObject({ k: 'won', by: '나', skill: '슬랜트' });
  });

  it('tells a companion’s moment as theirs: whoever stepped in for them, their own potion once, their fall', () => {
    const regen = (t: number, h: number, potion: boolean) => ({ t, k: 'regen', i: 1, h, gain: 1, relieved: true, potion }) as StageEventView;
    const tale = taleOf(bout([met(0), blow(500, 10, 90), onMate(1000, 1, 90, 10), regen(1250, 12, true), regen(1500, 14, true), { t: 1750, k: 'switch', from: 1, to: 0, cover: 1 }, hit(3000), kill(3000, 90)], { party: [mate('카이엔')] }))!;
    expect(tale).toMatchObject({ who: '카이엔', low: 0.1, turn: { k: 'cover', by: '나' } });
    expect(tale.beats.map((x) => [x.k, x.hp])).toEqual([['met', 1], ['hurt', 0.1], ['drank', 0.12], ['cover', 0.14], ['won', 0.14]]);
    const fell = taleOf(bout([met(0), onMate(1000, 1, 100, 0), { t: 1000, k: 'down', i: 1 }, hit(3000), kill(3000, 100)], { party: [mate('카이엔')] }))!;
    expect(fell).toMatchObject({ who: '카이엔', low: 0, turn: { k: 'fell' } });
    // a potion thrown to them and its working are one thing
    expect(said(bout([met(0), onMate(1000, 1, 90, 10), { t: 1200, k: 'aid', i: 2, h: 100, tgt: 1 }, regen(1250, 12, true), hit(3000), kill(3000, 100)], { party: [mate('카이엔'), mate('미오')] }))).toEqual(['met', 'hurt', 'aid', 'won']);
  });

  it('ends with the way out where there was no winning', () => {
    const down = [met(0), blow(1000, 80, 20, '돌진')];
    expect(taleOf(bout([...down, { t: 1500, k: 'potion', h: 20 }, { t: 2000, k: 'flee', ok: true }]))!.turn).toMatchObject({ k: 'fled' });
    expect(taleOf(bout([...down, { t: 2000, k: 'flee', ok: false }, { t: 3000, k: 'crystal', done: true }]))!.turn).toMatchObject({ k: 'crystal' });
    expect(taleOf(bout([...down, { t: 2500, k: 'reset' }]))!.turn).toMatchObject({ k: 'parted' });
    // what got away in the end has not been beaten, whatever was before it (A89)
    expect(taleOf(bout([met(0), hit(500), kill(500, 100), met(500, '껑충영양', { continuing: true }), blow(1000, 80, 20), { t: 4000, k: 'gone' }]))!.turn).toMatchObject({ k: 'parted' });
    const dead = taleOf(bout([...down, blow(2000, 20, 0), { t: 2000, k: 'dead' }]))!;
    expect(dead).toMatchObject({ low: 0, turn: { k: 'dead', foe: '프렌지 보어', ability: null } });
    expect(dead.beats.map((x) => x.k)).toEqual(['met', 'hurt', 'dead']);
  });

  it('shows the one fight of a bout it is about, with everybody as that fight found them', () => {
    const b = bout([
      met(0), blow(1000, 40, 60), { t: 1500, k: 'switch', from: 0, to: 1 }, onMate(2000, 1, 30, 70, 60), hit(3000), kill(3000, 60),
      met(5000, '그린 웜'), blow(6000, 45, 15), hit(7000), kill(7000, 15), met(9000, '숲 늑대'), blow(9500, 5, 12),
    ], { party: [mate('미오')], slots: [0, 1] });
    const cut = closestFight(b);
    // the third fight is the lower one by HP, and only that is played
    expect(cut.ev[0]).toMatchObject({ k: 'enc', name: '숲 늑대' });
    expect(cut).toMatchObject({ h0: 15, slots: [1, 0], party: [{ name: '미오', hp: 70 }] });
    expect(b.ev).toHaveLength(12);
    const middle = closestFight(bout(b.ev.slice(0, 10), { party: b.party, slots: [0, 1] }));
    expect(middle.ev.map((e) => e.k)).toEqual(['enc', 'mon', 'hit', 'kill']);
    expect(middle.h0).toBe(60);
    expect(taleOf(middle)!.beats[0]).toMatchObject({ k: 'met', hp: 0.6 });
  });

  it('says that a rest was broken into only of enemies that came by themselves', () => {
    const camp = { t: 0, k: 'camp', why: 'hp', known: true } as unknown as StageEventView;
    const met0 = (amb: boolean) => taleOf(bout([camp, met(1000, '숲 늑대', { amb }), blow(2000, 50, 50), hit(3000), kill(3000, 50)]))!.beats[0];
    expect(met0(true)).toMatchObject({ k: 'met', amb: true, camp: true });
    expect(met0(false)).toMatchObject({ k: 'met', amb: false, camp: false });
  });

  it('has nothing to tell where nobody was hurt', () => {
    const b = bout([met(0), hit(1000), kill(1000, 100)]);
    expect(taleOf(b)).toBeNull();
    expect(closestFight(b)).toBe(b);
  });

  it('has more than one true thing to begin with, unless somebody fell or ran', () => {
    const of = (ev: StageEventView[], over: Partial<StageBoutView> = {}) => hooksOf(taleOf(bout(ev, over))!);
    const cover = { t: 3500, k: 'switch', from: 0, to: 1, cover: 1 } as StageEventView, three = { pack: 3, others: [{ name: '그린 웜', sprite: 'worm' }, { name: '그린 웜', sprite: 'worm' }] };
    expect(of([met(0, '프렌지 보어', { ...three, amb: true }), blow(1000, 70, 30, '돌진'), cover, kill(6000, 30)], { party: [mate('미오')] }))
      .toEqual([{ k: 'turn' }, { k: 'ambush' }, { k: 'crowd', n: 3 }, { k: 'one', foe: '프렌지 보어', ability: '돌진' }]);
    expect(of([met(0), blow(1000, 20, 80), blow(1500, 20, 60), blow(2000, 20, 40), blow(2500, 20, 20), kill(6000, 20)])).toEqual([{ k: 'turn' }, { k: 'many', n: 4 }]);
    expect(of([met(0, '프렌지 보어', three), blow(1000, 70, 30), { t: 2000, k: 'flee', ok: true } as StageEventView])).toEqual([{ k: 'turn' }]);
    // the leader of its kind is one more thing to say; a great beast is the one thing, unless one ran from it
    expect(of([met(0, '무리의 우두머리', { chief: 1 }), blow(1000, 70, 30), kill(6000, 30)])).toEqual([{ k: 'turn' }, { k: 'big', foe: '무리의 우두머리' }, { k: 'one', foe: '무리의 우두머리', ability: null }]);
    expect(of([met(0, '등나무', { great: 1 }), blow(1000, 70, 30), kill(6000, 30)])).toEqual([{ k: 'big', foe: '등나무' }]);
    expect(of([met(0, '등나무', { great: 1 }), blow(1000, 70, 30), { t: 2000, k: 'flee', ok: true } as StageEventView])).toEqual([{ k: 'turn' }]);
  });
});
