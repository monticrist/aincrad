import { gearLevel } from './gear.ts';

/** Public workshop catalogue. All unlocks, costs and effects are project rules. */
export const LIFE = [
  { id: 'fishing', name: '낚시', mentor: '저수지의 낚시꾼', cost: 30, proof: '', count: 0,
    passive: '발견한 야영지에서 휴식할 때 스트레스 회복량 증가', min: 40, max: 100 },
  { id: 'cooking', name: '요리', mentor: '여관의 주방장', cost: 40, proof: 'boarMeat', count: 1,
    passive: '사냥하며 쌓이는 스트레스 감소', min: 15, max: 35 },
  { id: 'tailoring', name: '재봉', mentor: '시장 골목의 재단사', cost: 60, proof: 'boarHide', count: 2,
    passive: '본인과 사냥 동료의 피격 충격으로 쌓이는 스트레스 감소', min: 10, max: 25 },
  { id: 'smithing', name: '대장장이', mentor: '서문 대장간의 도제장', cost: 80, proof: 'koboldScrap', count: 1,
    passive: '사냥 중 본인의 일대일 무기 충돌 피해 감소', min: 4, max: 10 },
] as const;
export type LifeId = typeof LIFE[number]['id'];
export const lifeSkill = (id: string) => LIFE.find(s => s.id === id);
export function lifePercent(id: LifeId, proficiency?: number): number {
  if (proficiency === undefined) return 0;
  const s = lifeSkill(id)!;
  return s.min + (s.max - s.min) * Math.min(1000, Math.max(0, proficiency)) / 1000;
}

export const MEALS = [
  { id: 'emberSkewer', name: '잔불 꼬치', relief: 10 },
  { id: 'saltTrout', name: '송어 소금구이', relief: 16 },
  { id: 'highlandStew', name: '산길 스튜', relief: 21 },
  { id: 'mistChowder', name: '안개 호수 차우더', relief: 26 },
  { id: 'dawnPot', name: '새벽 귀환 전골', relief: 40 },
] as const;

export interface Recipe {
  id: string; skill: LifeId; name: string; need: number; minutes: number;
  inputs: Record<string, number>; output: string; quantity: number; relief: number;
  /** equipment only: whose floor's line it is, and the level it takes to put it on */
  gear?: { floor: number; level: number };
}
function recipe(skill: LifeId, id: string, name: string, need: number, minutes: number,
  inputs: Record<string, number>, output = id, quantity = 1, relief = 0): Recipe {
  return { skill, id, name, need, minutes, inputs, output, quantity, relief };
}
export const FORGE = [
  ['ironSword','한손검'], ['ironRapier','세검'], ['ironDagger','단검'], ['ironMace','둔기'], ['ironSpear','양손창'],
  ['ironGreatsword','양손검'], ['ironScythe','대낫'], ['ironBattleAxe','양손도끼'], ['ironCurvedSword','곡도'], ['ironKatana','카타나'],
] as const;

/** What the forge and the needle make, a line a floor: ahead of that floor's shop, out of that floor's materials (A42). */
const NEED = [0, 0, 100, 350, 550, 750];
/** smithing it takes to work on a weapon of each floor */
export const WEAPON_NEED: readonly number[] = NEED;
export const FORGE_LINES = [
  { key: '', name: '철제', floor: 1, minutes: 10, inputs: { koboldScrap: 3 } },
  { key: 'honed', name: '담금질한', floor: 2, minutes: 14, inputs: { koboldScrap: 3, redSpottedBeetleMaterial: 1 } },
  { key: 'tempered', name: '흑림의', floor: 3, minutes: 18, inputs: { koboldScrap: 3, elderTreantMaterial: 2 } },
  { key: 'silverleaf', name: '은엽의', floor: 4, minutes: 21, inputs: { koboldScrap: 3, fallenElvenGuardMaterial: 2 } },
  { key: 'runic', name: '각인의', floor: 5, minutes: 25, inputs: { koboldScrap: 4, ruinGolemMaterial: 2 } },
] as const;
const needleLevel = (floor: number) => (floor === 1 ? 1 : gearLevel('armor', floor)); // the vest fits before the leather coat does
export const NEEDLE_LINES = [
  { id: 'trailVest', name: '길잡이 조끼', floor: 1, minutes: 8, inputs: { boarHide: 2 } },
  { id: 'shellCuirass', name: '붉은 갑각 흉갑', floor: 2, minutes: 10, inputs: { boarHide: 2, redSpottedBeetleMaterial: 2 } },
  { id: 'silkCoat', name: '안개 비단 외투', floor: 3, minutes: 12, inputs: { boarHide: 2, thicketSpiderMaterial: 2 } },
  { id: 'bearMantle', name: '겨울잠 망토', floor: 4, minutes: 16, inputs: { forestBearMaterial: 2, thicketSpiderMaterial: 1 } },
  { id: 'duskMantle', name: '황혼의 수의', floor: 5, minutes: 24, inputs: { mournfulWraithMaterial: 3, forestBearMaterial: 2 } },
] as const;

