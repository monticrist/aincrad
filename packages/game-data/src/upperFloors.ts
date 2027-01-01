import type { AttackPattern, AttackProfile } from './attacks.ts';
import { BALANCE, MONSTER_DEARER } from './balance.ts';
import type { FloorDef, HuntingAreaDef } from './floors.ts';
import type { ItemDef } from './items.ts';
import type { MonsterAbility, MonsterBody, MonsterDef, MonsterSprite, MonsterStats, MoveTiming } from './monsters.ts';

// See docs/floors-2-5.md. All layouts, timings, ratings and loot tables are adaptations.
export const UPPER_FLOORS: Record<number, FloorDef> = {};
export const UPPER_AREAS: Record<string, HuntingAreaDef> = {};
export const UPPER_MONSTERS: Record<string, MonsterDef> = {};
export const UPPER_ITEMS: Record<string, ItemDef> = {};

function ratings(quickness: number, footwork: number, precision: number, deception: number, poise: number, pressure: number): MonsterStats {
  return { quickness, footwork, precision, deception, poise, pressure };
}

/** What a move has besides: an effect, by its name alone, or whatever is not as its wind-up and the kind of its attack would have it (A89). */
type Besides = MonsterAbility['fieldEffect'] | (Partial<Omit<MonsterAbility, 'timing'>> & Partial<MoveTiming>);
function move(id: string, nameKo: string, pattern: AttackPattern | null, windupMs: number, power: number,
  factKo: string, besides?: Besides): MonsterAbility {
  const { breakable = windupMs >= 850, recoverMs = Math.round(windupMs * 0.8), ...own } = typeof besides === 'object' ? besides : { fieldEffect: besides };
  return {
    id, kind: id === 'heavyCleave' || id === 'charge' || id === 'acidSpit' ? id : 'fieldMove',
    nameKo, factKo, attack: pattern && { pattern, weapon: null }, power, chance: 0.36, telegraphed: true,
    timing: { windupMs, recoverMs, breakable },
    unblockable: pattern === 'spray', ...own,
  };
}

/** What a look of its own is underneath: cattle are beasts like the boars to whoever has learned to fight one, and look like what they are. */
const BODY_OF: Partial<Record<MonsterSprite, MonsterBody>> = {
  cattle: 'beast', buffalo: 'beast', fightingBull: 'beast', bullman: 'humanoid', bullguard: 'humanoid', ringer: 'humanoid', drover: 'humanoid', netter: 'humanoid',
  gladiator: 'humanoid', sneak: 'humanoid', ox: 'beast', jackal: 'canine', cork: 'plant', paleWasp: 'insect', spotted: 'insect', gadfly: 'insect', longhorn: 'beetle', bronzeBird: 'bird', mould: 'slime',
  antelope: 'goat', dungBeetle: 'beetle', vulture: 'bird', lynx: 'beast', bullfrog: 'worm', raccoonDog: 'canine', magpie: 'bird', wildAss: 'beast',
};
function species(floor: number, id: string, nameKo: string, look: MonsterSprite, role: MonsterDef['role'],
  stats: MonsterStats, hp: number, atk: number, def: number, intervalMs: number,
  pattern: AttackPattern, weapon: AttackProfile['weapon'], affinity: MonsterDef['affinity'],
  ability: MonsterAbility, material: string, hintKo?: string, own: Partial<MonsterDef> = {}) {
  const itemId = id + 'Material';
  UPPER_ITEMS[itemId] = { id: itemId, nameKo: material, kind: 'material', stackable: true, sell: 4 + floor * 2,
    descKo: nameKo + '에게서 얻은 소재.', canon: false };
  // authored against first-floor gear; met in the gear of their own floor (A42). XP keeps to the authored size.
  const { weaponPerFloor, armorPerFloor, monsterHp, monsterAtk, monsterCol } = BALANCE.gear, above = floor - 1;
  UPPER_MONSTERS[id] = {
    id, nameKo, sprite: BODY_OF[look] ?? look as MonsterBody, ...(BODY_OF[look] && { art: look }), role, stats, def, intervalMs, level: floor, nativeFloor: floor, hintKo,
    hp: Math.round(hp * (1 + weaponPerFloor * above * monsterHp)), atk: atk + Math.round(armorPerFloor * above * monsterAtk),
    evasion: 0.02, pursuit: stats.footwork / 65, xp: Math.round(hp * 0.35),
    col: monsterCol[floor]!.map((n) => Math.round(n * (MONSTER_DEARER[id] ?? 1))) as [number, number],
    drops: [{ itemId, chance: 0.3 }], attack: { pattern, weapon }, affinity,
    timing: { windupMs: Math.round(intervalMs / 5), recoverMs: 400, breakable: false },
    abilities: [ability], canon: false, ...own,
  };
}

species(2, 'tremblingCow', '트렘블링 카우', 'cattle', 'charger', ratings(5,4,4,2,7,7), 55,23,1,2450,
  'strike', null, { thrust: 1.2 }, move('charge','짧은 들이받기','charge',1150,1.45,'앞발로 땅을 긁고 직선으로 달린다. 준비 중 소드 스킬로 끊을 수 있다.'), '사바나 우유');
species(2, 'tremblingOx', '트렘블링 옥스', 'ox', 'charger', ratings(6,3,5,2,11,13), 82,28,2,2650,
  'thrust', null, { thrust: 0.85, slash: 1.2 }, move('charge','뿔 쓸어올리기','charge',1450,1.85,'양 뿔을 지면에 대고 가속한다. 비켜서면 멈추지 못하고 지나쳐 달려가, 돌아설 때까지 옆구리가 빈다. 준비가 길어 소드 스킬로 끊을 수도 있다.', { manner: 'past' }), '질긴 황소 고기');
species(2, 'redSpottedBeetle', '레드 스포티드 비틀', 'spotted', 'bulwark', ratings(4,4,5,3,14,7), 72,25,3,2400,
  'bite','fangs',{ slash: 0.7, strike: 1.45 }, move('shellRam','등딱지 밀기','strike',1100,1.4,'머리를 등딱지 아래로 숨기고 민다. 숨긴 동안은 쳐도 절반만 들어가고 끊기지 않는다. 밀고 나면 머리를 다시 내미느라 크게 빈다. 타격으로 갑각을 깨뜨리기 좋다.', { manner: 'bristle', seenAs: 'rush', breakable: false, recoverMs: 1300 }), '붉은 반점 갑각',
  '머리를 등딱지 아래로 숨기면 손을 멈추세요. 밀고 나서 머리를 내미는 동안 치세요.', { hintAt: 'ability:shellRam' });
species(2, 'windWasp', '윈드 와스프', 'paleWasp', 'stinger', ratings(14,12,10,5,2,4), 42,22,0,1750,
  'thrust',null,{ thrust: 1.4 }, move('dive','역풍 급강하','thrust',650,1.4,'날갯소리가 끊기자마자 급강하한다. 짧은 준비 동작은 끊을 수 없다.'), '바람벌의 날개');

// the forest terraces under the city, the gorge and the foot of the tower (A54)
species(2, 'ledgeJackal', '벼랑 승냥이', 'jackal', 'skirmisher', ratings(10,11,6,7,4,6), 50,22,1,1800,
  'bite','fangs',{ sweep: 1.35, thrust: 0.9 }, move('flank','벼랑 타기','bite',600,1.35,'한 단 위의 바위로 올라섰다가 옆에서 뛰어내린다. 준비가 짧아 끊을 수 없지만 휩쓸기에 걸리기 쉽다.'), '승냥이 꼬리털');
species(2, 'corkVine', '코르크 덩굴', 'cork', 'sprayer', ratings(4,1,8,9,9,5), 74,23,2,2450,
  'strike','vine',{ slash: 1.35, strike: 0.75 }, move('acidSpit','껍질 가루','spray',950,1.2,'껍질을 터뜨려 가루를 뿌린다. 가루는 가드를 통과한다. 기술 추론 후 회피 위주로 싸우면 가루의 피해가 절반이 된다.','foam'), '코르크 껍질','두드리면 튕깁니다. 줄기를 베고, 가루가 날리면 막지 말고 비키세요.');
species(2, 'hornDrover', '뿔몰이', 'drover', 'charger', ratings(8,7,7,6,10,10), 78,26,2,2350,
  'thrust',null,{ slash: 1.25, sweep: 1.1, thrust: 0.85 }, move('charge','숙인 뿔 돌진','charge',800,1.5,'뿔을 숙이자마자 한 줄로 달린다. 준비가 짧아 끊을 수 없다. 비켜서면 그대로 지나쳐 가고, 돌아설 때까지 옆구리가 빈다.', { manner: 'past' }), '몰이꾼의 채찍끈');
species(2, 'lesserTaurusStriker', '레서 토러스 스트라이커', 'bullman', 'bruiser', ratings(6,5,8,6,13,14), 94,29,3,2600,
  'strike',null,{ slash: 1.25, thrust: 1.1, strike: 0.8 }, move('heavyCleave','쌍수 내려찍기','slam',1250,1.8,'두 손으로 망치를 머리 위까지 들었다가 내려찍는다. 긴 준비 중에 소드 스킬을 맞히면 끊긴다.'), '짧은 뿔 조각','망치가 머리 위로 올라가면 소드 스킬로 끊으세요.');
