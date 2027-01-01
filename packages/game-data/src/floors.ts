import { UPPER_FLOORS, UPPER_AREAS } from './upperFloors.ts';
import type { FieldScene, RiskLevel } from '@aincrad/shared';

export interface LocationDef {
  id: string;
  nameKo: string;
  kind: 'town' | 'field' | 'dungeon' | 'labyrinth';
  safeZone: boolean;
  risk: RiskLevel;
  canon: boolean;
  canonRef?: string[];
}

/** A town, and the one line anyone who has been there could tell about it. */
export interface TownDef extends LocationDef {
  noteKo: string;
}

/** The way from the middle of a hunting ground to one town (A44). Server-only until the town is known. */
export interface AreaRoad {
  town: string;
  /** hunting bouts of walking (15 s each) */
  bouts: number;
  /** cells of this area to map before the way shows itself (the gate town is always known: 0) */
  cells: number;
}

/** One line of an area's encounter table. */
export interface SpawnDef {
  monsterId: string;
  weight: number;
  /**
   * Who else comes along when this one brings company (A45): each further enemy of the group is `monsterId` with this
   * chance, otherwise the same species. Every species named here has a line of its own in the same table.
   */
  with?: readonly { monsterId: string; chance: number }[];
}

export interface HuntingAreaDef extends LocationDef {
  floor: number;
  trail?: { from: string; cells: number };
  /**
   * What surveying this area tells about the floor boss (A37): once `cells` cells are mapped, the account knows each
   * fragment at least this many times. Server-only, like everything about a monster not yet seen.
   */
  bossTraces?: readonly { cells: number; knowledge: Record<string, number> }[];
  /** probability of an encounter per bout */
  encounterChance: number;
  /** Fraction of first contacts with a group of three. */
  surroundChance?: number;
  spawns: SpawnDef[];
  /** whoever makes camp here calms down sooner (A76): something stands on this ground that did not before */
  shade?: true;
  /** a camp here is found less often (A85): somebody keeps watch over it */
  guarded?: true;
  /** backdrop family for the battle playback */
  scene: FieldScene;
  /** the towns one can walk to from here, nearest first; the floor's gate town is always among them */
  roads: readonly AreaRoad[];
  /** public rumor everyone can read (not knowledge) */
  publicNoteKo: string;
  /** teleport crystals work here */
  crystalAllowed: boolean;
  /**
   * Fog-of-war grid, one string per row, one terrain code per cell (see MAP_TERRAIN). Adaptation A18: layouts are
   * authored for this game, not taken from the source works.
   */
  map: readonly string[];
}

/** Terrain codes used in area maps. `D` (den) and `C` (camp) carry gameplay meaning. */
export const MAP_TERRAIN = ['E', 'P', 'G', 'T', 'R', 'W', 'D', 'C'] as const;
export type MapTerrain = (typeof MAP_TERRAIN)[number];

export interface FloorDef {
  floor: number;
  nameKo: string;
  canon: boolean;
  canonRef?: string[];
  /** the gate town first: the teleport gate, and the one town everybody knows */
  towns: TownDef[];
  activityLocations: LocationDef[];
}