export const RECIPES: Recipe[] = [
  recipe('fishing','bank','갈대밭 찌낚시',0,5,{},'riverTrout',1,2),
  recipe('fishing','current','여울 흘림낚시',100,8,{},'riverTrout',2,4),
  recipe('fishing','deep','깊은 물 바닥낚시',350,12,{},'silverChar',1,8),
  recipe('fishing','moon','달빛 아래 밤낚시',750,18,{},'silverChar',2,14),
  recipe('cooking','emberSkewer','잔불 꼬치',0,3,{ boarMeat: 1 }),
  recipe('cooking','saltTrout','송어 소금구이',0,4,{ riverTrout: 1 }),
  recipe('cooking','highlandStew','산길 스튜',50,6,{ goatMeat: 1 }),
  recipe('cooking','mistChowder','안개 호수 차우더',100,7,{ riverTrout: 2, tremblingCowMaterial: 1 }),
  recipe('cooking','dawnPot','새벽 귀환 전골',350,12,{ silverChar: 1, tremblingOxMaterial: 1 },'dawnPot',2),
  recipe('cooking','banquet','공략대의 만찬',750,18,{ silverChar: 2, tremblingOxMaterial: 2, tremblingCowMaterial: 1 },'dawnPot',5),
  ...NEEDLE_LINES.map(l => ({ ...recipe('tailoring',l.id,l.name,NEED[l.floor]!,l.minutes,l.inputs), gear: { floor: l.floor, level: needleLevel(l.floor) } })),
  ...FORGE.flatMap(([id, name]) => FORGE_LINES.map(l => (
    { ...recipe('smithing',l.key+id,l.name+' '+name,NEED[l.floor]!,l.minutes,l.inputs), gear: { floor: l.floor, level: gearLevel('weapon', l.floor) } }))),
];

export function affordable(inputs: Record<string, number>, stock: (id: string) => number) {
  return Math.min(24, ...Object.entries(inputs).map(([id, n]) => Math.floor(stock(id) / n)));
}

/** Tick per completed unit so offline batching and continuous play agree. */
export function lifeGrowth(prof: number, r: Pick<Recipe, 'need' | 'minutes'>, units: number) {
  for (let n = 0; n < units; n++) {
    const challenge = Math.max(0.08, 1 - Math.max(0, prof - r.need - 120) / 320);
    prof = Math.min(1000, Math.round((prof + r.minutes * 0.8 * challenge) * 100) / 100);
  }
  return prof;
}

/** Only ingredients taught at the workshop. No field locations or drop rates. */
export const MATERIAL_LABELS: Record<string, string> = {
  boarMeat: '멧돼지 고기', goatMeat: '산양 고기', boarHide: '멧돼지 가죽', koboldScrap: '코볼트 쇳조각',
  riverTrout: '강송어', silverChar: '은빛 곤들매기', tremblingCowMaterial: '사바나 우유',
  tremblingOxMaterial: '질긴 황소 고기', thicketSpiderMaterial: '끈끈한 거미실',
  forestBearMaterial: '두꺼운 곰가죽', mournfulWraithMaterial: '잿빛 수의',
  redSpottedBeetleMaterial: '붉은 반점 갑각', elderTreantMaterial: '고목의 심재', fallenElvenGuardMaterial: '녹슨 방패 장식', ruinGolemMaterial: '각인 석편',
};
