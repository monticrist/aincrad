import type { QuestAsk, QuestDef, QuestGoal } from './quests.ts';

/**
 * The stories of the first floor (A46, docs/QUESTS.md). People, places inside the towns and everything that happens are
 * ours; only the medicine of Horunka and the blade it is repaid with follow the source (C04), in our own words.
 *
 * How they are written:
 * - A scene is read when its step opens, wherever the player is then. It never needs them to have been in town, unless the
 *   step before it asked them there.
 * - What fills by itself leads to a scene, never to an ending: rewards are handed out where the player does something.
 * - Labels and leads name no creature one may not have met. Villagers speak of "까마귀", not of a species.
 * - Every ending is worth about the same, and leaves a line behind in a town.
 */

const BEGINNINGS = 'f1-town-of-beginnings', HORUNKA = 'f1-horunka', RAZEL = 'f1-razel', MEDAI = 'f1-medai', TOLBANA = 'f1-tolbana';
const WEST = 'f1-west-field', NORTH = 'f1-north-plain', EAST = 'f1-east-pass', FOREST = 'f1-horunka-forest', OUTSKIRTS = 'f1-labyrinth-outskirts';
const WIND = 'f1-wind-grassland', TERRACE = 'f1-barren-terrace', MARSH = 'f1-reed-marsh', KEEP = 'f1-fallen-keep', VALE = 'f1-windmill-vale', HALLS = 'f1-labyrinth-halls';
const FERRY = 'f1-reed-ferry', LAMPS = 'f1-lamp-dell', LAKE = 'f1-mist-lake', MINE = 'f1-dim-mine';

export const meet = (town: string): QuestAsk => ({ kind: 'meet', town });
export const deliver = (itemId: string, quantity: number, town: string): QuestAsk => ({ kind: 'deliver', itemId, quantity, town });
export const search = (areaId: string, minutes: number, spare?: string): QuestGoal => ({ kind: 'search', areaId, minutes, ...(spare && { spare }) });
export const slay = (areaId: string, count: number, monsterId?: string): QuestGoal => ({ kind: 'slay', areaId, count, ...(monsterId && { monsterId }) });
export const quarry = (areaId: string, monsterId: string): QuestGoal => ({ kind: 'quarry', areaId, monsterId });
export const mapped = (areaId: string, cells: number): QuestGoal => ({ kind: 'map', areaId, cells });
export const wait = (minutes: number): QuestGoal => ({ kind: 'wait', minutes });
const cells = (areaId: string, ...at: string[]) => Object.fromEntries(at.map((c) => [`map:${areaId}:${c}`, 1]));

/** Six went into the labyrinth twenty days ago. Those whom it left behind are met one by one, and nobody has the whole of it. */
const SIX = '여섯 사람';

