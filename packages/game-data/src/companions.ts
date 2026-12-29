import type { AttributeKey, FeatureId, WeaponType } from '@aincrad/shared';

/**
 * The adventurers a party can hire (A20, A53): people of the world, not of a player. Each is one person with one life, lived
 * by the career simulation; a player meets those of the towns they know. Server-only: the client is told of them by the API.
 *
 * Why their levels differ: where they started (`level`, `noteKo`), how much of their time they spend outside the walls (their
 * way of life, `BALANCE.npc.ways`), and how far they mean to go (`reach`). Nothing of a player's enters into it.
 */

/** front: lives for the next floor · hunter: hunts for a living · escort: goes out with others · homebody: goes out when it has to */
export const NPC_WAYS = ['front', 'hunter', 'escort', 'homebody'] as const;
export type NpcWay = (typeof NPC_WAYS)[number];

/** Stable recruitment IDs survive old saves. Each profile describes a plausible growth path on its floor. */
export interface NpcAdventurerDef {
  id: string;
  nameKo: string;
  floor: number;
  /** the town it lives in: who does not know the town has not met it, and its own hunting grounds lie around it */
  home: string;
  way: NpcWay;
  /** the level at which it has what it wanted: from there on it keeps in practice, but no longer grows */
  reach: number;
  seed: number;
  /** another run of the dice for its life than the first, where that one ended before anybody could have met it; who it is stays the same */
  life?: number;
  focus: AttributeKey[];
  features: readonly FeatureId[];
  /** field experience at the start; leadership practised since can overtake it */
  command: number;
  weapon: WeaponType;
  item: string;
  armor: string;
  level: number;
  proficiency: number;
  supplies: number;
  noteKo: string;
}