species(2, 'taurusRingHurler', '토러스 링헐러', 'ringer', 'stinger', ratings(8,6,14,8,6,9), 66,25,1,2200,
  'strike',null,{ thrust: 1.3, charge: 1.2, slash: 0.9 }, move('ringThrow','고리 던지기','strike',800,1.5,'고리를 머리 위로 한 바퀴 돌리다가 던진다. 준비가 짧아 끊을 수 없지만, 던진 뒤에는 한동안 빈손이다. 막거나 쳐낸 고리는 던진 쪽으로 되돌아간다.', { manner: 'thrown' }), '투척 고리',
  '쳐낸 고리는 던진 쪽으로 되돌아갑니다. 방어 위주로 서거나, 빈손일 때 찌르기로 거리를 지우세요.', { hintAt: 'ability:ringThrow' });
species(2, 'taurusIronGuard', '토러스 아이언가드', 'bullguard', 'bulwark', ratings(5,4,8,3,17,9), 68,25,3,2500,
  'slash','blade',{ strike: 1.45, slam: 1.2, slash: 0.75 }, move('shove','철갑 밀치기','strike',950,1.4,'철갑을 앞으로 세운 뒤 어깨로 민다. 준비 중에 소드 스킬로 끊을 수 있다.'), '녹슨 철갑 조각',
  '철갑을 보고 치면 반만 들어갑니다. 동료와 함께 옆에서 치거나, 밀치려고 어깨를 트는 동안 치세요.', { hintAt: 'ability:ironFront', xp: 32,
    front: { id: 'ironFront', nameKo: '앞판 철갑', chance: 0.5, factKo: '앞에서 치면 절반만 들어간다. 쇠를 댄 데가 앞쪽뿐이라, 곁에 선 사람은 막지 못한다. 어깨로 밀치려고 몸을 틀 때와 균형을 잃었을 때는 앞에서도 제대로 들어간다.' } });

// the wet pasture, the white caves, the top of the table mountain and the arena (A75)
species(2, 'cattleGadfly', '쇠등에', 'gadfly', 'skirmisher', ratings(13,14,8,8,2,6), 46,22,0,1750,
  'bite','fangs',{ sweep: 1.35, thrust: 0.9 }, move('latch','등에 달라붙기','bite',750,0.6,'소리 없이 뒤로 돌아 등에 붙어 세 번 문다. 막을 수 없고, 한번 붙으면 다 물 때까지 떨어지지 않는다. 붙기 직전에 날갯소리가 뚝 그치는데, 그때 비켜서면 빈 데를 문다.', { manner: 'grip', blows: 3, seenAs: 'cling', unblockable: true }), '비치는 날개',
  '날갯소리가 뚝 그치면 등 뒤에 와 있습니다. 회피 위주로 그 자리를 비우세요.', { hintAt: 'ability:latch' });
species(2, 'mireBuffalo', '진흙 물소', 'buffalo', 'bruiser', ratings(4,3,5,3,15,13), 90,27,3,2700,
  'strike',null,{ slash: 1.2, thrust: 1.1, strike: 0.8 }, move('heavyCleave','진흙째 뒤엎기','slam',1400,1.75,'앞발을 빼 들고 진흙째 뒤엎는다. 옆으로 비켜도 진흙이 덮쳐 피하기 어렵다. 막거나 쳐내면 그 자리에서 멎는다. 긴 준비 중에 소드 스킬을 맞히면 끊긴다.', { manner: 'wide', seenAs: 'slam' }), '넓은 뿔테','앞발이 진흙에서 빠지면 곧 뒤엎습니다. 비킬 데가 없으니 방어 위주로 받아 내거나, 그 전에 끊으세요.');
species(2, 'backStepper', '뒷걸음꾼', 'sneak', 'skirmisher', ratings(12,13,9,15,4,6), 64,24,1,1950,
  'slash','blade',{ sweep: 1.3, charge: 1.15, thrust: 0.9 }, move('snatch','뒤로 낚아채기','strike',650,0.9,'등을 보이고 걸어 들어와 주머니를 잡아채고 간다. 가드 없이 맞으면 이 개체의 콜 보상이 절반이 된다. 기술 추론 후 방어 위주로 싸우면 지킬 수 있다.','snatch'), '거꾸로 댄 신발창');
species(2, 'rindMold', '굴 곰팡이', 'mould', 'sprayer', ratings(2,2,8,10,11,6), 78,24,2,2500,
  'strike',null,{ slash: 1.3, sweep: 1.1, strike: 0.75 }, move('acidSpit','포자 터뜨리기','spray',1800,1.25,'겉이 하얗게 부푼 채로 가만히 있다가, 가까이에서 소드 스킬을 쓰면 그 바람에 터진다. 건드리지 않으면 한참 뒤에야 저절로 터진다. 포자는 가드를 통과한다. 기술 추론 후 회피 위주로 싸우면 포자의 피해가 절반이 된다.', { manner: 'lurk', seenAs: 'burst', fieldEffect: 'foam', breakable: false, recoverMs: 1000 }), '하얀 껍질','겉이 부풀면 소드 스킬을 멈추세요. 크게 움직이지 않으면 늦게, 뻔히 보이게 터집니다.');
species(2, 'bronzeQuill', '청동깃새', 'bronzeBird', 'stinger', ratings(13,10,14,6,6,9), 66,26,2,2050,
  'thrust',null,{ strike: 1.3, thrust: 1.15, slash: 0.85 }, move('quillRain','깃 쏟기','sweep',950,1.5,'날개를 활짝 펴고 쇠로 된 깃을 비처럼 쏟는다. 펴는 동안 소드 스킬로 끊을 수 있고, 쏟은 뒤에는 한동안 날지 못한다.'), '청동 깃','날개를 활짝 펴면 깃이 쏟아집니다. 그 전에 끊으세요.');
species(2, 'skyOx', '고원 하늘소', 'longhorn', 'bulwark', ratings(6,5,8,4,16,11), 92,25,4,2500,
  'bite','fangs',{ strike: 1.45, slam: 1.2, slash: 0.7 }, move('shellRam','더듬이 걸기','strike',900,1.45,'긴 더듬이로 발목을 걸고 등딱지로 민다. 준비 중에 소드 스킬로 끊을 수 있다. 베기는 등딱지에서 미끄러진다.'), '마디진 더듬이');
species(2, 'netFighter', '그물잡이', 'netter', 'stinger', ratings(11,10,13,10,6,8), 74,26,1,2150,
  'thrust',null,{ thrust: 1.3, sweep: 1.15, slam: 0.85 }, move('netCast','그물 던지기','spray',950,0.75,'그물을 머리 위로 돌리다 덮어씌운다. 막을 수 없고 다음 행동이 늦어진다. 이 기술을 추론한 뒤 찌르기를 적중시키면 그물을 쥔 손이 풀려, 해당 개체는 더 던지지 못한다.','web'), '해진 그물','그물이 돌기 시작하면 손을 노려 찌르세요.');
species(2, 'hornMask', '소머리 검투사', 'gladiator', 'bruiser', ratings(8,8,10,9,13,14), 96,29,3,2550,
  'slash','blade',{ thrust: 1.25, strike: 1.1, slash: 0.8 }, move('heavyCleave','관중을 향한 일격','slam',1500,1.8,'무기를 높이 든 채 빈 관중석을 한 바퀴 돌아본다. 지금이다 싶을 때는 오지 않고, 다 돌아본 뒤에 내려친다. 이 버릇을 추론하고 나면 보고 피할 수 있다. 긴 준비 중에 소드 스킬을 맞히면 끊긴다.', { manner: 'late' }), '금 간 뿔 가면','관중석을 다 돌아본 뒤에 내려칩니다. 한 박자 기다렸다 비키거나, 돌아보는 동안 소드 스킬로 끊으세요.');
species(2, 'arenaBull', '모래판 싸움소', 'fightingBull', 'charger', ratings(9,7,6,4,12,15), 88,28,2,2450,
  'thrust',null,{ slash: 1.25, sweep: 1.1, thrust: 0.85 }, move('charge','모래판 돌진','charge',1700,1.65,'옆모습을 보이며 서서 움직이는 것을 기다린다. 소드 스킬처럼 크게 움직이면 그 순간에 달려든다. 아무도 크게 움직이지 않으면 한참 만에 뻔히 보이게 달려오고, 벽에 부딪혀 긴 빈틈이 생긴다.', { manner: 'lurk', seenAs: 'bide', breakable: false }), '붉은 천 조각',
  '빛깔이 아니라 움직임을 보고 달려듭니다. 옆모습을 보이며 서 있는 동안은 소드 스킬을 아끼세요.');

/* ---- the eight that make the grounds of floor 2 differ (A89, C50): ours. Floor 1's ask how a blow is met, these when a Sword Skill is
   used. Each is met on one ground only. Three of the older ones ask for the same again on harder ground: the mould and the bull of the
   arena for what the lynx teaches, the drover for what the ox does. */
species(2, 'springAntelope', '껑충영양', 'antelope', 'skirmisher', ratings(13,15,5,6,3,3), 54,20,0,2150,
  'thrust',null,{ sweep: 1.25, charge: 1.2, strike: 0.9 }, move('springAway','껑충 달아나기',null,1300,0,'크게 다치면 제자리에서 몇 번 껑충껑충 뛰어오르다가 달아난다. 달아나면 아무것도 남지 않는다. 뛰는 동안 소드 스킬을 맞히면 달아나지 못하고 비틀거린다. 우두머리는 무리를 두고 달아나지 않는다.', { manner: 'flight', chance: 1, limit: 2 }), '속 빈 뿔',
  '껑충껑충 뛰기 시작하면 달아나려는 것입니다. 소드 스킬을 아끼지 말고 그때 맞혀 붙드세요.', { hintAt: 'ability:springAway', canonRef: ['C50'] });
