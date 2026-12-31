import type { MonsterDef, MonsterStats } from './monsters.ts';

/**
 * The great beasts of the open floors (A76, docs/WORLD.md §7). There is one on a floor. It is met on an ordinary hunt, by whoever has
 * decided to go after it and at most once in a step of the world; whoever wins such a meeting leaves a wound that stays, whoever
 * struck it, and all wounds together bring it down, for everybody. Days later another of its kind comes (A82). It is no raid: nobody books it, nobody waits for
 * anybody. With its wounds it changes, so each part of its life is a creature of its own to fight and to learn about.
 *
 * All of it is ours. That a floor's roads are held by creatures of the field which have to be beaten before the tower is reached is
 * the source's (docs/FIELD_BOSS_AND_MYTH_REFERENCES.md); which creature stands where, and everything about it, is not.
 * Server-only, as everything about a creature not yet seen.
 */
export interface BeastStage {
  monsterId: string;
  /** wounds that bring it on to what follows */
  wounds: number;
  /** what one sees of it from afar */
  signKo: string;
  /** what goes round once this part of its life is over; of the last one, that it has fallen */
  overKo: string;
}
export interface FieldBeastDef {
  id: string;
  floor: number;
  nameKo: string;
  /** the ground it is on: always the same one, or one after another, with every step of the world the next */
  grounds: readonly string[];
  /** word of it reaches whoever has got this far, or has found the ground it keeps to */
  level: number;
  leadKo: string;
  stages: readonly BeastStage[];
  /** ways nobody finds as long as it stands: who knew them before keeps them */
  bars?: { towns: readonly string[]; areas: readonly string[]; wordKo: string };
  /** who is grateful for it, and how they show it */
  town: string;
  thanksKo: string;
  /** what stays of it on the ground where it fell; `shade`: whoever makes camp there calms down sooner */
  stays: { kind: 'tree' | 'horns'; nameKo: string; textKo: string; shade?: true };
  /** what whoever wounded it keeps in the room */
  keeps: { kind: 'bough' | 'tip' };
  /**
   * Another of its kind (A82): that one may come, said of the one that has fallen; the news of its coming; what goes round about it;
   * and how its end is told, where that of the first would not be true again. What the first barred stays open.
   */
  again: { waitKo: string; comesKo: string; leadKo: string; fallKo?: string };
}

