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
};

export const TOTAL_FLOORS = 100;
export const TRAINING_LOCATION_ID = 'f1-training-ground';