export const FLOORS: Record<number, FloorDef> = {
  1: {
    floor: 1,
    nameKo: '제1층',
    canon: true,
    canonRef: ['C01', 'C02'],
    towns: [
      { id: 'f1-town-of-beginnings', nameKo: '시작의 도시', kind: 'town', safeZone: true, risk: 'safeZone', canon: true, canonRef: ['C02', 'C07'],
        noteKo: '1층 남쪽 끝에 있는 가장 큰 도시. 전이문과 훈련장이 여기 있다.' },
      { id: 'f1-horunka', nameKo: '호른카 마을', kind: 'town', safeZone: true, risk: 'safeZone', canon: true, canonRef: ['C04'],
        noteKo: '서쪽 숲 어귀의 작은 마을. 숲에서 다친 사람이 가장 먼저 찾는 곳이다.' },
      { id: 'f1-razel', nameKo: '라젤 마을', kind: 'town', safeZone: false, risk: 'low', canon: true, canonRef: ['C28'],
        noteKo: '흙먼지 이는 벌판 끝의 외딴 마을. 안전권 밖이라 몸은 쉬어도 마음은 놓이지 않는다.' },
      { id: 'f1-medai', nameKo: '메다이 마을', kind: 'town', safeZone: true, risk: 'safeZone', canon: true, canonRef: ['C28'],
        noteKo: '동쪽 돌산을 넘으면 나오는 마을. 산을 내려온 사람들이 여기서 짐을 고쳐 멘다.' },
      { id: 'f1-tolbana', nameKo: '톨바나', kind: 'town', safeZone: true, risk: 'safeZone', canon: true, canonRef: ['C03', 'C28'],
        noteKo: '골짜기에 풍차가 늘어선 마을. 미궁에 들어가기 전 마지막 거점이다.' },
      // two small places of our own (A56), each at the far end of a road nobody has reason to take before they hear of it
      { id: 'f1-reed-ferry', nameKo: '갈밭나루', kind: 'town', safeZone: true, risk: 'safeZone', canon: false, canonRef: ['A56'],
        noteKo: '물 위에 말뚝을 박고 선 나루 마을. 옆집에 갈 때도 배를 탄다.' },
      { id: 'f1-lamp-dell', nameKo: '등잔골', kind: 'town', safeZone: true, risk: 'safeZone', canon: false, canonRef: ['A56'],
        noteKo: '바위 틈에 처마를 맞댄 광부들의 마을. 낮에도 등잔을 켜 둔다.' },
    ],
    activityLocations: [
      { id: 'f1-training-ground', nameKo: '시작의 도시 훈련장', kind: 'town', safeZone: true, risk: 'safeZone', canon: false, canonRef: ['A03'] },
    ],
  },
  ...UPPER_FLOORS,
};

const road = (town: string, bouts: number, cells = 0): AreaRoad => ({ town, bouts, cells });
const BEGINNINGS = 'f1-town-of-beginnings', HORUNKA = 'f1-horunka', RAZEL = 'f1-razel', MEDAI = 'f1-medai', TOLBANA = 'f1-tolbana', FERRY = 'f1-reed-ferry', LAMPS = 'f1-lamp-dell';

/**
 * Floor 1 (A44): the five towns are C02-C04 and C28; the grounds between them, their maps, distances and who lives
 * there are ours. West of the Town of Beginnings lies the forest of Horunka, east the pass to Medai, north the plain
 * that leads to Tolbana and the labyrinth.
 */