export const FIELD_BEASTS: readonly FieldBeastDef[] = [
  {
    id: 'f1-wisteria', floor: 1, nameKo: '등나무', level: 4, town: 'f1-town-of-beginnings',
    // once around the floor in seven steps, so that everybody gets to see it at an hour they are there
    grounds: ['f1-wind-grassland', 'f1-barren-terrace', 'f1-horunka-forest', 'f1-windmill-vale', 'f1-reed-marsh', 'f1-mist-lake', 'f1-fallen-keep'],
    leadKo: '나무 한 그루가 걸어 다닌다고 한다. 양치기는 어제 서쪽에서 보았고 마부는 오늘 아침 동쪽에서 보았다. 둘 다 꽃이 피어 있었다고 한다.',
    stages: [
      {
        monsterId: 'wisteriaBoar', wounds: 5,
        signKo: '늙은 멧돼지의 등에 등나무가 뿌리를 내렸다. 꽃송이가 눈을 가릴 만큼 늘어져 있다. 걸음이 느리고, 지나간 자리마다 꽃이 떨어진다.',
        overKo: '등나무의 꽃이 졌다고 한다. 가려졌던 눈이 드러났고, 걸음이 전보다 빨라졌다.',
      },
      {
        monsterId: 'wisteriaBoarBare', wounds: 5,
        signKo: '꽃이 다 졌다. 이제는 멀리서도 사람을 알아보고 먼저 고개를 든다. 가벼워진 등으로 언덕을 단숨에 내려온다.',
        overKo: '등나무가 자주 멈춰 선다고 한다. 멈춘 자리마다 뿌리가 땅을 파고든 자국이 남는다.',
      },
      {
        monsterId: 'wisteriaBoarRooted', wounds: 5,
        signKo: '등에서 내려온 뿌리가 네 다리를 감았다. 멈출 때마다 뿌리가 땅을 찾는다. 뽑아내고 다시 걷는 데 점점 오래 걸린다.',
        overKo: '등나무가 멈춰 섰다. 이번에는 다시 걷지 않았다. 쓰러진 등에서 새 꽃이 피었다고 한다.',
      },
    ],
    thanksKo: '서문 앞에 꽃가지를 꽂은 술통이 놓였다. 다시 수레를 낼 수 있게 된 마부들이 이름을 하나씩 부르며 잔을 채운다.',
    stays: { kind: 'tree', nameKo: '멈춰 선 등나무', textKo: '등나무 한 그루가 서 있다. 이제는 걷지 않는다. 그늘이 넓어서, 그 밑에서 쉬면 긴장이 빨리 풀린다.', shade: true },
    keeps: { kind: 'bough' },
    again: {
      waitKo: '멈춘 나무 둘레에 씨앗이 떨어져 있다. 들의 사람들은 이것이 마지막 한 그루라고 말하지 않는다.',
      comesKo: '걸어 다니는 나무가 또 보였다고 한다. 멈춰 선 등나무는 그 자리에 그대로 있다.',
      leadKo: '멈춘 등나무에서 떨어진 씨앗을 누가 등에 지고 갔다고 한다. 뿌리가 자리를 잡는 동안 멧돼지는 들 끝에서 자고 있었을 것이다.',
    },
  },
  {
    id: 'f2-bolt', floor: 2, nameKo: '빗장뿔', level: 99, town: 'f2-urbus',
    grounds: ['f2-horn-gorge'],
    leadKo: '뿔자국 협곡의 끝을 소 한 마리가 막고 서 있다. 두 뿔이 양쪽 벽에 닿는다. 너머에서 연기가 오르지만, 그 마을에 다녀왔다는 사람은 아직 없다.',
    stages: [
      {
        monsterId: 'boltBull', wounds: 3,
        signKo: '두 뿔을 협곡의 양쪽 벽에 걸고 비스듬히 서 있다. 빗장을 지른 문 같다. 고개를 낮추기 전까지는 아무 일도 일어나지 않는다.',
        overKo: '협곡에서 무언가 부러지는 소리가 울바스까지 들렸다. 벽에 뿔 하나가 박힌 채 남아 있다고 한다.',
      },
      {
        monsterId: 'boltBullCracked', wounds: 3,
        signKo: '한쪽 뿔이 벽에 박힌 채 부러져 남았다. 막을 수 있는 폭이 절반이 되자, 이제는 서 있지 않고 벽과 벽 사이를 오간다.',
        overKo: '빗장뿔이 벽에서 물러났다. 길이 열린 것은 아니다. 길 위를 달리는 것이 생겼을 뿐이다.',
      },
      {
        monsterId: 'boltBullLoose', wounds: 3,
        signKo: '더는 막지 않는다. 옆구리를 보이며 돌다가 고개를 낮추고 앞발로 땅을 긁는다. 긁는 소리가 협곡 어디에서나 들린다.',
        overKo: '빗장뿔이 쓰러졌다. 협곡 너머에서 먼저 사람들이 달려왔다. 소식이 끊긴 지 오래된 얼굴들이라고 한다.',
      },
    ],
    bars: { towns: ['f2-taran'], areas: ['f2-labyrinth', 'f2-arena'], wordKo: '협곡의 끝이 막혀 있다. 이 소가 쓰러질 때까지 너머의 길은 아무도 찾지 못한다. 너머 사람들은 벼랑에 맨 밧줄로 오르내리지만, 갑옷을 입은 사람은 밧줄이 버티지 못한다.' },
    thanksKo: '울바스의 광장에 협곡 너머에서 온 짐이 쌓였다. 못 열린 장이 하루에 한꺼번에 섰다. 값을 묻는 소리보다 안부를 묻는 소리가 더 크다.',
    stays: { kind: 'horns', nameKo: '문이 된 뿔', textKo: '협곡 끝에 두 뿔이 문설주처럼 서 있다. 지나는 사람마다 손으로 한 번씩 짚고 간다.' },
    keeps: { kind: 'tip' },
    again: {
      waitKo: '소 떼를 모는 사람들은 이만한 소가 한 마리뿐이었던 적이 없다고 한다. 협곡은 물이 있고 바람이 없어서, 비워 두면 누가 온다.',
      comesKo: '협곡에서 벽 긁는 소리가 다시 들린다고 한다. 문이 된 뿔 사이에 다른 소가 와서 섰다.',
      leadKo: '문이 된 뿔 사이에 다른 소가 섰다. 사람은 벽에 붙어 옆으로 빠져나가지만 수레는 지나지 못한다. 짐이 양쪽에 쌓이고 있다.',
      fallKo: '빗장뿔이 또 쓰러졌다. 협곡 양쪽에서 기다리던 수레가 한꺼번에 움직였고, 바큇소리가 한나절 끊이지 않았다고 한다.',
    },
  },
];

