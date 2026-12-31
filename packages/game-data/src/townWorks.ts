import type { WorkLook } from '@aincrad/shared';

/**
 * The works of a town (A85, docs/WORLD.md §9): something the town cannot pay for alone. Everybody gives Col, one of two ways of
 * doing it is chosen by voices, and what it does then holds for everybody. The rules are in the engine (works.ts there), the
 * numbers in BALANCE.world.work. Server-only: a work is told of to whoever knows its town, and the texts name no other place.
 */
export type WorkEffect =
  /** `road`: the walks between these grounds and the town are shorter; `shade`: whoever rests there calms down sooner; `guard`: a camp there is found less often; `watch`: the grounds fill up more slowly */
  | { kind: 'road' | 'shade' | 'guard' | 'watch'; grounds: readonly string[] }
  /** the trader comes to this town more often */
  | { kind: 'trader' }
  /** a part of what hired hands ask for a raid on this floor is paid */
  | { kind: 'raid' };

export interface WorkWay {
  id: string;
  nameKo: string;
  /** what those who are for it say */
  textKo: string;
  /** what one hears once it stands */
  doneKo: string;
  look: WorkLook;
  does: WorkEffect;
}
export type WorkSize = 'small' | 'middle' | 'large';
export interface TownWorkDef {
  id: string;
  floor: number;
  town: string;
  /** whom it is meant for: those of a lower level are not counted on */
  level: number;
  size: WorkSize;
  nameKo: string;
  /** why it is asked for, before it has ever been built; and once it stands */
  needKo: string;
  againKo: string;
  ways: readonly [WorkWay, WorkWay];
}

