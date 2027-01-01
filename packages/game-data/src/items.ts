import { BALANCE } from './balance.ts';
import { armorTier, gearLevel, weaponTier } from './gear.ts';
import { FORGE, FORGE_LINES, MEALS, NEEDLE_LINES, RECIPES } from './life.ts';
import { enhanceTries, type Enhanceable } from './enhance.ts';
import { UPPER_ITEMS } from './upperFloors.ts';
import { TOWN_WEAPONS } from './townWeapons.ts';
import type { WeaponType } from '@aincrad/shared';

export type ItemKind = 'weapon' | 'armor' | 'consumable' | 'material';

export interface WeaponStats {
  type: WeaponType;
  /** base damage per hit */
  atk: number;
  /** ms between normal attacks at agility 8 */
  intervalMs: number;
  /** extra damage share from strength (heavy weapons scale more) */
  strengthScale: number;
}

export interface ItemDef {
  id: string;
  nameKo: string;
  kind: ItemKind;
  stackable: boolean;
  /** NPC shop buy price (absent = not sold) */
  buy?: number;
  /** NPC shop sell-back price */
  sell: number;
  weapon?: WeaponStats;
  armor?: { def: number };
  /**
   * A weapon that not every shop has (A56): the smith of one town makes it, or the trader on the road carries it. `pace`: how long
   * it takes over a blow against the common blade of its kind; enhancement makes the blow as much heavier as it is slower, no more.
   */
  line?: { town: string | null; pace: number };
  /** weapons and armour: the floor whose line it belongs to, and the level it takes to put it on (A42) */
  gear?: { floor: number; level: number };
  consumable?: { effect: 'potion' | 'teleportCrystal' };
  descKo: string;
  canon: boolean;
  canonRef?: string[];
}

/** what a shop gives for a weapon that a workshop can make */
const MADE_WEAPON_SELL = 90, IRON_PRICE = BALANCE.gear.price[1]!.weapon;
const w = (
  id: string, nameKo: string, type: WeaponType, atk: number, intervalMs: number, strengthScale: number,
  buy: number | undefined, descKo: string, gear = buy === 120 ? { floor: 1, level: 1 } : { floor: 1, level: gearLevel('weapon', 1) },
): ItemDef => ({
  // what the first floor sells can be forged as well, out of a few scraps: it fetches a craftsman's wage like every made weapon,
  // or the forge would turn scrap into Col without end (docs/ECONOMY_REFERENCES.md)
  id, nameKo, kind: 'weapon', stackable: false, sell: buy === IRON_PRICE ? MADE_WEAPON_SELL : buy ? Math.round(buy * 0.3) : MADE_WEAPON_SELL,
  ...(buy ? { buy } : {}), weapon: { type, atk, intervalMs, strengthScale }, gear, descKo, canon: false,
});