species(2, 'dungRoller', '경단쇠똥구리', 'dungBeetle', 'bruiser', ratings(5,5,5,3,13,9), 60,20,2,2500,
  'strike',null,{ strike: 1.4, slam: 1.2, slash: 0.75 }, move('rollBall','경단 굴리기','charge',1050,0.9,'물구나무를 서서 뒷다리로 경단을 굴려 밀어붙인다. 한 번 구를 때마다 경단이 커져, 갈수록 아프다. 굴리기 전에 소드 스킬로 끊으면 경단이 부서져 처음부터 다시 빚는다.', { manner: 'grow', chance: 0.6 }), '마른 경단',
  '경단은 구를수록 커집니다. 소드 스킬을 아끼지 말고 빨리 끝내거나, 끊어서 부수세요.', { hintAt: 'ability:rollBall', canonRef: ['C50'] });
species(2, 'helmBreaker', '투구깨기수리', 'vulture', 'stinger', ratings(8,12,12,7,3,6), 50,22,0,2300,
  'thrust',null,{ thrust: 1.3, sweep: 1.1, slam: 0.8 }, move('boneDrop','뼈 떨구기','slam',1500,1.45,'머리 위로 높이 떠올라 뼈를 떨어뜨린다. 투구를 바위로 아는 모양이다. 떠 있는 동안은 닿지 않고, 떨어지는 뼈는 막을 수 없다. 떨군 뒤에는 깨진 뼈를 주우러 내려앉아 크게 빈다.', { manner: 'aloft', seenAs: 'drop', unblockable: true, breakable: false, recoverMs: 1500 }), '골수 찬 뼈',
  '그림자가 발밑에 들어오면 막지 말고 비키세요. 깨진 뼈를 주우러 내려앉을 때가 가장 큰 빈틈입니다.', { hintAt: 'ability:boneDrop', canonRef: ['C50'] });
species(2, 'creviceLynx', '틈새살쾡이', 'lynx', 'skirmisher', ratings(14,11,9,15,3,7), 52,22,0,1950,
  'slash',null,{ sweep: 1.3, slash: 1.1, charge: 0.85 }, move('creviceLeap','틈새 덮치기','bite',1700,1.6,'바위틈에 납작 엎드려 꼬리 끝만 까딱이며 기다린다. 소드 스킬을 쓰느라 몸이 묶이는 그 순간에 덮친다. 그런 틈을 주지 않으면 기다리다 못해 뻔히 보이게 뛰어나온다.', { manner: 'lurk', chance: 0.45, breakable: false, recoverMs: 1200 }), '귀 끝 털',
  '엎드려 꼬리를 까딱이면 소드 스킬을 멈추세요. 틈을 주지 않으면 제풀에 뛰어나오고, 그때는 보고 피할 수 있습니다.', { hintAt: 'ability:creviceLeap', canonRef: ['C50'] });
species(2, 'bellowFrog', '황소개구리', 'bullfrog', 'commander', ratings(7,4,6,11,8,5), 58,23,1,2250,
  'strike',null,{ slash: 1.3, thrust: 1.1, strike: 0.7 }, move('cowCall','소 울음소리',null,1400,0,'목주머니를 부풀려 소처럼 운다. 다 울고 나면 제 새끼가 우는 줄 안 암소가 싸움에 끼어든다. 부푸는 동안 소드 스킬을 맞히면 끊긴다. 우유가 필요한 사람은 일부러 울게 두기도 한다.', { kind: 'packHowl', calls: 'tremblingCow', limit: 2, chance: 0.3, recoverMs: 900 }), '울음주머니',
  '목이 부풀면 암소를 부르려는 것입니다. 다 울기 전에 소드 스킬로 끊으세요. 우유가 필요하면 울게 두어도 됩니다.', { hintAt: 'ability:cowCall', canonRef: ['C50'] });
species(2, 'slyRaccoonDog', '능청너구리', 'raccoonDog', 'skirmisher', ratings(8,9,5,17,5,3), 54,24,1,1900,
  'bite','fangs',{ charge: 1.25, slash: 1.15, sweep: 0.9 }, move('playDead','죽은 척',null,2800,0,'마지막 일격을 맞으면 벌렁 누워 죽은 척한다. 이 세계에서 죽은 것은 부서져 사라진다. 몸이 그대로 있으면 살아 있는 것이다. 속아서 무기를 내리면 그 틈에 달아나고, 아무것도 남지 않는다.', { manner: 'feign', chance: 0.5, breakable: false }), '팽팽한 뱃가죽',
  '쓰러졌는데 부서지지 않으면 죽은 것이 아닙니다. 한 번 더 치세요.', { hintAt: 'ability:playDead', canonRef: ['C50'] });
species(2, 'keenMagpie', '눈썰미까치', 'magpie', 'stinger', ratings(12,12,13,9,2,3), 48,23,0,1750,
  'strike',null,{ sweep: 1.3, thrust: 1.15, slam: 0.75 }, move('eyePeck','눈 쪼기','thrust',600,1.35,'고개를 한 번 갸웃하고는 곧바로 눈을 쫀다. 준비가 짧아 끊을 수 없다.'), '둥지에 있던 쇠붙이',
  '가장 손에 익은 소드 스킬은 이미 읽혔습니다. 덜 쓰던 기술로 바꾸거나 동료에게 맡기세요.', { hintAt: 'ability:keenEye', canonRef: ['C50'],
    keen: { id: 'keenEye', nameKo: '눈썰미', chance: 0.5, factKo: '사람을 하나하나 알아보고, 누가 어떤 소드 스킬을 가장 많이 쓰는지도 기억한다. 그 기술은 훤히 읽고 비켜선다. 손에 덜 익은 기술은 처음 보는 것처럼 맞고, 낯선 동료의 기술도 그렇다.' } });
species(2, 'stoneKicker', '뒷발질나귀', 'wildAss', 'bruiser', ratings(9,8,7,4,10,11), 74,25,1,2300,
  'bite',null,{ slash: 1.25, thrust: 1.1, strike: 0.85 }, move('backKick','뒷발질 세 번','strike',900,0.65,'등을 돌리고 뒷발로 돌을 세 번 걷어찬다. 하나를 피해도 다음이 온다. 한 번 막아 내면 그대로 나머지도 막는다. 차는 도중에 소드 스킬로 끊으면 나머지는 오지 않는다.', { manner: 'flurry', blows: 3, seenAs: 'kick', recoverMs: 1000 }), '닳은 발굽',
  '등을 돌리면 달아나는 것이 아니라 차려는 것입니다. 방어 위주로 세 번을 다 받아 낸 뒤에 치세요.', { hintAt: 'ability:backKick', canonRef: ['C50'] });
/** what they leave, as it lies in the hand */
for (const [id, descKo] of Object.entries({
  springAntelope: '속이 비어 가볍다. 불면 멀리까지 낮은 소리가 난다.',
  dungRoller: '풀 냄새가 나는 둥근 덩이. 불을 붙이면 아주 천천히 탄다.',
  helmBreaker: '높은 데서 떨어져 금이 갔다. 그 틈으로 골수가 비친다.',
  creviceLynx: '귀 끝에 곤두서 있던 검은 털. 물에 적시면 바늘처럼 모인다.',
  bellowFrog: '불룩하게 부푸는 얇은 주머니. 물을 담아도 새지 않는다.',
  slyRaccoonDog: '두드리면 통통 울린다. 본래 주인도 가끔 두드렸다고 한다.',
  keenMagpie: '버클과 고리와 단추. 모두 누가 밖에서 흘린 것이다.',
  stoneKicker: '돌을 차느라 반들반들하게 닳았다. 오래 고면 풀이 된다.',
})) UPPER_ITEMS[id + 'Material']!.descKo = descKo;

species(3, 'treantSapling', '트렌트 새플링', 'plant', 'bruiser', ratings(5,2,6,13,8,7), 73,25,1,2450,
  'sweep','vine',{ slash: 1.35 }, move('heavyCleave','뒤집힌 가지','slam',1050,1.55,'앞뒤가 바뀌며 뒤쪽 가지가 떨어진다. 베기로 가지를 자르기 쉽다.'), '뒤틀린 어린 가지','몸통이 돌아갈 때 내려찍기를 끊으세요.');
species(3, 'roaringWolf', '로어링 울프', 'canine', 'skirmisher', ratings(11,13,7,9,5,8), 58,24,1,1850,
  'bite','fangs',{ sweep: 1.35 }, move('flank','측면 물어뜯기','bite',550,1.35,'한쪽에서 짖고 반대편으로 파고든다. 휩쓸기로 이동 경로를 덮기 좋다.'), '울림 송곳니');
species(3, 'thicketSpider', '시켓 스파이더', 'insect', 'skirmisher', ratings(9,10,11,8,4,5), 64,24,1,2150,
  'bite','fangs',{ sweep: 1.25, thrust: 1.15 }, move('web','포획 그물','spray',950,0.75,'방어를 뚫고 다음 행동을 늦춘다. 이 기술을 추론한 뒤 찌르기를 적중시키면 해당 개체의 실샘을 봉쇄한다.','web'), '끈끈한 거미실');