export const STORIES: readonly QuestDef[] = [
  /* ------------------------------------------------------------ around the first town */
  {
    id: 'f1-runaway', floor: 1, level: 1, nameKo: '서문을 나간 아이', canon: false,
    summaryKo: '형을 찾겠다며 서문을 나간 아이가 돌아오지 않았다. 구조대의 미오가 함께 찾아 줄 사람을 구한다.',
    lead: { town: BEGINNINGS, map: { areaId: WEST, cells: 2 }, textKo: '서문 앞에서 구조대 조끼를 입은 사람이 지나가는 이마다 붙잡고 아이를 못 보았느냐고 묻고 있었다.' },
    giver: { nameKo: '미오', town: BEGINNINGS },
    steps: [
      {
        id: 'sword', nameKo: '덤불 속의 목검', requirement: search(WEST, 15), requirementKo: '서쪽 평원에서 루카 찾기',
        textKo: '미오가 작은 목검을 내밀었다. 성문 옆 덤불에 떨어져 있었다고 한다. “루카예요. 열한 살이고요. 형이 보이는 데까지만 나갔다 오겠다고 했대요.” 손잡이에는 이름 두 개가 나란히 새겨져 있다. 작은 발자국이 서쪽 평원으로 이어진다.',
      },
      {
        id: 'rock', nameKo: '바위 위의 아이', requirement: slay(WEST, 10, 'frenzyBoar'), requirementKo: '바위를 에워싼 멧돼지 쓰러뜨리기',
        textKo: '풀밭에 솟은 바위 위에 아이가 웅크리고 있었다. 아래에서는 멧돼지들이 흙을 긁으며 맴돈다. 루카는 울지 않으려고 입술을 깨물고 있다. “거기 꼼짝 말고 있어.” 그렇게만 말하고 바위를 등지고 섰다.',
      },
      {
        id: 'brother', nameKo: '형이 서 있던 언덕',
        textKo: '멧돼지가 흩어진 뒤에야 루카가 바위에서 내려왔다. “첫날에 형이 저기서 싸웠대요. 저를 먼저 성문으로 보내고요.” 아이가 가리키는 언덕까지는 한참이고, 해는 기울고 있다. 목검에 새겨진 이름 하나를 어디서 보았는지 그제야 떠올랐다. 서문 안쪽의 명판, 돌아오지 못한 사람들의 줄이었다.',
        branches: [
          { id: 'home', nameKo: '루카를 업고 돌아간다', textKo: '해가 지기 전에 성문으로 간다. 이름 이야기는 가는 길에 꺼낸다.', next: 'road' },
          { id: 'hill', nameKo: '언덕까지 같이 간다', textKo: '늦더라도 한 번은 보게 한다. 대신 곁에서 떨어지지 않는다.', next: 'hill' },
        ],
      },
      {
        id: 'road', nameKo: '업고 가는 길', requirement: meet(BEGINNINGS), requirementKo: '시작의 도시에서 미오 만나기', actionKo: '루카를 데려다주기', next: 'end:home',
        textKo: '루카는 가벼웠다. 명판 이야기를 꺼내자 등 뒤가 조용해졌다. “알고 있었어요.” 한참 만에 들려온 목소리였다. “그래도 형이 서 있던 데를 보고 싶었어요.” 성문의 불빛이 보이기 시작한다.',
      },
      {
        id: 'hill', nameKo: '언덕 위의 방패', requirement: meet(BEGINNINGS), requirementKo: '시작의 도시에서 미오 만나기', actionKo: '루카와 함께 들어가기', next: 'end:farewell',
        textKo: '언덕에는 부러진 방패가 반쯤 묻혀 있었다. 안쪽에 목검과 같은 글씨로 이름이 새겨져 있다. 루카는 흙을 다 털어 낼 때까지 말이 없었다. “형은 도망가지 않았네요.” 방패는 아이가 들기에 너무 컸지만, 끝까지 제가 들겠다고 했다.',
      },
    ],
    endings: [
      {
        id: 'home', nameKo: '명판 앞의 목검', reward: { xp: 90, col: 120, items: { healingPotion: 2 } },
        textKo: '미오는 잠든 아이를 받아 안고 오래 고개를 숙였다. 이튿날 아침, 명판 앞에 작은 목검이 놓여 있었다. 새겨진 이름 둘 가운데 형의 이름이 위로 오도록.',
        trace: { town: BEGINNINGS, textKo: '서문 명판 앞에 작은 목검이 놓여 있다.' },
      },
      {
        id: 'farewell', nameKo: '소리 내어 읽은 이름', reward: { xp: 90, col: 120, items: { healingPotion: 2 } },
        textKo: '루카는 제 발로 성문을 걸어 들어와 명판 앞에 섰다. 그리고 형의 이름을 소리 내어 읽었다. 지나가던 사람들이 하나둘 멈춰 섰다. 미오가 어깨에 손을 얹자, 그제야 루카가 울었다.',
        trace: { town: BEGINNINGS, textKo: '서문 명판 앞에 낡은 방패가 기대어 있다. 누군가 매일 흙을 닦는다.' },
      },
    ],
    beside: {
      who: ['npc-support-1', 'npc-b-tabi', 'npc-b-marta', 'npc-b-ode'],
      asksKo: '“저기, 지금 나가시는 길이에요?” 구조대 조끼를 입은 사람이 앞을 막아섰다. 단검 옆에 작은 목검이 하나 더 꽂혀 있다. “미오라고 해요. 열한 살짜리 아이가 이 문으로 나갔는데 아직 안 돌아왔어요. 혼자서는 들판을 다 볼 수가 없어요. 같이 찾아 주시면 제가 곁에서 걸을게요.” 말하는 동안에도 눈은 자꾸 문밖으로 갔다.',
      grownKo: '“방금 몸이 가벼워졌죠? 저도 처음엔 놀랐어요. 이제 어떻게 싸울지는 스스로 정하는 거예요.”',
      partsKo: '“수고했어요.” 미오가 조끼 끈을 고쳐 맸다. “저 들판에는 아직 못 돌아온 사람이 많아요. 당분간 같이 다닐게요. 계속 지켜보지 않아도 돼요. 위험하면 물러나고, 지치면 돌아와서 쉴 테니까. 나머지는 우리가 맡을게요. 무슨 일이 있었는지는 다녀와서 전부 말해 드릴게요.”',
      mournsKo: '“…전에도 이 문을 같이 나선 사람이 있었어요. {name}. 지금은 저 안쪽 명판에 이름이 있어요.” 미오가 조끼 끈을 고쳐 맸다. “이번에는 꼭 같이 돌아와요.”',
      steps: {
        sword: {
          requirement: search(WEST, 3),
          textKo: '서문을 나서자 미오가 목검을 건넸다. “성문 옆 덤불에 떨어져 있었어요. 루카 거예요. 형이 보이는 데까지만 나갔다 오겠다고 했대요.” 손잡이에는 이름 두 개가 나란히 새겨져 있다. 작은 발자국이 풀밭으로 이어진다. 멀리서 무언가 흙을 긁는 소리가 났다.',
          asidesKo: [
            '“발자국이 풀숲 쪽으로 휘었어요. 천천히 가요.”',
            '“싸움이 길어지면 제가 옆으로 돌게요. 혼자 다 막지 않아도 돼요.”',
            '“저기 풀이 누워 있어요. 작은 애가 엎드렸던 자리 같아요.”',
          ],
        },
        rock: {
          requirement: slay(WEST, 5, 'frenzyBoar'),
          textKo: '풀밭에 솟은 바위 위에 아이가 웅크리고 있었다. 아래에서는 멧돼지들이 흙을 긁으며 맴돈다. “루카! 거기 꼼짝 말고 있어!” 미오가 소리치고는 이쪽을 보았다. “등은 제가 볼게요. 앞을 부탁해요.”',
          asidesKo: ['“루카, 눈 감고 있어! 금방 끝나!”', '“줄고 있어요. 남은 것도 같은 식으로요.”'],
        },
        brother: {
          textKo: '멧돼지가 흩어진 뒤에야 루카가 바위에서 내려왔다. “첫날에 형이 저기서 싸웠대요. 저를 먼저 성문으로 보내고요.” 아이가 가리키는 언덕까지는 한참이고, 해는 기울고 있다. 목검에 새겨진 이름 하나를 어디서 보았는지 그제야 떠올랐다. 서문 안쪽의 명판, 돌아오지 못한 사람들의 줄이었다. 미오도 알아본 얼굴이었다. “어느 쪽이든 따라갈게요. 정해 주세요.”',
          // the first level is reached here, whatever the hunt has brought by then
          branches: { home: { reward: { xp: 100 }, homeward: BEGINNINGS }, hill: { reward: { xp: 100 }, homeward: BEGINNINGS } },
        },
        road: {
          requirementKo: '시작의 도시로 돌아가기',
          asidesKo: ['“뒤는 제가 볼게요. 루카를 부탁해요.”', '“성문이 보여요. 조금만 더요.”'],
        },
        hill: {
          requirementKo: '시작의 도시로 돌아가기',
          textKo: '언덕에는 부러진 방패가 반쯤 묻혀 있었다. 안쪽에 목검과 같은 글씨로 이름이 새겨져 있다. 루카는 흙을 다 털어 낼 때까지 말이 없었고, 미오도 묻지 않았다. “형은 도망가지 않았네요.” 방패는 아이가 들기에 너무 컸지만, 끝까지 제가 들겠다고 했다.',
          asidesKo: ['“무거우면 말해. 한쪽만 들어 줄게.”', '“성문이 보여요. 조금만 더요.”'],
        },
      },
      endings: {
        home: {
          reward: { xp: 40, col: 120, items: { healingPotion: 2 } },
          textKo: '미오는 잠든 아이를 받아 안고 구조대 막사에 눕혔다. 돌아 나오는 길에 보니 명판 앞에 작은 목검이 놓여 있었다. 새겨진 이름 둘 가운데 형의 이름이 위로 오도록.',
        },
        farewell: { reward: { xp: 40, col: 120, items: { healingPotion: 2 } } },
      },
    },
  },
  {
    id: 'f1-fisher', floor: 1, level: 2, nameKo: '저수지의 빈자리', canon: false,
    summaryKo: '저수지의 낚시꾼은 늘 의자를 두 개 편다. 하나는 며칠째 비어 있다.',
    lead: { town: BEGINNINGS, level: 2, textKo: '저수지에서 낚시꾼이 의자를 두 개 펴 놓고 하나에만 앉아 있었다.' },
    giver: { nameKo: '저수지의 낚시꾼', town: BEGINNINGS },
    steps: [
      {
        id: 'seat', nameKo: '의자 두 개', requirement: deliver('riverTrout', 5, BEGINNINGS), requirementKo: '강송어 5마리 건네기 (건네면 사라집니다)', actionKo: '강송어 건네기',
        textKo: '“여기 앉던 친구가 요즘 안 와.” 낚시꾼이 턱으로 빈 의자를 가리켰다. 첫날부터 열흘을 나란히 앉아 있던 사람이라고 한다. 이름은 묻지 않았고, 그쪽도 말하지 않았다. “올 때가 됐는데 구울 고기가 없으면 곤란하지. 강송어 다섯 마리만 보태 주겠나.”',
      },
      {
        id: 'fire', nameKo: '불 앞에서', requirement: wait(20), requirementKo: '송어가 익기를 기다리기',
        textKo: '꼬챙이에 꿴 송어가 천천히 익어 간다. 낚시꾼은 말이 없고 찌는 움직이지 않는다. 기다리는 데에도 재주가 필요한 모양이다.',
      },
      {
        id: 'guest', nameKo: '돌아온 사람', requirement: meet(BEGINNINGS), requirementKo: '저수지에 함께 앉기', actionKo: '의자에 앉기', next: 'end:three',
        textKo: '해 질 무렵 누군가 의자 앞에 멈춰 섰다. 창을 멘 젊은 사람이다. “무서워서 못 나가겠다고 했었죠. 오늘 혼자 들판에 나갔다 왔어요.” 낚시꾼은 놀라는 기색도 없이 송어 한 마리를 내밀었다. “식겠다. 앉아.”',
      },
    ],
    endings: [{
      id: 'three', nameKo: '세 번째 의자', reward: { xp: 60, col: 110, items: { healingPotion: 1 } },
      textKo: '셋이서 뼈만 남을 때까지 먹었다. 싸우러 나가는 이야기는 아무도 꺼내지 않았다. 일어설 때 낚시꾼이 접어 둔 의자를 하나 더 꺼내 폈다. “자네 거야.”',
      trace: { town: BEGINNINGS, textKo: '저수지에 의자가 세 개 펴져 있다.' },
    }],
  },
  {
    id: 'f1-supply', floor: 1, level: 3, nameKo: '따뜻한 수레', canon: false,
    summaryKo: '전선의 사람들은 굳은 빵으로 버틴다. 도르카는 더운 솥을 식기 전에 톨바나까지 나르겠다고 한다.',
    lead: { town: BEGINNINGS, level: 3, after: ['f1-runaway'], textKo: '북문 앞에서 도르카가 커다란 솥을 수레에 싣다가 발등을 찧고 투덜거리고 있었다.' },
    giver: { nameKo: '도르카', town: BEGINNINGS },
    steps: [
      {
        id: 'pot', nameKo: '빈 솥', requirement: deliver('boarMeat', 12, BEGINNINGS), requirementKo: '멧돼지 고기 12개 건네기 (건네면 사라집니다)', actionKo: '고기 건네기',
        textKo: '“전선 사람들이 뭘 먹고 싸우는지 알아? 굳은 빵이야.” 도르카가 빈 솥을 두드렸다. 더운 스튜를 식기 전에 톨바나까지 실어 나르자는 것이다. 다들 웃었다고 한다. “웃으라지. 고기부터 구해 와. 멧돼지 열두 마리분.”',
      },
      {
        id: 'smell', nameKo: '북문을 나서는 냄새', requirement: slay(NORTH, 30), requirementKo: '북문 대평원에서 수레로 몰려드는 것들 물리치기',
        textKo: '화로를 실은 수레가 북문을 나섰다. 뚜껑 틈으로 새는 김이 평원을 건너간다. 배고픈 것이 사람만은 아니다. 풀숲 여기저기가 흔들리기 시작했다.',
      },
      {
        id: 'wheel', nameKo: '부러진 바퀴', requirement: search(NORTH, 15), requirementKo: '바퀴를 고치는 동안 북문 대평원 지키기',
        textKo: '평원 한가운데서 바퀴가 부러졌다. 화로의 불은 약해지고 해는 넘어간다. 도르카가 수레 밑에 들어가 망치질을 한다. “등 좀 봐 줘. 이 소리에 뭐가 올지 몰라.”',
      },
      {
        id: 'warm', nameKo: '아직 따뜻한 솥', requirement: meet(TOLBANA), requirementKo: '톨바나까지 수레 끌고 가기', actionKo: '솥 내리기', tells: { [`town:${TOLBANA}:place`]: 1 },
        textKo: '골짜기의 풍차가 보일 때쯤 도르카가 뚜껑을 열어 보았다. 뜨겁지는 않다. 하지만 따뜻하다. “봤지?” 어두워서 얼굴은 보이지 않았지만 목소리로 알 수 있었다. 여기서부터는 도르카도 길을 안다.',
      },
      {
        id: 'bowl', nameKo: '첫 그릇',
        textKo: '광장에 줄이 생겼다. 방금 미궁에서 나온 사람들이 그릇을 들고 서서 서로 먼저 먹으라고 실랑이를 한다. 줄 끝 계단에는 줄을 서지 않은 사람이 하나 앉아 있다. 등잔 여섯 개를 늘어놓고 심지를 다듬는 중이다. 국자를 든 손이 잠깐 멈췄다.',
        branches: [
          { id: 'line', nameKo: '줄부터 퍼 준다', textKo: '식기 전에 한 사람이라도 더 먹인다.', next: 'end:line' },
          { id: 'stair', nameKo: '계단으로 한 그릇을 가져간다', textKo: '줄에 서지 않는 사람이 더 배고픈 법이다.', next: 'end:stair' },
        ],
      },
    ],
    endings: [
      {
        id: 'line', nameKo: '닦아 먹은 솥', reward: { xp: 200, col: 240, items: { healingPotion: 3 } },
        textKo: '솥은 금세 바닥을 드러냈다. 누군가는 빵으로 솥 안을 닦아 먹었고, 누군가는 며칠 만에 웃었다. 도르카가 빈 수레를 돌리며 말했다. “다음에는 두 솥이다.”',
        trace: { town: TOLBANA, textKo: '닷새에 한 번, 더운 솥을 실은 수레가 들어온다.' },
      },
      {
        id: 'stair', nameKo: '등잔 곁의 저녁', reward: { xp: 200, col: 240, items: { healingPotion: 3 } },
        textKo: '그 사람은 로엔이라고 했다. 그릇을 받고도 심지를 마저 다듬은 뒤에야 한 숟갈을 떴다. “여섯 그릇이었으면 좋았을 텐데요.” 무슨 뜻인지는 말하지 않았다. 다음 수레에는 작은 냄비가 하나 더 실렸다.',
        trace: { town: TOLBANA, textKo: '광장 계단에 더운 그릇 하나가 따로 놓인다.' },
      },
    ],
  },
  {
    id: 'f1-forge', floor: 1, level: 5, nameKo: '부러진 검의 값', arcKo: SIX, canon: false,
    summaryKo: '서문 대장간의 어린 도제가 찾으러 오지 않는 손님의 부러진 검을 몰래 잇고 있다.',
    lead: { town: BEGINNINGS, itemId: 'koboldScrap', textKo: '가방 속의 쇳조각을 본 대장간 도제가 손짓으로 불렀다. 도제장 몰래 할 이야기가 있다고 한다.' },
    giver: { nameKo: '엘로', town: BEGINNINGS },
    steps: [
      {
        id: 'broken', nameKo: '모루 밑의 검', requirement: deliver('koboldScrap', 4, BEGINNINGS), requirementKo: '코볼트 쇳조각 4개 건네기 (건네면 사라집니다)', actionKo: '쇳조각 건네기',
        textKo: '엘로가 모루 밑에서 천에 싼 검을 꺼냈다. 두 동강이 나 있다. “손님이 맡긴 건데 찾으러 안 와요. 스무 날이 넘었어요. 도제장님은 녹여서 못이나 만들래요.” 잘 손질해 온 검이다. 자루 안쪽에 새긴 이름은 첫 글자만 남았다. ‘하’.',
      },
      {
        id: 'hammer', nameKo: '밤새 나는 소리', requirement: wait(8 * 60), requirementKo: '검이 이어지기를 기다리기',
        textKo: '달구고, 두드리고, 식히고, 다시 달군다. 엘로는 모루 옆에서 졸다가 망치를 놓치고, 또 집어 든다. 여덟 시간은 걸린다고 한다. 도제장의 방에는 불이 켜져 있다. 망치 소리가 들릴 텐데도 내다보지 않는다.',
      },
      {
        id: 'word', nameKo: '딱 한 줄', requirement: meet(BEGINNINGS), requirementKo: '시작의 도시에서 대장간 들르기', actionKo: '검을 보러 가기',
        textKo: '엘로에게서 전갈이 왔다. 글씨는 비뚤비뚤하고, 내용은 딱 한 줄이다. ‘붙었어요!!’',
      },
      {
        id: 'owner', nameKo: '이어진 자리',
        textKo: '검에는 흉터 같은 선이 하나 남았다. 엘로가 묻는다. “이제 찾으러 올까요?” 언제부터인지 도제장이 뒤에 서 있었다. “주인은 빌린 검을 들고 미궁에 갔다. 이게 부러져서.” 대장간이 조용해졌다.',
        branches: [
          { id: 'keep', nameKo: '주인의 자리에 걸어 둔다', textKo: '맡은 물건은 찾으러 올 때까지 맡은 것이다.', next: 'end:keep' },
          { id: 'lend', nameKo: '쓸 사람에게 쥐여 준다', textKo: '걸려 있으라고 만든 검이 아니다.', next: 'end:lend' },
        ],
      },
    ],
    endings: [
      {
        id: 'keep', nameKo: '수리 끝남', reward: { xp: 210, col: 380 },
        textKo: '도제장은 벽의 가장 좋은 자리를 비우고 검을 걸었다. 그 밑에 엘로가 써 붙였다. ‘하겐 님 것. 수리 끝남.’ 이름은 장부에 있었다고 한다. 그날부터 엘로는 제 망치를 갖게 되었다.',
        trace: { town: BEGINNINGS, textKo: '서문 대장간 벽 한가운데에 흉터 있는 검이 걸려 있다.' },
      },
      {
        id: 'lend', nameKo: '빌려줌', reward: { xp: 210, col: 380 },
        textKo: '며칠 뒤 첫 싸움을 앞둔 사람이 그 검을 들고 서문을 나섰다. 엘로가 문밖까지 따라 나가 소리쳤다. “부러지면 또 가져오세요!” 저녁에 그 사람은 제 발로 돌아왔다. 도제장이 장부의 ‘하겐’ 옆에 한 줄을 적었다. ‘빌려줌.’',
        trace: { town: BEGINNINGS, textKo: '서문 대장간에 처음 나서는 사람에게 고친 무기를 빌려주는 선반이 생겼다.' },
      },
    ],
  },

  /* ------------------------------------------------------------ Horunka */
  {
    id: 'f1-medicine', floor: 1, level: 4, nameKo: '숲의 약', canon: false, canonRef: ['C04'],
    summaryKo: '호른카의 끝 집에서 아이가 앓고 있다. 약에 넣을 씨방은 숲의 꽃 피운 식물에서만 나온다.',
    lead: { town: HORUNKA, knows: 'monster:littleNepenthes:sighted', textKo: '호른카 끝 집의 창문으로 냄비 끓는 소리와 마른기침 소리가 함께 새어 나왔다.' },
    giver: { nameKo: '끝 집의 여인', town: HORUNKA },
    steps: [
      {
        id: 'water', nameKo: '물만 끓는 냄비', requirement: deliver('nepenthesOvule', 1, HORUNKA), requirementKo: '꽃 피운 식물의 씨방 건네기 (건네면 사라집니다)', actionKo: '씨방 건네기',
        tells: { 'monster:littleNepenthes:ability:flower': 1, 'monster:littleNepenthes:ability:fruit': 1 },
        textKo: '냄비에는 물뿐이었다. 안쪽 방에서 기침 소리가 난다. “꽃을 피운 것에서만 나오는 씨방이 있어야 해요. 붉은 열매를 단 것은 건드리지 마세요. 터지면 숲이 몰려와요.” 여인은 물 한 잔을 내밀며 몇 번이나 고맙다고 했다. 아직 아무것도 하지 않았는데도.',
      },
      {
        id: 'brew', nameKo: '초록빛', requirement: wait(30), requirementKo: '약이 달여지기를 기다리기',
        textKo: '씨방을 넣자 물빛이 천천히 초록으로 변했다. 여인은 불 앞을 떠나지 않는다. 반 시간은 걸린다고 한다. 안쪽 방의 기침이 조금 잦아든 것도 같다.',
      },
      {
        id: 'cup', nameKo: '약 한 그릇', requirement: meet(HORUNKA), requirementKo: '호른카의 끝 집에 들르기', actionKo: '문가에서 기다리기', next: 'end:chest',
        textKo: '여인이 그릇을 들고 안쪽 방으로 들어간다. 문틈으로 작은 손이 그릇을 받아 드는 것이 보인다.',
      },
    ],
    endings: [{
      id: 'chest', nameKo: '궤짝 속의 날', reward: { xp: 120, weaponLine: 'anneal' },
      textKo: '기침이 멎은 방에서 웃음소리가 났다. 여인이 궤짝 밑에서 천에 싼 무기를 꺼냈다. “떠난 사람 것이에요. 이제 쓸 사람이 가져가야지요.” 문을 나서는데 등 뒤에서 냄비에 다시 물 붓는 소리가 들렸다. 다음에 이 문을 두드리는 사람도 같은 기침 소리를 듣게 될 것이다.',
      trace: { town: HORUNKA, textKo: '끝 집의 냄비는 오늘도 끓고 있다.' },
    }],
  },
  {
    id: 'f1-letters', floor: 1, level: 3, nameKo: '마지막 한 통', arcKo: SIX, canon: false,
    summaryKo: '마을 사이로 편지를 나르는 오린의 가방에 전하지 못한 편지가 한 통 남았다. 받을 사람은 숲으로 들어간 뒤 소식이 없다.',
    lead: { town: HORUNKA, textKo: '호른카의 우물가에 우편 가방을 멘 사람이 편지 한 통을 들고 앉아 있었다.' },
    giver: { nameKo: '오린', town: HORUNKA },
    steps: [
      {
        id: 'envelope', nameKo: '모서리가 닳은 편지', requirement: search(FOREST, 20), requirementKo: '호른카 숲에서 여섯 사람의 야영지 찾기',
        textKo: '“스무 날째 들고 다녔어요.” 오린이 보여 준 겉봉에는 ‘니나에게’라고만 적혀 있다. 여섯이서 숲을 지나 미궁으로 간다고 했고, 돌아오는 길에 찾아가겠다고 했다. “숲 안쪽은 제 다리로는 못 가요. 야영한 자리라도 찾으면 거기 두고 오려고요.”',
      },
      {
        id: 'camp', nameKo: '그릇 여섯 개', requirement: meet(BEGINNINGS), requirementKo: '시작의 도시에서 하임 찾아가기', actionKo: '하임의 방문 두드리기',
        textKo: '쓰러진 나무 뒤에 야영한 자리가 있었다. 재는 식은 지 오래고, 씻어서 엎어 둔 나무 그릇이 여섯 개다. 금방 돌아올 사람들이 두고 간 모양새다. 그릇 하나에 접은 쪽지가 끼워져 있다. ‘하임에게. 이번에는 꼭 답장할게. 니나.’ 편지를 보낸 사람은 시작의 도시에 있다.',
      },
      {
        id: 'heim', nameKo: '답장을 기다리는 사람',
        textKo: '하임은 여관 창가에 앉아 있었다. 첫날부터 방을 나서지 못하는 사람이라고 여관 주인이 귀띔했다. “니나가 제 몫까지 걸어 보고 와서 이야기해 주기로 했어요. 답장이 왔나요?” 손에는 쪽지 한 장이 있고, 숲에는 그릇 여섯 개가 아직 엎어져 있다.',
        branches: [
          { id: 'all', nameKo: '본 것을 모두 말한다', textKo: '엎어 둔 그릇과 식은 재까지 그대로 전한다.', next: 'end:door' },
          { id: 'note', nameKo: '쪽지만 건넨다', textKo: '답장은 왔다. 나머지는 하임이 물을 때 대답한다.', next: 'end:reply' },
        ],
      },
    ],
    endings: [
      {
        id: 'door', nameKo: '백 걸음', reward: { xp: 140, col: 180 },
        textKo: '하임은 울지 않았다. 대신 이튿날 아침 처음으로 여관 문을 열고 나왔다. 서문의 명판까지 백 걸음쯤. “니나 이름은 없네요. 아직은.” 그 말이 희망인지 아닌지는 묻지 않았다. 하임은 다음 날에도 나왔다.',
        trace: { town: BEGINNINGS, textKo: '하임이 매일 아침 여관에서 서문까지 걷는다.' },
      },
      {
        id: 'reply', nameKo: '새 편지', reward: { xp: 140, col: 180 },
        textKo: '하임은 쪽지를 몇 번이나 폈다 접었다. “이번에는 꼭이라니. 늘 그래요.” 그렇게 웃고는 새 종이를 꺼냈다. 오린의 가방에는 다시 니나에게 가는 편지가 들어 있다. 오린은 그 편지를 맨 앞 칸에 넣었다.',
        trace: { town: BEGINNINGS, textKo: '여관 창가에 늦게까지 불이 켜져 있다. 하임이 편지를 쓴다.' },
      },
    ],
  },

  /* ------------------------------------------------------------ Razel */
  {
    id: 'f1-grey-muzzle', floor: 1, level: 4, nameKo: '잿빛주둥이', canon: false,
    summaryKo: '라젤의 양이 밤마다 한 마리씩 사라진다. 양치기 토비아는 주둥이가 잿빛인 늑대를 의심한다.',
    lead: { map: { areaId: WIND, cells: 6 }, textKo: '바람결 초원의 진흙에 손바닥보다 큰 발자국이 찍혀 있었다. 누군가 둘레에 말뚝을 박아 표시해 두었다. 라젤의 양치기가 하는 방식이라고 한다.' },
    giver: { nameKo: '토비아', town: RAZEL },
    steps: [
      {
        id: 'tracks', nameKo: '비어 가는 우리', requirement: search(WIND, 20), requirementKo: '바람결 초원에서 발자국 뒤쫓기',
        textKo: '한 달 사이 양 일곱 마리가 없어졌다고 한다. “주둥이가 잿빛인 놈이야. 다른 놈들은 사람을 보면 덤비는데 그놈은 쳐다보기만 해. 그게 더 무서워.” 토비아는 발자국의 본을 뜬 나뭇조각을 쥐여 주었다. 이번 달 안에 잡지 못하면 양을 팔고 마을을 떠날 생각이라고 한다.',
      },
      {
        id: 'bones', nameKo: '바위틈의 뼈',
        textKo: '발자국 끝에 양의 뼈가 있었다. 이빨 자국은 없고 찔린 구멍만 가득하다. 바위틈에 커다란 벌집이 걸려 있고, 그 앞에는 벌의 잔해가 수북하다. 잿빛 주둥이의 늑대가 벌집과 마을 사이에 앉아 이쪽을 본다. 귀가 찢어졌고, 많이 늙었다. 양을 데려간 것은 이 늑대가 아니다. 하지만 토비아가 바라는 것은 늑대의 가죽이다.',
        branches: [
          { id: 'hunt', nameKo: '늑대를 쓰러뜨린다', textKo: '언젠가는 사람을 물지도 모른다. 이름 있는 괴물과 싸우게 된다.', next: 'hunt' },
          { id: 'spare', nameKo: '늑대를 두고 벌집을 지켜본다', textKo: '무엇이 마을을 지키고 있었는지 확인한다. 그동안 늑대는 한 마리도 해치지 않는다.', next: 'watch' },
        ],
      },
      {
        id: 'hunt', nameKo: '등을 보인 늑대', requirement: quarry(WIND, 'greyMuzzle'), requirementKo: '바람결 초원에서 잿빛주둥이 쓰러뜨리기',
        textKo: '늑대는 도망치지 않았다. 천천히 일어나, 처음으로 벌집에 등을 보였다. 몸의 흉터는 모두 앞쪽에 있다.',
      },
      {
        id: 'pelt', nameKo: '가벼운 가죽', requirement: meet(RAZEL), requirementKo: '라젤의 토비아에게 가죽 가져가기', actionKo: '가죽 건네기', next: 'end:pelt',
        textKo: '늑대가 쓰러지자 바위틈이 웅웅거리기 시작했다. 가죽은 생각보다 가벼웠다. 찔린 자국이 셀 수 없이 많다. 모두 오래된 것이다.',
      },
      {
        id: 'watch', nameKo: '늙은 보초', requirement: search(WIND, 30, 'direWolf'), requirementKo: '늑대를 해치지 않고 바람결 초원의 벌집 지켜보기',
        textKo: '해가 지자 벌집이 움직이기 시작했다. 벌 떼가 마을 쪽으로 방향을 잡을 때마다 늑대가 일어나 앞을 막는다. 덤불에 몸을 낮추고 세어 보았다. 하룻밤에 네 번이었다.',
      },
      {
        id: 'report', nameKo: '본 대로', requirement: meet(RAZEL), requirementKo: '라젤의 토비아에게 본 것을 말하기', actionKo: '본 대로 말하기', next: 'end:wages',
        textKo: '날이 밝자 늑대는 절뚝이며 풀숲으로 돌아갔다. 토비아에게 할 말은 정해졌다. 믿게 하는 것이 문제다.',
      },
    ],
    endings: [
      {
        id: 'pelt', nameKo: '지붕 위의 가죽', reward: { xp: 230, col: 230 },
        textKo: '토비아는 고맙다며 가죽을 받아 들었다. 다음 날 아침 양이 두 마리 더 없어졌다. 이번에는 토비아도 뼈를 보았다. “내가 사람을 잘못 보냈군.” 양치기는 가죽을 우리 지붕에 걸었다. 바람이 불면 털이 벌집 쪽으로 눕는다.',
        trace: { town: RAZEL, textKo: '양 우리 지붕에 잿빛 가죽이 걸려 있다.' },
      },
      {
        id: 'wages', nameKo: '품삯', reward: { xp: 260, col: 230 },
        textKo: '토비아는 못 믿겠다는 얼굴이었지만 그날 밤 우리 밖에 앉아 직접 보았다. 이튿날부터 우리 앞에 고기가 한 덩이씩 놓였다. 아침이면 고기는 없고, 양은 그대로다. “품삯이야.” 토비아가 말했다.',
        trace: { town: RAZEL, textKo: '양 우리 앞에 매일 밤 고기가 한 덩이 놓인다. 품삯이라고 한다.' },
      },
    ],
  },
  {
    id: 'f1-cream', floor: 1, level: 4, nameKo: '빵에 바를 것', canon: false, canonRef: ['C34'],
    summaryKo: '라젤의 암소가 밤마다 울타리를 부수고 나간다. 그 뒤로 젖이 나오지 않아 빵에 바를 것이 없다.',
    lead: { town: RAZEL, level: 3, textKo: '라젤의 식탁마다 검은 빵만 놓여 있었다. 빈 크림 단지를 든 사람이 부서진 울타리 앞에 서 있다.' },
    giver: { nameKo: '베르타', town: RAZEL },
    steps: [
      {
        id: 'fence', nameKo: '부서진 울타리', requirement: search(WIND, 20), requirementKo: '바람결 초원에서 암소의 발자국 따라가기',
        textKo: '“순한 애였어. 사흘 전까지는.” 베르타가 부러진 말뚝을 주워 들었다. 암소는 해가 지면 울타리를 부수고 나갔다가 새벽에 뿔에 흙을 묻히고 돌아온다고 한다. 젖은 한 방울도 나오지 않는다. “어디 가는지만 봐 줘.” 깊게 팬 발굽 자국이 바람결 초원으로 이어진다.',
      },
      {
        id: 'charge', nameKo: '들이받는 쪽', requirement: slay(WIND, 20), requirementKo: '바람결 초원에서 암소에게 몰려드는 것들 물리치기',
        textKo: '초원 한가운데서 암소가 짐승들을 들이받고 있었다. 쫓기는 줄 알았는데 쫓는 쪽이었다. 하나를 날려 보내면 다시 같은 자리로 돌아가 선다. 등 뒤에 마른 구덩이가 하나 있다. 그 안에서 가느다란 울음소리가 들렸다.',
      },
      {
        id: 'calf', nameKo: '구덩이 속의 송아지',
        textKo: '송아지는 태어난 지 며칠 되지 않아 보였다. 다리 하나가 돌 틈에 끼어 부어 있다. 어미는 밤마다 와서 젖을 먹이고, 낮에는 아무 일 없다는 듯 우리로 돌아갔던 것이다. 돌은 치웠다. 송아지는 일어서려다 주저앉았다. 해가 지고 있다.',
        branches: [
          { id: 'carry', nameKo: '송아지를 안고 돌아간다', textKo: '더 어두워지기 전에 마을로 간다. 어미도 따라올 것이다.', next: 'carry' },
          { id: 'stay', nameKo: '걸을 수 있을 때까지 지킨다', textKo: '어미가 하던 일을 하룻밤 나눠서 한다.', next: 'stay' },
        ],
      },
      {
        id: 'carry', nameKo: '뒤따르는 발소리', requirement: meet(RAZEL), requirementKo: '라젤의 베르타에게 송아지 데려가기', actionKo: '송아지 내려놓기', next: 'end:carry',
        textKo: '송아지는 보기보다 무거웠다. 암소는 열 걸음 뒤에서 따라왔다. 이쪽이 멈추면 멈추고, 걸으면 걷는다. 뿔은 한 번도 이쪽을 향하지 않았다. 마을의 불빛이 보이자 암소가 처음으로 앞장을 섰다.',
      },
      {
        id: 'stay', nameKo: '번갈아 서는 밤', requirement: search(WIND, 30), requirementKo: '바람결 초원의 구덩이 곁을 지키기',
        textKo: '구덩이 앞에 앉자 암소가 한참 이쪽을 보더니 반대편에 섰다. 한쪽을 맡기겠다는 뜻 같았다. 가방에 있던 검은 빵을 꺼내 씹었다. 돌 같다. 송아지가 코를 들이밀고 냄새를 맡다가 고개를 돌렸다.',
      },
      {
        id: 'dawn', nameKo: '네 발로', requirement: meet(RAZEL), requirementKo: '라젤의 베르타에게 함께 돌아가기', actionKo: '우리 문 열기', next: 'end:stay',
        textKo: '동이 틀 무렵 송아지가 일어섰다. 세 번 넘어지고 네 번째에 섰다. 암소가 송아지의 등을 핥고는 마을 쪽으로 걷기 시작했다. 따라오라는 듯 한 번 돌아보았다.',
      },
    ],
    endings: [
      {
        id: 'carry', nameKo: '담장 위의 두 조각', reward: { xp: 150, col: 100, items: { creamBread: 2, cream: 3 } },
        textKo: '이튿날 단지가 찼다. 베르타는 검은 빵을 반으로 갈라 크림을 흘러내리도록 발라 주었다. 담장에 앉아 한 입 베어 물었다. 어제까지 돌 같던 그 빵이 맞는지 다시 보게 된다. 다 먹고도 한참 손가락을 핥았다. “하나 더 있어.”',
        trace: { town: RAZEL, textKo: '울타리는 낮아졌다. 암소와 송아지가 담장 너머로 지나가는 사람을 구경한다.' },
      },
      {
        id: 'stay', nameKo: '아침 식탁', reward: { xp: 160, col: 100, items: { creamBread: 2, cream: 3 } },
        textKo: '베르타는 송아지를 보고 주저앉았다가, 울다가, 웃다가, 부엌으로 뛰어갔다. 식탁에 놓인 것은 검은 빵과 갓 저은 크림뿐이었다. 두껍게 발라 말없이 먹었다. 밤새 굳었던 어깨가 풀리는 것을 그제야 알았다.',
        trace: { town: RAZEL, textKo: '베르타네 식탁에 의자가 하나 더 놓였다. 가운데에는 늘 크림 단지가 있다.' },
      },
    ],
  },
  {
    id: 'f1-well', floor: 1, level: 5, nameKo: '우물지기', arcKo: SIX, canon: false,
    summaryKo: '라젤의 우물에는 모래를 뒤집어쓰고도 떠나지 않는 사람이 있다.',
    lead: { town: RAZEL, map: { areaId: TERRACE, cells: 2 }, textKo: '라젤의 우물에서 모자를 눌러쓴 사람이 두레박의 모래를 털고 있었다. 밤에도 그 자리라고 한다.' },
    giver: { nameKo: '우물지기', town: RAZEL },
    steps: [
      {
        id: 'sand', nameKo: '모래 섞인 물', requirement: slay(TERRACE, 10, 'dustElemental'), requirementKo: '메마른 단구에서 일어서는 흙먼지 흩기',
        textKo: '“흙먼지가 사람처럼 일어나서 우물에 모래를 붓고 갑니다.” 우물지기는 그렇게만 말했다. 이름을 묻자 우물지기면 된다고 했다. 손에는 검을 쥐어 본 사람의 굳은살이 있는데, 검은 보이지 않는다. 마을 아이들이 빈 물통을 들고 줄을 서 있다.',
      },
      {
        id: 'clear', nameKo: '맑아진 우물', requirement: meet(RAZEL), requirementKo: '라젤의 우물로 돌아가기', actionKo: '물 한 잔 얻어 마시기',
        textKo: '마지막 흙먼지가 가라앉자 단구 너머로 라젤의 우물 지붕이 보였다. 아이들이 두레박줄에 매달려 손을 흔든다. 우물지기는 그 뒤에 서서 꾸벅 고개를 숙였다.',
      },
      {
        id: 'five', nameKo: '다섯 번',
        textKo: '그날 밤 두레박 소리에 잠이 깼다. 우물지기가 물을 길어 땅에 쏟고, 다시 긷는다. 쏟을 때마다 무언가 중얼거린다. 세어 보니 다섯 번이다. 다섯 번을 채우면 처음부터 다시 센다.',
        branches: [
          { id: 'ask', nameKo: '다섯이 무엇인지 묻는다', textKo: '혼자 세게 두지 않는다.', next: 'end:stones' },
          { id: 'draw', nameKo: '말없이 두레박을 받아 든다', textKo: '말하고 싶어질 때까지 같이 긷는다.', next: 'end:sixth' },
        ],
      },
    ],
    endings: [
      {
        id: 'stones', nameKo: '문을 잡고 있던 사람들', reward: { xp: 150, col: 170, items: { healingPotion: 2 } },
        textKo: '두레박이 멈췄다. “문을 잡고 있던 사람이 다섯이었습니다.” 그 말을 하는 데 한참이 걸렸다. 더 묻기 전에 우물지기는 모자를 고쳐 썼다. 이튿날 우물가에 작은 돌 다섯 개가 놓였다. 하나씩, 나란히.',
        trace: { town: RAZEL, textKo: '우물가에 작은 돌 다섯 개가 나란히 놓여 있다.' },
      },
      {
        id: 'sixth', nameKo: '여섯 번째 물', reward: { xp: 150, col: 170, items: { healingPotion: 2 } },
        textKo: '우물지기는 말리지 않았다. 다섯 번을 같이 긷고 나서야 입을 열었다. “한 번은 남겨 두세요. 그건 제 몫입니다.” 여섯 번째 물은 쏟지 않고 마셨다. 오래 목말랐던 사람처럼.',
        trace: { town: RAZEL, textKo: '우물지기가 지나가는 사람마다 물을 한 바가지씩 건넨다.' },
      },
    ],
  },

  /* ------------------------------------------------------------ Medai */
  {
    id: 'f1-map', floor: 1, level: 3, nameKo: '서명 없는 지도', arcKo: SIX, canon: false,
    summaryKo: '누군가 이정표마다 손으로 그린 지도를 두고 간다. 서명은 없고, 뒷장의 문장은 늘 같다.',
    lead: { map: { areaId: NORTH, cells: 6 }, textKo: '북문 밖 이정표 밑에 접은 지도 한 장이 돌로 눌려 있었다.' },
    steps: [
      {
        id: 'paper', nameKo: '이정표 밑의 종이', requirement: mapped(NORTH, 10), requirementKo: '북문 대평원의 지도 채우기',
        textKo: '꼼꼼하게 그린 지도다. 샘과 그늘, 짐승이 다니는 길, 몸을 숨길 바위까지 적혀 있다. 그린 사람의 이름은 없다. 뒷장에 한 줄이 있다. ‘틀린 곳이 있으면 고쳐 주세요. 부탁합니다.’ 지도의 가장자리는 아직 비어 있다.',
      },
      {
        id: 'bridge', nameKo: '없어진 다리', requirement: mapped(EAST, 8), requirementKo: '동문 밖 돌산길의 지도 채우기',
        textKo: '고친 지도를 돌 밑에 넣어 두었더니 다음 이정표에 새 종이가 놓여 있었다. 같은 글씨다. 동쪽 돌산길의 낭떠러지에는 먹이 번질 만큼 눌러쓴 글이 있다. ‘이 다리는 이제 없음. 시험 때와 다름.’ 문이 열리기 전의 시험을 걸어 본 사람은 많지 않다.',
      },
      {
        id: 'light', nameKo: '마지막 종이', requirement: meet(MEDAI), requirementKo: '메다이의 대장간 뒤로 가기', actionKo: '문 두드리기', tells: { [`town:${MEDAI}:place`]: 1 },
        textKo: '돌산길 끝의 이정표에는 지도가 없었다. 종이에는 한 줄뿐이다. ‘메다이, 대장간 뒤. 불이 켜져 있으면 들어오세요.’',
      },
      {
        id: 'anel', nameKo: '먹물 묻은 손',
        textKo: '문을 연 사람은 먹물투성이 손을 등 뒤로 감췄다. 이름은 아넬. 시험 때 이 층을 구석구석 걸었다고 한다. “처음에는 지도를 팔았어요. 그런데 그사이에 세계가 바뀌어 있었던 거예요. 다리가 없어지고, 문이 옮겨지고.” 벽에는 여섯 사람의 이름이 적힌 영수증이 붙어 있다. “그분들은 제 지도를 들고 미궁에 들어갔어요. 이 지도에는 누구 이름을 적어야 할까요?”',
        branches: [
          { id: 'own', nameKo: '아넬의 이름을 적게 한다', textKo: '틀렸을 때 찾아가 따질 사람이 있어야 좋은 지도다.', next: 'end:own' },
          { id: 'six', nameKo: '여섯 사람의 이름을 적게 한다', textKo: '지도가 왜 이렇게 꼼꼼한지, 쓰는 사람이 알아야 한다.', next: 'end:six' },
        ],
      },
    ],
    endings: [
      {
        id: 'own', nameKo: '이름을 건 지도', reward: { xp: 220, col: 230, knowledge: cells(MARSH, '0.2', '1.2', '2.2', '2.1') },
        textKo: '아넬은 한참 만에 귀퉁이에 제 이름을 적었다. 글씨가 조금 떨렸다. 며칠 뒤 첫 항의가 들어왔다. 샘 하나가 말랐다는 것이다. 아넬은 그 자리에서 신을 신고 나갔다. 돌아왔을 때는 샘을 하나 더 찾아 놓은 뒤였다.',
        trace: { town: MEDAI, textKo: '대장간 뒤에 아넬의 이름이 적힌 지도가 쌓여 있다. 값은 받지 않는다.' },
      },
      {
        id: 'six', nameKo: '여섯 사람의 지도', reward: { xp: 220, col: 230, knowledge: cells(MARSH, '0.2', '1.2', '2.2', '2.1') },
        textKo: '지도 아래쪽에 이름 여섯 개가 들어갔다. 하겐, 니나, 테온, 유릭, 벨라, 오스카. 누가 묻거든 아넬이 이야기해 준다. 길은 어제의 길이 아니라고. 마지막으로 확인하는 것은 걷는 사람이라고.',
        trace: { town: MEDAI, textKo: '여관 벽마다 여섯 사람의 이름이 적힌 지도가 걸려 있다.' },
      },
    ],
  },
  {
    id: 'f1-three-days', floor: 1, level: 5, party: 2, nameKo: '사흘', canon: false,
    summaryKo: '카밀의 명부에서 친구의 이름은 아직 밝다. 습지에서 버틸 수 있는 시간은 사흘이다.',
    lead: { town: MEDAI, map: { areaId: MARSH, cells: 3 }, textKo: '메다이의 약방 앞에서 한 사람이 펼친 명부를 들여다보며 같은 이름을 부르고 있었다.' },
    giver: { nameKo: '오르샤', town: MEDAI },
    limit: { hours: 72, steps: ['name', 'reeds', 'bells'], late: 'dark' },
    steps: [
      {
        id: 'name', nameKo: '아직 밝은 이름', requirement: deliver('slimeCore', 4, MEDAI), requirementKo: '흐린 핵 4개 건네기 (건네면 사라집니다)', actionKo: '재료 건네기',
        textKo: '카밀이 떨리는 손으로 명부를 보여 줬다. 파엘의 이름이 밝다. 살아 있다는 뜻이다. 어제 습지로 약초를 캐러 갔고, 불러도 대답이 없다. 약방의 오르샤가 말했다. “물 밑 올가미에 걸렸으면 움직일수록 조여요. 버텨도 사흘이에요. 조인 줄을 녹일 약을 만들 테니 재료를 구해 와요.”',
      },
      {
        id: 'reeds', nameKo: '갈대 너머', requirement: search(MARSH, 40), requirementKo: '갈대 습지에서 파엘 찾기',
        textKo: '약병은 아직 따뜻하다. 카밀은 둑 위에 남아 명부를 들고 있기로 했다. 이름이 어두워지면 소리치겠다고 한다. 갈대를 헤치고 들어가자 멀리서 방울 소리가 났다. 바람은 없다.',
      },
      {
        id: 'bells', nameKo: '방울 소리', requirement: quarry(MARSH, 'oldTrapper'), requirementKo: '갈대 습지에서 늙은 덫꾼 쓰러뜨리기',
        textKo: '방울이 울리는 곳에 파엘이 있었다. 허리까지 물에 잠겼고, 손목의 밧줄이 갈대 너머로 팽팽하게 이어져 있다. 일부러 살려 둔 것이다. 사람이 방울을 울리면 다른 사람이 온다. 밧줄 끝에서 등 굽은 덫꾼 하나가 줄을 천천히 당겼다.',
      },
      {
        id: 'rope', nameKo: '끊어진 줄', requirement: meet(MEDAI), requirementKo: '메다이로 파엘 데려가기', actionKo: '파엘 부축하기', next: 'end:answer',
        textKo: '밧줄이 늘어지자 파엘은 그대로 주저앉았다. 둑 위에서 카밀이 이름을 부른다. 목이 쉬어 잘 들리지 않는다. “대답해 주세요.” 파엘이 속삭였다. “저는 소리가 안 나와서요.”',
      },
      {
        id: 'dark', nameKo: '어두워진 이름',
        textKo: '카밀은 소리치지 않았다. 둑 위에 앉아 명부를 보고 있을 뿐이다. 파엘의 이름이 어둡다. 사흘이 지났다. 방울 소리는 아직도 난다. 바람이 없는데도.',
        branches: [
          { id: 'bell', nameKo: '방울을 거두러 간다', textKo: '다음에 불려 올 사람을 위해 끝낸다. 이름 있는 괴물과 싸우게 된다.', next: 'last' },
          { id: 'home', nameKo: '카밀을 데리고 돌아간다', textKo: '지금은 산 사람 곁에 있는다.', next: 'end:bank' },
        ],
      },
      {
        id: 'last', nameKo: '새 밧줄', requirement: quarry(MARSH, 'oldTrapper'), requirementKo: '갈대 습지에서 늙은 덫꾼 쓰러뜨리기',
        textKo: '덫꾼은 새 밧줄을 꼬고 있었다. 허리에 방울이 줄줄이 달려 있다. 하나하나 모양이 다르다.',
      },
      {
        id: 'count', nameKo: '방울 열한 개', requirement: meet(MEDAI), requirementKo: '메다이의 카밀에게 방울 가져가기', actionKo: '방울 건네기', next: 'end:bell',
        textKo: '방울은 모두 열한 개였다. 둑 위까지 가져가는 동안 하나도 울리지 않게 두 손으로 감쌌다.',
      },
    ],
    endings: [
      {
        id: 'answer', nameKo: '대답', reward: { xp: 520, col: 460, items: { teleportCrystal: 1 } },
        textKo: '약방 앞에서 카밀이 명부를 떨어뜨리고 달려왔다. “부르면 대답 좀 해.” 파엘이 쉰 목소리로 말했다. “지금 하잖아.” 오르샤는 돌아서서 빈 약탕기를 저었다. 한참을 저었다.',
        trace: { town: MEDAI, textKo: '약방 앞에 젖은 신 한 켤레가 마르고 있다. 카밀과 파엘은 이제 같이 다닌다.' },
      },
      {
        id: 'bell', nameKo: '주인 모를 방울', reward: { xp: 440, col: 400 },
        textKo: '카밀은 그중 하나를 골라 들었다. 파엘의 가방에 달려 있던 것이다. “이제 아무도 안 불려 가겠네요.” 남은 열 개의 주인은 아무도 모른다. 오르샤가 하나씩 닦아 창가에 늘어놓았다.',
        trace: { town: MEDAI, textKo: '약방 처마에 방울이 하나 걸려 있다. 바람이 불면 카밀이 고개를 든다.' },
      },
      {
        id: 'bank', nameKo: '둑 위의 사람', reward: { xp: 260, col: 230 },
        textKo: '메다이의 불빛이 보일 때까지 카밀은 명부를 접지 않았다. “사흘이라고 했는데, 저는 하루를 망설였어요.” 대답할 말을 찾지 못했다. 그래서 문 앞까지 나란히 걸었다.',
        trace: { town: MEDAI, textKo: '카밀이 습지로 나가는 사람마다 붙잡고 방울 이야기를 한다.' },
      },
    ],
  },
  {
    id: 'f1-names', floor: 1, level: 6, party: 2, nameKo: '닳은 이름', arcKo: SIX, canon: false,
    summaryKo: '성채터에서 나온 장신구의 뒷면에 글씨가 있다. 메다이의 세공사는 그것이 자기 솜씨라고 한다.',
    // at the end of the letters Nina's name is not on the board yet
    lead: { town: MEDAI, itemId: 'lootedTrinket', after: ['f1-letters'], textKo: '메다이의 세공사가 가방에 달린 장신구를 보고 가게 밖까지 따라 나왔다.' },
    giver: { nameKo: '마그다', town: MEDAI },
    steps: [
      {
        id: 'tag', nameKo: '뒷면의 글씨', requirement: deliver('lootedTrinket', 5, MEDAI), requirementKo: '주인 잃은 장신구 5개 건네기 (건네면 사라집니다)', actionKo: '장신구 건네기',
        textKo: '마그다는 장신구를 뒤집어 보더니 말을 멈췄다. “이건 내가 새긴 이름표야.” 미궁에 들어가는 여섯 사람에게 하나씩 만들어 주었다고 한다. “성채터의 도둑들이 주워 모은 모양이군. 더 찾아다 주겠나? 읽어는 줘야지.”',
      },
      {
        id: 'bath', nameKo: '글씨가 떠오를 때까지', requirement: wait(120), requirementKo: '글씨가 떠오르기를 기다리기',
        textKo: '장신구를 담근 약물이 작은 소리를 내며 끓는다. 마그다는 불을 낮춘다. 서두르면 글씨가 함께 녹는다고 한다. 두 시간은 걸릴 모양이다.',
      },
      {
        id: 'five', nameKo: '다섯 개의 이름', requirement: quarry(KEEP, 'nameThief'), requirementKo: '무너진 성채터에서 하겐의 이름표를 가진 도둑 쓰러뜨리기', tells: { [`town:${RAZEL}:place`]: 1 },
        textKo: '마그다에게서 전갈이 왔다. 니나, 유릭, 벨라, 오스카, 테온. ‘앞의 넷은 끈이 끊겼는데, 테온의 것은 매듭을 손으로 풀었어. 라젤에서 온 손님이 그러는데, 거기 우물지기가 손목에 같은 끈을 감고 있다더군.’ 하나가 모자란다. 하겐의 이름표는 성채터의 어느 도둑이 목에 걸고 다닌다고 한다.',
      },
      {
        id: 'whole', nameKo: '목걸이', requirement: meet(MEDAI), requirementKo: '메다이의 마그다에게 이름표 가져가기', actionKo: '이름표 건네기',
        textKo: '목걸이에는 이름표가 열 개도 넘게 꿰여 있었다. 그중 하나가 하겐이다. 나머지는 모르는 이름들이다. 모두 벗겨서 가져가기로 했다.',
      },
      {
        id: 'alive', nameKo: '살아 있는 이름',
        textKo: '마그다는 여섯 개를 나란히 놓고 오래 보았다. “다섯은 서문의 명판에 올리면 돼. 문제는 이거야.” 테온의 이름표를 손끝으로 밀어 보인다. “산 사람의 이름을 남이 가지고 있어도 될까.”',
        branches: [
          { id: 'bring', nameKo: '돌려주겠다고 한다', textKo: '만나게 되면 직접 건넨다.', next: 'end:bring' },
          { id: 'leave', nameKo: '마그다에게 맡겨 둔다', textKo: '제 발로 찾으러 와야 할 물건이다.', next: 'end:nail' },
        ],
      },
    ],
    endings: [
      {
        id: 'bring', nameKo: '돌려줄 이름', reward: { xp: 460, col: 420 },
        textKo: '마그다는 이름표를 천에 싸서 건넸다. “살아 있으면 무겁게 지니라고 해.” 그날 저녁 서문의 명판에 이름 다섯 개가 올랐다. 다음 날 아침에는 그 앞에 씻은 나무 그릇 다섯 개가 엎어져 있었다.',
        trace: { town: BEGINNINGS, textKo: '서문 명판 앞에 씻은 나무 그릇 다섯 개가 엎어져 있다.' },
      },
      {
        id: 'nail', nameKo: '작업대 위의 못', reward: { xp: 460, col: 420 },
        textKo: '마그다는 작업대 위에 못을 하나 박고 이름표를 걸었다. “찾으러 오면 살아 있는 거고, 안 오면 내가 닦지.” 그날 저녁 서문의 명판에 이름 다섯 개가 올랐다. 누군가 그 앞에 밤새 서 있었다고, 편지를 나르는 오린이 전해 주었다.',
        trace: { town: MEDAI, textKo: '세공사의 작업대 위에 이름표 하나가 걸려 있다. 먼지 한 점 없다.' },
      },
    ],
  },

  /* ------------------------------------------------------------ Tolbana and the labyrinth */
  {
    id: 'f1-windmill', floor: 1, level: 5, nameKo: '멈춘 풍차', canon: false,
    summaryKo: '골짜기의 풍차 하나가 열흘째 서 있다. 공략대의 빵이 그 풍차에서 나온다.',
    lead: { town: TOLBANA, map: { areaId: VALE, cells: 4 }, textKo: '톨바나의 빵집에 ‘오늘도 반 덩이씩’이라는 팻말이 걸려 있었다. 방앗간 주인이 그 앞에서 하늘을 보며 한숨을 쉰다.' },
    giver: { nameKo: '헨릭', town: TOLBANA },
    steps: [
      {
        id: 'still', nameKo: '돌지 않는 날개', requirement: search(VALE, 15), requirementKo: '풍차 골짜기에서 멈춘 풍차 살펴보기',
        textKo: '“날개 축에 까마귀가 붙었어. 올라가기만 하면 쪼아 대.” 헨릭은 밀가루 한 점 묻지 않은 앞치마를 두르고 있었다. “이상한 건, 그놈들이 반짝이는 걸 봐도 본척만척이라는 거야. 요즘은 마른 풀만 물어 가.”',
      },
      {
        id: 'nest', nameKo: '축 위의 둥지',
        textKo: '날개 축의 그늘에 둥지가 있었다. 깃도 다 나지 않은 새끼가 셋이다. 둥지를 치우면 오늘이라도 날개가 돈다. 헨릭이 사다리 아래에서 모자를 구기며 서 있다. “공략대가 곧 떠난다는데 빵이 모자라. 어떻게 할까?”',
        branches: [
          { id: 'drive', nameKo: '까마귀를 쫓아낸다', textKo: '앞에서 싸우는 사람들이 굶어서는 안 된다.', next: 'drive' },
          { id: 'wait', nameKo: '새끼가 날 때까지 기다린다', textKo: '그때까지 둥지를 지킨다. 까마귀는 한 마리도 해치지 않는다.', next: 'guard' },
        ],
      },
      {
        id: 'drive', nameKo: '검은 하늘', requirement: slay(VALE, 25, 'valeCrow'), requirementKo: '풍차 골짜기에서 몰려드는 까마귀 물리치기',
        textKo: '사다리를 세우자 골짜기의 까마귀가 모두 날아올랐다. 하늘이 검어졌다. 헨릭이 방앗간 문을 안에서 걸어 잠그는 소리가 났다.',
      },
      {
        id: 'turn', nameKo: '비어 있는 축', requirement: meet(TOLBANA), requirementKo: '톨바나의 방앗간으로 돌아가기', actionKo: '막대 당기기', next: 'end:bread',
        textKo: '까마귀가 흩어지고 축이 비었다. 헨릭이 제동 막대를 잡고 이쪽을 본다. “같이 당겨 주겠나?”',
      },
      {
        id: 'guard', nameKo: '둥지 아래의 밤', requirement: search(VALE, 40, 'valeCrow'), requirementKo: '까마귀를 해치지 않고 풍차 골짜기의 둥지 지키기',
        textKo: '둥지 밑에 자리를 잡았다. 어미는 처음에는 노려보았고, 나중에는 모른 척했다. 새끼를 노리는 것들이 숲에서 내려온다. 지켜야 할 것이 하나 더 늘었다.',
      },
      {
        id: 'fledge', nameKo: '셋째', requirement: meet(TOLBANA), requirementKo: '톨바나의 방앗간에서 함께 보기', actionKo: '함께 지켜보기', next: 'end:wings',
        textKo: '두 마리가 날아간 뒤에도 셋째는 축 끝에 앉아 있었다. 헨릭이 방앗간 문을 열어 두고 부른다. “와서 봐야지. 오늘이야.”',
      },
    ],
    endings: [
      {
        id: 'bread', nameKo: '첫 빵', reward: { xp: 260, col: 260 },
        textKo: '날개가 삐걱이며 돌기 시작했다. 헨릭은 첫 반죽으로 구운 빵을 반으로 갈라 내밀었다. 아주 맛있는 빵이었다. 둥지가 있던 자리를 올려다본 사람은 아무도 없었다.',
        trace: { town: TOLBANA, textKo: '멈췄던 풍차가 다시 돈다. 새벽이면 빵 냄새가 골짜기를 채운다.' },
      },
      {
        id: 'wings', nameKo: '늦은 바람', reward: { xp: 290, col: 260 },
        textKo: '셋째가 축을 박차고 날아오른 순간, 그 반동으로 날개가 반 바퀴 돌았다. 헨릭이 모자를 벗어 흔들었다. 공략대는 나흘 더 굳은 빵을 먹었다. 까닭을 들은 뒤로는 아무도 불평하지 않았다.',
        trace: { town: TOLBANA, textKo: '풍차 꼭대기에 빈 둥지가 그대로 있다. 헨릭은 치울 생각이 없다.' },
      },
    ],
  },
  {
    id: 'f1-lamps', floor: 1, level: 6, party: 6, nameKo: '등불지기', arcKo: SIX, canon: false,
    summaryKo: '로엔은 저녁마다 미궁 앞 계단에 등불 여섯 개를 놓는다. 아침이면 그중 하나가 늘 다른 곳에 가 있다.',
    lead: { town: TOLBANA, map: { areaId: OUTSKIRTS, cells: 4 }, textKo: '해 질 무렵 톨바나에서 등잔 여섯 개를 든 사람이 미궁 쪽으로 걸어가는 것을 보았다. 무기는 들지 않았다.' },
    giver: { nameKo: '로엔', town: TOLBANA },
    steps: [
      {
        id: 'oil', nameKo: '등잔 여섯 개', requirement: slay(OUTSKIRTS, 20), requirementKo: '미궁 구역 외곽의 계단에서 적 물리치기',
        textKo: '“돌아오는 길이 어두우면 안 되잖아요.” 스무 날 전 미궁에 들어간 여섯 사람에게 불을 켜 두겠다고 약속했다고 한다. 요즘은 계단까지 내려온 놈들이 기름통을 엎는다. “저는 싸울 줄 몰라요. 불 붙이는 것만 할 줄 알아요.” 로엔은 그 말을 부끄러워하지 않았다.',
      },
      {
        id: 'moving', nameKo: '움직이는 등불', requirement: search(OUTSKIRTS, 20), requirementKo: '미궁 구역 외곽에서 밤의 계단 지켜보기',
        textKo: '계단이 조용해졌다. 그런데 로엔이 이상한 말을 했다. “아침이면 하나가 늘 다른 데 가 있어요. 여섯 번째 것만요. 밤마다 한 칸씩, 문 쪽으로.”',
      },
      {
        id: 'sixth', nameKo: '여섯 번째 등불',
        textKo: '한밤중에 모자를 눌러쓴 사람이 계단을 올라왔다. 여섯 번째 등불을 들고 문 안쪽을 오래 들여다보더니, 한 칸 위에 내려놓고 돌아선다. 들어가지는 못한다. 인기척에 놀라 달아난 자리에 젖은 두레박줄 한 토막이 떨어져 있다.',
        branches: [
          { id: 'tell', nameKo: '로엔에게 본 대로 말한다', textKo: '기다리던 사람 가운데 하나가 살아 있다.', next: 'end:crossing' },
          { id: 'lamp', nameKo: '등불을 하나 더 놓는다', textKo: '그 사람이 제 발로 들어올 때까지 모른 척한다.', next: 'end:seventh' },
        ],
      },
    ],
    endings: [
      {
        id: 'crossing', nameKo: '서쪽 길목', reward: { xp: 400, col: 360, knowledge: cells(HALLS, '0.2', '1.2', '2.2', '3.2') },
        textKo: '로엔은 두레박줄을 손바닥에 올려놓고 오래 보았다. “한 사람은 나왔군요.” 그날 밤 계단의 등불은 다섯 개였다. 여섯 번째는 로엔이 들고 서쪽 길목에 서 있었다. 아무도 오지 않았고, 다음 날에도 서 있었다.',
        trace: { town: TOLBANA, textKo: '밤이면 서쪽 길목에도 등불이 하나 켜진다.' },
      },
      {
        id: 'seventh', nameKo: '일곱 번째 등불', reward: { xp: 400, col: 360, knowledge: cells(HALLS, '0.2', '1.2', '2.2', '3.2') },
        textKo: '말없이 등잔을 하나 더 사서 계단에 놓았다. 로엔은 세어 보고도 묻지 않았다. 다음 날 아침, 일곱 번째는 그대로였고 여섯 번째는 문 안쪽으로 한 걸음 들어가 있었다.',
        trace: { town: TOLBANA, textKo: '미궁 앞 계단에 등불이 하나 늘었다.' },
      },
    ],
  },
  {
    id: 'f1-witness', floor: 1, level: 8, party: 6, nameKo: '돌아온 한 사람', arcKo: SIX, canon: false, canonRef: ['C05'],
    summaryKo: '라젤의 우물지기가 짐을 꾸렸다. 떠나려는 것인지 돌아가려는 것인지는 본인도 모른다.',
    lead: { after: ['f1-well', 'f1-names', 'f1-lamps'], textKo: '라젤의 우물지기가 밤새 짐을 꾸렸다는 말을 들었다. 손목에 감은 끈도, 계단에 떨어진 두레박줄도 한 사람의 것이었다.' },
    giver: { nameKo: '우물지기', town: RAZEL },
    steps: [
      {
        id: 'theon', nameKo: '우물지기의 이름', requirement: search(HALLS, 30), requirementKo: '미궁 하층에서 내려온 문 찾기',
        textKo: '우물지기가 모자를 벗었다. “테온입니다.” 여섯이서 보스의 방을 들여다보고 나오던 길에 문이 내려오기 시작했다고 한다. 다섯이 어깨로 문을 받쳤고, 가장 가볍던 테온이 기어 나왔다. “지렛대를 찾아 돌아가기로 했어요. 찾았습니다. 찾았는데, 안에서 소리가 그칠 때까지 발이 떨어지지 않았어요.” 테온이 짐을 들었다. “같이 가 주시겠습니까.”',
      },
      {
        id: 'door', nameKo: '문을 지키는 쪽', requirement: slay(HALLS, 12), requirementKo: '테온이 문을 여는 동안 미궁 하층의 회랑 지키기',
        textKo: '문은 반 뼘쯤 떠 있었다. 틈에 검 한 자루가 끼워져 있다. 빌린 검이다. 문 안쪽 벽에는 칼끝으로 긁은 글씨가 남아 있다. ‘테온, 늦어도 괜찮아. 창 이야기만 꼭 전해.’ 등 뒤에서 발소리가 몰려온다. 테온이 지렛대를 걸고 소리쳤다. “조금만 버텨 주세요!” 이번에는 이쪽이 문을 지킬 차례다.',
      },
      {
        id: 'spear', nameKo: '창 이야기', requirement: meet(TOLBANA), requirementKo: '테온과 함께 톨바나 광장으로 가기', actionKo: '함께 걷기',
        tells: { 'monster:koboldLord:sighted': 1, 'monster:koboldLord:phase:weapon': 1, 'monster:koboldLord:ability:lordLeap': 1 },
        textKo: '문이 열렸다. 테온은 다섯 사람의 물건을 하나씩 천에 쌌다. 나오는 길에 테온이 말했다. “보스의 등 뒤, 벽에 창이 한 자루 걸려 있었습니다. 바닥에는 위에서 내리찍힌 자국이 둥글게 패어 있었고요. 하겐은 그 창이 장식이 아니라고 했어요. 그걸 알리려고 돌아 나오던 길이었습니다. 스무 날 동안 저만 알고 있었어요.”',
      },
      {
        id: 'square', nameKo: '광장',
        textKo: '톨바나 광장에 사람들이 모여 있다. 보스 이야기를 하는 자리다. 계단에서는 로엔이 등잔을 닦고, 오린이 가방을 메고 지나간다. 지도 앞에 선 누군가가 이쪽을 보고 묻는다. “거기, 할 말 있어요?” 테온의 손이 떨린다.',
        branches: [
          { id: 'stand', nameKo: '테온 옆에 서 있는다', textKo: '직접 말하게 한다. 대신 한 걸음도 떨어지지 않는다.', next: 'end:six' },
          { id: 'speak', nameKo: '대신 앞으로 나선다', textKo: '창 이야기는 지금 전한다. 누가 보았는지는 본인이 말할 날이 온다.', next: 'end:word' },
        ],
      },
    ],
    endings: [
      {
        id: 'six', nameKo: '여섯 사람', reward: { xp: 700, col: 600, knowledge: { 'monster:koboldLord:phase:weapon': 1, 'monster:koboldLord:ability:lordLeap': 1 } },
        textKo: '테온은 이름부터 말했다. 하겐, 니나, 유릭, 벨라, 오스카. 그리고 자기 이름. 광장이 오래 조용했다. 먼저 입을 연 것은 로엔이었다. “오는 길, 어두웠죠.” 테온이 고개를 끄덕였고, 그제야 울었다. 창 이야기는 그날 밤 공략 지도에 적혔다.',
        trace: { town: TOLBANA, textKo: '광장의 공략 지도 귀퉁이에 여섯 사람의 이름이 적혀 있다.' },
      },
      {
        id: 'word', nameKo: '전해진 말', reward: { xp: 700, col: 600, knowledge: { 'monster:koboldLord:phase:weapon': 1, 'monster:koboldLord:ability:lordLeap': 1 } },
        textKo: '“보스의 등 뒤에 창이 한 자루 더 있습니다. 장식이 아닙니다.” 누가 보았느냐는 물음에는 여섯 사람이라고만 대답했다. 돌아오는 길에 테온이 말했다. “언젠가 제 입으로 하겠습니다.” 그날 밤 여섯 번째 등불은 아침까지 제자리에 있었다.',
        trace: { town: TOLBANA, textKo: '미궁 앞 계단의 여섯 번째 등불은 이제 움직이지 않는다.' },
      },
    ],
  },
  /* ------------------------------------------------------------ the trader, the ferry and the lamps (A56) */
  {
    id: 'f1-saddle', floor: 1, level: 4, nameKo: '빈 안장', canon: false,
    summaryKo: '떠돌이 상단의 늙은 노새가 짐도 사람도 없이 메다이로 돌아왔다. 안장 끈은 풀린 것이 아니라 끌러져 있다.',
    lead: { town: MEDAI, textKo: '메다이 문 앞에 노새 한 마리가 혼자 서 있었다. 안장이 비었고, 목에 건 방울을 누가 천으로 감싸 놓았다.' },
    giver: { nameKo: '상단의 이베트', town: MEDAI },
    steps: [
      {
        id: 'bell', nameKo: '감싼 방울', requirement: search(EAST, 35), requirementKo: '동문 밖 돌산길에서 노새가 온 길 되짚기',
        textKo: '“방울을 감쌌다는 건 소리를 죽이고 싶었다는 거야.” 이베트가 노새의 목을 쓸었다. 심부름하는 아이 카이가 끌던 노새다. 짐은 약과 빵이었고, 라젤로 가는 길이었다. “그 애는 겁이 많아. 그런데 짐을 버릴 애는 아니야. 노새를 돌려보낸 건 그 애야.”',
      },
      {
        id: 'ledge', nameKo: '바위 위의 짐',
        textKo: '카이는 바위 턱 위에 있었다. 짐을 등으로 막고, 아래를 맴도는 것들을 사흘째 내려다보고 있다. “노새는 살려야 할 것 같아서요.” 입술이 말랐는데 물통에는 물이 남아 있다. 라젤에 갈 것이라 손대지 않았다고 한다. 메다이가 가깝고, 라젤은 멀다.',
        branches: [
          { id: 'home', nameKo: '카이를 먼저 데려간다', textKo: '짐은 다시 싣고 떠나면 된다.', next: 'home' },
          { id: 'go', nameKo: '라젤까지 같이 간다', textKo: '여기까지 지킨 짐이다. 끝까지 가게 한다.', next: 'on' },
        ],
      },
      {
        id: 'home', nameKo: '내려오는 길', requirement: meet(MEDAI), requirementKo: '카이를 메다이로 데려가기', actionKo: '이베트에게 데려가기', next: 'end:rest',
        textKo: '카이는 내려오는 동안 짐의 개수를 세 번 말했다. 약이 여덟, 빵이 스물. 한 번도 틀리지 않았다. 문이 보이자 말이 끊겼다. 울고 있는 줄 알았는데, 걸으면서 자고 있었다.',
      },
      {
        id: 'on', nameKo: '끝까지 가는 짐', requirement: meet(RAZEL), requirementKo: '카이와 함께 라젤 마을에 짐 가져가기', actionKo: '짐 내려놓기', next: 'end:door',
        textKo: '물을 마시게 하고 짐을 나누어 졌다. 카이는 앞서 걷겠다고 했다. 길을 아는 건 자기라고. 해가 지자 걸음이 느려졌지만 뒤를 돌아보지는 않았다. 멀리 밤번의 불이 보였을 때, 카이가 제 방울 끈을 풀어 이쪽 손에 쥐여 주었다. “소리 내도 돼요, 이제.”',
      },
    ],
    endings: [
      {
        id: 'rest', nameKo: '이틀의 잠', reward: { xp: 190, col: 210, items: { healingPotion: 2 } },
        textKo: '카이는 이틀을 잤다. 그동안 이베트가 직접 라젤에 다녀왔다. 돌아와서는 아이가 깰 때까지 아무 말도 하지 않다가, 깨자마자 등짝을 한 대 때리고 끌어안았다. “다음부터는 너도 같이 돌아와.” 노새의 방울에서 천을 풀었다.',
        trace: { town: MEDAI, textKo: '문 앞에 노새의 물통이 놓였다. 상단이 없는 날에도 물이 차 있다.' },
      },
      {
        id: 'door', nameKo: '열린 문', reward: { xp: 190, col: 210, items: { healingPotion: 2 } },
        textKo: '밤에는 문을 열지 않는 마을이 문을 열었다. 약 여덟, 빵 스물. 카이가 하나씩 세어 건네는 동안 아무도 재촉하지 않았다. 마지막 빵을 받은 사람이 반을 떼어 카이에게 주었다. 며칠 뒤 상단의 장부에 새 이름이 올랐다. 심부름꾼이 아니라 길잡이로.',
        trace: { town: RAZEL, textKo: '밤이 되어도 문 한쪽을 잠그지 않는다. 방울 소리가 나면 열러 나온다.' },
      },
    ],
  },
  {
    id: 'f1-post', floor: 1, level: 5, nameKo: '떠내려간 집', canon: false,
    summaryKo: '갈밭나루에서 말뚝이 빠져 집 한 채가 떠내려갔다. 우편배를 젓는 티모는 그 집 편지를 열네 통 쥐고 있다.',
    lead: { town: FERRY, textKo: '갈밭나루의 말뚝 사이에 집 한 채만큼의 빈자리가 있었다. 우편배 한 척이 그 자리를 맴돈다.' },
    giver: { nameKo: '우편배의 티모', town: FERRY },
    steps: [
      {
        id: 'mist', nameKo: '안개 속의 지붕', requirement: search(LAKE, 40), requirementKo: '안개 호수에서 떠내려간 집 찾기',
        textKo: '“보름 전에 물이 불었을 때 말뚝이 빠졌어요. 할머니가 안에 있었고요.” 티모는 매일 그 자리로 배를 저어 온다. 배달할 곳이 거기라서다. 열네 통 모두 한 사람에게서 왔다. “안개가 걷히는 날 지붕을 봤다는 사람이 있어요. 연기가 나더래요.”',
      },
      {
        id: 'shore', nameKo: '연기 나는 지붕', requirement: slay(LAKE, 14), requirementKo: '안개 호수에서 집 둘레를 맴도는 것들 쫓기',
        textKo: '집은 얕은 데 걸려 있었다. 기울었지만 멀쩡하다. 창으로 할머니가 손을 흔든다. 잘 지내는 사람의 손짓이다. 다만 배를 댈 수가 없다. 말뚝 둘레의 물이 자꾸 튄다. 티모가 노를 내려놓고 편지를 품에 넣었다. 젖으면 안 되니까.',
      },
      {
        id: 'read', nameKo: '열네 통',
        textKo: '할머니는 눈이 어두워 티모가 읽었다. 위층을 오르는 손자의 편지다. 첫 통은 길고 갈수록 짧아진다. 열네 번째에는 한 줄뿐이다. ‘할머니, 저 좀 쉬었다 갈게요.’ 할머니가 창밖을 보며 말했다. “여기 있으니 배가 하나도 안 지나가서 좋더라. 그런데 그 애가 오면 어디로 가겠니.”',
        branches: [
          { id: 'tow', nameKo: '집을 끌고 돌아간다', textKo: '손자가 아는 자리에 집이 있어야 한다.', next: 'end:back' },
          { id: 'mark', nameKo: '여기에 등을 단다', textKo: '집은 그대로 두고, 찾아올 길을 만든다.', next: 'end:light' },
        ],
      },
    ],
    endings: [
      {
        id: 'back', nameKo: '제자리', reward: { xp: 230, col: 260, items: { mistChowder: 2 } },
        textKo: '배 여섯 척이 집 한 채를 끌었다. 반나절이 걸렸고, 할머니는 그동안 마루에 앉아 국을 끓였다. 말뚝을 전보다 깊이 박았다. 티모는 답장을 받아 적었다. 할머니가 부른 말은 한 줄이었다. ‘오면 자는 방은 그대로다.’',
        trace: { town: FERRY, textKo: '빈자리가 메워졌다. 그 집만 말뚝이 두 겹이다.' },
      },
      {
        id: 'light', nameKo: '호수의 주소', reward: { xp: 230, col: 260, items: { mistChowder: 2 } },
        textKo: '나루에서 집까지 물 위에 등을 여덟 개 띄웠다. 티모는 우편배의 길을 새로 그리고 맨 끝에 집을 하나 그려 넣었다. 할머니는 답장 대신 마른 갈대로 엮은 방석을 맡겼다. 앉을 자리가 있다는 뜻이라고 했다. 배달이 하나 늘었는데 티모는 신이 나 있다.',
        trace: { town: FERRY, textKo: '우편배가 날마다 안개 속으로 나갔다가 온다. 물 위의 등은 여덟 개다.' },
      },
    ],
  },
  {
    id: 'f1-tally', floor: 1, level: 6, party: 2, nameKo: '스무 번째 금', canon: false,
    summaryKo: '등 꺼진 갱도의 벽에 날을 센 금이 열아홉 줄 있다. 등잔골 사람들은 그런 것을 새긴 적이 없다고 한다.',
    lead: { town: LAMPS, map: { areaId: MINE, cells: 4 }, textKo: '갱도의 벽에 금이 열아홉 줄 그어져 있었다. 등잔골에서 물으니, 어제까지는 열여덟 줄이었다고 한다.' },
    giver: { nameKo: '등잔지기 페르', town: LAMPS },
    steps: [
      {
        id: 'lines', nameKo: '늘어나는 금', requirement: mapped(MINE, 14), requirementKo: '등 꺼진 갱도의 지도 14칸 그리기',
        textKo: '“누가 안에 있다는 거예요. 날마다 하나씩 긋고 있으니까.” 페르는 갱도에 걸린 등잔의 기름을 채우는 사람이다. 며칠 전부터 가장 안쪽 등 하나가 늘 따뜻하다고 한다. 불러도 대답이 없다. 갈림길이 많아서, 어디까지 보았는지 그려 가며 들어가야 한다.',
      },
      {
        id: 'wall', nameKo: '막은 쪽', requirement: slay(MINE, 12), requirementKo: '등 꺼진 갱도에서 굴을 막은 것들 물리치기',
        textKo: '지도가 이어지자 비어 있는 데가 하나 드러났다. 돌을 쌓아 막은 굴이다. 안에서 쌓았다. 틈으로 불빛이 샌다. 가까이 가려 하자 벽 속에서 긁는 소리가 다가온다. 안에 있는 사람이 왜 막았는지, 왜 대답하지 않았는지 알 것 같다. 소리를 내면 저것들이 온다.',
      },
      {
        id: 'twentieth', nameKo: '돌을 치우고',
        textKo: '갱부 하나와 처음 보는 검사 하나가 있었다. 무너지던 날 검사가 뛰어들어 갱부를 끌어냈고, 둘 다 갇혔다. 물은 벽에서 떨어지고, 빵은 떨어진 지 나흘이다. 검사가 돌조각을 쥔 채로 말했다. “스무 줄까지만 세려고 했어요.” 바깥에서 페르가 등을 흔들고 있다.',
        branches: [
          { id: 'draw', nameKo: '스무 번째 금을 같이 긋는다', textKo: '나가는 날로 센다.', next: 'end:last' },
          { id: 'stop', nameKo: '돌조각을 받아 든다', textKo: '이제 세지 않아도 된다.', next: 'end:enough' },
        ],
      },
    ],
    endings: [
      {
        id: 'last', nameKo: '나간 날', reward: { xp: 270, col: 330, items: { healingPotion: 2 } },
        textKo: '스무 번째 금은 길고 곧았다. 넷이서 한 번씩 덧그었기 때문이다. 밖으로 나오자 검사는 해를 보고 한참 재채기를 했다. 이름을 묻자 가르쳐 주고는 덧붙였다. “검은 안에서 부러졌어요. 곡괭이로 썼거든요.” 헤르타가 말없이 제 곡괭이를 내주었다.',
        trace: { town: LAMPS, textKo: '갱도의 벽에 금이 스무 줄 있다. 마지막 줄 옆에 이름이 넷이다.' },
      },
      {
        id: 'enough', nameKo: '세지 않은 날', reward: { xp: 270, col: 330, items: { healingPotion: 2 } },
        textKo: '검사는 손을 펴지 못해서 손가락을 하나씩 펴 주어야 했다. 돌조각은 끝이 둥글게 닳아 있었다. 등잔골에 온 뒤로 이틀 동안 그 사람은 해가 지는 것을 보러 나왔다. 사흘째에는 나오지 않았다. 페르가 들여다보니 깊이 자고 있었다. 날이 가는 것을 잊은 얼굴로.',
        trace: { town: LAMPS, textKo: '갱도의 금은 열아홉 줄에서 멈춰 있다. 그 밑에 둥근 돌조각이 놓여 있다.' },
      },
    ],
  },
];
