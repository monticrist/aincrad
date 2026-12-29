import type { AttackPattern, AttackProfile } from './attacks.ts';
import { BALANCE, MONSTER_DEARER } from './balance.ts';
import type { FloorDef, HuntingAreaDef } from './floors.ts';
import type { ItemDef } from './items.ts';
import type { MonsterAbility, MonsterDef, MonsterStats } from './monsters.ts';

// See docs/floors-2-5.md. All layouts, timings, ratings and loot tables are adaptations.
export const UPPER_FLOORS: Record<number, FloorDef> = {};
export const UPPER_AREAS: Record<string, HuntingAreaDef> = {};
export const UPPER_MONSTERS: Record<string, MonsterDef> = {};
export const UPPER_ITEMS: Record<string, ItemDef> = {};

function ratings(quickness: number, footwork: number, precision: number, deception: number, poise: number, pressure: number): MonsterStats {
  return { quickness, footwork, precision, deception, poise, pressure };
}

function move(id: string, nameKo: string, pattern: AttackPattern, windupMs: number, power: number,
  factKo: string, effect?: MonsterAbility['fieldEffect']): MonsterAbility {
  return {
    id, kind: id === 'heavyCleave' || id === 'charge' || id === 'acidSpit' ? id : 'fieldMove',
    nameKo, factKo, attack: { pattern, weapon: null }, power, chance: 0.36, telegraphed: true,
    timing: { windupMs, recoverMs: Math.round(windupMs * 0.8), breakable: windupMs >= 850 },
    unblockable: pattern === 'spray', fieldEffect: effect,
  };
}

function species(floor: number, id: string, nameKo: string, sprite: MonsterDef['sprite'], role: MonsterDef['role'],
  stats: MonsterStats, hp: number, atk: number, def: number, intervalMs: number,
  pattern: AttackPattern, weapon: AttackProfile['weapon'], affinity: MonsterDef['affinity'],
  ability: MonsterAbility, material: string, hintKo?: string) {
  const itemId = id + 'Material';
  UPPER_ITEMS[itemId] = { id: itemId, nameKo: material, kind: 'material', stackable: true, sell: 4 + floor * 2,
    descKo: nameKo + '에게서 얻은 소재.', canon: false };
  // authored against first-floor gear; met in the gear of their own floor (A42). XP keeps to the authored size.
  const { weaponPerFloor, armorPerFloor, monsterHp, monsterAtk, monsterCol } = BALANCE.gear, above = floor - 1;
  UPPER_MONSTERS[id] = {
    id, nameKo, sprite, role, stats, def, intervalMs, level: floor, nativeFloor: floor, hintKo,
    hp: Math.round(hp * (1 + weaponPerFloor * above * monsterHp)), atk: atk + Math.round(armorPerFloor * above * monsterAtk),
    evasion: 0.02, pursuit: stats.footwork / 65, xp: Math.round(hp * 0.35),
    col: monsterCol[floor]!.map((n) => Math.round(n * (MONSTER_DEARER[id] ?? 1))) as [number, number],
    drops: [{ itemId, chance: 0.3 }], attack: { pattern, weapon }, affinity,
    timing: { windupMs: Math.round(intervalMs / 5), recoverMs: 400, breakable: false },
    abilities: [ability], canon: false,
  };
}

species(2, 'tremblingCow', '트렘블링 카우', 'beast', 'charger', ratings(5,4,4,2,7,7), 55,23,1,2450,
  'strike', null, { thrust: 1.2 }, move('charge','짧은 들이받기','charge',1150,1.45,'앞발로 땅을 긁고 직선으로 달린다. 준비 중 소드 스킬로 끊을 수 있다.'), '사바나 우유');
species(2, 'tremblingOx', '트렘블링 옥스', 'beast', 'charger', ratings(6,3,5,2,11,13), 82,28,2,2650,
  'thrust', null, { thrust: 0.85, slash: 1.2 }, move('charge','뿔 쓸어올리기','charge',1450,1.85,'양 뿔을 지면에 대고 가속한다. 돌진이 끝나면 긴 빈틈이 생긴다.'), '질긴 황소 고기');
species(2, 'redSpottedBeetle', '레드 스포티드 비틀', 'insect', 'bulwark', ratings(4,4,5,3,14,7), 72,25,3,2400,
  'bite','fangs',{ slash: 0.7, strike: 1.45 }, move('shellRam','등딱지 밀기','strike',900,1.4,'머리를 등딱지 아래로 숨긴다. 타격으로 갑각을 깨뜨리기 좋다.'), '붉은 반점 갑각');