export const HUNTING_AREAS: Record<string, HuntingAreaDef> = {
  'f1-west-field': {
    id: 'f1-west-field', floor: 1, nameKo: '시작의 도시 서쪽 평원', kind: 'field', safeZone: false, risk: 'low',
    encounterChance: 0.75, surroundChance: 0.025, scene: 'meadow', roads: [road(BEGINNINGS, 8)], crystalAllowed: true,
    spawns: [
      { monsterId: 'frenzyBoar', weight: 0.54, with: [{ monsterId: 'greenWorm', chance: 0.25 }] },
      { monsterId: 'greenWorm', weight: 0.15, with: [{ monsterId: 'frenzyBoar', chance: 0.35 }] },
      { monsterId: 'drumHare', weight: 0.2, with: [{ monsterId: 'frenzyBoar', chance: 0.35 }] },
      { monsterId: 'lidTurtle', weight: 0.11 },
    ],
    publicNoteKo: '시작의 도시 주민들이 처음 나서는 이에게 권하는 초원.', canon: true, canonRef: ['C06'],
    map: [
      'GGGTGGGG',
      'GDGGGWWG',
      'EPPPPPCG',
      'GGGGDGGG',
      'GTGGGGTG',
    ],
  },
  'f1-north-plain': {
    id: 'f1-north-plain', floor: 1, nameKo: '북문 대평원', kind: 'field', safeZone: false, risk: 'low',
    encounterChance: 0.72, surroundChance: 0.02, scene: 'meadow', crystalAllowed: true, canon: false, canonRef: ['C28'],
    roads: [road(BEGINNINGS, 7), road(TOLBANA, 19, 12)],
    spawns: [
      { monsterId: 'hornBeetle', weight: 0.34, with: [{ monsterId: 'whistleMarmot', chance: 0.35 }] },
      { monsterId: 'whistleMarmot', weight: 0.26, with: [{ monsterId: 'hornBeetle', chance: 0.3 }] },
      { monsterId: 'broomTail', weight: 0.22 },
      { monsterId: 'frenzyBoar', weight: 0.18 },
    ],
    publicNoteKo: '북문 밖으로 큰길 하나가 곧게 뻗어 있다. 끝까지 걸어 본 사람은 많지 않다.',
    map: [
      'GGGGPPGG',
      'GDTGPGGD',
      'EPPPPGWW',
      'GGGDPPGG',
      'TGGGGPCG',
    ],
  },
  'f1-east-pass': {
    id: 'f1-east-pass', floor: 1, nameKo: '동문 밖 돌산길', kind: 'field', safeZone: false, risk: 'uncertain',
    encounterChance: 0.68, surroundChance: 0.02, scene: 'crag', crystalAllowed: true, canon: false, canonRef: ['C28'],
    roads: [road(MEDAI, 8, 4), road(BEGINNINGS, 9), road(LAMPS, 11, 9)],
    spawns: [
      { monsterId: 'cragGoat', weight: 0.38 },
      { monsterId: 'rockMonkey', weight: 0.25, with: [{ monsterId: 'cragGoat', chance: 0.25 }] },
      { monsterId: 'direWolf', weight: 0.19, with: [{ monsterId: 'cragGoat', chance: 0.2 }] },
      { monsterId: 'napeKite', weight: 0.18 },
    ],
    publicNoteKo: '동문을 나서면 길이 바로 가팔라진다. 돌 구르는 소리가 나면 위를 본다.',
    map: [
      'RRRGGRRR',
      'RDGPPPGR',
      'EPPPRRPG',
      'RRGDRCPP',
      'RRRRGGDR',
    ],
  },
  'f1-horunka-forest': {
    id: 'f1-horunka-forest', floor: 1, nameKo: '호른카 숲', kind: 'field', safeZone: false, risk: 'uncertain',
    encounterChance: 0.7, surroundChance: 0.025, scene: 'forest', crystalAllowed: true,
    roads: [road(HORUNKA, 4, 3), road(BEGINNINGS, 12)],
    spawns: [
      { monsterId: 'littleNepenthes', weight: 0.54, with: [{ monsterId: 'vineSnake', chance: 0.2 }] },
      { monsterId: 'forestWolf', weight: 0.26 },
      { monsterId: 'vineSnake', weight: 0.2 },
    ],
    publicNoteKo: '서쪽으로 이어지는 깊은 숲. 다녀온 사람마다 안쪽에는 혼자 들어가지 말라고 한다.', canon: true, canonRef: ['C04'],
    map: [
      'TTTDTTTT',
      'TGTTTWTD',
      'EPPTCTGT',
      'TTPPPTTT',
      'TDTTPPRT',
    ],
  },
  'f1-labyrinth-outskirts': {
    id: 'f1-labyrinth-outskirts', floor: 1, nameKo: '미궁 구역 외곽', kind: 'dungeon', safeZone: false, risk: 'high',
    encounterChance: 0.65, surroundChance: 0.08, scene: 'ruins', crystalAllowed: true,
    roads: [road(TOLBANA, 8, 3), road(BEGINNINGS, 30)],
    spawns: [
      { monsterId: 'ruinKoboldTrooper', weight: 0.58, with: [{ monsterId: 'koboldSlinger', chance: 0.3 }, { monsterId: 'koboldShieldbearer', chance: 0.15 }] },
      { monsterId: 'koboldSlinger', weight: 0.2, with: [{ monsterId: 'ruinKoboldTrooper', chance: 0.4 }, { monsterId: 'koboldShieldbearer', chance: 0.2 }] },
      { monsterId: 'koboldShieldbearer', weight: 0.22, with: [{ monsterId: 'koboldSlinger', chance: 0.6 }] },
    ],
    publicNoteKo: '평원 북쪽 끝, 최전선 공략조가 드나드는 탑 주변. 혼자 다니는 사람은 드물다.', canon: false,
    bossTraces: [
      { cells: 10, knowledge: { 'monster:koboldLord:sighted': 1, 'monster:ruinKoboldSentinel:sighted': 1 } },
      { cells: 20, knowledge: { 'monster:koboldLord:ability:lordSweep': 2 } },
      { cells: 30, knowledge: { 'monster:koboldLord:ability:lordCleave': 2, 'monster:koboldLord:ability:lordOverhead': 2 } },
    ],
    map: [
      'RRRDRRRR',
      'RPPPRCRR',
      'EPRPPPDR',
      'RPRRRPRR',
      'RDRRPPPR',
    ],
  },
  'f1-wind-grassland': {
    id: 'f1-wind-grassland', floor: 1, nameKo: '바람결 초원', kind: 'field', safeZone: false, risk: 'uncertain',
    trail: { from: 'f1-west-field', cells: 3 }, scene: 'meadow', crystalAllowed: true,
    roads: [road(RAZEL, 7, 5), road(BEGINNINGS, 9)],
    encounterChance: 0.68, surroundChance: 0.01, canon: false,
    spawns: [
      { monsterId: 'yellowWasp', weight: 0.44 },
      { monsterId: 'pauseMantis', weight: 0.22, with: [{ monsterId: 'yellowWasp', chance: 0.25 }] },
      { monsterId: 'direWolf', weight: 0.22 },
      { monsterId: 'frenzyBoar', weight: 0.12, with: [{ monsterId: 'yellowWasp', chance: 0.5 }] },
    ],
    publicNoteKo: '서쪽 평원 너머, 풀결 사이에서 날갯소리와 짐승의 발자국이 엇갈린다.',
    map: ['GGGGTGGD', 'GDGPPGGG', 'EPPPCPPG', 'GGWWGTPP', 'GTGGGDGG'],
  },
  'f1-barren-terrace': {
    id: 'f1-barren-terrace', floor: 1, nameKo: '메마른 단구', kind: 'field', safeZone: false, risk: 'high',
    trail: { from: 'f1-horunka-forest', cells: 6 }, scene: 'crag', crystalAllowed: true,
    roads: [road(RAZEL, 4, 3), road(HORUNKA, 9, 6), road(BEGINNINGS, 20)],
    encounterChance: 0.66, surroundChance: 0.02, canon: false, canonRef: ['C28'],
    spawns: [
      { monsterId: 'dustElemental', weight: 0.36 },
      { monsterId: 'burrPorcupine', weight: 0.24, with: [{ monsterId: 'dustElemental', chance: 0.3 }] },
      { monsterId: 'cragGoat', weight: 0.22, with: [{ monsterId: 'dustElemental', chance: 0.3 }] },
      { monsterId: 'forestWolf', weight: 0.18 },
    ],
    publicNoteKo: '숲이 끝나는 남서쪽부터는 풀이 드물다. 바람이 없는 날에도 흙먼지가 돈다.',
    map: ['RRRRGGRR', 'RDGPPPDR', 'EPPPRRPG', 'RGRCRGPR', 'RRDRRGGR'],
  },
  'f1-nepent-grove': {
    id: 'f1-nepent-grove', floor: 1, nameKo: '네펜데스 군락지', kind: 'field', safeZone: false, risk: 'high',
    trail: { from: 'f1-horunka-forest', cells: 4 }, scene: 'forest', crystalAllowed: true,
    roads: [road(HORUNKA, 6, 2), road(BEGINNINGS, 16)],
    encounterChance: 0.65, surroundChance: 0.01, canon: false,
    spawns: [
      { monsterId: 'littleNepenthes', weight: 0.74, with: [{ monsterId: 'forestWasp', chance: 0.2 }] },
      { monsterId: 'forestWasp', weight: 0.2 },
      { monsterId: 'largeNepenthes', weight: 0.06, with: [{ monsterId: 'littleNepenthes', chance: 0.9 }] },
    ],
    publicNoteKo: '호른카 숲 안쪽. 머리 위에 붉은 것이 달린 식물을 발견하면 먼저 관찰하자.',
    map: ['TDTGTWTT', 'TGGPPGDT', 'EPPPTGTT', 'TDTPPPCG', 'TTTGGTTD'],
  },
  'f1-reed-marsh': {
    id: 'f1-reed-marsh', floor: 1, nameKo: '갈대 습지', kind: 'field', safeZone: false, risk: 'high',
    trail: { from: 'f1-east-pass', cells: 5 }, scene: 'marsh', crystalAllowed: true,
    roads: [road(FERRY, 6, 5), road(MEDAI, 9, 3), road(TOLBANA, 13, 8), road(BEGINNINGS, 26)],
    encounterChance: 0.66, surroundChance: 0.03, canon: false, canonRef: ['C28'],
    spawns: [
      { monsterId: 'mireSlime', weight: 0.5 },
      { monsterId: 'swampKoboldTrapper', weight: 0.35, with: [{ monsterId: 'mireSlime', chance: 0.45 }] },
      { monsterId: 'yellowWasp', weight: 0.15 },
    ],
    publicNoteKo: '갈대가 사람 키를 넘는다. 누가 엮어 둔 듯한 밧줄이 물 밑에서 가끔 걸린다.',
    map: ['GWWGGWWD', 'GGPPPWWG', 'EPPWGPPG', 'GWWDGCPG', 'WWGGWWDG'],
  },
  'f1-fallen-keep': {
    id: 'f1-fallen-keep', floor: 1, nameKo: '무너진 성채터', kind: 'dungeon', safeZone: false, risk: 'high',
    trail: { from: 'f1-north-plain', cells: 5 }, scene: 'ruins', crystalAllowed: true,
    roads: [road(TOLBANA, 11, 6), road(MEDAI, 15, 10), road(BEGINNINGS, 22)],
    encounterChance: 0.66, surroundChance: 0.04, canon: false, canonRef: ['C28'],
    spawns: [
      { monsterId: 'goblinLooter', weight: 0.6, with: [{ monsterId: 'direWolf', chance: 0.35 }] },
      { monsterId: 'direWolf', weight: 0.25, with: [{ monsterId: 'goblinLooter', chance: 0.4 }] },
      { monsterId: 'koboldSlinger', weight: 0.15 },
    ],
    publicNoteKo: '평원 가운데 성벽만 남은 터. 밤이면 불빛이 옮겨 다니고, 두고 온 짐은 돌아오지 않는다.',
    map: ['RRPPPRRR', 'RDPRPPDR', 'EPPRRPPR', 'RRPPPRCR', 'RRRRPPDR'],
  },
  'f1-mist-lake': {
    id: 'f1-mist-lake', floor: 1, nameKo: '안개 호수', kind: 'field', safeZone: false, risk: 'high',
    trail: { from: 'f1-reed-marsh', cells: 6 }, scene: 'marsh', crystalAllowed: true,
    roads: [road(FERRY, 4, 3), road(MEDAI, 14, 8), road(BEGINNINGS, 31)],
    encounterChance: 0.66, surroundChance: 0.03, canon: false, canonRef: ['A56'],
    spawns: [
      { monsterId: 'mistNewt', weight: 0.5, with: [{ monsterId: 'mireSlime', chance: 0.25 }] },
      { monsterId: 'spearHeron', weight: 0.35, with: [{ monsterId: 'mistNewt', chance: 0.3 }] },
      { monsterId: 'mireSlime', weight: 0.15 },
    ],
    publicNoteKo: '바람이 없는 날에도 물결이 인다. 안개가 걷히면 건너편에 말뚝이 줄지어 보인다.',
    map: ['GWWWWWGG', 'GPPWWPPD', 'EPGPPGWW', 'GDWWPPCG', 'WWWGGDWW'],
  },
  'f1-dim-mine': {
    id: 'f1-dim-mine', floor: 1, nameKo: '등 꺼진 갱도', kind: 'dungeon', safeZone: false, risk: 'high',
    trail: { from: 'f1-east-pass', cells: 8 }, scene: 'ruins', crystalAllowed: true,
    roads: [road(LAMPS, 3, 2), road(MEDAI, 11, 7), road(BEGINNINGS, 20)],
    encounterChance: 0.66, surroundChance: 0.04, canon: false, canonRef: ['A56'],
    spawns: [
      { monsterId: 'mineBat', weight: 0.5, with: [{ monsterId: 'oreMole', chance: 0.2 }] },
      { monsterId: 'oreMole', weight: 0.4, with: [{ monsterId: 'mineBat', chance: 0.45 }] },
      { monsterId: 'dustElemental', weight: 0.1 },
    ],
    publicNoteKo: '캐다 만 굴이 갈래갈래 뻗어 있다. 벽에 걸린 등잔은 모두 꺼졌고, 하나만 아직 따뜻하다.',
    map: ['RRPPPRRR', 'RDPRPPDR', 'EPPRRPPR', 'RRPPPRCR', 'RRDRPPPR'],
  },
  'f1-windmill-vale': {
    id: 'f1-windmill-vale', floor: 1, nameKo: '풍차 골짜기', kind: 'field', safeZone: false, risk: 'uncertain',
    trail: { from: 'f1-north-plain', cells: 8 }, scene: 'meadow', crystalAllowed: true,
    roads: [road(TOLBANA, 4, 3), road(BEGINNINGS, 28)],
    encounterChance: 0.68, surroundChance: 0.02, canon: false, canonRef: ['C28'],
    spawns: [
      { monsterId: 'valeCrow', weight: 0.5 },
      { monsterId: 'forestWolf', weight: 0.3, with: [{ monsterId: 'valeCrow', chance: 0.4 }] },
      { monsterId: 'hornBeetle', weight: 0.2, with: [{ monsterId: 'valeCrow', chance: 0.3 }] },
    ],
    publicNoteKo: '큰길 끝에서 골짜기로 내려가면 멀리 날개 도는 소리가 난다. 반짝이는 것은 품에 넣어 두라고들 한다.',
    map: ['TGGRRGGD', 'GDGPPPGG', 'EPPPGGPG', 'GGWWGCPP', 'TGDGGGGT'],
  },
  'f1-labyrinth-halls': {
    id: 'f1-labyrinth-halls', floor: 1, nameKo: '미궁 하층', kind: 'labyrinth', safeZone: false, risk: 'high',
    trail: { from: 'f1-labyrinth-outskirts', cells: 10 }, scene: 'ruins', crystalAllowed: true,
    roads: [road(TOLBANA, 12, 2), road(BEGINNINGS, 34)],
    encounterChance: 0.68, surroundChance: 0.06, canon: false,
    spawns: [
      { monsterId: 'ruinKoboldTrooper', weight: 0.5, with: [{ monsterId: 'koboldSlinger', chance: 0.5 }] },
      { monsterId: 'toughElemental', weight: 0.3, with: [{ monsterId: 'ruinKoboldTrooper', chance: 0.4 }] },
      { monsterId: 'koboldSlinger', weight: 0.2, with: [{ monsterId: 'ruinKoboldTrooper', chance: 0.6 }] },
    ],
    publicNoteKo: '탑 안쪽 첫 회랑. 벽을 따라 난 긁힌 자국이 위층 계단 쪽으로 갈수록 깊어진다.',
    map: ['RDRPPPRR', 'RPRPRPRD', 'EPPPRPPR', 'RRRPPPRR', 'RDPPRRCR'],
  },
  ...UPPER_AREAS,
};

export function getHuntingArea(id: string): HuntingAreaDef | undefined {
  return Object.prototype.hasOwnProperty.call(HUNTING_AREAS, id) ? HUNTING_AREAS[id] : undefined;
}

export const TOTAL_FLOORS = 100;
export const TRAINING_LOCATION_ID = 'f1-training-ground';