export const getBeast = (id: string): FieldBeastDef | undefined => FIELD_BEASTS.find((b) => b.id === id);
export const beastWounds = (b: FieldBeastDef): number => b.stages.reduce((n, s) => n + s.wounds, 0);

const stats = (quickness: number, footwork: number, precision: number, deception: number, poise: number, pressure: number): MonsterStats => ({ quickness, footwork, precision, deception, poise, pressure });
const beast = (m: Omit<MonsterDef, 'named' | 'canon' | 'drops' | 'timing'> & Partial<Pick<MonsterDef, 'timing'>>): MonsterDef =>
  ({ named: { great: true }, canon: false, drops: [], timing: { windupMs: 650, recoverMs: 700, breakable: true }, ...m });

/** What stands behind each part of a beast's life. HP and blows are for six hunters of the floor's level (scripts/beast-trials.mjs). */
export const BEAST_MONSTERS: Record<string, MonsterDef> = {
  wisteriaBoar: beast({
    id: 'wisteriaBoar', nameKo: '등나무', sprite: 'beast', art: 'boarLord', role: 'bulwark', stats: stats(5, 5, 8, 8, 18, 12),
    level: 6, hp: 6600, atk: 56, def: 6, intervalMs: 2300, evasion: 0.02, pursuit: 0.1, xp: 260, col: [90, 130],
    attack: { pattern: 'charge', weapon: 'fangs' }, affinity: { slash: 1.2, strike: 1.15, thrust: 0.85 },
    hintKo: '꽃이 눈을 가려 소리로 사람을 찾습니다. 꽃이 흔들리면 옆으로 비키세요.',
    abilities: [
      { id: 'petalFall', kind: 'fieldMove', fieldEffect: 'foam', attack: { pattern: 'spray', weapon: null }, nameKo: '꽃 털기',
        factKo: '몸을 털어 꽃을 쏟는다. 눈앞이 가려진 사이에 어금니가 온다. 기술을 추론한 뒤 회피 위주로 움직이면 피해가 줄어든다.',
        chance: 0.2, power: 1.2, telegraphed: true, unblockable: true, timing: { windupMs: 900, recoverMs: 900, breakable: true } },
      { id: 'treeRam', kind: 'charge', attack: { pattern: 'charge', weapon: 'fangs' }, nameKo: '나무째 들이받기',
        factKo: '줄기를 앞으로 기울이고 곧장 온다. 무거워서 준비가 길고, 한 번 멈추면 다시 떼는 데 오래 걸린다.',
        chance: 0.18, power: 1.7, telegraphed: true, timing: { windupMs: 1400, recoverMs: 1700, breakable: true } },
    ],
  }),
  wisteriaBoarBare: beast({
    id: 'wisteriaBoarBare', nameKo: '꽃 진 등나무', sprite: 'beast', art: 'boarLordBare', role: 'charger', stats: stats(10, 11, 11, 6, 14, 15),
    level: 6, hp: 5600, atk: 52, def: 4, intervalMs: 1800, evasion: 0.04, pursuit: 0.2, xp: 280, col: [100, 140],
    attack: { pattern: 'charge', weapon: 'fangs' }, affinity: { thrust: 1.2, sweep: 1.1, slam: 0.85 },
    hintKo: '먼저 알아보고 먼저 달려옵니다. 첫 돌진을 흘린 사람이 싸움을 엽니다.',
    abilities: [
      { id: 'charge', kind: 'charge', attack: { pattern: 'charge', weapon: 'fangs' }, nameKo: '언덕 내리달리기',
        factKo: '고개를 한 번 들었다가 곧바로 내리달린다. 준비가 짧지만, 지나친 뒤에 돌아서는 원이 크다.',
        chance: 0.3, power: 1.6, telegraphed: true, timing: { windupMs: 850, recoverMs: 1500, breakable: true } },
      { id: 'bareTrunk', kind: 'heavyCleave', attack: { pattern: 'sweep', weapon: null }, nameKo: '줄기 휘두르기',
        factKo: '몸을 틀어 등의 줄기로 둘레를 쓸어 낸다. 가지가 바닥에 닿기 직전에 숨을 들이쉰다.',
        chance: 0.14, power: 1.6, telegraphed: true, timing: { windupMs: 1200, recoverMs: 1200, breakable: true } },
    ],
  }),
  wisteriaBoarRooted: beast({
    id: 'wisteriaBoarRooted', nameKo: '뿌리 내리는 등나무', sprite: 'beast', art: 'boarLordRooted', role: 'bulwark', stats: stats(4, 3, 9, 7, 20, 14),
    level: 7, hp: 5900, atk: 58, def: 5, intervalMs: 2400, evasion: 0.01, pursuit: 0.06, xp: 300, col: [110, 150],
    attack: { pattern: 'slam', weapon: null }, affinity: { slash: 1.25, strike: 1.1, thrust: 0.85 },
    hintKo: '뿌리가 땅에 박힌 동안은 돌아서지 못합니다. 발밑이 들썩이면 자리를 옮기세요.',
    abilities: [
      { id: 'rootHold', kind: 'fieldMove', fieldEffect: 'web', attack: { pattern: 'sweep', weapon: null }, nameKo: '발목 잡는 뿌리',
        factKo: '땅속으로 뻗은 뿌리가 발목을 감는다. 걸리면 한동안 움직이지 못한다. 기술을 추론한 뒤 찌르기를 맞히면 뻗지 못한다.',
        chance: 0.24, power: 1.1, telegraphed: true, timing: { windupMs: 1000, recoverMs: 1000, breakable: true } },
      { id: 'uproot', kind: 'heavyCleave', attack: { pattern: 'slam', weapon: null }, nameKo: '뿌리째 일어서기',
        factKo: '박힌 뿌리를 한꺼번에 뽑으며 앞발을 내리찍는다. 흙이 먼저 솟는다. 찍은 뒤에는 뿌리가 다시 땅을 찾을 때까지 서 있다.',
        chance: 0.16, power: 1.9, telegraphed: true, timing: { windupMs: 1500, recoverMs: 1800, breakable: true } },
    ],
  }),
  boltBull: beast({
    id: 'boltBull', nameKo: '빗장뿔', sprite: 'beast', art: 'bullLord', role: 'bulwark', stats: stats(4, 4, 8, 4, 20, 16), nativeFloor: 2,
    level: 2, hp: 8700, atk: 74, def: 9, intervalMs: 2500, evasion: 0.01, pursuit: 0.06, xp: 520, col: [200, 280],
    attack: { pattern: 'strike', weapon: null }, affinity: { strike: 1.3, slam: 1.2, thrust: 0.8, slash: 0.9 },
    hintKo: '막고 서 있는 동안은 쫓아오지 않습니다. 뿔은 베어지지 않으니 때려서 금을 내세요.',
    abilities: [
      { id: 'barTurn', kind: 'heavyCleave', attack: { pattern: 'sweep', weapon: null }, nameKo: '빗장 돌리기',
        factKo: '벽에 걸린 뿔을 빼며 온몸을 돌린다. 옆구리를 보이는 것이 신호다. 한 바퀴를 다 돌아야 다시 뿔을 건다.',
        chance: 0.2, power: 1.7, telegraphed: true, timing: { windupMs: 1500, recoverMs: 1700, breakable: true } },
      { id: 'wallShake', kind: 'fieldMove', fieldEffect: 'foam', attack: { pattern: 'spray', weapon: null }, nameKo: '벽 울리기',
        factKo: '뿔로 양쪽 벽을 한꺼번에 밀어 돌가루를 쏟는다. 기술을 추론한 뒤 회피 위주로 움직이면 피해가 줄어든다.',
        chance: 0.14, power: 1.2, telegraphed: true, unblockable: true, timing: { windupMs: 1100, recoverMs: 900, breakable: true } },
    ],
  }),
  boltBullCracked: beast({
    id: 'boltBullCracked', nameKo: '뿔 꺾인 빗장뿔', sprite: 'beast', art: 'bullLordHurt', role: 'charger', stats: stats(8, 9, 9, 6, 17, 17), nativeFloor: 2,
    level: 2, hp: 8600, atk: 70, def: 7, intervalMs: 2100, evasion: 0.02, pursuit: 0.14, xp: 560, col: [220, 300],
    attack: { pattern: 'thrust', weapon: null }, affinity: { strike: 1.15, sweep: 1.15, thrust: 0.85 },
    hintKo: '남은 뿔은 한쪽뿐입니다. 부러진 쪽으로 돌면 뿔이 닿지 않습니다.',
    abilities: [
      { id: 'charge', kind: 'charge', attack: { pattern: 'charge', weapon: null }, nameKo: '벽 타고 달리기',
        factKo: '남은 뿔을 벽에 긁으며 달려온다. 불꽃이 먼저 보인다. 벽이 끝나는 곳에서 크게 비틀거린다.',
        chance: 0.26, power: 1.7, telegraphed: true, timing: { windupMs: 1150, recoverMs: 1600, breakable: true } },
      { id: 'headToss', kind: 'fieldMove', fieldEffect: 'lure', attack: { pattern: 'strike', weapon: null }, nameKo: '고개 떨치기',
        factKo: '고개를 숙여 빈틈을 보인 뒤 위로 떨쳐 올린다. 따라 들어간 사람이 받힌다. 기술을 추론한 뒤 방어 위주로 자리를 지키면 걸리지 않는다.',
        chance: 0.16, power: 1.4, telegraphed: true, timing: { windupMs: 850, recoverMs: 950, breakable: true } },
    ],
  }),
  boltBullLoose: beast({
    id: 'boltBullLoose', nameKo: '풀려난 빗장뿔', sprite: 'beast', art: 'bullLordHurt', role: 'charger', stats: stats(12, 13, 10, 5, 13, 20), nativeFloor: 2,
    level: 2, hp: 9000, atk: 64, def: 4, intervalMs: 1750, evasion: 0.03, pursuit: 0.24, xp: 620, col: [240, 330],
    attack: { pattern: 'charge', weapon: null }, affinity: { slash: 1.2, sweep: 1.1, thrust: 1.1 },
    hintKo: '옆구리, 숙인 고개, 긁는 앞발. 세 가지를 차례로 보면 달려옵니다. 앞발을 볼 때 비키세요.',
    abilities: [
      { id: 'charge', kind: 'charge', attack: { pattern: 'charge', weapon: null }, nameKo: '세 번의 신호',
        factKo: '옆구리를 보이고, 고개를 낮추고, 앞발로 땅을 긁는다. 셋이 다 보이면 온다. 곧게만 달리므로 마지막 신호에 비키면 지나쳐 간다.',
        chance: 0.32, power: 1.9, telegraphed: true, timing: { windupMs: 1300, recoverMs: 1700, breakable: true } },
      { id: 'hindKick', kind: 'fieldMove', attack: { pattern: 'strike', weapon: null }, nameKo: '뒷발질',
        factKo: '등 뒤로 돈 사람을 뒷발로 찬다. 준비가 짧아 끊을 수 없다. 꼬리가 먼저 올라간다.',
        chance: 0.12, power: 1.3, telegraphed: true, timing: { windupMs: 500, recoverMs: 700, breakable: false } },
    ],
  }),
};