species(2, 'windWasp', '윈드 와스프', 'insect', 'stinger', ratings(14,12,10,5,2,4), 42,22,0,1750,
  'thrust',null,{ thrust: 1.4 }, move('dive','역풍 급강하','thrust',650,1.4,'날갯소리가 끊기자마자 급강하한다. 짧은 준비 동작은 끊을 수 없다.'), '바람벌의 날개');

// the forest terraces under the city, the gorge and the foot of the tower (A54)
species(2, 'ledgeJackal', '벼랑 승냥이', 'canine', 'skirmisher', ratings(10,11,6,7,4,6), 50,22,1,1800,
  'bite','fangs',{ sweep: 1.35, thrust: 0.9 }, move('flank','벼랑 타기','bite',600,1.35,'한 단 위의 바위로 올라섰다가 옆에서 뛰어내린다. 준비가 짧아 끊을 수 없지만 휩쓸기에 걸리기 쉽다.'), '승냥이 꼬리털');
species(2, 'corkVine', '코르크 덩굴', 'plant', 'sprayer', ratings(4,1,8,9,9,5), 74,23,2,2450,
  'strike','vine',{ slash: 1.35, strike: 0.75 }, move('acidSpit','껍질 가루','spray',950,1.2,'껍질을 터뜨려 가루를 뿌린다. 가루는 가드를 통과한다. 기술 추론 후 회피 위주로 싸우면 가루의 피해가 절반이 된다.','foam'), '코르크 껍질','두드리면 튕깁니다. 줄기를 베고, 가루가 날리면 막지 말고 비키세요.');
species(2, 'hornDrover', '뿔몰이', 'humanoid', 'charger', ratings(8,7,7,6,10,10), 78,26,2,2350,
  'thrust',null,{ slash: 1.25, sweep: 1.1, thrust: 0.85 }, move('charge','숙인 뿔 돌진','charge',800,1.5,'뿔을 숙이자마자 한 줄로 달린다. 준비가 짧아 끊을 수 없고, 지나친 직후에 옆구리가 빈다.'), '몰이꾼의 채찍끈');
species(2, 'lesserTaurusStriker', '레서 토러스 스트라이커', 'humanoid', 'bruiser', ratings(6,5,8,6,13,14), 94,29,3,2600,
  'strike',null,{ slash: 1.25, thrust: 1.1, strike: 0.8 }, move('heavyCleave','쌍수 내려찍기','slam',1250,1.8,'두 손으로 망치를 머리 위까지 들었다가 내려찍는다. 긴 준비 중에 소드 스킬을 맞히면 끊긴다.'), '짧은 뿔 조각','망치가 머리 위로 올라가면 소드 스킬로 끊으세요.');
species(2, 'taurusRingHurler', '토러스 링헐러', 'humanoid', 'stinger', ratings(8,6,14,8,6,9), 66,25,1,2200,
  'strike',null,{ thrust: 1.3, charge: 1.2, slash: 0.9 }, move('ringThrow','고리 던지기','strike',800,1.5,'고리를 머리 위로 돌리다가 던진다. 준비가 짧아 끊을 수 없지만, 던진 뒤에는 한동안 빈손이다.'), '투척 고리','고리가 돌기 시작하면 찌르기나 돌진으로 거리를 지우세요.');
species(2, 'taurusIronGuard', '토러스 아이언가드', 'humanoid', 'bulwark', ratings(5,4,8,3,17,9), 98,25,4,2500,
  'slash','blade',{ strike: 1.45, slam: 1.2, slash: 0.75 }, move('shove','철갑 밀치기','strike',950,1.4,'철갑을 앞으로 세운 뒤 어깨로 민다. 준비 중에 소드 스킬로 끊을 수 있다.'), '녹슨 철갑 조각');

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

species(5, 'mournfulWraith', '몬풀 레이스', 'humanoid', 'skirmisher', ratings(9,11,7,16,3,8), 73,28,1,2100,
  'sweep',null,{ sweep: 1.3 }, move('lure','통곡의 유인','spray',1150,1.05,'통곡에 밀려 함정을 밟으면 행동이 지연된다. 기술 추론 후 방어 위주로 자리를 지키면 지연되지 않는다.','lure'), '잿빛 수의');
species(5, 'slyShrewman', '슬라이 슈루맨', 'humanoid', 'skirmisher', ratings(14,15,9,15,3,4), 62,24,1,1700,
  'slash','blade',{ sweep: 1.4 }, move('snatch','주머니 낚아채기','strike',600,0.85,'가드 없이 맞으면 이 개체의 콜 보상이 절반이 된다. 기술 추론 후 방어 위주로 싸우면 지킬 수 있다.','snatch'), '찢어진 돈주머니');