export const ITEMS: Record<string, ItemDef> = {
  // Starter weapons (one per type) and shop upgrades. Names/stats are original (canon:false).
  smallSword: w('smallSword', '스몰 소드', 'oneHandedSword', 12, 1700, 0.045, 120, '시작의 도시 무기점의 기본 한손검.'),
  ironSword: w('ironSword', '아이언 소드', 'oneHandedSword', 16, 1750, 0.045, 900, '두꺼운 날의 한손검.'),
  thinRapier: w('thinRapier', '씬 레이피어', 'rapier', 10, 1250, 0.03, 120, '가볍고 빠른 기본 세검.'),
  ironRapier: w('ironRapier', '아이언 레이피어', 'rapier', 13, 1300, 0.03, 900, '찌르기에 특화된 세검.'),
  shortDagger: w('shortDagger', '숏 대거', 'dagger', 8, 1000, 0.025, 120, '짧고 가벼운 기본 단검.'),
  ironDagger: w('ironDagger', '아이언 대거', 'dagger', 11, 1050, 0.025, 900, '날이 두꺼운 단검.'),
  woodenMace: w('woodenMace', '우든 메이스', 'mace', 15, 2200, 0.065, 120, '단단한 나무로 만든 기본 둔기.'),
  ironMace: w('ironMace', '아이언 메이스', 'mace', 20, 2300, 0.065, 900, '쇠머리를 단 둔기.'),
  shortSpear: w('shortSpear', '숏 스피어', 'spear', 14, 2000, 0.05, 120, '기본 양손창.'),
  basicGreatsword: w('basicGreatsword', '그레이트 소드', 'greatsword', 16, 2150, 0.063, 120, '긴 칼날로 정면을 막고 무겁게 내려친다.'),
  basicScythe: w('basicScythe', '워 사이드', 'scythe', 14, 1850, 0.058, 120, '넓은 반경을 쓸어 출혈을 남긴다. 옆 공간이 필요하다.'),
  basicBattleAxe: w('basicBattleAxe', '배틀 액스', 'battleAxe', 17, 2350, 0.066, 120, '긴 준비 동작 뒤 갑옷과 자세를 무너뜨린다.'),
  basicCurvedSword: w('basicCurvedSword', '시미터', 'curvedSword', 11, 1500, 0.034, 120, '비껴 베고 빠지며 동료에게 공격을 넘긴다.'),
  basicKatana: w('basicKatana', '우치가타나', 'katana', 12, 1660, 0.041, 120, '발도와 받아치기, 짧은 연격에 강하다.'),
  ironSpear: w('ironSpear', '아이언 스피어', 'spear', 18, 2050, 0.05, 900, '쇠 창날을 단 양손창.'),
  ironGreatsword: w('ironGreatsword', '아이언 그레이트 소드', 'greatsword', 21, 2200, 0.063, 900, '긴 칼날로 정면을 막고 무겁게 내려친다.'),
  ironScythe: w('ironScythe', '아이언 워 사이드', 'scythe', 18, 1900, 0.058, 900, '넓은 반경을 쓸어 출혈을 남긴다. 옆 공간이 필요하다.'),
  ironBattleAxe: w('ironBattleAxe', '아이언 배틀 액스', 'battleAxe', 22, 2400, 0.066, 900, '긴 준비 동작 뒤 갑옷과 자세를 무너뜨린다.'),
  ironCurvedSword: w('ironCurvedSword', '아이언 시미터', 'curvedSword', 15, 1550, 0.034, 900, '비껴 베고 빠지며 동료에게 공격을 넘긴다.'),
  ironKatana: w('ironKatana', '아이언 우치가타나', 'katana', 16, 1710, 0.041, 900, '발도와 받아치기, 짧은 연격에 강하다.'),

  // Last Attack bonus of the floor-1 boss: one per world. The name is C23 (status R); the numbers are ours: it stays
  // ahead of the shops until the third floor, and whoever won it can wear it at once.
  coatOfMidnight: { id: 'coatOfMidnight', nameKo: '코트 오브 미드나이트', kind: 'armor', stackable: false, sell: 400, armor: { def: armorTier(3) }, gear: { floor: 1, level: gearLevel('armor', 1) }, descKo: '제1층 보스에게 마지막 일격을 넣은 사람에게 주어진 검은 외투. 이 세계에 한 벌뿐이다.', canon: true, canonRef: ['C23'] },
  clothTunic: { id: 'clothTunic', nameKo: '천 튜닉', kind: 'armor', stackable: false, sell: 10, armor: { def: 1 }, gear: { floor: 1, level: 1 }, descKo: '방어력은 거의 없다.', canon: false },
  leatherCoat: { id: 'leatherCoat', nameKo: '레더 코트', kind: 'armor', stackable: false, buy: 450, sell: 135, armor: { def: armorTier(1) }, gear: { floor: 1, level: gearLevel('armor', 1) }, descKo: '가죽을 덧댄 외투.', canon: false },

  healingPotion: {
    id: 'healingPotion', nameKo: '회복 포션', kind: 'consumable', stackable: true, buy: 50, sell: 15,
    consumable: { effect: 'potion' }, descKo: '마시면 몇 초에 걸쳐 HP가 천천히 회복된다. 즉시 회복이 아니다.',
    canon: true, canonRef: ['C14'],
  },
  teleportCrystal: {
    id: 'teleportCrystal', nameKo: '전이 크리스털', kind: 'consumable', stackable: true, buy: 800, sell: 240,
    consumable: { effect: 'teleportCrystal' }, descKo: '사용 2초 후 마을로 전이한다. 발동 중에도 피해를 받는다.',
    canon: true, canonRef: ['C14'],
  },

  boarMeat: { id: 'boarMeat', nameKo: '멧돼지 고기', kind: 'material', stackable: true, sell: 6, descKo: '식재료.', canon: false },
  boarHide: { id: 'boarHide', nameKo: '멧돼지 가죽', kind: 'material', stackable: true, sell: 10, descKo: '방어구 재료.', canon: false },
  nepenthesSap: { id: 'nepenthesSap', nameKo: '네펜데스 수액', kind: 'material', stackable: true, sell: 14, descKo: '끈적한 수액.', canon: false },
  nepenthesOvule: { id: 'nepenthesOvule', nameKo: '네펜데스의 밑씨', kind: 'material', stackable: true, sell: 60, descKo: '꽃 핀 개체에서만 드물게 얻는다.', canon: true, canonRef: ['C04'] },
  waspSting: { id: 'waspSting', nameKo: '말벌의 독침', kind: 'material', stackable: true, sell: 9, descKo: '단단한 침 끝에 독액이 말라붙어 있다.', canon: false },
  wolfFang: { id: 'wolfFang', nameKo: '늑대 송곳니', kind: 'material', stackable: true, sell: 16, descKo: '날카로운 송곳니.', canon: false },
  koboldScrap: { id: 'koboldScrap', nameKo: '코볼트 쇳조각', kind: 'material', stackable: true, sell: 28, descKo: '녹슨 금속 조각.', canon: false },
  wormSilk: { id: 'wormSilk', nameKo: '그린 웜의 실', kind: 'material', stackable: true, sell: 7, descKo: '마르면 질겨지는 가는 실.', canon: false },
  beetleShell: { id: 'beetleShell', nameKo: '뿔딱정벌레 등딱지', kind: 'material', stackable: true, sell: 11, descKo: '두드려도 잘 깨지지 않는 등딱지.', canon: false },
  goatMeat: { id: 'goatMeat', nameKo: '산양 고기', kind: 'material', stackable: true, sell: 10, descKo: '국물 요리에 어울리는 식재료.', canon: false },
  goatHorn: { id: 'goatHorn', nameKo: '바위뿔', kind: 'material', stackable: true, sell: 18, descKo: '돌처럼 단단한 뿔.', canon: false },
  slimeCore: { id: 'slimeCore', nameKo: '흐린 핵', kind: 'material', stackable: true, sell: 21, descKo: '진흙 슬라임의 몸속에 있던 탁한 구슬.', canon: false },
  crowFeather: { id: 'crowFeather', nameKo: '큰까마귀 깃', kind: 'material', stackable: true, sell: 15, descKo: '빛을 받으면 푸르게 도는 검은 깃.', canon: false },
  dustCrystal: { id: 'dustCrystal', nameKo: '먼지 결정', kind: 'material', stackable: true, sell: 24, descKo: '흙먼지가 굳어 생긴 거친 결정.', canon: false },
  lootedTrinket: { id: 'lootedTrinket', nameKo: '주인 잃은 장신구', kind: 'material', stackable: true, sell: 30, descKo: '누군가 성채터에 두고 간 물건. 이름은 닳아 읽을 수 없다.', canon: false },
  trapCord: { id: 'trapCord', nameKo: '갈대 올가미', kind: 'material', stackable: true, sell: 23, descKo: '물에 불려 꼰 튼튼한 끈.', canon: false },
  newtSlough: { id: 'newtSlough', nameKo: '미끈한 허물', kind: 'material', stackable: true, sell: 18, descKo: '물에 젖지 않고 빛이 비치는 얇은 허물.', canon: false },
  heronPlume: { id: 'heronPlume', nameKo: '긴 물새깃', kind: 'material', stackable: true, sell: 17, descKo: '물에 던지면 곧게 서는 가벼운 깃.', canon: false },
  batWing: { id: 'batWing', nameKo: '얇은 날개막', kind: 'material', stackable: true, sell: 19, descKo: '바람을 머금으면 북처럼 팽팽해진다.', canon: false },
  moleClaw: { id: 'moleClaw', nameKo: '닳은 앞발톱', kind: 'material', stackable: true, sell: 26, descKo: '돌을 파느라 끝이 납작해진 굵은 발톱.', canon: false },
  // of the creatures that make the grounds of floor 1 differ (A86); each is asked for by somebody (errands.ts), or eaten (life.ts)
  hareFur: { id: 'hareFur', nameKo: '토끼 귀털', kind: 'material', stackable: true, sell: 8, descKo: '바람보다 먼저 떨리는 가늘고 긴 털.', canon: false },
  turtleLid: { id: 'turtleLid', nameKo: '자라 등딱지', kind: 'material', stackable: true, sell: 13, descKo: '두드리면 무쇠솥 소리가 난다. 이상할 만큼 둥글다.', canon: false },
  hoardBeans: { id: 'hoardBeans', nameKo: '곳간 들콩', kind: 'material', stackable: true, sell: 5, descKo: '마멋이 볼에 담아 나르던 콩. 상한 것이 한 알도 없다.', canon: false },
  broomTuft: { id: 'broomTuft', nameKo: '뻣뻣한 꼬리술', kind: 'material', stackable: true, sell: 10, descKo: '끝이 고르게 갈라진 꼬리 조각. 주인에게는 곧 새것이 난다.', canon: false },
  roundStone: { id: 'roundStone', nameKo: '고른 돌멩이', kind: 'material', stackable: true, sell: 11, descKo: '쥐어 보면 하나같이 무게가 같다. 고른 것은 사람이 아니다.', canon: false },
  kiteFeather: { id: 'kiteFeather', nameKo: '솔개 꽁지깃', kind: 'material', stackable: true, sell: 14, descKo: '바람이 없어도 한쪽으로 돈다. 방향을 잡던 깃이다.', canon: false },
  snakeSkin: { id: 'snakeSkin', nameKo: '덩굴무늬 허물', kind: 'material', stackable: true, sell: 16, descKo: '젖어도 늘어나지 않는 긴 허물. 잎맥 같은 무늬가 있다.', canon: false },
  mantisScythe: { id: 'mantisScythe', nameKo: '사마귀 낫다리', kind: 'material', stackable: true, sell: 15, descKo: '안쪽에 잔 톱니가 선 굽은 다리. 베인 풀 냄새가 난다.', canon: false },
  porcupineQuill: { id: 'porcupineQuill', nameKo: '호저 가시', kind: 'material', stackable: true, sell: 21, descKo: '속이 비어 가볍고, 끝은 바늘보다 단단하다.', canon: false },
  oreShard: { id: 'oreShard', nameKo: '검은 광석 조각', kind: 'material', stackable: true, sell: 36, descKo: '미궁의 벽과 같은 색을 띤 무거운 조각.', canon: false },
  riverTrout: { id: 'riverTrout', nameKo: '강송어', kind: 'material', stackable: true, sell: 5, descKo: '소금구이와 차우더의 재료.', canon: false },
  silverChar: { id: 'silverChar', nameKo: '은빛 곤들매기', kind: 'material', stackable: true, sell: 15, descKo: '귀환 전골의 재료.', canon: false },
  rye: { id: 'rye', nameKo: '흑맥', kind: 'material', stackable: true, sell: 3, descKo: '텃밭에서 거둔 검은 알곡. 빵을 굽거나 밑밥으로 쓴다.', canon: false },
  fieldPotato: { id: 'fieldPotato', nameKo: '들감자', kind: 'material', stackable: true, sell: 6, descKo: '텃밭에서 캔 감자. 조리거나 미끼로 쓴다.', canon: false },
  calmLeaf: { id: 'calmLeaf', nameKo: '달맞이잎', kind: 'material', stackable: true, sell: 11, descKo: '밤에 펴지는 잎. 말려서 차를 달인다.', canon: false },
  cream: { id: 'cream', nameKo: '크림', kind: 'consumable', stackable: true, sell: 4, descKo: '작은 단지에 담긴 크림. 요리를 배우면 검은 빵에 발라 먹을 수 있다.', canon: true, canonRef: ['C34'] },
  ...UPPER_ITEMS,
};