/** The six of the gate town come first and in this order: raids are measured with them, and the stage draws its figures after them. */
export const NPC_ADVENTURERS: readonly NpcAdventurerDef[] = [
  { id: 'npc-tank-1', nameKo: '바렌', floor: 1, home: 'f1-town-of-beginnings', way: 'hunter', level: 3, reach: 6, proficiency: 60, command: 3, supplies: 0,
    seed: 73, weapon: 'oneHandedSword', item: 'smallSword', armor: 'leatherCoat', focus: ['guarding', 'endurance', 'parrying'], features: ['ironWall', 'protector'],
    noteKo: '서쪽 평원에서 동료의 빈틈을 메우며 지냈다.' },
  { id: 'npc-tank-2', nameKo: '도르카', floor: 1, home: 'f1-town-of-beginnings', way: 'escort', level: 5, reach: 8, proficiency: 105, command: 2, supplies: 0,
    seed: 44, weapon: 'mace', item: 'woodenMace', armor: 'leatherCoat', focus: ['endurance', 'guarding', 'strength'], features: ['heavyHitter', 'prepared'],
    noteKo: '미궁 입구까지 보급대를 호위했다.' },
  { id: 'npc-striker-1', nameKo: '리안', floor: 1, home: 'f1-town-of-beginnings', way: 'hunter', level: 3, reach: 7, proficiency: 72, command: 1, supplies: 0,
    seed: 56, weapon: 'rapier', item: 'thinRapier', armor: 'clothTunic', focus: ['agility', 'accuracy', 'evasion'], features: ['dancer', 'firstStrike'],
    noteKo: '호른카 숲에서 짧은 교전을 반복했다.' },
  { id: 'npc-striker-2', nameKo: '카이엔', floor: 1, home: 'f1-town-of-beginnings', way: 'front', level: 5, reach: 10, proficiency: 130, command: 4, supplies: 0,
    seed: 72, weapon: 'oneHandedSword', item: 'ironSword', armor: 'clothTunic', focus: ['strength', 'skillExecution', 'combination'], features: ['comboLover', 'switchLover'],
    noteKo: '미궁 정찰대에서 연계 기술을 익혔다.' },
  { id: 'npc-support-1', nameKo: '미오', floor: 1, home: 'f1-town-of-beginnings', way: 'escort', level: 3, reach: 5, proficiency: 52, command: 2, supplies: 6,
    seed: 85, weapon: 'dagger', item: 'shortDagger', armor: 'clothTunic', focus: ['cooperation', 'agility', 'reaction'], features: ['helper', 'survivalist'],
    noteKo: '시작의 도시에서 구조대와 함께 활동했다.' },
  { id: 'npc-support-2', nameKo: '세라', floor: 1, home: 'f1-town-of-beginnings', way: 'escort', level: 5, reach: 7, proficiency: 100, command: 5, supplies: 9,
    seed: 97, weapon: 'spear', item: 'shortSpear', armor: 'leatherCoat', focus: ['positioning', 'cooperation', 'reaction'], features: ['counterattacker', 'protector'],
    noteKo: '호른카 숲을 오가는 원정대의 귀환을 도왔다.' },
  { id: 'npc-b-tabi', nameKo: '타비', floor: 1, home: 'f1-town-of-beginnings', way: 'homebody', level: 1, reach: 3, proficiency: 8, command: 0, supplies: 4,
    seed: 118, weapon: 'dagger', item: 'shortDagger', armor: 'clothTunic', focus: ['cooperation', 'reaction', 'observation'], features: ['cautious', 'helper'],
    noteKo: '석 주를 여관방에서 보냈다. 이제 막 성문 밖에 나서 본다.' },
  { id: 'npc-b-marta', nameKo: '마르타', floor: 1, home: 'f1-town-of-beginnings', way: 'escort', level: 2, reach: 4, proficiency: 30, command: 1, supplies: 0,
    seed: 131, weapon: 'mace', item: 'woodenMace', armor: 'clothTunic', focus: ['guarding', 'endurance', 'composure'], features: ['protector', 'frugal'],
    noteKo: '시장 짐수레 곁을 걷는다. 멧돼지를 막아 본 것이 전투의 전부다.' },
  { id: 'npc-b-harin', nameKo: '하린', floor: 1, home: 'f1-town-of-beginnings', way: 'homebody', level: 1, reach: 4, proficiency: 12, command: 0, supplies: 0,
    seed: 142, weapon: 'curvedSword', item: 'basicCurvedSword', armor: 'clothTunic', focus: ['agility', 'accuracy', 'combination'], features: ['unorthodox', 'intuitive'],
    noteKo: '훈련장에서 살다시피 했지만 진짜 적과는 몇 번 싸우지 않았다.' },
  { id: 'npc-b-ode', nameKo: '오드', floor: 1, home: 'f1-town-of-beginnings', way: 'hunter', level: 2, reach: 5, proficiency: 34, command: 1, supplies: 0,
    seed: 155, weapon: 'spear', item: 'shortSpear', armor: 'clothTunic', focus: ['accuracy', 'strength', 'evasion'], features: ['pragmatist', 'profitSeeker'],
    noteKo: '멧돼지 가죽을 팔아 하루 묵을 값을 번다. 그 이상은 바라지 않는다.' },
  { id: 'npc-b-gren', nameKo: '그렌', floor: 1, home: 'f1-town-of-beginnings', way: 'homebody', level: 4, reach: 5, proficiency: 80, command: 1, supplies: 0,
    seed: 163, weapon: 'battleAxe', item: 'basicBattleAxe', armor: 'leatherCoat', focus: ['endurance', 'guarding', 'strength'], features: ['heavyHitter', 'loyal'],
    noteKo: '첫 주에 앞장섰다가 일행을 잃었다. 그 뒤로 멀리 나가지 않는다.' },
  { id: 'npc-h-ibel', nameKo: '이벨', floor: 1, home: 'f1-horunka', way: 'hunter', level: 4, reach: 7, proficiency: 88, command: 1, supplies: 0,
    seed: 204, weapon: 'rapier', item: 'thinRapier', armor: 'leatherCoat', focus: ['evasion', 'accuracy', 'agility'], features: ['dancer', 'tracker'],
    noteKo: '숲에서 약초꾼들의 길을 튼다. 덮쳐 오는 덩굴을 바람 냄새로 먼저 안다.' },
  { id: 'npc-h-losk', nameKo: '로스크', floor: 1, home: 'f1-horunka', way: 'front', level: 6, reach: 9, proficiency: 140, command: 2, supplies: 0,
    seed: 217, weapon: 'greatsword', item: 'ironGreatsword', armor: 'leatherCoat', focus: ['strength', 'skillExecution', 'endurance'], features: ['heavyHitter', 'pressure'],
    noteKo: '이름난 검 한 자루를 얻으려고 숲에서 두 주를 버텼다. 끝내 다른 사람에게 양보했다.' },
  { id: 'npc-r-neri', nameKo: '네리', floor: 1, home: 'f1-razel', way: 'homebody', level: 5, reach: 6, proficiency: 96, command: 3, supplies: 8,
    seed: 228, weapon: 'dagger', item: 'ironDagger', armor: 'leatherCoat', focus: ['cooperation', 'observation', 'reaction'], features: ['helper', 'prepared'],
    noteKo: '안전권 밖의 마을에서 밤마다 불침번을 선다.' },
  { id: 'npc-r-paros', nameKo: '파로스', floor: 1, home: 'f1-razel', way: 'hunter', level: 6, reach: 8, proficiency: 135, command: 1, supplies: 0,
    seed: 239, weapon: 'scythe', item: 'ironScythe', armor: 'leatherCoat', focus: ['skillExecution', 'strength', 'accuracy'], features: ['loneWolf', 'duelist'],
    noteKo: '초원의 늑대를 혼자 쫓아다녔다. 무리보다 한 마리를 고른다.' },
  { id: 'npc-m-kadrin', nameKo: '카드린', floor: 1, home: 'f1-medai', way: 'escort', level: 5, reach: 8, proficiency: 110, command: 3, supplies: 0,
    seed: 248, weapon: 'mace', item: 'ironMace', armor: 'leatherCoat', focus: ['guarding', 'parrying', 'endurance'], features: ['ironWall', 'selfless'],
    noteKo: '돌산길을 넘는 사람들의 앞을 막아선다. 아직 한 사람도 잃지 않았다.' },
  { id: 'npc-m-sorel', nameKo: '소렐', floor: 1, home: 'f1-medai', way: 'escort', level: 7, reach: 9, proficiency: 158, command: 6, supplies: 9,
    seed: 256, weapon: 'spear', item: 'ironSpear', armor: 'leatherCoat', focus: ['positioning', 'cooperation', 'anticipation'], features: ['analyst', 'mediator'],
    noteKo: '산을 넘을 일행을 모으고 쉴 곳을 정한다. 서두르는 사람은 데려가지 않는다.' },
  { id: 'npc-t-bram', nameKo: '브람', floor: 1, home: 'f1-tolbana', way: 'front', level: 8, reach: 11, proficiency: 190, command: 7, supplies: 0,
    seed: 267, life: 1, weapon: 'oneHandedSword', item: 'ironSword', armor: 'leatherCoat', focus: ['guarding', 'parrying', 'endurance'], features: ['deflector', 'commander'],
    noteKo: '미궁 어귀까지 다녀온 정찰대의 앞줄. 보스의 방을 여는 날만 기다린다.' },
  { id: 'npc-t-eka', nameKo: '에카', floor: 1, home: 'f1-tolbana', way: 'front', level: 7, reach: 10, proficiency: 170, command: 2, supplies: 0,
    seed: 274, weapon: 'rapier', item: 'ironRapier', armor: 'leatherCoat', focus: ['agility', 'accuracy', 'skillExecution'], features: ['firstStrike', 'rival'],
    noteKo: '누구보다 먼저 미궁에 닿고 싶어 한다. 후퇴선을 두 번 어긴 적이 있다.' },
  { id: 'npc-t-yute', nameKo: '유테', floor: 1, home: 'f1-tolbana', way: 'homebody', level: 7, reach: 8, proficiency: 150, command: 4, supplies: 10,
    seed: 283, weapon: 'dagger', item: 'ironDagger', armor: 'leatherCoat', focus: ['cooperation', 'observation', 'agility'], features: ['survivalist', 'frugal'],
    noteKo: '미궁에서 돌아온 사람들을 풍차 아래에서 돌본다. 안으로는 들어가지 않는다.' },
  { id: 'npc-f-karel', nameKo: '카렐', floor: 1, home: 'f1-reed-ferry', way: 'hunter', level: 5, reach: 8, proficiency: 104, command: 1, supplies: 0,
    seed: 412, weapon: 'katana', item: 'tideKatana', armor: 'leatherCoat', focus: ['agility', 'accuracy', 'evasion'], features: ['opportunist', 'wanderer'],
    noteKo: '흔들리는 배 위에서 칼을 배웠다. 단단한 땅에 서면 오히려 발끝을 더듬는다.' },
  { id: 'npc-f-brena', nameKo: '브레나', floor: 1, home: 'f1-reed-ferry', way: 'escort', level: 5, reach: 7, proficiency: 98, command: 4, supplies: 8,
    seed: 423, weapon: 'spear', item: 'tideSpear', armor: 'leatherCoat', focus: ['cooperation', 'positioning', 'reaction'], features: ['helper', 'survivalist'],
    noteKo: '나루를 건너는 사람을 짐보다 먼저 센다. 물에 빠진 사람을 세 번 건졌다.' },
  { id: 'npc-l-hoge', nameKo: '호게', floor: 1, home: 'f1-lamp-dell', way: 'escort', level: 6, reach: 9, proficiency: 132, command: 3, supplies: 0,
    seed: 434, weapon: 'battleAxe', item: 'delverBattleAxe', armor: 'leatherCoat', focus: ['endurance', 'guarding', 'strength'], features: ['protector', 'loyal'],
    noteKo: '무너진 굴을 등으로 버틴 적이 있다. 그 뒤로는 맨 앞에 서야 마음이 편하다.' },
  { id: 'npc-l-minna', nameKo: '민나', floor: 1, home: 'f1-lamp-dell', way: 'homebody', level: 5, reach: 6, proficiency: 92, command: 1, supplies: 0,
    seed: 445, weapon: 'curvedSword', item: 'delverCurvedSword', armor: 'leatherCoat', focus: ['accuracy', 'combination', 'agility'], features: ['cautious', 'intuitive'],
    noteKo: '등잔에 기름을 채우러 다니다 칼을 들었다. 어두운 데서는 눈보다 귀를 믿는다.' },
  { id: 'npc-u-torben', nameKo: '토르벤', floor: 2, home: 'f2-urbus', way: 'front', level: 10, reach: 14, proficiency: 235, command: 5, supplies: 0,
    seed: 311, weapon: 'mace', item: 'steelMace', armor: 'studdedCoat', focus: ['endurance', 'guarding', 'strength'], features: ['ironWall', 'pressure'],
    noteKo: '2층이 열린 날 맨 먼저 계단을 올라왔다. 다음 문 앞에도 서려 한다.' },
  { id: 'npc-u-anika', nameKo: '아니카', floor: 2, home: 'f2-urbus', way: 'hunter', level: 9, reach: 12, proficiency: 210, command: 2, supplies: 0,
    seed: 322, weapon: 'greatsword', item: 'steelGreatsword', armor: 'studdedCoat', focus: ['strength', 'skillExecution', 'accuracy'], features: ['quickFinish', 'adventurous'],
    noteKo: '사바나의 들소를 쫓는다. 빚을 다 갚으면 그만두겠다고 말한 지 오래다.' },
  { id: 'npc-u-den', nameKo: '덴', floor: 2, home: 'f2-urbus', way: 'escort', level: 9, reach: 11, proficiency: 200, command: 4, supplies: 11,
    seed: 333, weapon: 'dagger', item: 'steelDagger', armor: 'studdedCoat', focus: ['cooperation', 'reaction', 'observation'], features: ['helper', 'reviewer'],
    noteKo: '전이문을 처음 넘어온 사람들을 바위산 길목까지 데려다준다.' },
  { id: 'npc-u-veka', nameKo: '베카', floor: 2, home: 'f2-urbus', way: 'front', level: 10, reach: 13, proficiency: 240, command: 3, supplies: 0,
    seed: 344, weapon: 'spear', item: 'steelSpear', armor: 'studdedCoat', focus: ['anticipation', 'accuracy', 'evasion'], features: ['counterattacker', 'switchLover'],
    noteKo: '서로 바꿔 서는 싸움을 가르친다. 혼자 이긴 싸움은 세지 않는다.' },
  { id: 'npc-u-urka', nameKo: '우르카', floor: 2, home: 'f2-urbus', way: 'homebody', level: 8, reach: 9, proficiency: 185, command: 2, supplies: 0,
    seed: 355, weapon: 'battleAxe', item: 'steelBattleAxe', armor: 'studdedCoat', focus: ['guarding', 'strength', 'endurance'], features: ['protector', 'socialite'],
    noteKo: '2층이 열리자 광장에 가게를 냈다. 부탁을 받으면 도끼를 다시 든다.' },
  { id: 'npc-w-rowan', nameKo: '로완', floor: 2, home: 'f2-marome', way: 'hunter', level: 8, reach: 11, proficiency: 192, command: 2, supplies: 0,
    seed: 456, weapon: 'scythe', item: 'droverScythe', armor: 'studdedCoat', focus: ['strength', 'skillExecution', 'accuracy'], features: ['heavyHitter', 'tracker'],
    noteKo: '풀을 베던 낫으로 들소를 돌려세운다. 쫓아낼 뿐, 끝까지 쫓지는 않는다.' },
  { id: 'npc-w-elke', nameKo: '엘케', floor: 2, home: 'f2-marome', way: 'homebody', level: 8, reach: 10, proficiency: 186, command: 3, supplies: 10,
    seed: 467, weapon: 'dagger', item: 'droverDagger', armor: 'studdedCoat', focus: ['observation', 'cooperation', 'composure'], features: ['helper', 'cautious'],
    noteKo: '소의 걸음만 보고 아픈 다리를 안다. 돌아온 사람도 걸음부터 본다.' },
  { id: 'npc-a-garet', nameKo: '가렛', floor: 2, home: 'f2-taran', way: 'front', level: 10, reach: 13, proficiency: 232, command: 6, supplies: 0,
    seed: 478, weapon: 'oneHandedSword', item: 'bellSword', armor: 'studdedCoat', focus: ['guarding', 'parrying', 'endurance'], features: ['ironWall', 'commander'],
    noteKo: '탑의 문 앞까지 세 번 갔고 세 번 다 돌아섰다. 데려간 사람은 모두 걸어서 돌아왔다.' },
  { id: 'npc-a-sigrun', nameKo: '시그룬', floor: 2, home: 'f2-taran', way: 'front', level: 9, reach: 13, proficiency: 214, command: 2, supplies: 0,
    seed: 489, weapon: 'rapier', item: 'bellRapier', armor: 'studdedCoat', focus: ['agility', 'skillExecution', 'reaction'], features: ['quickFinish', 'switchLover'],
    noteKo: '저녁 종이 울리기 전에 돌아온다고 말하고 나선다. 아직 늦은 적은 없다.' },
  { id: 'npc-z-hadri', nameKo: '하드리', floor: 3, home: 'f3-zumfut', way: 'front', level: 11, reach: 15, proficiency: 262, command: 5, supplies: 0,
    seed: 511, weapon: 'greatsword', item: 'darkSteelGreatsword', armor: 'chainCoat', focus: ['strength', 'skillExecution', 'combination'], features: ['comboLover', 'pressure'],
    noteKo: '숲이 돌아눕는 밤에 혼자 문까지 갔다 왔다. 다음에는 여섯이 갈 것이라고 한다.' },
  { id: 'npc-z-linne', nameKo: '린네', floor: 3, home: 'f3-zumfut', way: 'escort', level: 10, reach: 12, proficiency: 238, command: 4, supplies: 12,
    seed: 522, weapon: 'rapier', item: 'darkSteelRapier', armor: 'chainCoat', focus: ['reaction', 'cooperation', 'evasion'], features: ['helper', 'dancer'],
    noteKo: '안개 속에서 앞사람의 허리끈을 쥐고 걷는 법을 가르친다. 놓친 적은 한 번이다.' },
  { id: 'npc-z-osk', nameKo: '오스크', floor: 3, home: 'f3-zumfut', way: 'homebody', level: 9, reach: 10, proficiency: 212, command: 2, supplies: 0,
    seed: 533, weapon: 'mace', item: 'darkSteelMace', armor: 'chainCoat', focus: ['guarding', 'endurance', 'composure'], features: ['ironWall', 'cautious'],
    noteKo: '나무 속에 방을 파는 목수다. 벽을 두드려 보고 나서야 등을 기댄다.' },
  { id: 'npc-k-tove', nameKo: '토베', floor: 3, home: 'f3-kiln-hollow', way: 'homebody', level: 9, reach: 11, proficiency: 215, command: 3, supplies: 0,
    seed: 544, weapon: 'battleAxe', item: 'kilnBattleAxe', armor: 'chainCoat', focus: ['endurance', 'guarding', 'strength'], features: ['protector', 'loyal'],
    noteKo: '장작을 패던 도끼를 그대로 들고 나온다. 가마의 연기가 보이는 데까지만 간다.' },
  { id: 'npc-k-aslak', nameKo: '아슬락', floor: 3, home: 'f3-kiln-hollow', way: 'hunter', level: 10, reach: 13, proficiency: 240, command: 2, supplies: 0,
    seed: 555, weapon: 'spear', item: 'kilnSpear', armor: 'chainCoat', focus: ['anticipation', 'accuracy', 'positioning'], features: ['tracker', 'firstStrike'],
    noteKo: '능선에서 뿔 달린 것들의 길을 외웠다. 비켜설 자리를 먼저 보고 나서 창을 겨눈다.' },
  { id: 'npc-d-ragna', nameKo: '라그나', floor: 3, home: 'f3-dessel', way: 'front', level: 11, reach: 15, proficiency: 264, command: 6, supplies: 0,
    seed: 566, weapon: 'oneHandedSword', item: 'ropeSword', armor: 'chainCoat', focus: ['parrying', 'guarding', 'judgment'], features: ['commander', 'ironWall'],
    noteKo: '탑의 벽을 손으로 짚으며 한 바퀴 돌았다. 안개가 걷히기를 기다리지 않는다.' },
  { id: 'npc-d-mael', nameKo: '마엘', floor: 3, home: 'f3-dessel', way: 'escort', level: 10, reach: 13, proficiency: 236, command: 4, supplies: 13,
    seed: 577, weapon: 'dagger', item: 'ropeDagger', armor: 'chainCoat', focus: ['cooperation', 'observation', 'reaction'], features: ['helper', 'survivalist'],
    noteKo: '다친 사람을 업고 안개를 건넌 것이 서른 번이다. 무거운 사람일수록 말을 많이 시킨다.' },
];

export function getNpc(id: string): NpcAdventurerDef | undefined {
  return NPC_ADVENTURERS.find((n) => n.id === id);
}