species(3, 'elderTreant', '엘더 트렌트', 'plant', 'bruiser', ratings(3,1,6,7,15,14), 96,30,2,2800,
  'strike','vine',{ slash: 1.35, thrust: 0.8 }, move('heavyCleave','뿌리 파도','sweep',1500,1.9,'뿌리가 지면을 가르며 솟는다. 긴 준비 중에 소드 스킬을 맞히면 끊긴다.'), '고목의 심재','뿌리가 부풀 때 소드 스킬로 끊으세요.');

// the ridge above the fog, the marsh it comes out of and the foot of the tower (A59)
species(3, 'bighornGoat', '큰뿔 숫염소', 'beast', 'bruiser', ratings(9,7,6,4,10,12), 80,27,2,2350,
  'strike', null, { thrust: 1.25, strike: 0.8 }, move('heavyCleave','곧추 찍기','slam',1100,1.65,'뒷다리로 곧추섰다가 뿔째 내려찍는다. 서 있는 동안 배가 비어, 그때 소드 스킬을 맞히면 끊긴다.'), '굽은 큰뿔','곧추서면 비어 있는 배를 찌르세요.');
species(3, 'kopisSpider', '코피스 스파이더', 'insect', 'skirmisher', ratings(12,12,8,9,4,6), 64,25,1,1950,
  'slash','fangs',{ sweep: 1.3, thrust: 1.1 }, move('sideWeb','옆실 감기','spray',900,0.75,'옆으로 돌며 실을 감아 다음 행동을 늦춘다. 이 기술을 추론한 뒤 찌르기를 적중시키면 해당 개체의 실샘을 봉쇄한다.','web'), '굽은 다리 날');
species(3, 'fogBellow', '안개 풀무꽃', 'plant', 'sprayer', ratings(3,1,9,11,7,6), 78,25,1,2500,
  'sweep','vine',{ slash: 1.3, charge: 1.15, thrust: 0.85 }, move('acidSpit','독안개 뿜기','spray',1000,1.35,'주머니가 부풀면 독안개를 부채꼴로 뿜는다. 안개는 가드를 통과한다. 기술 추론 후 회피 위주로 싸우면 안개의 피해가 절반이 된다.','foam'), '풀무 꽃가루','주머니가 부풀면 막지 말고 비키세요.');
species(3, 'mistRootGuard', '안개 뿌리지기', 'plant', 'bruiser', ratings(5,3,8,9,13,13), 98,30,2,2650,
  'sweep','vine',{ slash: 1.3, sweep: 1.1, strike: 0.8 }, move('heavyCleave','가지 들어찍기','slam',800,1.7,'가지를 높이 들었다가 앞을 내려찍는다. 준비가 짧아 끊을 수 없지만, 찍은 뒤에는 가지가 땅에 박혀 한동안 빈틈이 난다.'), '안개 먹은 가지','가지가 올라가면 막거나 물러서고, 박힌 뒤를 베세요.');
species(3, 'barkBulwark', '껍질 문지기', 'plant', 'bulwark', ratings(4,3,8,5,17,9), 104,26,4,2600,
  'strike','vine',{ strike: 1.45, slam: 1.2, slash: 0.75, sweep: 0.85 }, move('shove','껍질 밀치기','strike',950,1.45,'두꺼운 껍질을 앞으로 세운 뒤 온몸으로 민다. 준비 중에 소드 스킬로 끊을 수 있다.'), '두꺼운 나무껍질');
species(3, 'raftSpider', '닷거미', 'insect', 'stinger', ratings(15,14,13,9,2,8), 66,27,0,1800,
  'thrust','fangs',{ thrust: 1.3, sweep: 1.15 }, move('dash','달음질 찌르기','thrust',600,1.5,'안개 낀 바닥을 가로질러 달려와 짧게 찌르고 지나간다. 준비가 짧아 끊을 수 없고, 지나친 직후에 등을 보인다.'), '긴 다리 마디');

species(4, 'forestBear', '숲흑곰', 'beast', 'bruiser', ratings(7,5,6,3,12,15), 92,30,2,2450,
  'slash',null,{ thrust: 1.2 }, move('heavyCleave','양발 찍기','slam',1300,1.8,'두 발로 서면 앞발을 동시에 내리친다. 공격 후 자세 회복이 느리다.'), '두꺼운 곰가죽','몸을 세우면 양발 찍기를 경계하세요.');
species(4, 'gaudyNepent', '고디 네펜데스', 'plant', 'sprayer', ratings(4,1,10,11,8,7), 78,27,1,2500,
  'strike','vine',{ slash: 1.3 }, move('acidSpit','꽃받침 분사','spray',1100,1.45,'꽃받침이 펴지면 부채꼴로 산액을 뿜는다. 가드와 패링이 통하지 않는다.'), '채색 꽃받침');
species(4, 'scuttleCrab', '스커틀 크랩', 'insect', 'bulwark', ratings(6,9,8,6,14,9), 88,28,3,2250,
  'strike',null,{ strike: 1.5, slash: 0.75 }, move('foam','거품 장막','spray',900,1.25,'거품은 가드를 통과한다. 기술 추론 후 회피 위주로 싸우면 거품의 피해가 절반이 된다.','foam'), '수몰 게딱지');
species(4, 'fallenElvenGuard', '타락한 엘프 경비병', 'humanoid', 'bulwark', ratings(9,8,13,8,11,10), 85,29,3,2150,
  'slash','blade',{ strike: 1.3, thrust: 0.9 }, move('lunge','방패 뒤 찌르기','thrust',700,1.5,'방패 아래에서 짧게 찌른다. 끊기보다 방어가 유리하다.'), '녹슨 방패 장식');

// the rapids below the locks, the crescent lake and the foot of the tower (A60)
species(4, 'currentOtter', '물살 수달', 'beast', 'skirmisher', ratings(13,15,8,9,4,6), 66,25,1,1850,
  'bite','fangs',{ sweep: 1.35, charge: 1.1, strike: 0.9 }, move('flank','발치 솟기','bite',600,1.4,'물속으로 사라졌다가 발치에서 솟는다. 준비가 짧아 끊을 수 없지만, 솟기 직전에 수면이 먼저 부풀어 휩쓸기에 걸린다.'), '수달 물갈퀴');
species(4, 'fordSkipper', '여울 뛰치', 'beast', 'charger', ratings(13,11,7,6,7,11), 82,27,1,2150,
  'thrust','fangs',{ slash: 1.25, sweep: 1.1, thrust: 0.85 }, move('charge','수면 가르기','charge',1000,1.6,'물을 두 줄로 가르며 곧게 뛰어든다. 준비 중에 소드 스킬로 끊을 수 있고, 얕은 데로 나오면 한동안 버둥거린다.'), '젖은 지느러미');
species(4, 'reedLurker', '갈대 잠복자', 'humanoid', 'stinger', ratings(13,12,14,15,5,10), 74,29,1,2000,
  'thrust','blade',{ thrust: 1.3, sweep: 1.2, slam: 0.85 }, move('reedThrust','갈대 찌르기','thrust',600,1.5,'갈대가 흔들리지 않는 자리에서 짧게 찌른다. 준비가 짧아 끊을 수 없고, 찌른 팔을 거두는 동안 비어 있다.'), '젖은 칼집','바람이 부는데 흔들리지 않는 갈대를 먼저 찌르세요.');
species(4, 'weirBloom', '물목 독주머니', 'plant', 'sprayer', ratings(4,1,10,13,8,7), 84,28,1,2500,
  'sweep','vine',{ slash: 1.3, sweep: 1.1, strike: 0.8 }, move('acidSpit','물보라 뿜기','spray',1050,1.4,'둘레의 물이 한꺼번에 차오르면 물보라를 뿜는다. 물보라는 가드를 통과한다. 기술 추론 후 회피 위주로 싸우면 물보라의 피해가 절반이 된다.','foam'), '물목 씨주머니','물이 차오르면 막지 말고 비키세요.');
species(4, 'lockShell', '갑문 딱지', 'insect', 'bulwark', ratings(5,6,9,4,18,10), 108,29,4,2550,
  'strike',null,{ strike: 1.5, slam: 1.2, slash: 0.75, sweep: 0.85 }, move('shove','딱지 밀치기','strike',950,1.45,'넓은 딱지를 문처럼 세운 뒤 온몸으로 민다. 준비 중에 소드 스킬로 끊을 수 있다.'), '갑문 딱지 조각');
species(4, 'ichthyoidCultivator', '익티오이드 컬티베이터', 'humanoid', 'bruiser', ratings(8,10,10,7,14,14), 102,31,3,2600,
  'slash','blade',{ thrust: 1.25, strike: 1.1, slash: 0.8 }, move('heavyCleave','물칼 내려찍기','slam',800,1.7,'물 묻은 긴 칼을 머리 위로 들었다가 내려찍는다. 준비가 짧아 끊을 수 없지만, 칼끝이 바닥에 닿은 뒤에는 옆구리가 빈다.'), '물비늘 조각','칼이 올라가면 막거나 물러서고, 바닥을 친 뒤에 찌르세요.');