for (const { id, name, relief } of MEALS) {
  ITEMS[id] = { id, nameKo: name, kind: 'consumable', stackable: true, sell: Math.round(relief * BALANCE.food.sellPerRelief),
    ...(id === 'blackBread' && { buy: BALANCE.food.bread }),
    descKo: `마을에서나 사냥 중 야영할 때 먹으면 스트레스 −${relief}`, ...(id === 'creamBread' || id === 'blackBread' ? { canon: true, canonRef: ['C34'] } : { canon: false }) };
}
/** The shops of the floors above, one line each: original names, attack and defence by floor (A42). */
const SHOP_LINES = [
  { floor: 2, key: 'steel', title: '스틸', armor: ['studdedCoat', '스터디드 코트', '징을 촘촘히 박은 외투.'] },
  { floor: 3, key: 'darkSteel', title: '다크 스틸', armor: ['chainCoat', '체인 코트', '사슬을 겹쳐 짠 외투.'] },
  { floor: 4, key: 'blueSteel', title: '블루 스틸', armor: ['scaleCoat', '스케일 코트', '비늘처럼 겹친 철편을 꿰맨 외투.'] },
  { floor: 5, key: 'damascus', title: '다마스쿠스', armor: ['plateCoat', '플레이트 코트', '판금을 덧댄 외투.'] },
] as const;
for (const { floor, key, title, armor: [id, nameKo, descKo] } of SHOP_LINES) {
  const price = BALANCE.gear.price[floor]!;
  for (const [ironId] of FORGE) {
    const iron = ITEMS[ironId]!, base = iron.weapon!;
    const weaponId = ironId.replace('iron', key);
    ITEMS[weaponId] = w(weaponId, iron.nameKo.replace('아이언', title), base.type, Math.round(base.atk * weaponTier(floor)), base.intervalMs, base.strengthScale,
      price.weapon, iron.descKo, { floor, level: gearLevel('weapon', floor) });
  }
  ITEMS[id] = { id, nameKo, kind: 'armor', stackable: false, buy: price.armor, sell: Math.round(price.armor * 0.3), armor: { def: armorTier(floor) },
    gear: { floor, level: gearLevel('armor', floor) }, descKo, canon: false };
}
// The weapons of single towns and of the trader on the road (A56). They fill the way from the first blade to the iron one, and
// beside a floor's common line they are another hand, not a better one: what is quicker strikes lighter, what is heavier slower.
for (const { key, title, town, floor, level, tier, price, atk, interval, strength, descKo } of TOWN_WEAPONS) {
  for (const [ironId] of FORGE) {
    const iron = ITEMS[ironId]!, base = iron.weapon!, id = ironId.replace('iron', key);
    ITEMS[id] = { ...w(id, iron.nameKo.replace('아이언', title), base.type, Math.round(base.atk * weaponTier(floor) * tier * atk), Math.round(base.intervalMs * interval / 10) * 10,
      Math.round(base.strengthScale * strength * 1000) / 1000, price, descKo, { floor, level: level ?? gearLevel('weapon', floor) }), sell: Math.round(price * 0.3), line: { town, pace: interval } };
  }
}
// Workshop lines. What they fetch at the shop is a craftsman's wage, not a share of their worth: they are made to be worn.
for (const { id, name, floor } of NEEDLE_LINES) {
  // the trail vest is what a beginner can sew before the leather coat fits
  const def = floor === 1 ? 3 : armorTier(floor, true);
  ITEMS[id] = { id, nameKo: name, kind: 'armor', stackable: false, armor: { def }, sell: 24 + 12 * floor,
    gear: { ...RECIPES.find((r) => r.id === id)!.gear! }, descKo: '재봉으로 만든 방어구.', canon: false };
}
for (const [ironId, name] of FORGE) {
  const base = ITEMS[ironId]!.weapon!;
  for (const line of FORGE_LINES) {
    if (!line.key) continue; // the first line is the iron weapon itself
    const id = line.key + ironId;
    ITEMS[id] = w(id, `${line.name} ${name}`, base.type, Math.round(base.atk * weaponTier(line.floor, true)), base.intervalMs, base.strengthScale, undefined,
      '공방에서 벼린 무기.', { floor: line.floor, level: gearLevel('weapon', line.floor) });
  }
}
// What the medicine of Horunka is repaid with (C04): the canon blade, and its like for whoever fights with something else.
// As good as anything of the first floor gets: ahead of its shop, behind the second floor's (docs/QUESTS.md).
for (const [ironId, name] of FORGE) {
  const base = ITEMS[ironId]!.weapon!, id = ironId.replace('iron', 'anneal');
  ITEMS[id] = { ...w(id, `어닐 ${base.type === 'oneHandedSword' ? '블레이드' : name}`, base.type, Math.round(base.atk * weaponTier(1, true)), base.intervalMs, base.strengthScale, undefined,
    '되풀이해 달구고 천천히 식힌 날. 같은 무게인데도 쉽게 지치지 않는다.', { floor: 1, level: gearLevel('weapon', 1) }),
    ...(base.type === 'oneHandedSword' && { canon: true, canonRef: ['C04'] }) };
}
/** The weapon of a quest's line that suits a weapon type. */
export const questWeapon = (line: string, type: WeaponType): string =>
  Object.values(ITEMS).find((i) => i.id.startsWith(line) && i.weapon?.type === type)!.id;