species(5, 'moldyMummy', '몰디 머미', 'humanoid', 'bruiser', ratings(3,3,8,6,13,12), 99,32,2,2650,
  'strike',null,{ slash: 1.35 }, move('heavyCleave','붕대 올가미','sweep',1200,1.65,'붕대를 크게 휘감아 친다. 베기에 약하다.'), '낡은 붕대','붕대를 감는 동안 공격을 끊으세요.');
species(5, 'ruinGolem', '유적 골렘', 'humanoid', 'bulwark', ratings(3,2,7,3,17,16), 115,34,4,2850,
  'strike',null,{ strike: 1.5, thrust: 0.7 }, move('collapse','석주 낙하','slam',1600,2,'두 주먹을 맞대면 돌기둥이 떨어진다. 준비가 길고 타격에 취약하다.'), '각인 석편');

/** The main town of each floor (C28): where the teleport gate stands. From the fourth floor on it is the only town so far. */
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
const URBUS = GATES[2]!.id, MAROME = 'f2-marome', TARAN = 'f2-taran';
const savanna = zone(2,'savanna','황금빛 사바나','meadow',{ tremblingCow: 72, tremblingOx: 28 },
  '물가에 찍힌 발굽 자국이 동쪽 산기슭까지 이어진다.', ['GGGGGTGG','GGPPCGGG','EPPGPPPG','GDGWWGPG','GGWWGGGG'], undefined,
  { roads: [road(MAROME, 7, 4), road(URBUS, 12)] });
const crags = zone(2,'east-crags','동부 바위산','meadow',{ redSpottedBeetle: 60, windWasp: 40 },
  '바위틈에서 날개가 돌에 부딪히는 소리가 난다.', ['RRRGGDRR','RGGPPPRG','EPPRRPGG','RCPPGPRR','RRGGGRRR'],savanna,
  { roads: [road(MAROME, 9, 3), road(URBUS, 20)] });
/**
 * Floor 2 made wide (A54): two more towns (C36), the forest terraces below the city, and the way to the labyrinth. Grounds,
 * maps, distances and who lives there are ours, the names of the three taurus kinds aside.
 */
UPPER_FLOORS[2]!.towns.push(
  { id: MAROME, nameKo: '마로메', kind: 'town', safeZone: true, risk: 'safeZone', canon: true, canonRef: ['C36'],
    noteKo: '사바나 가장자리의 작은 마을. 울타리가 집보다 많고, 아침마다 젖 짜는 소리가 난다.' },
  { id: TARAN, nameKo: '타란', kind: 'town', safeZone: true, risk: 'safeZone', canon: true, canonRef: ['C36'],
    noteKo: '협곡 끝의 마을. 미궁에 가장 가까워서, 탑을 오를 사람들이 광장에 모인다.' },
);
zone(2,'ledge-wood','선반 숲','forest',{},
  '도시를 떠받친 산비탈이 선반처럼 층져 있다. 아래 단으로 내려갈수록 머리 위가 어두워진다.', ['TTGPPTTD','TGPPTGTT','EPPTCPPG','TDTPPTGT','TTTGPPDT'],undefined,
  { roads: [road(URBUS, 8), road(MAROME, 14, 7)], surroundChance: 0.015, encounterChance: 0.68, spawns: [
    { monsterId: 'ledgeJackal', weight: 0.5, with: [{ monsterId: 'corkVine', chance: 0.15 }] },
    { monsterId: 'corkVine', weight: 0.4, with: [{ monsterId: 'ledgeJackal', chance: 0.3 }] },
    { monsterId: 'windWasp', weight: 0.1 }] });
const gorge = zone(2,'horn-gorge','뿔자국 협곡','crag',{},
  '벽 양쪽에 같은 높이로 긁힌 자국이 이어진다. 소가 혼자 낸 자국은 아니다.', ['RRRGPPRR','RDPPRPPG','EPPRRCPP','RGPPPPRR','RRDRGGDR'],crags,
  { roads: [road(TARAN, 5, 3), road(MAROME, 13, 6), road(URBUS, 28)], encounterChance: 0.66, surroundChance: 0.025, spawns: [
    { monsterId: 'hornDrover', weight: 0.5, with: [{ monsterId: 'tremblingOx', chance: 0.4 }] },
    { monsterId: 'tremblingOx', weight: 0.3, with: [{ monsterId: 'hornDrover', chance: 0.35 }] },
    { monsterId: 'ledgeJackal', weight: 0.2 }] });