species(5, 'mournfulWraith', '몬풀 레이스', 'humanoid', 'skirmisher', ratings(9,11,7,16,3,8), 73,28,1,2100,
  'sweep',null,{ sweep: 1.3 }, move('lure','통곡의 유인','spray',1150,1.05,'통곡에 밀려 함정을 밟으면 행동이 지연된다. 기술 추론 후 방어 위주로 자리를 지키면 지연되지 않는다.','lure'), '잿빛 수의');
species(5, 'slyShrewman', '슬라이 슈루맨', 'humanoid', 'skirmisher', ratings(14,15,9,15,3,4), 62,24,1,1700,
  'slash','blade',{ sweep: 1.4 }, move('snatch','주머니 낚아채기','strike',600,0.85,'가드 없이 맞으면 이 개체의 콜 보상이 절반이 된다. 기술 추론 후 방어 위주로 싸우면 지킬 수 있다.','snatch'), '찢어진 돈주머니');
species(5, 'moldyMummy', '몰디 머미', 'humanoid', 'bruiser', ratings(3,3,8,6,13,12), 99,32,2,2650,
  'strike',null,{ slash: 1.35 }, move('heavyCleave','붕대 올가미','sweep',1200,1.65,'붕대를 크게 휘감아 친다. 베기에 약하다.'), '낡은 붕대','붕대를 감는 동안 공격을 끊으세요.');
species(5, 'ruinGolem', '유적 골렘', 'humanoid', 'bulwark', ratings(3,2,7,3,17,16), 115,34,4,2850,
  'strike',null,{ strike: 1.5, thrust: 0.7 }, move('collapse','석주 낙하','slam',1600,2,'두 주먹을 맞대면 돌기둥이 떨어진다. 준비가 길고 타격에 취약하다.'), '각인 석편');

// the stairs under the trees, the lane of niches and the foot of the tower (A60)
species(5, 'stepCharger', '층계 돌진석', 'humanoid', 'charger', ratings(9,6,7,3,14,15), 92,29,3,2500,
  'strike',null,{ strike: 1.3, charge: 1.15, thrust: 0.75 }, move('charge','층계 들이받기','charge',1050,1.6,'몸을 낮춘 뒤 층계를 따라 한 줄로 구르듯 달린다. 준비 중에 소드 스킬로 끊을 수 있고, 벽에 닿기 전에는 방향을 바꾸지 못한다.'), '닳은 층계 돌');
species(5, 'echoStone', '메아리 배회석', 'humanoid', 'skirmisher', ratings(11,14,8,12,5,6), 76,28,1,2000,
  'sweep',null,{ sweep: 1.35, slash: 1.1, strike: 0.9 }, move('echoStep','메아리 걸음','sweep',650,1.4,'발소리가 두 번 들린다. 뒤에 난 소리 쪽에서 휘두른다. 준비가 짧아 끊을 수 없지만 휩쓸기로 두 자리를 함께 덮을 수 있다.'), '울림 돌조각');
species(5, 'nicheStinger', '벽감 잠복석', 'humanoid', 'stinger', ratings(14,11,15,15,7,11), 82,31,2,2050,
  'thrust','blade',{ thrust: 1.3, sweep: 1.15, slam: 0.85 }, move('nicheThrust','벽감 찌르기','thrust',600,1.5,'벽감에서 먼지가 떨어지면 곧바로 짧게 찌른다. 준비가 짧아 끊을 수 없고, 다시 벽감으로 물러설 때 등을 보인다.'), '벽감 칼집','먼지가 떨어지는 벽감을 먼저 찌르세요.');
species(5, 'dustSprayer', '회랑 모래숨', 'humanoid', 'sprayer', ratings(6,3,11,14,10,8), 90,30,2,2450,
  'sweep',null,{ slash: 1.25, sweep: 1.15, strike: 0.85 }, move('acidSpit','모래 뿜기','spray',1000,1.35,'가슴의 틈이 열리면 모래를 부채꼴로 뿜는다. 모래는 가드를 통과한다. 기술 추론 후 회피 위주로 싸우면 모래의 피해가 절반이 된다.','foam'), '고운 회랑 모래','가슴의 틈이 열리면 막지 말고 비키세요.');
species(5, 'hallPillarGuard', '회랑 기둥지기', 'humanoid', 'bruiser', ratings(4,3,10,6,18,17), 118,34,4,2800,
  'strike',null,{ strike: 1.35, slam: 1.2, slash: 0.8 }, move('heavyCleave','기둥 맞대기','slam',1450,1.95,'두 주먹을 머리 위에서 맞대면 기둥째 내려앉는다. 긴 준비 중에 소드 스킬을 맞히면 끊긴다.'), '금 간 주먹돌','주먹이 머리 위에서 만나기 전에 소드 스킬로 끊으세요.');
species(5, 'glyphBulwark', '문양 방패석', 'humanoid', 'bulwark', ratings(5,5,10,4,19,10), 120,30,5,2650,
  'strike',null,{ strike: 1.5, thrust: 1.1, slash: 0.7, sweep: 0.8 }, move('shove','문양 밀치기','strike',950,1.45,'가슴의 문양이 빛나면 앞으로 세우고 온몸으로 민다. 준비 중에 소드 스킬로 끊을 수 있다.'), '빛바랜 문양 조각');

/** The main town of each floor (C28): where the teleport gate stands. */
const GATES: Record<number, { id: string; nameKo: string; noteKo: string }> = {
  2: { id: 'f2-urbus', nameKo: '울바스', noteKo: '탁자 모양 산을 파내어 만든 2층의 거점.' },
  3: { id: 'f3-zumfut', nameKo: '줌푸트', noteKo: '커다란 나무 속을 파고 층층이 쌓아 올린 3층의 거점.' },
  4: { id: 'f4-rovia', nameKo: '로비아', noteKo: '물길이 거리를 대신하는 4층의 거점.' },
  5: { id: 'f5-karluin', nameKo: '카를루인', noteKo: '오래된 유적 위에 자리 잡은 5층의 거점.' },
};

function zone(floor: number, key: string, nameKo: string, scene: HuntingAreaDef['scene'],
  weights: Record<string, number>, publicNoteKo: string, map: string[], from?: string, own: Partial<HuntingAreaDef> = {}) {
  const id = 'f' + floor + '-' + key;
  const gate = GATES[floor]!;
  UPPER_FLOORS[floor] ??= { floor, nameKo: '제' + floor + '층', canon: false, activityLocations: [],
    towns: [{ ...gate, kind: 'town', safeZone: true, risk: 'safeZone', canon: true, canonRef: ['C28'] }] };
  UPPER_AREAS[id] = {
    floor, id, nameKo, scene, map, publicNoteKo, canon: false, safeZone: false,
    kind: scene === 'ruins' ? 'dungeon' : 'field', risk: from ? 'high' : 'uncertain',
    encounterChance: from ? 0.8 : 0.7, surroundChance: from ? 0.015 : 0.006,
    roads: [{ town: gate.id, bouts: from ? 20 : 12, cells: 0 }], crystalAllowed: true,
    spawns: Object.entries(weights).map(([monsterId, weight]) => ({ monsterId, weight })),
    ...(from && { trail: { from, cells: 6 } }),
    ...own,
  };
  return id;
}

const road = (town: string, bouts: number, cells = 0) => ({ town, bouts, cells });
const URBUS = GATES[2]!.id, MAROME = 'f2-marome', HOLLOW = 'f2-white-hollow', TARAN = 'f2-taran';
const savanna = zone(2,'savanna','황금빛 사바나','meadow',{ tremblingCow: 52, tremblingOx: 18, springAntelope: 16, dungRoller: 14 },
  '물가에 찍힌 발굽 자국이 동쪽 산기슭까지 이어진다.', ['GGGGGTGG','GGPPCGGG','EPPGPPPG','GDGWWGPG','GGWWGGGG'], undefined,
  { roads: [road(MAROME, 7, 4), road(HOLLOW, 10, 5), road(URBUS, 12)] });
const crags = zone(2,'east-crags','동부 바위산','meadow',{ redSpottedBeetle: 50, windWasp: 26, helmBreaker: 24 },
  '바위틈에서 날개가 돌에 부딪히는 소리가 난다.', ['RRRGGDRR','RGGPPPRG','EPPRRPGG','RCPPGPRR','RRGGGRRR'],savanna,
  { roads: [road(MAROME, 9, 3), road(URBUS, 20)] });
/**
 * Floor 2 made wide (A54): two more towns (C36), the forest terraces below the city, and the way to the labyrinth. Grounds,
 * maps, distances and who lives there are ours, the names of the three taurus kinds aside. Wider yet (A75): a place of our own
 * at the white caves, and four more grounds. Two of them go no higher than the first ones; the arena is as hard as the tower.
 */