export const TOWN_WORKS: readonly TownWorkDef[] = [
  {
    id: 'f1-gate-road', floor: 1, town: 'f1-town-of-beginnings', level: 1, size: 'small', nameKo: '성문 밖 길',
    needKo: '성문을 나서면 길이 곧 풀밭에 묻힌다. 멀리 나가는 사람은 한참을 돌아가고, 밤에는 성벽 그림자밖에 보이지 않는다.',
    againKo: '비가 지나가면 길은 다시 패고 기름은 떨어진다. 다음에도 손이 필요하다.',
    ways: [
      { id: 'paving', nameKo: '길 고르기', textKo: '풀을 베고 돌을 치운다. 길바닥이 드러나면 걸음이 빨라진다.', doneKo: '성문 밖 길이 훤히 드러났다. 수레가 덜컹거리지 않고 지난다.', look: 'path', does: { kind: 'road', grounds: ['f1-horunka-forest', 'f1-nepent-grove', 'f1-barren-terrace', 'f1-fallen-keep', 'f1-dim-mine'] } },
      { id: 'lamps', nameKo: '들판의 등', textKo: '들판에 등을 줄지어 세운다. 불빛이 있는 곳에는 짐승이 잘 모이지 않는다.', doneKo: '해가 지자 들판에 등이 하나씩 켜졌다. 성벽 위에서 사람들이 세어 본다.', look: 'lamps', does: { kind: 'watch', grounds: ['f1-west-field', 'f1-north-plain'] } },
    ],
  },
  {
    id: 'f1-forest-rest', floor: 1, town: 'f1-horunka', level: 3, size: 'middle', nameKo: '숲 어귀의 쉴 자리',
    needKo: '약초꾼들은 젖은 땅에 앉아서 쉰다. 지붕 하나만 있어도 다르겠다고 해마다 같은 말을 한다.',
    againKo: '숲은 사람이 만든 것을 금세 도로 가져간다. 이끼를 걷고 썩은 데를 갈아야 한다.',
    ways: [
      { id: 'hut', nameKo: '약초꾼의 오두막', textKo: '짚을 깔고 문을 단다. 눈을 감을 수 있으면 마음이 먼저 풀린다.', doneKo: '숲에 오두막이 섰다. 첫날 밤부터 누가 먼저 눕느냐로 다툰다.', look: 'hut', does: { kind: 'shade', grounds: ['f1-horunka-forest', 'f1-nepent-grove'] } },
      { id: 'bells', nameKo: '종을 매단 줄', textKo: '나무 사이에 줄을 치고 종을 단다. 무엇이 다가오면 종이 먼저 안다.', doneKo: '숲 둘레에 종을 매단 줄이 둘러졌다. 바람 부는 날에는 온 숲이 잘랑거린다.', look: 'bells', does: { kind: 'guard', grounds: ['f1-horunka-forest', 'f1-nepent-grove'] } },
    ],
  },
  {
    id: 'f1-cliff-bridge', floor: 1, town: 'f1-medai', level: 4, size: 'middle', nameKo: '벼랑의 다리',
    needKo: '돌산 너머로 가려면 벼랑을 빙 돌아야 한다. 다리가 있던 자리에는 기둥 두 개만 서 있다.',
    againKo: '벼랑의 바람은 돌도 깎는다. 틈을 메우고 널을 갈지 않으면 다시 기둥만 남는다.',
    ways: [
      { id: 'stone', nameKo: '돌다리', textKo: '돌을 쌓아 걸어서 건너게 한다. 들로 나가는 사람이 가장 덕을 본다.', doneKo: '벼랑에 돌다리가 놓였다. 처음 건넌 사람은 한가운데서 한참 아래를 내려다보았다.', look: 'bridge', does: { kind: 'road', grounds: ['f1-east-pass', 'f1-reed-marsh', 'f1-dim-mine', 'f1-mist-lake', 'f1-fallen-keep'] } },
      { id: 'wagon', nameKo: '수레 다리', textKo: '넓은 널을 깔아 수레가 지나게 한다. 떠돌이 상단이 이 마을을 빼놓지 않을 것이다.', doneKo: '벼랑에 널다리가 놓이고 첫 수레가 건넜다. 마부는 눈을 감고 있었다고 한다.', look: 'cart', does: { kind: 'trader' } },
    ],
  },
  {
    id: 'f1-reed-lookout', floor: 1, town: 'f1-reed-ferry', level: 5, size: 'middle', nameKo: '물가의 높은 자리',
    needKo: '안개가 끼면 나루에서는 열 걸음 앞도 보이지 않는다. 물에 나간 사람을 기다릴 높은 곳이 없다.',
    againKo: '물에 박은 기둥은 물이 먹는다. 아래부터 갈아 끼워야 한다.',
    ways: [
      { id: 'tower', nameKo: '안개 위 망루', textKo: '꼭대기에서 물가를 한눈에 본다. 무리가 모이기 전에 흩어 놓을 수 있다.', doneKo: '나루에 망루가 섰다. 안개 위로 머리를 내민 사람이 손을 흔든다.', look: 'tower', does: { kind: 'watch', grounds: ['f1-reed-marsh', 'f1-mist-lake'] } },
      { id: 'deck', nameKo: '물 위의 평상', textKo: '말뚝 위에 지붕을 얹은 평상을 놓는다. 마른 자리에 앉으면 어깨가 내려간다.', doneKo: '물 위에 평상이 놓였다. 신발을 벗어 두는 자리까지 따로 생겼다.', look: 'hut', does: { kind: 'shade', grounds: ['f1-reed-marsh', 'f1-mist-lake'] } },
    ],
  },
  {
    id: 'f1-front-store', floor: 1, town: 'f1-tolbana', level: 6, size: 'large', nameKo: '미궁 앞 보급소',
    needKo: '미궁으로 떠나는 사람은 모든 것을 등에 지고 간다. 돌아오는 사람은 빈손이다. 그 사이에 아무것도 없다.',
    againKo: '창고는 쓰는 만큼 빈다. 다음 원정이 떠나기 전에 다시 채워야 한다.',
    ways: [
      { id: 'store', nameKo: '원정 창고', textKo: '원정에 따라나서는 사람들의 품삯을 창고가 나누어 낸다. 더 많은 사람이 따라나설 수 있다.', doneKo: '톨바나에 원정 창고가 열렸다. 장부의 첫 줄에는 아직 아무 이름도 없다.', look: 'store', does: { kind: 'raid' } },
      { id: 'camp', nameKo: '미궁 앞 야영지', textKo: '미궁 둘레에 말뚝을 박고 파수를 세운다. 등을 보이고 잘 수 있는 자리가 생긴다.', doneKo: '미궁 앞에 야영지가 섰다. 밤에도 불빛 하나는 꺼지지 않는다.', look: 'tent', does: { kind: 'guard', grounds: ['f1-labyrinth-outskirts', 'f1-labyrinth-halls', 'f1-fallen-keep'] } },
    ],
  },
  {
    id: 'f2-stair-rails', floor: 2, town: 'f2-urbus', level: 8, size: 'small', nameKo: '산비탈 난간',
    needKo: '산을 파낸 도시라 문을 나서면 바로 비탈이다. 짐을 진 사람은 벽을 짚고 내려간다.',
    againKo: '비탈은 해마다 조금씩 흘러내린다. 난간도 따라 기운다.',
    ways: [
      { id: 'rails', nameKo: '계단과 난간', textKo: '비탈에 계단을 내고 난간을 단다. 나가는 길도 돌아오는 길도 짧아진다.', doneKo: '비탈에 난간이 이어졌다. 아이들이 미끄럼을 타다가 혼이 났다.', look: 'path', does: { kind: 'road', grounds: ['f2-savanna', 'f2-ledge-wood', 'f2-mesa-top', 'f2-wet-pasture', 'f2-echo-cave', 'f2-east-crags'] } },
      { id: 'bells', nameKo: '비탈의 종지기', textKo: '비탈 위에 종지기를 세운다. 종이 울리면 무리가 비탈로 내려오지 않는다.', doneKo: '비탈 꼭대기에 종지기가 섰다. 저녁마다 세 번, 아무 일 없다고 친다.', look: 'bells', does: { kind: 'watch', grounds: ['f2-ledge-wood', 'f2-mesa-top'] } },
    ],
  },
  {
    id: 'f2-fold-wall', floor: 2, town: 'f2-marome', level: 9, size: 'middle', nameKo: '들판의 돌담',
    needKo: '소 떼는 밤마다 울타리를 넘는다. 나무 울타리는 한 철을 버티지 못한다.',
    againKo: '소가 기대는 담은 소가 무너뜨린다. 돌을 도로 올려야 한다.',
    ways: [
      { id: 'wall', nameKo: '긴 돌담', textKo: '들을 가로질러 돌담을 쌓는다. 무리가 한쪽으로 몰리지 않는다.', doneKo: '들에 긴 돌담이 섰다. 소들이 그 그늘을 따라 걷는다.', look: 'wall', does: { kind: 'watch', grounds: ['f2-savanna', 'f2-wet-pasture'] } },
      { id: 'shed', nameKo: '목동의 헛간', textKo: '돌담에 기댄 헛간을 짓는다. 우유 냄새가 나는 곳에서는 잠이 온다.', doneKo: '들에 헛간이 섰다. 문간의 우유 통에는 마셔도 된다고 적혀 있다.', look: 'hut', does: { kind: 'shade', grounds: ['f2-savanna', 'f2-wet-pasture', 'f2-east-crags'] } },
    ],
  },
  {
    id: 'f2-cave-door', floor: 2, town: 'f2-white-hollow', level: 9, size: 'middle', nameKo: '굴 어귀의 방',
    needKo: '굴은 입을 벌린 채로 있다. 밤에는 안쪽에서 무엇이 숨 쉬는지 아무도 모른다.',
    againKo: '굴의 물기가 쇠를 먹는다. 경첩부터 갈아야 한다.',
    ways: [
      { id: 'door', nameKo: '두꺼운 문', textKo: '굴 어귀마다 문을 단다. 쉬는 사람이 문을 닫을 수 있게 된다.', doneKo: '굴 어귀에 문이 달렸다. 안에서 잠그는 문이라 다들 마음에 들어 한다.', look: 'door', does: { kind: 'guard', grounds: ['f2-echo-cave', 'f2-mesa-top'] } },
      { id: 'cellar', nameKo: '치즈 저장고', textKo: '서늘한 방을 하나 더 판다. 팔 것이 있는 마을에는 상단이 들른다.', doneKo: '굴 안에 저장고가 하나 늘었다. 상단의 마부가 벌써 줄을 서 있다.', look: 'cart', does: { kind: 'trader' } },
    ],
  },
  {
    id: 'f2-square-lodge', floor: 2, town: 'f2-taran', level: 10, size: 'large', nameKo: '원정대 숙소',
    needKo: '탑에 오르려는 사람들이 광장 바닥에서 잔다. 일어나면 등에 돌 자국이 나 있다.',
    againKo: '숙소는 하룻밤마다 낡는다. 이불을 빨고 장부를 새로 매야 한다.',
    ways: [
      { id: 'lodge', nameKo: '숙소와 장부', textKo: '숙소를 짓고, 원정에 따라나설 사람의 품삯을 함께 댄다.', doneKo: '광장 옆에 숙소가 문을 열었다. 벽에는 원정을 떠난 날짜만 적어 둔다.', look: 'store', does: { kind: 'raid' } },
      { id: 'posts', nameKo: '길목의 초소', textKo: '탑까지 가는 길에 초소를 잇는다. 쉬는 사람 곁에 깨어 있는 사람이 생긴다.', doneKo: '길목마다 초소가 섰다. 초소마다 의자가 둘인데 하나는 늘 비워 둔다.', look: 'tent', does: { kind: 'guard', grounds: ['f2-horn-gorge', 'f2-labyrinth', 'f2-arena'] } },
    ],
  },
  {
    id: 'f3-rope-way', floor: 3, town: 'f3-zumfut', level: 11, size: 'middle', nameKo: '안개 속 밧줄길',
    needKo: '안개가 내리면 아는 길도 길이 아니다. 어제 나간 사람이 오늘 문 앞을 지나쳐 갔다.',
    againKo: '밧줄은 안개를 먹으면 무거워진다. 매듭을 풀어 말리고 다시 매야 한다.',
    ways: [
      { id: 'rope', nameKo: '밧줄을 맨 길', textKo: '나무에서 나무로 밧줄을 맨다. 손으로 더듬으면 눈을 감고도 온다.', doneKo: '숲에 밧줄길이 이어졌다. 군데군데 매듭이 있다. 반쯤 왔다는 뜻이란다.', look: 'path', does: { kind: 'road', grounds: ['f3-mist', 'f3-goat-ridge', 'f3-thicket', 'f3-breathing-marsh'] } },
      { id: 'nest', nameKo: '나무 위 잠자리', textKo: '가지 위에 널을 깐다. 땅에서 자지 않으면 안개 속에서 오는 것을 피한다.', doneKo: '나무 위에 잠자리가 생겼다. 내려오기 싫다는 사람을 달래는 일이 늘었다.', look: 'tower', does: { kind: 'guard', grounds: ['f3-mist', 'f3-thicket'] } },
    ],
  },
  {
    id: 'f3-root-store', floor: 3, town: 'f3-dessel', level: 12, size: 'large', nameKo: '뿌리 아래 창고',
    needKo: '안개가 걷히는 날을 기다리느라 다들 가진 것을 먹어 버린다. 정작 떠날 날에는 빈손이다.',
    againKo: '뿌리는 자란다. 창고는 해마다 조금씩 좁아진다.',
    ways: [
      { id: 'store', nameKo: '원정 창고', textKo: '뿌리 아래 마른 방에 먹을 것과 품삯을 모아 둔다.', doneKo: '뿌리 아래 창고가 찼다. 문지기는 떠나는 날이 아니면 열어 주지 않는다.', look: 'store', does: { kind: 'raid' } },
      { id: 'hollow', nameKo: '뿌리 그늘', textKo: '탑으로 가는 길에 뿌리를 걷어 앉을 자리를 낸다.', doneKo: '뿌리 사이에 앉을 자리가 생겼다. 조용해서 제 숨소리가 들린다.', look: 'hut', does: { kind: 'shade', grounds: ['f3-labyrinth', 'f3-breathing-marsh'] } },
    ],
  },
  {
    id: 'f4-moorings', floor: 4, town: 'f4-rovia', level: 14, size: 'middle', nameKo: '물길의 나루',
    needKo: '물이 차고 빠질 때마다 배를 맬 곳이 사라진다. 어제의 나루가 오늘은 물 밑이다.',
    againKo: '물속에 있는 것은 무엇이든 닳는다. 밧줄도 말뚝도 다시 손본다.',
    ways: [
      { id: 'moor', nameKo: '높은 다리', textKo: '물이 차도 잠기지 않게 높이 놓는다. 곧장 나가고 곧장 들어온다.', doneKo: '물길 위에 높은 다리가 놓였다. 물이 빠진 날에는 모자를 던지며 논다.', look: 'bridge', does: { kind: 'road', grounds: ['f4-bear-wood', 'f4-otter-rapids', 'f4-sunken', 'f4-crescent-lake'] } },
      { id: 'pier', nameKo: '상단의 부두', textKo: '짐배가 댈 부두를 낸다. 상단은 짐을 내릴 곳이 있는 도시에 온다.', doneKo: '부두에 첫 짐배가 닿았다. 내린 짐보다 구경꾼이 많았다.', look: 'cart', does: { kind: 'trader' } },
    ],
  },
  {
    id: 'f4-raft-store', floor: 4, town: 'f4-usco', level: 15, size: 'large', nameKo: '뜬 창고',
    needKo: '탑으로 떠나는 배는 늘 급히 꾸려진다. 사람을 모을 돈은 떠나는 날에야 모인다.',
    againKo: '뜬 것은 가라앉으려고 한다. 밑을 말리고 빈 통을 더 달아야 한다.',
    ways: [
      { id: 'raft', nameKo: '품삯을 실은 뗏목', textKo: '뗏목 위에 창고를 띄워 원정에 따라나설 사람의 품삯을 모아 둔다.', doneKo: '마을 곁에 창고가 떴다. 무거울수록 가라앉아서 얼마나 모였는지 다 보인다.', look: 'store', does: { kind: 'raid' } },
      { id: 'lamps', nameKo: '물 위의 등', textKo: '물 위에 등을 띄운다. 불빛이 흔들리는 동안에는 가까이 오지 않는다.', doneKo: '물 위에 등이 떴다. 밤에는 마을이 둘로 보인다.', look: 'lamps', does: { kind: 'watch', grounds: ['f4-crescent-lake', 'f4-labyrinth'] } },
    ],
  },
  {
    id: 'f5-ruin-props', floor: 5, town: 'f5-karluin', level: 17, size: 'middle', nameKo: '유적의 골목',
    needKo: '골목 하나가 또 내려앉았다. 유적에 기대어 사는 도시라 남의 일이 아니다.',
    againKo: '유적은 하루도 가만히 있지 않는다. 어제 괸 돌을 오늘 다시 본다.',
    ways: [
      { id: 'props', nameKo: '버팀목과 통로', textKo: '무너진 골목에 버팀목을 세워 길을 다시 연다.', doneKo: '막혔던 골목이 열렸다. 버팀목마다 세운 사람들의 손자국이 찍혀 있다.', look: 'path', does: { kind: 'road', grounds: ['f5-undercity', 'f5-root-stairs', 'f5-stone-hall', 'f5-niche-lane'] } },
      { id: 'seal', nameKo: '막은 구멍', textKo: '밑에서 올라오는 구멍을 돌로 막는다.', doneKo: '구멍 열두 군데가 막혔다. 밑에서 두드리는 소리가 차츰 멀어졌다.', look: 'wall', does: { kind: 'watch', grounds: ['f5-undercity', 'f5-stone-hall'] } },
    ],
  },
  {
    id: 'f5-wall-lift', floor: 5, town: 'f5-mananarena', level: 18, size: 'large', nameKo: '벽의 빈자리',
    needKo: '맨 아래에서 맨 위까지 계단이 전부다. 원정 짐을 지고 오르다가 해가 진다.',
    againKo: '벽은 갈라지고 줄은 풀린다. 매달린 마을에서는 미룰 수 없는 일이다.',
    ways: [
      { id: 'lift', nameKo: '짐 승강대', textKo: '짐과 사람을 함께 끌어 올린다. 따라나서는 사람의 품삯도 여기에서 나눈다.', doneKo: '승강대가 움직였다. 처음 올라간 것은 사람이 아니라 빵이었다.', look: 'store', does: { kind: 'raid' } },
      { id: 'alcove', nameKo: '벽감의 잠자리', textKo: '빈 벽감을 쓸어 내고 자리를 깐다. 벽에 등을 대면 앞만 보면 된다.', doneKo: '벽감마다 자리가 깔렸다. 벽에 이름을 새기려는 사람을 말렸다.', look: 'hut', does: { kind: 'shade', grounds: ['f5-labyrinth', 'f5-niche-lane'] } },
    ],
  },
];

export const getTownWork = (id: string): TownWorkDef | undefined => TOWN_WORKS.find((w) => w.id === id);
