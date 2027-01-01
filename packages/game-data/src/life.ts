import { BALANCE } from './balance.ts';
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
  { id: 'farming', name: '농사', mentor: '성벽 아래 텃밭지기', cost: 50, proof: '', count: 0,
    passive: '심은 작물이 자라는 시간 감소', min: 5, max: 30 },
] as const;
export type LifeId = typeof LIFE[number]['id'];
export const lifeSkill = (id: string) => LIFE.find(s => s.id === id);
export function lifePercent(id: LifeId, proficiency?: number): number {
  if (proficiency === undefined) return 0;
  const s = lifeSkill(id)!;
  return s.min + (s.max - s.min) * Math.min(1000, Math.max(0, proficiency)) / 1000;
}

export const MEALS = [
  { id: 'blackBread', name: '검은 빵', relief: 6 },
  { id: 'emberSkewer', name: '잔불 꼬치', relief: 10 },
  { id: 'roastBeans', name: '볶은 들콩', relief: 12 },
  { id: 'cloudJelly', name: '맑은 묵', relief: 14 },
  { id: 'saltTrout', name: '송어 소금구이', relief: 16 },
  { id: 'wingFritter', name: '바람날개 튀김', relief: 17 },
  { id: 'farmBraise', name: '들감자 고기조림', relief: 19 },
  { id: 'highlandStew', name: '산길 스튜', relief: 21 },
  { id: 'hollowCheese', name: '하얀굴 치즈', relief: 22 },
  { id: 'creamBread', name: '크림 바른 검은 빵', relief: 24 },
  { id: 'marrowSoup', name: '골수 수프', relief: 25 },
  { id: 'mistChowder', name: '안개 호수 차우더', relief: 26 },
  { id: 'leafTea', name: '달맞이 차', relief: 28 },
  { id: 'cheeseToast', name: '치즈 녹인 검은 빵', relief: 33 },
  { id: 'crabSteam', name: '게딱지 찜', relief: 34 },
  { id: 'calyxTart', name: '꽃받침 타르트', relief: 36 },
  { id: 'dawnPot', name: '새벽 귀환 전골', relief: 40 },
] as const;

export interface Recipe {
  id: string; skill: LifeId; name: string; need: number; minutes: number;
  inputs: Record<string, number>; output: string; quantity: number; relief: number;
  /** equipment only: whose floor's line it is, and the level it takes to put it on */
  gear?: { floor: number; level: number };
  /**
   * Made in town only (A52). A camp cooks what the hunt brings in and nothing else: crops, bread and cream were paid for, and
   * are not to be used up behind anybody's back.
   */
  home?: true;
  /** the floor its materials come from, where that is not the first */
  floor?: number;
  /** a crop: sown for so much Col and left to grow, instead of being worked on */
  grow?: { col: number; hours: number };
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

const home = (r: Recipe, floor?: number): Recipe => ({ ...r, home: true, ...(floor && { floor }) });
type Crop = keyof typeof BALANCE.garden.crops;
function crop(id: Crop, name: string, need: number, labour: number): Recipe {
  const { col, hours, bears } = BALANCE.garden.crops[id];
  return { ...recipe('farming', id, name, need, labour, {}, id, bears), grow: { col, hours } };
}

export const RECIPES: Recipe[] = [
  recipe('fishing','bank','갈대밭 찌낚시',0,5,{},'riverTrout',1,2),
  recipe('fishing','current','여울 흘림낚시',100,8,{},'riverTrout',2,4),
  recipe('fishing','deep','깊은 물 바닥낚시',350,12,{},'silverChar',1,8),
  recipe('fishing','moon','달빛 아래 밤낚시',750,18,{},'silverChar',2,14),
  home(recipe('fishing','ryeBait','흑맥 밑밥 낚시',50,8,{ rye: 1 },'riverTrout',3,4)),
  home(recipe('fishing','potatoBait','감자 미끼 낚시',400,14,{ fieldPotato: 1 },'silverChar',2,9)),
  home(recipe('cooking','blackBread','검은 빵 굽기',0,5,{ rye: 2 },'blackBread',3)),
  home(recipe('cooking','creamBread','크림 바른 검은 빵',0,1,{ blackBread: 1, cream: 1 })),
  home(recipe('cooking','cloudJelly','맑은 묵',30,4,{ slimeCore: 1 })),
  home(recipe('cooking','farmBraise','들감자 고기조림',80,8,{ boarMeat: 1, fieldPotato: 1 },'farmBraise',2)),
  home(recipe('cooking','creamChurn','크림 젓기',120,6,{ tremblingCowMaterial: 1 },'cream',2),2),
  home(recipe('cooking','wingFritter','바람날개 튀김',150,6,{ windWaspMaterial: 2, rye: 1 },'wingFritter',2),2),
  home(recipe('cooking','hollowCheese','하얀굴 치즈',200,16,{ tremblingCowMaterial: 3 },'hollowCheese',2),2),
  home(recipe('cooking','cheeseToast','치즈 녹인 검은 빵',300,3,{ blackBread: 1, hollowCheese: 1, tremblingCowMaterial: 1 }),2),
  home(recipe('cooking','marrowSoup','골수 수프',220,12,{ helmBreakerMaterial: 2, fieldPotato: 1 },'marrowSoup',2),2),
  home(recipe('cooking','leafTea','달맞이 차',250,4,{ calmLeaf: 1 })),
  home(recipe('cooking','crabSteam','게딱지 찜',450,10,{ scuttleCrabMaterial: 1, fieldPotato: 1 }),4),
  home(recipe('cooking','calyxTart','꽃받침 타르트',600,12,{ gaudyNepentMaterial: 1, rye: 1, cream: 1 }),4),
  crop('rye','흑맥',0,6), crop('fieldPotato','들감자',100,8), crop('calmLeaf','달맞이잎',300,10),
  recipe('cooking','emberSkewer','잔불 꼬치',0,3,{ boarMeat: 1 }),
  recipe('cooking','roastBeans','볶은 들콩',0,3,{ hoardBeans: 1 }),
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

/** beds a farmer can keep */
export const gardenBeds = (proficiency: number): number => BALANCE.garden.beds.filter(([need]) => proficiency >= need).at(-1)![1];
/** minutes from sowing to harvest: a practised hand waits less */
export const growMinutes = (hours: number, proficiency: number): number => Math.round(hours * 60 * (1 - lifePercent('farming', proficiency) / 100));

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
  boarMeat: '멧돼지 고기', hoardBeans: '곳간 들콩', goatMeat: '산양 고기', boarHide: '멧돼지 가죽', koboldScrap: '코볼트 쇳조각',
  riverTrout: '강송어', silverChar: '은빛 곤들매기', tremblingCowMaterial: '사바나 우유',
  rye: '흑맥', fieldPotato: '들감자', calmLeaf: '달맞이잎', blackBread: '검은 빵', cream: '크림', hollowCheese: '하얀굴 치즈', slimeCore: '흐린 핵',
  windWaspMaterial: '바람벌의 날개', helmBreakerMaterial: '골수 찬 뼈', scuttleCrabMaterial: '수몰 게딱지', gaudyNepentMaterial: '채색 꽃받침',
  tremblingOxMaterial: '질긴 황소 고기', thicketSpiderMaterial: '끈끈한 거미실',
  forestBearMaterial: '두꺼운 곰가죽', mournfulWraithMaterial: '잿빛 수의',
  redSpottedBeetleMaterial: '붉은 반점 갑각', elderTreantMaterial: '고목의 심재', fallenElvenGuardMaterial: '녹슨 방패 장식', ruinGolemMaterial: '각인 석편',
};
