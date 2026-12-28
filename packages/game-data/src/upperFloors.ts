import type { AttackPattern, AttackProfile } from './attacks.ts';
import { BALANCE } from './balance.ts';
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
    evasion: 0.02, pursuit: stats.footwork / 65, xp: Math.round(hp * 0.35), col: [...monsterCol[floor]!],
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

species(3, 'treantSapling', '트렌트 새플링', 'plant', 'bruiser', ratings(5,2,6,13,8,7), 73,25,1,2450,
  'sweep','vine',{ slash: 1.35 }, move('heavyCleave','뒤집힌 가지','slam',1050,1.55,'앞뒤가 바뀌며 뒤쪽 가지가 떨어진다. 베기로 가지를 자르기 쉽다.'), '뒤틀린 어린 가지','몸통이 돌아갈 때 내려찍기를 끊으세요.');
species(3, 'roaringWolf', '로어링 울프', 'canine', 'skirmisher', ratings(11,13,7,9,5,8), 58,24,1,1850,
  'bite','fangs',{ sweep: 1.35 }, move('flank','측면 물어뜯기','bite',550,1.35,'한쪽에서 짖고 반대편으로 파고든다. 휩쓸기로 이동 경로를 덮기 좋다.'), '울림 송곳니');
species(3, 'thicketSpider', '시켓 스파이더', 'insect', 'skirmisher', ratings(9,10,11,8,4,5), 64,24,1,2150,
  'bite','fangs',{ sweep: 1.25, thrust: 1.15 }, move('web','포획 그물','spray',950,0.75,'방어를 뚫고 다음 행동을 늦춘다. 이 기술을 추론한 뒤 찌르기를 적중시키면 해당 개체의 실샘을 봉쇄한다.','web'), '끈끈한 거미실');
species(3, 'elderTreant', '엘더 트렌트', 'plant', 'bruiser', ratings(3,1,6,7,15,14), 96,30,2,2800,
  'strike','vine',{ slash: 1.35, thrust: 0.8 }, move('heavyCleave','뿌리 파도','sweep',1500,1.9,'뿌리가 지면을 가르며 솟는다. 긴 준비 중에 소드 스킬을 맞히면 끊긴다.'), '고목의 심재','뿌리가 부풀 때 소드 스킬로 끊으세요.');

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

/** The main town of each floor (C28): where the teleport gate stands, and so far the only town these floors have. */
const GATES: Record<number, { id: string; nameKo: string; noteKo: string }> = {
  2: { id: 'f2-urbus', nameKo: '울바스', noteKo: '탁자 모양 산을 파내어 만든 2층의 거점.' },
  3: { id: 'f3-zumfut', nameKo: '줌푸트', noteKo: '커다란 나무 속을 파고 층층이 쌓아 올린 3층의 거점.' },
  4: { id: 'f4-rovia', nameKo: '로비아', noteKo: '물길이 거리를 대신하는 4층의 거점.' },
  5: { id: 'f5-karluin', nameKo: '카를루인', noteKo: '오래된 유적 위에 자리 잡은 5층의 거점.' },
};

function zone(floor: number, key: string, nameKo: string, scene: HuntingAreaDef['scene'],
  weights: Record<string, number>, publicNoteKo: string, map: string[], from?: string) {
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
  };
  return id;
}

const savanna = zone(2,'savanna','황금빛 사바나','meadow',{ tremblingCow: 72, tremblingOx: 28 },
  '물가에 찍힌 발굽 자국이 동쪽 산기슭까지 이어진다.', ['GGGGGTGG','GGPPCGGG','EPPGPPPG','GDGWWGPG','GGWWGGGG']);
zone(2,'east-crags','동부 바위산','meadow',{ redSpottedBeetle: 60, windWasp: 40 },
  '바위틈에서 날개가 돌에 부딪히는 소리가 난다.', ['RRRGGDRR','RGGPPPRG','EPPRRPGG','RCPPGPRR','RRGGGRRR'],savanna);
const mist = zone(3,'mist','길 잃는 안개 숲','forest',{ treantSapling: 60, roaringWolf: 40 },
  '길을 표시한 나무가 돌아오는 길에는 반대쪽을 향해 있었다.', ['TTGTGTTT','TCPPGGDT','EGTPPTGT','TPPPGPGT','TTTGTTTT']);
zone(3,'thicket','거미줄 수림','forest',{ thicketSpider: 75, elderTreant: 25 },
  '수풀을 잇는 흰 실이 유독 한곳에 모인다.', ['TTDTTTGT','TGPPTDGT','EPPGPPGT','TGCTTPTT','TTTGGGTT'],mist);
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
