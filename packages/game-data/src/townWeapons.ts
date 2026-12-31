import { BALANCE } from './balance.ts';
import { weaponTier } from './gear.ts';

export interface TownWeaponLine {
  key: string; title: string;
  /** null: the trader on the road has it, wherever that is */
  town: string | null;
  floor: number;
  /** absent: the level of the floor's common line */
  level?: number;
  /** against the floor's common weapon */
  tier: number; price: number;
  /** how it strikes, how long it takes over it, and what strength adds */
  atk: number; interval: number; strength: number;
  descKo: string;
}

/** Quick: more blows, each lighter. Heavy: fewer, each harder, and strength tells more. */
const QUICK = { atk: 0.92, interval: 0.9, strength: 1 }, HEAVY = { atk: 1.12, interval: 1.12, strength: 1.2 };
/** Below the iron line there was nothing between level 1 and 5. These cost less, take less, and are left behind for it. */
const EARLY = { floor: 1, level: 3, tier: 0.875 };
const price = (floor: number, share: number) => Math.round(BALANCE.gear.price[floor]!.weapon * share / 10) * 10;

/** Every town with a smith of its own (A56). Original names and numbers. */
export const TOWN_WEAPONS: readonly TownWeaponLine[] = [
  { ...EARLY, ...QUICK, key: 'grove', title: '숲지기의', town: 'f1-horunka', price: price(1, 0.42), descKo: '숲에서 가지를 치며 다듬은 날. 가볍고 빠르지만 한 번의 힘은 덜하다.' },
  { ...EARLY, atk: 1.04, interval: 1, strength: 0.6, key: 'gale', title: '바람받이', town: 'f1-razel', price: price(1, 0.36), descKo: '힘이 약해도 제 몫을 하는 날. 힘을 키워도 크게 달라지지 않는다.' },
  { ...EARLY, ...HEAVY, key: 'quarry', title: '채석장의', town: 'f1-medai', price: price(1, 0.44), descKo: '돌을 깨던 쇠로 만든 날. 느리지만 한 번이 무겁다.' },
  { floor: 1, tier: 1, ...QUICK, key: 'tide', title: '물때의', town: 'f1-reed-ferry', price: price(1, 1.05), descKo: '흔들리는 배 위에서 쓰는 날. 휘두르고 거두는 것이 한 동작이다.' },
  { floor: 1, tier: 1, ...HEAVY, key: 'delver', title: '갱부의', town: 'f1-lamp-dell', price: price(1, 1.05), descKo: '갱도에서 바위와 함께 닳은 날. 무게가 스스로 일을 한다.' },
  { floor: 1, tier: 1.06, atk: 1, interval: 1, strength: 1, key: 'mill', title: '풍차지기의', town: 'f1-tolbana', price: price(1, 1.4), descKo: '미궁에 들어갈 사람을 위해 하나씩 벼린 날. 1층 상점의 무기 가운데 가장 낫다.' },
  { floor: 2, tier: 1, ...QUICK, key: 'drover', title: '목동의', town: 'f2-marome', price: price(2, 1.05), descKo: '소 떼 사이에서 쓰던 가벼운 날.' },
  { floor: 2, tier: 1, atk: 1.04, interval: 1, strength: 0.6, key: 'cellar', title: '굴지기의', town: 'f2-white-hollow', price: price(2, 1), descKo: '치즈를 자르던 얇은 날. 힘이 약해도 제 몫을 하고, 힘을 키워도 크게 달라지지 않는다.' },
  { floor: 2, tier: 1, ...HEAVY, key: 'bell', title: '종장이의', town: 'f2-taran', price: price(2, 1.05), descKo: '종을 부어 만들고 남은 쇠로 벼린 무거운 날.' },
  { floor: 3, tier: 1, ...HEAVY, key: 'kiln', title: '숯장이의', town: 'f3-kiln-hollow', price: price(3, 1.05), descKo: '사흘 타는 불에 달군 날. 식는 데 하루가 걸려 그만큼 무겁다.' },
  { floor: 3, tier: 1, ...QUICK, key: 'rope', title: '줄잡이의', town: 'f3-dessel', price: price(3, 1.05), descKo: '한 손에 밧줄을 쥔 채 휘두르는 날. 짧게 치고 곧 거둔다.' },
  { floor: 4, tier: 1, ...HEAVY, key: 'sluice', title: '수문지기의', town: 'f4-sluice-dell', price: price(4, 1.05), descKo: '수문 바퀴를 돌리던 쇠막대로 만든 날. 물을 이긴 무게다.' },
  { floor: 4, tier: 1, ...QUICK, key: 'skiff', title: '뱃사공의', town: 'f4-usco', price: price(4, 1.05), descKo: '노를 젓듯이 쓰는 날. 밀고 당기는 사이에 쉬는 때가 없다.' },
  { floor: 5, tier: 1, ...HEAVY, key: 'mason', title: '돌담장이의', town: 'f5-moss-wall', price: price(5, 1.05), descKo: '돌을 쪼개던 날. 한 번에 갈라지지 않으면 두 번도 소용없다고 한다.' },
  { floor: 5, tier: 1, ...QUICK, key: 'spiral', title: '돌림계단의', town: 'f5-mananarena', price: price(5, 1.05), descKo: '좁은 돌림계단에서 쓰는 날. 크게 휘두를 자리가 없어 짧고 빠르다.' },
  // the trader's: between what a floor's shop sells and what its smiths make, and dear
  ...(['길손의', '고갯길의', '안개길의', '물길의', '잿길의'] as const).map((title, i) => {
    const floor = i + 1;
    return { floor, tier: (1 + weaponTier(floor, true) / weaponTier(floor)) / 2, atk: 1, interval: 1, strength: 1, key: `road${floor}`, title, town: null, price: price(floor, BALANCE.world.caravan.weapons),
      descKo: '상단이 어느 마을의 것인지 모르고 싣고 다니는 날.' };
  }),
];