UPPER_FLOORS[2]!.towns.push(
  { id: MAROME, nameKo: '마로메', kind: 'town', safeZone: true, risk: 'safeZone', canon: true, canonRef: ['C36'],
    noteKo: '사바나 가장자리의 작은 마을. 울타리가 집보다 많고, 아침마다 젖 짜는 소리가 난다.' },
  { id: HOLLOW, nameKo: '하얀굴', kind: 'town', safeZone: true, risk: 'safeZone', canon: false, canonRef: ['A75'],
    noteKo: '흰 바위에 굴을 파고 치즈를 익히는 마을. 여름에도 서늘하고, 골목마다 쿰쿰한 냄새가 난다.' },
  { id: TARAN, nameKo: '타란', kind: 'town', safeZone: true, risk: 'safeZone', canon: true, canonRef: ['C36'],
    noteKo: '협곡 끝의 마을. 미궁에 가장 가까워서, 탑을 오를 사람들이 광장에 모인다.' },
);
zone(2,'ledge-wood','선반 숲','forest',{},
  '도시를 떠받친 산비탈이 선반처럼 층져 있다. 아래 단으로 내려갈수록 머리 위가 어두워진다.', ['TTGPPTTD','TGPPTGTT','EPPTCPPG','TDTPPTGT','TTTGPPDT'],undefined,
  { roads: [road(URBUS, 8), road(MAROME, 14, 7)], surroundChance: 0.015, encounterChance: 0.68, spawns: [
    { monsterId: 'ledgeJackal', weight: 0.4, with: [{ monsterId: 'corkVine', chance: 0.15 }] },
    { monsterId: 'corkVine', weight: 0.36, with: [{ monsterId: 'ledgeJackal', chance: 0.3 }] },
    { monsterId: 'creviceLynx', weight: 0.24 }] });
zone(2,'wet-pasture','젖은 목장','marsh',{},
  '소들이 콧등까지 물에 담그고 서 있다. 더위 때문이 아니라는 것은 물가에 잠깐만 서 보면 안다.', ['GWWGGPPD','GPPWWPWG','EPGPPPWG','WPWWGCPG','WGWWGGWW'],savanna,
  { roads: [road(MAROME, 6, 2), road(URBUS, 17)], trail: { from: savanna, cells: 5 }, risk: 'uncertain', encounterChance: 0.72, surroundChance: 0.015, spawns: [
    { monsterId: 'cattleGadfly', weight: 0.34, with: [{ monsterId: 'mireBuffalo', chance: 0.2 }] },
    { monsterId: 'mireBuffalo', weight: 0.32, with: [{ monsterId: 'cattleGadfly', chance: 0.5 }] },
    { monsterId: 'bellowFrog', weight: 0.2 },
    // fewer come by themselves, for the frogs call them
    { monsterId: 'tremblingCow', weight: 0.14, with: [{ monsterId: 'cattleGadfly', chance: 0.5 }] }] });
zone(2,'echo-cave','되울림 굴','ruins',{},
  '굴 앞의 발굽 자국은 모두 나오는 쪽을 향한다. 그런데 안에서 소가 운다.', ['RRDPPRRR','RPPRPPCR','EPRRRPRR','RPPPPPPD','RRRGRRRR'],savanna,
  { roads: [road(HOLLOW, 4, 2), road(URBUS, 18)], trail: { from: savanna, cells: 8 }, encounterChance: 0.68, surroundChance: 0.02, spawns: [
    { monsterId: 'backStepper', weight: 0.45, with: [{ monsterId: 'rindMold', chance: 0.2 }] },
    { monsterId: 'rindMold', weight: 0.35, with: [{ monsterId: 'backStepper', chance: 0.3 }] },
    { monsterId: 'slyRaccoonDog', weight: 0.2 }] });
zone(2,'mesa-top','탁상 고원','crag',{},
  '도시의 지붕 위쪽이다. 바람이 세고, 풀밭 여기저기에 쇠로 된 깃이 꽂혀 있다.', ['GGGRGGGD','GRPPPPGG','EPPGCRPG','GGPPGPPG','RGGGDGGR'],'f2-ledge-wood',
  { roads: [road(HOLLOW, 9, 4), road(URBUS, 14)], encounterChance: 0.68, surroundChance: 0.02, spawns: [
    { monsterId: 'bronzeQuill', weight: 0.45, with: [{ monsterId: 'skyOx', chance: 0.15 }] },
    { monsterId: 'skyOx', weight: 0.37, with: [{ monsterId: 'bronzeQuill', chance: 0.25 }] },
    { monsterId: 'keenMagpie', weight: 0.18 }] });
const gorge = zone(2,'horn-gorge','뿔자국 협곡','crag',{},
  '벽 양쪽에 같은 높이로 긁힌 자국이 이어진다. 소가 혼자 낸 자국은 아니다.', ['RRRGPPRR','RDPPRPPG','EPPRRCPP','RGPPPPRR','RRDRGGDR'],crags,
  { roads: [road(TARAN, 5, 3), road(MAROME, 13, 6), road(URBUS, 28)], encounterChance: 0.66, surroundChance: 0.025, spawns: [
    { monsterId: 'hornDrover', weight: 0.48, with: [{ monsterId: 'tremblingOx', chance: 0.4 }] },
    { monsterId: 'tremblingOx', weight: 0.3, with: [{ monsterId: 'hornDrover', chance: 0.35 }] },
    { monsterId: 'stoneKicker', weight: 0.22 }] });
zone(2,'labyrinth','원통 미궁 외곽','ruins',{},
  '바위산 너머 둥근 탑. 둘레의 발자국은 모두 입구 쪽으로 모이고, 나온 자국은 드물다.', ['RRDPRRPR','RPPPRPCR','EPPPPPPR','RPPRRDPR','RRPPPDPR'],gorge,
  { roads: [road(TARAN, 7, 2), road(URBUS, 34)], encounterChance: 0.66, surroundChance: 0.05, spawns: [
    { monsterId: 'lesserTaurusStriker', weight: 0.45, with: [{ monsterId: 'taurusRingHurler', chance: 0.4 }] },
    { monsterId: 'taurusRingHurler', weight: 0.25, with: [{ monsterId: 'taurusIronGuard', chance: 0.5 }] },
    { monsterId: 'taurusIronGuard', weight: 0.3, with: [{ monsterId: 'taurusRingHurler', chance: 0.35 }] }] });
zone(2,'arena','무너진 투기장','ruins',{},
  '모래는 갈퀴로 고른 듯 반반하다. 관중석에는 아무도 없는데 발 구르는 소리가 난다.', ['RRPPPPRR','RPGGGGPD','EPGDGGPR','RPGGGGCR','RRPPPPRR'],gorge,
  { roads: [road(TARAN, 6, 2), road(URBUS, 33)], trail: { from: gorge, cells: 8 }, encounterChance: 0.66, surroundChance: 0.04, spawns: [
    { monsterId: 'netFighter', weight: 0.35, with: [{ monsterId: 'hornMask', chance: 0.45 }] },
    { monsterId: 'hornMask', weight: 0.35, with: [{ monsterId: 'netFighter', chance: 0.4 }] },
    { monsterId: 'arenaBull', weight: 0.3 }] });

/** The named one of floor 2's stories (A47, A54). It stands on no ground's table: only whoever is after it meets it. */
UPPER_MONSTERS.oneHorn = {
  named: { company: 'tremblingCow' }, role: 'charger', id: 'oneHorn', nameKo: '외뿔', sprite: 'beast', art: 'oneHorn', canon: false, nativeFloor: 2, level: 2,
  stats: ratings(8,7,10,6,16,16), hp: 290, atk: 33, def: 4, intervalMs: 2400, evasion: 0.03, pursuit: 0.15,
  xp: 180, col: [60, 90], drops: [{ itemId: 'tremblingOxMaterial', chance: 1 }],
  attack: { pattern: 'thrust', weapon: null }, timing: { windupMs: 600, recoverMs: 700, breakable: true },
  affinity: { slash: 1.2, sweep: 1.1, thrust: 0.85 },
  hintKo: '뿔이 있는 쪽으로만 받습니다. 없는 쪽으로 비키세요.',
  abilities: [{ id: 'charge', kind: 'charge', attack: { pattern: 'charge', weapon: null }, nameKo: '외뿔 받기',
    factKo: '고개를 한쪽으로 기울이고 길게 달려온다. 준비가 길어 소드 스킬로 끊을 수 있고, 빗나가면 한참 뒤에야 멈춘다.', chance: 0.3, power: 1.8,
    telegraphed: true, timing: { windupMs: 1300, recoverMs: 1700, breakable: true } }],
};
/** Whoever won thirty-nine times in the arena and has waited for the fortieth since (A78): looks at the empty seats before it strikes. */
UPPER_MONSTERS.thirtyNine = {
  named: {}, role: 'bruiser', id: 'thirtyNine', nameKo: '서른아홉', sprite: 'humanoid', art: 'champion', canon: false, nativeFloor: 2, level: 2,
  stats: ratings(11,10,14,10,16,16), hp: 460, atk: 40, def: 5, intervalMs: 2300, evasion: 0.05, pursuit: 0.1,
  xp: 260, col: [110, 160], drops: [{ itemId: 'hornMaskMaterial', chance: 1 }],
  attack: { pattern: 'slash', weapon: 'blade' }, timing: { windupMs: 500, recoverMs: 650, breakable: true },
  affinity: { thrust: 1.25, strike: 1.1, slash: 0.85 },
  hintKo: '관중석을 돌아보는 버릇이 있습니다. 그때 파고드세요.',
  abilities: [{ id: 'heavyCleave', kind: 'heavyCleave', attack: { pattern: 'slam', weapon: 'blade' }, nameKo: '마지막 줄까지 보이게',
    factKo: '무기를 머리 위로 세워 들고 관중석의 맨 윗줄을 본 뒤에 내려친다. 준비가 길어 소드 스킬로 끊을 수 있고, 친 뒤에는 박수를 기다리듯 멈춰 선다.', chance: 0.28, power: 1.8,
    telegraphed: true, timing: { windupMs: 1350, recoverMs: 1800, breakable: true } },
  { id: 'charge', kind: 'charge', attack: { pattern: 'charge', weapon: 'blade' }, nameKo: '소에게 배운 돌진',
    factKo: '옆모습을 보이고, 고개를 낮추고, 발로 모래를 한 번 긁은 다음 곧게 달려온다. 셋을 세는 동안 끊거나 비킬 수 있다.', chance: 0.18, power: 1.6,
    telegraphed: true, timing: { windupMs: 1200, recoverMs: 1500, breakable: true } }],
};
const ZUMFUT = GATES[3]!.id, KILN = 'f3-kiln-hollow', DESSEL = 'f3-dessel';
const mist = zone(3,'mist','길 잃는 안개 숲','forest',{ treantSapling: 60, roaringWolf: 40 },
  '길을 표시한 나무가 돌아오는 길에는 반대쪽을 향해 있었다.', ['TTGTGTTT','TCPPGGDT','EGTPPTGT','TPPPGPGT','TTTGTTTT'], undefined,
  { roads: [road(ZUMFUT, 10), road(KILN, 12, 4)] });