zone(2,'labyrinth','원통 미궁 외곽','ruins',{},
  '바위산 너머 둥근 탑. 둘레의 발자국은 모두 입구 쪽으로 모이고, 나온 자국은 드물다.', ['RRDPRRPR','RPPPRPCR','EPPPPPPR','RPPRRDPR','RRPPPDPR'],gorge,
  { roads: [road(TARAN, 7, 2), road(URBUS, 34)], encounterChance: 0.66, surroundChance: 0.05, spawns: [
    { monsterId: 'lesserTaurusStriker', weight: 0.45, with: [{ monsterId: 'taurusRingHurler', chance: 0.4 }] },
    { monsterId: 'taurusRingHurler', weight: 0.25, with: [{ monsterId: 'taurusIronGuard', chance: 0.5 }] },
    { monsterId: 'taurusIronGuard', weight: 0.3, with: [{ monsterId: 'taurusRingHurler', chance: 0.35 }] }] });

/** The named one of floor 2's stories (A47, A54). It stands on no ground's table: only whoever is after it meets it. */
UPPER_MONSTERS.oneHorn = {
  named: { company: 'tremblingCow' }, role: 'charger', id: 'oneHorn', nameKo: '외뿔', sprite: 'beast', canon: false, nativeFloor: 2, level: 2,
  stats: ratings(8,7,10,6,16,16), hp: 290, atk: 33, def: 4, intervalMs: 2400, evasion: 0.03, pursuit: 0.15,
  xp: 180, col: [60, 90], drops: [{ itemId: 'tremblingOxMaterial', chance: 1 }],
  attack: { pattern: 'thrust', weapon: null }, timing: { windupMs: 600, recoverMs: 700, breakable: true },
  affinity: { slash: 1.2, sweep: 1.1, thrust: 0.85 },
  hintKo: '뿔이 있는 쪽으로만 받습니다. 없는 쪽으로 비키세요.',
  abilities: [{ id: 'charge', kind: 'charge', attack: { pattern: 'charge', weapon: null }, nameKo: '외뿔 받기',
    factKo: '고개를 한쪽으로 기울이고 길게 달려온다. 준비가 길어 소드 스킬로 끊을 수 있고, 빗나가면 한참 뒤에야 멈춘다.', chance: 0.3, power: 1.8,
    telegraphed: true, timing: { windupMs: 1300, recoverMs: 1700, breakable: true } }],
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
const bear = zone(4,'bear-wood','곰의 숲','forest',{ forestBear: 55, gaudyNepent: 45 },
  '강을 따라가면 물 아래로 이어지는 계단이 보인다.', ['TTTWWTTG','TGCWGGDT','EPPPPPGT','TGWWTPGT','TTWWWTGT']);
zone(4,'sunken','수몰 회랑','ruins',{ scuttleCrab: 70, fallenElvenGuard: 30 },
  '침수된 회랑에서 지면을 덮는 거품이 보인다.', ['RRWWWDRR','RPPPPPRW','EPWWRPCW','RRDPPPRW','WWWRRRRW'],bear);
const ruins = zone(5,'undercity','지하 유적','ruins',{ mournfulWraith: 35, slyShrewman: 35, moldyMummy: 30 },
  '울음소리를 따라가던 탐험가가 바닥의 발판을 밟았다.', ['RPRRRDPR','RPPPRRPR','EPRPPPPR','RCRPRRDR','RRRPPPRR']);
zone(5,'stone-hall','미궁 석상 회랑','ruins',{ ruinGolem: 65, moldyMummy: 35 },
  '텅 빈 복도에 무거운 발자국만 깊게 파였다.', ['RRRDPRRR','RPRRPRCR','EPPPPPPR','RPRRDRPR','RRPPPPPR'],ruins);

// Encounter planning only. Never included in field spawns or registered as playable raids.
export const FLOOR_BOSS_NOTES = {
  2: { nameKo: '아스테리오스', mechanicKo: '선행 수호자 둘과 본체의 연전', stats: ratings(10,7,11,6,17,19) },
  3: { nameKo: '네리우스', mechanicKo: '광역 독과 안전지대 이동', stats: ratings(6,2,12,12,18,15) },
  4: { nameKo: '위스게', mechanicKo: '수위 변화에 따른 이동 경로 제한', stats: ratings(15,16,12,9,14,16) },
  5: { nameKo: '푸스쿠스', mechanicKo: '방 전체가 본체인 지형 전투', stats: ratings(7,1,14,15,20,19) },
} as const;