export function getItem(id: string): ItemDef | undefined {
  return Object.prototype.hasOwnProperty.call(ITEMS, id) ? ITEMS[id] : undefined;
}

/** How a weapon takes to the hammer (A51): starter blades least, what the shops sell more, what a smith made most. */
export function enhanceable(def: ItemDef | undefined, level = 0, used = 0): Enhanceable | null {
  if (!def?.weapon || !def.gear) return null;
  return { line: !def.buy ? 'crafted' : def.gear.level >= gearLevel('weapon', def.gear.floor) ? 'shop' : 'starter', floor: def.gear.floor, level, used };
}
/** Attack that one level adds: an even share of the way to the next weapon of its own kind. */
export function enhanceStep(def: ItemDef): number {
  const e = enhanceable(def);
  if (!e) return 0;
  const iron = shopWeapon(def.weapon!.type, 1)!.weapon!.atk;
  const next = e.line === 'starter' ? iron : Math.round(iron * weaponTier(e.floor + 1, e.line === 'crafted'));
  return (next * (def.line?.pace ?? 1) - def.weapon!.atk) * BALANCE.enhance.line[e.line].reach / enhanceTries(e.line);
}
/** A weapon as it strikes with its enhancement. */
export const enhancedWeapon = (def: ItemDef, level: number): WeaponStats =>
  level > 0 ? { ...def.weapon!, atk: Math.round((def.weapon!.atk + level * enhanceStep(def)) * 100) / 100 } : def.weapon!;