const thicket = zone(3,'thicket','거미줄 수림','forest',{ thicketSpider: 75, elderTreant: 25 },
  '수풀을 잇는 흰 실이 유독 한곳에 모인다.', ['TTDTTTGT','TGPPTDGT','EPPGPPGT','TGCTTPTT','TTTGGGTT'],mist,
  { roads: [road(DESSEL, 11, 5), road(ZUMFUT, 20)] });
/**
 * Floor 3 made wide (A59): the town nearest its labyrinth (C37) and a village of our own, whose smoke stands above the fog
 * for whoever is lost in it. The ridge, the marsh, maps, distances and who lives where are ours.
 */
UPPER_FLOORS[3]!.towns.push(
  { id: KILN, nameKo: '숯막골', kind: 'town', safeZone: true, risk: 'safeZone', canon: false,
    noteKo: '숯을 굽는 산마을. 가마의 연기가 안개 위로 곧게 올라, 길을 잃은 사람들이 그것을 보고 걷는다.' },
  { id: DESSEL, nameKo: '데셀', kind: 'town', safeZone: true, risk: 'safeZone', canon: true, canonRef: ['C37'],
    noteKo: '미궁에 가장 가까운 마을. 안개가 옅은 시각이면 문 앞이 붐빈다.' },
);
zone(3,'goat-ridge','큰뿔 능선','crag',{},
  '안개가 발목 아래에 깔린다. 비탈 위에서 돌이 하나씩 굴러 내려온다.', ['RRGGPPRR','RDGPRPGR','EPPPGCPG','RGRRPPDR','RRGGGRRR'],undefined,
  { roads: [road(KILN, 6, 3), road(ZUMFUT, 11)], surroundChance: 0.012, encounterChance: 0.68, spawns: [
    { monsterId: 'bighornGoat', weight: 0.6, with: [{ monsterId: 'roaringWolf', chance: 0.1 }] },
    { monsterId: 'roaringWolf', weight: 0.4, with: [{ monsterId: 'bighornGoat', chance: 0.15 }] }] });
zone(3,'breathing-marsh','숨 쉬는 늪','marsh',{},
  '안개가 물에서 올라왔다가 다시 물로 들어간다. 하루에도 여러 번 그런다.', ['WGGWGPDW','GPPGWPGG','EPWPPPCW','GDPGWPGW','WWGGWWGG'],mist,
  { trail: { from: mist, cells: 12 }, roads: [road(DESSEL, 8, 4), road(ZUMFUT, 24)], encounterChance: 0.66, surroundChance: 0.025, spawns: [
    { monsterId: 'fogBellow', weight: 0.45, with: [{ monsterId: 'kopisSpider', chance: 0.35 }] },
    { monsterId: 'kopisSpider', weight: 0.4, with: [{ monsterId: 'fogBellow', chance: 0.3 }] },
    { monsterId: 'thicketSpider', weight: 0.15 }] });
zone(3,'labyrinth','안개 미궁 외곽','ruins',{},
  '탑의 벽을 나무뿌리가 감고 올라간다. 안개가 밑동까지 내려와 앞이 열 걸음도 보이지 않는다.', ['TRRTPPRT','RPPPRPCR','EPTPPPPR','RDPRRPDT','TRPPPPTR'],thicket,
  { roads: [road(DESSEL, 7, 2), road(ZUMFUT, 32)], encounterChance: 0.66, surroundChance: 0.045, spawns: [
    { monsterId: 'mistRootGuard', weight: 0.45, with: [{ monsterId: 'raftSpider', chance: 0.3 }] },
    { monsterId: 'raftSpider', weight: 0.25, with: [{ monsterId: 'mistRootGuard', chance: 0.4 }] },
    { monsterId: 'barkBulwark', weight: 0.3, with: [{ monsterId: 'raftSpider', chance: 0.35 }] }] });

/** The named one of floor 3's stories (A59): a tree that has walked off with somebody's house and will not let it tilt. */
UPPER_MONSTERS.houseTree = {
  named: { company: 'treantSapling' }, role: 'bruiser', id: 'houseTree', nameKo: '집 진 나무', sprite: 'plant', canon: false, nativeFloor: 3, level: 3,
  stats: ratings(6,3,10,7,18,17), hp: 430, atk: 42, def: 4, intervalMs: 2700, evasion: 0.01, pursuit: 0.03,
  xp: 260, col: [100, 150], drops: [{ itemId: 'elderTreantMaterial', chance: 1 }],
  attack: { pattern: 'sweep', weapon: 'vine' }, timing: { windupMs: 650, recoverMs: 700, breakable: true },
  affinity: { slash: 1.25, thrust: 1.1, strike: 0.8 },
  hintKo: '집을 받치는 가지 쪽으로 도세요. 그쪽에서는 휘두르지 못합니다.',
  abilities: [{ id: 'heavyCleave', kind: 'heavyCleave', attack: { pattern: 'slam', weapon: null }, nameKo: '문간 내려치기',
    factKo: '집을 받치지 않은 가지를 높이 들어 내려친다. 준비가 길어 소드 스킬로 끊을 수 있고, 내려친 뒤에는 집이 흔들리지 않게 한참 멈춰 선다.', chance: 0.3, power: 1.8,
    telegraphed: true, timing: { windupMs: 1300, recoverMs: 1800, breakable: true } }],
};
const ROVIA = GATES[4]!.id, SLUICE = 'f4-sluice-dell', USCO = 'f4-usco';
const bear = zone(4,'bear-wood','곰의 숲','forest',{ forestBear: 55, gaudyNepent: 45 },
  '강을 따라가면 물 아래로 이어지는 계단이 보인다.', ['TTTWWTTG','TGCWGGDT','EPPPPPGT','TGWWTPGT','TTWWWTGT'], undefined,
  { roads: [road(ROVIA, 10), road(SLUICE, 13, 5)] });
const sunken = zone(4,'sunken','수몰 회랑','ruins',{ scuttleCrab: 70, fallenElvenGuard: 30 },
  '침수된 회랑에서 지면을 덮는 거품이 보인다.', ['RRWWWDRR','RPPPPPRW','EPWWRPCW','RRDPPPRW','WWWRRRRW'],bear,
  { roads: [road(USCO, 10, 5), road(ROVIA, 20)] });
/**
 * Floor 4 made wide (A60): the village on the crescent lake (C38) and one of our own at the locks, who let the water in and out.
 * The rapids, what lives on the lake, maps, distances and who lives where are ours.
 */
UPPER_FLOORS[4]!.towns.push(
  { id: SLUICE, nameKo: '수문골', kind: 'town', safeZone: true, risk: 'safeZone', canon: false,
    noteKo: '물길을 여닫는 사람들이 사는 골짜기. 밤에도 바퀴 돌리는 소리가 나고, 그 소리가 그치면 모두 잠에서 깬다.' },
  { id: USCO, nameKo: '우스코', kind: 'town', safeZone: true, risk: 'safeZone', canon: true, canonRef: ['C38'],
    noteKo: '초승달 모양 호수 위에 뜬 작은 마을. 미궁으로 가는 사람들이 여기서 배를 갈아탄다.' },
);
const rapids = zone(4,'otter-rapids','수달 여울','marsh',{},
  '물이 얕아지는 자리마다 물고기 뼈가 가지런히 쌓여 있다. 누가 먹고 치운 것 같다.', ['GWWPPGWG','GGWPWDPG','EPPPWWPG','GDWCPPGG','GWWWGPPW'],undefined,
  { roads: [road(SLUICE, 6, 3), road(ROVIA, 11)], surroundChance: 0.012, encounterChance: 0.68, spawns: [
    { monsterId: 'currentOtter', weight: 0.6, with: [{ monsterId: 'fordSkipper', chance: 0.12 }] },
    { monsterId: 'fordSkipper', weight: 0.4, with: [{ monsterId: 'currentOtter', chance: 0.15 }] }] });
zone(4,'crescent-lake','초승달 호수','marsh',{},
  '바람이 부는데 갈대밭 한쪽만 흔들리지 않는다. 물 위에는 씨앗 같은 것이 떠 있다.', ['WWWGGPDW','WWPPGGPG','EPPWWPCG','WPDWWPPW','WWGPPWWW'],rapids,
  { trail: { from: rapids, cells: 12 }, roads: [road(USCO, 6, 4), road(ROVIA, 24)], encounterChance: 0.66, surroundChance: 0.025, spawns: [
    { monsterId: 'reedLurker', weight: 0.45, with: [{ monsterId: 'weirBloom', chance: 0.3 }] },
    { monsterId: 'weirBloom', weight: 0.4, with: [{ monsterId: 'reedLurker', chance: 0.35 }] },
    { monsterId: 'scuttleCrab', weight: 0.15 }] });
