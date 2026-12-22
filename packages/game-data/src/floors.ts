import { UPPER_FLOORS, UPPER_AREAS } from './upperFloors.ts';
import type { RiskLevel } from '@aincrad/shared';

export interface LocationDef {
  id: string;
  nameKo: string;
  kind: 'town' | 'field' | 'dungeon' | 'labyrinth';
  safeZone: boolean;
  risk: RiskLevel;
  canon: boolean;
  canonRef?: string[];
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
  spawns: { monsterId: string; weight: number }[];
  /** bouts needed to walk back to town after withdrawing */
  /** backdrop family for the battle playback */
  scene: 'meadow' | 'forest' | 'ruins';
  /** walk back to town, in hunting bouts (15 s each) */
  returnBouts: number;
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
  towns: LocationDef[];
  activityLocations: LocationDef[];
}

export const FLOORS: Record<number, FloorDef> = {
  1: {
    floor: 1,
    nameKo: '제1층',
    canon: true,
    canonRef: ['C01', 'C02'],
    towns: [
      { id: 'f1-town-of-beginnings', nameKo: '시작의 도시', kind: 'town', safeZone: true, risk: 'safeZone', canon: true, canonRef: ['C02', 'C07'] },
      { id: 'f1-horunka', nameKo: '호른카 마을', kind: 'town', safeZone: true, risk: 'safeZone', canon: true, canonRef: ['C04'] },
      { id: 'f1-tolbana', nameKo: '톨바나', kind: 'town', safeZone: true, risk: 'safeZone', canon: true, canonRef: ['C03'] },
    ],
    activityLocations: [
      { id: 'f1-training-ground', nameKo: '시작의 도시 훈련장', kind: 'town', safeZone: true, risk: 'safeZone', canon: false, canonRef: ['A03'] },
    ],
  },
  ...UPPER_FLOORS,
};

export const HUNTING_AREAS: Record<string, HuntingAreaDef> = {
  'f1-west-field': {
    id: 'f1-west-field', floor: 1, nameKo: '시작의 도시 서쪽 평원', kind: 'field', safeZone: false, risk: 'low',
    encounterChance: 0.75, surroundChance: 0.025, spawns: [{ monsterId: 'frenzyBoar', weight: 1 }], scene: 'meadow', returnBouts: 8, crystalAllowed: true,
    publicNoteKo: '시작의 도시 주민들이 처음 나서는 이에게 권하는 초원.', canon: true, canonRef: ['C06'],
    map: [
      'GGGTGGGG',
      'GDGGGWWG',
      'EPPPPPCG',
      'GGGGDGGG',
      'GTGGGGTG',
    ],
  },
  'f1-horunka-forest': {
    id: 'f1-horunka-forest', floor: 1, nameKo: '호른카 숲', kind: 'field', safeZone: false, risk: 'uncertain',
    encounterChance: 0.7, surroundChance: 0.025, spawns: [{ monsterId: 'littleNepenthes', weight: 0.6 }, { monsterId: 'forestWolf', weight: 0.4 }],
    scene: 'forest', returnBouts: 12, crystalAllowed: true,
    publicNoteKo: '호른카 마을 사람들은 숲 깊은 곳에 혼자 들어가지 말라고 한다.', canon: true, canonRef: ['C04'],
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
    encounterChance: 0.65, surroundChance: 0.08, spawns: [{ monsterId: 'ruinKoboldTrooper', weight: 1 }], scene: 'ruins', returnBouts: 16, crystalAllowed: true,
    publicNoteKo: '톨바나 북쪽, 최전선 공략조가 드나드는 탑 주변. 혼자 다니는 사람은 드물다.', canon: false,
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
    trail: { from: 'f1-west-field', cells: 3 }, scene: 'meadow', returnBouts: 9, crystalAllowed: true,
    encounterChance: 0.68, surroundChance: 0.01, canon: false,
    spawns: [{ monsterId: 'yellowWasp', weight: 0.55 }, { monsterId: 'direWolf', weight: 0.3 }, { monsterId: 'frenzyBoar', weight: 0.15 }],
    publicNoteKo: '서쪽 평원 너머, 풀결 사이에서 날갯소리와 짐승의 발자국이 엇갈린다.',
    map: ['GGGGTGGD', 'GDGPPGGG', 'EPPPCPPG', 'GGWWGTPP', 'GTGGGDGG'],
  },
  'f1-nepent-grove': {
    id: 'f1-nepent-grove', floor: 1, nameKo: '네펜데스 군락지', kind: 'field', safeZone: false, risk: 'high',
    trail: { from: 'f1-horunka-forest', cells: 4 }, scene: 'forest', returnBouts: 14, crystalAllowed: true,
    encounterChance: 0.65, surroundChance: 0.01, canon: false,
    spawns: [{ monsterId: 'littleNepenthes', weight: 0.8 }, { monsterId: 'forestWasp', weight: 0.2 }],
    publicNoteKo: '호른카 숲 안쪽. 머리 위에 붉은 것이 달린 식물을 발견하면 먼저 관찰하자.',
    map: ['TDTGTWTT', 'TGGPPGDT', 'EPPPTGTT', 'TDTPPPCG', 'TTTGGTTD'],
  },
  ...UPPER_AREAS,
};

export function getHuntingArea(id: string): HuntingAreaDef | undefined {
  return Object.prototype.hasOwnProperty.call(HUNTING_AREAS, id) ? HUNTING_AREAS[id] : undefined;
}

export const TOTAL_FLOORS = 100;
export const TRAINING_LOCATION_ID = 'f1-training-ground';