export const STARTER_WEAPON: Record<WeaponType, string> = {
  oneHandedSword: 'smallSword', rapier: 'thinRapier', dagger: 'shortDagger', mace: 'woodenMace', spear: 'shortSpear',
  greatsword: 'basicGreatsword',
  scythe: 'basicScythe',
  battleAxe: 'basicBattleAxe',
  curvedSword: 'basicCurvedSword',
  katana: 'basicKatana',
};
export const STARTER_KIT = { armor: 'clothTunic', potions: 3 } as const;

/** Every town sells what keeps one alive. */
const SUPPLIES = ['healingPotion', 'teleportCrystal', 'blackBread'];
/** What the Town of Beginnings sells to wear (original). */
const FIRST_LINE = [
  'leatherCoat',
  'smallSword', 'thinRapier', 'shortDagger', 'woodenMace', 'shortSpear',
  'basicGreatsword', 'basicScythe', 'basicBattleAxe', 'basicCurvedSword', 'basicKatana',
  ...FORGE.map(([id]) => id),
];
/** What the shops of one floor sell: supplies, and the gear of that floor and no other (A42, A43). */
export const shopStock = (floor: number): string[] => [
  ...SUPPLIES, ...(floor === 1 ? FIRST_LINE : Object.values(ITEMS).filter((i) => i.buy && !i.line && i.gear?.floor === floor).map((i) => i.id)),
];
/** What the smith of this town makes and no other shop has. */
export const townWeapons = (town: string): string[] => Object.values(ITEMS).filter((i) => i.line?.town === town).map((i) => i.id);
/** What the trader on this floor's roads may carry. */
export const roadWeapons = (floor: number): string[] => Object.values(ITEMS).filter((i) => i.line?.town === null && i.gear!.floor === floor).map((i) => i.id);
/** The weapon of this type that a floor's shop sells: the measure of what one needs there. */
export const shopWeapon = (type: WeaponType, floor: number): ItemDef | undefined =>
  Object.values(ITEMS).find((i) => i.buy && !i.line && i.weapon?.type === type && i.gear!.floor === floor && i.gear!.level > 1);