zone(4,'labyrinth','물목 미궁 외곽','ruins',{},
  '계단 아래로 물소리가 나고 발판이 중간중간 끊긴다. 젖은 발자국은 계단을 오르기만 한다.', ['RRWWRDWR','RPPPRPCR','EPPWPPPR','RPWRRDPR','RRWPPDWR'],sunken,
  { roads: [road(USCO, 7, 2), road(ROVIA, 32)], encounterChance: 0.66, surroundChance: 0.045, spawns: [
    { monsterId: 'ichthyoidCultivator', weight: 0.45, with: [{ monsterId: 'weirBloom', chance: 0.3 }] },
    { monsterId: 'lockShell', weight: 0.35, with: [{ monsterId: 'ichthyoidCultivator', chance: 0.35 }] },
    { monsterId: 'weirBloom', weight: 0.2, with: [{ monsterId: 'lockShell', chance: 0.4 }] }] });

/** The named one of floor 4's stories (A60): it took every oar of the village to stop a leak nobody else had seen. */
UPPER_MONSTERS.damKeeper = {
  named: { company: 'currentOtter' }, role: 'bruiser', id: 'damKeeper', nameKo: '둑의 주인', sprite: 'beast', canon: false, nativeFloor: 4, level: 4,
  stats: ratings(10,9,11,8,16,16), hp: 480, atk: 45, def: 4, intervalMs: 2500, evasion: 0.02, pursuit: 0.08,
  xp: 330, col: [150, 220], drops: [{ itemId: 'fordSkipperMaterial', chance: 1 }],
  attack: { pattern: 'bite', weapon: 'fangs' }, timing: { windupMs: 600, recoverMs: 700, breakable: true },
  affinity: { thrust: 1.2, sweep: 1.15, strike: 0.85 },
  hintKo: '둑에서 물이 새는 소리가 나면 돌아봅니다. 그때 다가서세요.',
  abilities: [{ id: 'heavyCleave', kind: 'heavyCleave', attack: { pattern: 'slam', weapon: null }, nameKo: '꼬리 내려치기',
    factKo: '넓은 꼬리를 등 뒤로 높이 말았다가 내려친다. 준비가 길어 소드 스킬로 끊을 수 있고, 친 뒤에는 둑이 무너지지 않았는지 살피느라 한참 멈춘다.', chance: 0.3, power: 1.8,
    telegraphed: true, timing: { windupMs: 1300, recoverMs: 1800, breakable: true } }],
};
const KARLUIN = GATES[5]!.id, MOSS = 'f5-moss-wall', MANANA = 'f5-mananarena';
const ruins = zone(5,'undercity','지하 유적','ruins',{ mournfulWraith: 35, slyShrewman: 35, moldyMummy: 30 },
  '울음소리를 따라가던 탐험가가 바닥의 발판을 밟았다.', ['RPRRRDPR','RPPPRRPR','EPRPPPPR','RCRPRRDR','RRRPPPRR'], undefined,
  { roads: [road(KARLUIN, 10), road(MOSS, 12, 5)] });
const hall = zone(5,'stone-hall','미궁 석상 회랑','ruins',{ ruinGolem: 65, moldyMummy: 35 },
  '텅 빈 복도에 무거운 발자국만 깊게 파였다.', ['RRRDPRRR','RPRRPRCR','EPPPPPPR','RPRRDRPR','RRPPPPPR'],ruins,
  { roads: [road(MANANA, 11, 5), road(KARLUIN, 20)] });
/**
 * Floor 5 made wide (A60): the village dug into the middle of the floor (C39) and one of our own behind an old wall. The
 * stairs, the lane of niches, maps, distances and who lives where are ours.
 */
UPPER_FLOORS[5]!.towns.push(
  { id: MOSS, nameKo: '이끼담', kind: 'town', safeZone: true, risk: 'safeZone', canon: false,
    noteKo: '무너진 담에 기대어 지은 숲속 마을. 집집마다 벽 하나는 누가 쌓았는지 아무도 모른다.' },
  { id: MANANA, nameKo: '마나레나', kind: 'town', safeZone: true, risk: 'safeZone', canon: true, canonRef: ['C39'],
    noteKo: '땅을 둥글게 파 내려간 마을. 집은 벽에 층층이 붙어 있고, 맨 밑의 광장에는 해가 한낮에만 든다.' },
);
zone(5,'root-stairs','뿌리 계단','forest',{},
  '숲이 돌계단을 삼켰다. 계단은 아무 데도 닿지 않고, 그런데도 밟힌 자국이 새것이다.', ['TTRPPTGT','TGPPRTDT','EPPRTGPT','TDPPPCGT','TTGRPPTT'],undefined,
  { roads: [road(MOSS, 6, 3), road(KARLUIN, 11)], surroundChance: 0.012, encounterChance: 0.68, spawns: [
    { monsterId: 'echoStone', weight: 0.55, with: [{ monsterId: 'stepCharger', chance: 0.12 }] },
    { monsterId: 'stepCharger', weight: 0.45, with: [{ monsterId: 'echoStone', chance: 0.15 }] }] });
zone(5,'niche-lane','벽감 골목','ruins',{},
  '벽감이 줄지어 있다. 비어 있는 것과 비어 있지 않은 것의 수가 갈 때마다 다르다.', ['RRPRRPDR','RPPPRPPR','EPRPPPRR','RCRRPRPR','RPPDPPRR'],ruins,
  { trail: { from: ruins, cells: 12 }, roads: [road(MANANA, 8, 4), road(KARLUIN, 24)], encounterChance: 0.66, surroundChance: 0.025, spawns: [
    { monsterId: 'nicheStinger', weight: 0.45, with: [{ monsterId: 'dustSprayer', chance: 0.3 }] },
    { monsterId: 'dustSprayer', weight: 0.4, with: [{ monsterId: 'nicheStinger', chance: 0.35 }] },
    { monsterId: 'slyShrewman', weight: 0.15 }] });
zone(5,'labyrinth','거상 미궁 외곽','ruins',{},
  '빈 받침대마다 먼지가 새로 쌓여 있다. 발소리가 한 박자 늦게, 조금 더 무겁게 돌아온다.', ['RRRDPRRR','RPRRPRCR','EPPPPPPR','RPRRDRPR','RRPDPPPR'],hall,
  { roads: [road(MANANA, 7, 2), road(KARLUIN, 32)], encounterChance: 0.66, surroundChance: 0.045, spawns: [
    { monsterId: 'hallPillarGuard', weight: 0.45, with: [{ monsterId: 'dustSprayer', chance: 0.3 }] },
    { monsterId: 'glyphBulwark', weight: 0.35, with: [{ monsterId: 'hallPillarGuard', chance: 0.35 }] },
    { monsterId: 'dustSprayer', weight: 0.2, with: [{ monsterId: 'glyphBulwark', chance: 0.4 }] }] });

/** The named one of floor 5's stories (A60): a watchman of stone whom nobody has ever come to relieve. */
UPPER_MONSTERS.lastWatch = {
  named: { company: 'moldyMummy' }, role: 'bulwark', id: 'lastWatch', nameKo: '교대 없는 파수석', sprite: 'humanoid', canon: false, nativeFloor: 5, level: 5,
  stats: ratings(5,3,12,5,20,18), hp: 600, atk: 52, def: 5, intervalMs: 2800, evasion: 0.01, pursuit: 0.02,
  xp: 400, col: [200, 290], drops: [{ itemId: 'ruinGolemMaterial', chance: 1 }],
  attack: { pattern: 'strike', weapon: null }, timing: { windupMs: 700, recoverMs: 800, breakable: true },
  affinity: { strike: 1.35, slam: 1.15, thrust: 0.8 },
  hintKo: '문 앞을 떠나지 않습니다. 지치면 물러섰다가 다시 다가서세요.',
  abilities: [{ id: 'heavyCleave', kind: 'heavyCleave', attack: { pattern: 'slam', weapon: null }, nameKo: '문 닫기',
    factKo: '창을 가로로 들어 문을 막듯이 내리누른다. 준비가 길어 소드 스킬로 끊을 수 있고, 내리누른 뒤에는 자세를 고쳐 설 때까지 움직이지 않는다.', chance: 0.3, power: 1.85,
    telegraphed: true, timing: { windupMs: 1400, recoverMs: 1900, breakable: true } }],
};

// Encounter planning only. Never included in field spawns or registered as playable raids.
export const FLOOR_BOSS_NOTES = {
  2: { nameKo: '아스테리오스', mechanicKo: '선행 수호자 둘과 본체의 연전', stats: ratings(10,7,11,6,17,19) },
  3: { nameKo: '네리우스', mechanicKo: '광역 독과 안전지대 이동', stats: ratings(6,2,12,12,18,15) },
  4: { nameKo: '위스게', mechanicKo: '수위 변화에 따른 이동 경로 제한', stats: ratings(15,16,12,9,14,16) },
  5: { nameKo: '푸스쿠스', mechanicKo: '방 전체가 본체인 지형 전투', stats: ratings(7,1,14,15,20,19) },
} as const;
