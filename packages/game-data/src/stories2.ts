import type { QuestDef } from './quests.ts';
import { mapped, meet, deliver, quarry, search, slay, wait } from './stories.ts';

/**
 * The stories of the second floor (A54, docs/QUESTS.md), written by the rules at the top of ./stories.ts. All of it is ours.
 * Whoever reads them has come up through the first floor: they are about what people do with a new floor, now that there is one.
 */
const URBUS = 'f2-urbus', MAROME = 'f2-marome', TARAN = 'f2-taran';
const SAVANNA = 'f2-savanna', WOOD = 'f2-ledge-wood', GORGE = 'f2-horn-gorge', TOWER = 'f2-labyrinth';

export const STORIES_2: readonly QuestDef[] = [
  /* ------------------------------------------------------------ Urbus */
  {
    id: 'f2-window', floor: 2, level: 8, nameKo: '창 없는 방', canon: false,
    summaryKo: '산을 파낸 도시에는 방이 많고 창이 없다. 석공 홀름은 막 올라온 사람들이 잘 곳을 하나 더 뚫으려 한다.',
    lead: { town: URBUS, textKo: '울바스의 복도에 담요를 두른 사람들이 줄지어 앉아 있었다. 안쪽에서 끌 소리가 끊겼다 이어졌다 한다.' },
    giver: { nameKo: '석공 홀름', town: URBUS },
    steps: [
      {
        id: 'chisel', nameKo: '이 나간 끌', requirement: deliver('redSpottedBeetleMaterial', 6, URBUS), requirementKo: '붉은 반점 갑각 6개 건네기 (건네면 사라집니다)', actionKo: '갑각 건네기',
        textKo: '홀름이 끌을 들어 보였다. 날이 톱니처럼 나갔다. “여기 돌은 쇠를 먹어. 그래도 저 사람들을 복도에 재울 수는 없잖아.” 1층에서 막 올라온 사람들이다. 방값이 없고, 내려갈 마음도 없다. “바위산에 등딱지가 붉은 놈들이 있지. 그걸 갈아 붙이면 돌이 진다. 여섯 장이면 벽 하나는 뚫어.”',
      },
      {
        id: 'dust', nameKo: '벽 너머의 소리', requirement: wait(6 * 60), requirementKo: '벽이 뚫리기를 기다리기',
        textKo: '새 끌은 이가 나가지 않았다. 복도에 앉아 있던 사람 하나가 일어나 돌 부스러기를 나르기 시작했다. 조금 뒤에는 둘, 그다음에는 여섯이 되었다. 홀름은 말리지 않는다. 여섯 시간쯤 걸린다고 한다.',
      },
      {
        id: 'wall', nameKo: '빈방 하나',
        textKo: '벽이 무너지자 바깥이 아니라 더 큰 어둠이 나왔다. 아주 오래전에 누가 파다 만 방이다. 바닥에 녹슨 끌이 하나 놓여 있다. 홀름은 그것을 한참 들여다보다가 주머니에 넣었다. “바깥벽까지는 한 길이야. 큰 창을 내면 다 같이 해를 보지. 칸을 나누면 문 달린 방이 여덟이고. 둘 다 할 힘은 없어.”',
        branches: [
          { id: 'sun', nameKo: '큰 창을 하나 낸다', textKo: '아침에 해가 드는 곳에서 자게 한다.', next: 'end:sun' },
          { id: 'doors', nameKo: '방을 여덟으로 나눈다', textKo: '닫을 수 있는 문이 하나씩 있어야 한다.', next: 'end:doors' },
        ],
      },
    ],
    endings: [
      {
        id: 'sun', nameKo: '해가 드는 방', reward: { xp: 420, col: 620, items: { healingPotion: 3 } },
        textKo: '마지막 돌이 바깥으로 떨어지자 빛이 바닥을 가로질렀다. 누가 먼저랄 것 없이 그 줄 위에 손을 얹었다. 이튿날부터 사람들은 해가 드는 순서대로 깨었다. 홀름은 창틀 아래에 녹슨 끌을 걸어 두었다. “먼저 파던 사람 것이야. 여기까지 왔다고 알려 줘야지.”',
        trace: { town: URBUS, textKo: '복도 끝 큰방에 아침 해가 든다. 창틀에 녹슨 끌이 걸려 있다.' },
      },
      {
        id: 'doors', nameKo: '여덟 개의 문', reward: { xp: 420, col: 620, items: { healingPotion: 3 } },
        textKo: '문이라고 해 봐야 널빤지였다. 그래도 사람들은 들어가서 한 번씩 닫아 보았다. 안에서 우는 소리가 나는 방도 있었고, 웃는 소리가 나는 방도 있었다. 홀름이 복도에서 귀를 막고 앉아 있다가 말했다. “혼자 울 데가 있어야 다음 날 나가지.”',
        trace: { town: URBUS, textKo: '복도 끝에 널빤지 문이 여덟 개 있다. 떠난 사람은 열쇠를 다음 사람에게 준다.' },
      },
    ],
  },
  {
    // found where it happens: whoever hears the whistle is the nearest there is
    id: 'f2-whistle', floor: 2, level: 8, nameKo: '세 번 짧게, 한 번 길게', canon: false,
    summaryKo: '선반 숲 아래쪽에서 호각 소리가 올라온다. 부는 사람의 숨이 점점 짧아지고 있다.',
    lead: { map: { areaId: WOOD, cells: 5 }, textKo: '선반 숲의 아래 단에서 호각 소리가 올라왔다. 세 번 짧게, 한 번 길게. 조금 뒤에 다시 들렸다.' },
    limit: { hours: 24, steps: ['listen', 'vines'], late: 'silent' },
    steps: [
      {
        id: 'listen', nameKo: '소리가 나는 쪽', requirement: search(WOOD, 30), requirementKo: '선반 숲에서 호각 소리 쫓아가기',
        textKo: '숲은 층층이 꺾여 있어서 소리가 어디서 오는지 알기 어렵다. 가까워졌다고 생각하면 머리 위에서 들린다. 세 번 짧게, 한 번 길게. 첫날에 모두가 배운 신호다. 다쳤다, 움직일 수 없다. 긴 소리가 아까보다 짧다.',
      },
      {
        id: 'vines', nameKo: '덩굴 뒤의 두 사람', requirement: slay(WOOD, 10, 'corkVine'), requirementKo: '선반 숲에서 입구를 막은 덩굴 걷어 내기',
        textKo: '소리는 바위틈에서 나왔다. 덩굴이 그 앞을 막고 있다. 틈으로 두 사람이 보인다. 한 사람은 호각을 물고 있고, 한 사람은 눈을 감고 있다. “얘가 먼저예요. 저는 걸을 수 있어요.” 그렇게 말하는 사람의 발목이 이상한 쪽으로 꺾여 있다.',
      },
      {
        id: 'carry', nameKo: '한 번에 한 사람',
        textKo: '덩굴을 걷자 두 사람이 한꺼번에 빛 속으로 드러났다. 눈을 감은 쪽은 숨이 얕다. 울바스까지는 오르막이다. 둘을 데리고 가면 늦고, 하나를 업고 가면 하나는 어두워질 때까지 혼자 남는다. 호각을 문 사람이 고개를 끄덕인다. 이미 정한 얼굴이다.',
        branches: [
          { id: 'both', nameKo: '둘을 번갈아 부축한다', textKo: '늦더라도 아무도 남겨 두지 않는다.', next: 'slow' },
          { id: 'first', nameKo: '숨이 얕은 사람을 업는다', textKo: '빨리 갔다가 빨리 돌아온다.', next: 'run' },
        ],
      },
      {
        id: 'slow', nameKo: '열 걸음씩', requirement: meet(URBUS), requirementKo: '둘을 데리고 울바스까지 가기', actionKo: '도시로 들어가기', next: 'end:both',
        textKo: '한 사람을 열 걸음 앞에 내려놓고, 돌아가서 다른 사람을 데려온다. 다시 열 걸음. 호각은 이제 불지 않는다. 대신 두 사람이 번갈아 숫자를 센다. 하나가 멈추면 다른 하나가 이어서 센다. 그렇게 세는 동안은 둘 다 깨어 있다.',
      },
      {
        id: 'run', nameKo: '남은 호각', requirement: meet(URBUS), requirementKo: '한 사람을 업고 울바스까지 가기', actionKo: '도시로 들어가기', next: 'end:first',
        textKo: '등에 업힌 사람은 가볍고 뜨겁다. 등 뒤에서 호각 소리가 따라온다. 세 번 짧게, 한 번 길게가 아니다. 짧게 한 번, 또 한 번. 걷는 박자에 맞춘 소리다. 앞을 보고 뛰라는 뜻인 것 같다. 소리가 들리지 않는 곳까지 올라왔을 때, 도시의 불빛이 보였다.',
      },
      {
        id: 'silent', nameKo: '그친 소리', requirement: meet(URBUS), requirementKo: '울바스에 호각 가져가기', actionKo: '호각 돌려주기', next: 'end:late',
        textKo: '소리가 그친 것을 언제 알았는지 모르겠다. 바위틈 앞에는 먼저 온 사람들이 있었다. 덩굴은 걷혀 있고, 한 사람은 업혀 갔다고 한다. 다른 한 사람 이야기는 아무도 하지 않았다. 바닥에 호각이 하나 떨어져 있다. 부는 쪽이 이로 눌려 납작하다.',
      },
    ],
    endings: [
      {
        id: 'both', nameKo: '끝까지 센 숫자', reward: { xp: 480, col: 560, items: { healingPotion: 4 } },
        textKo: '성문에 닿았을 때 숫자는 사천을 넘어 있었다. 치료하는 사람이 둘을 나란히 눕혔다. 며칠 뒤에 찾아가 보니 침대 둘이 비어 있고, 벽에 숫자가 적혀 있었다. 4,212. 그 밑에 다른 글씨로 덧붙인 말이 있다. ‘다음에는 우리가 센다.’',
        trace: { town: URBUS, textKo: '숲으로 내려가는 문 옆에 호각이 줄에 꿰여 걸려 있다. 하나씩 가져갈 수 있다.' },
      },
      {
        id: 'first', nameKo: '어두워지기 전에', reward: { xp: 480, col: 560, items: { healingPotion: 4 } },
        textKo: '업힌 사람을 내려놓고 바로 돌아섰다. 성문에 있던 셋이 따라나섰다. 바위틈에 닿았을 때 해는 져 있었고, 호각을 문 사람은 덩굴 하나를 베개로 베고 앉아 있었다. “빨리 왔네요.” 목소리가 떨렸다. 그날부터 울바스에서는 숲에 내려갈 때 셋이 짝을 짓는다.',
        trace: { town: URBUS, textKo: '숲으로 내려가는 문 앞에서 사람들이 셋씩 짝을 지어 이름을 적는다.' },
      },
      {
        id: 'late', nameKo: '납작해진 호각', reward: { xp: 200, col: 240 },
        textKo: '살아남은 사람은 호각을 받아 들고 오래 말이 없었다. “교대로 불었어요. 마지막은 제 차례가 아니었는데.” 납작해진 자리를 엄지로 문지르다가 목에 걸었다. 그 뒤로 이 사람은 숲 앞에 앉아 있다. 누가 내려가면 소리가 들리는 곳까지 따라 내려간다.',
        trace: { town: URBUS, textKo: '숲으로 내려가는 문 앞에 호각을 목에 건 사람이 앉아 귀를 기울이고 있다.' },
      },
    ],
  },

  /* ------------------------------------------------------------ Marome */
  {
    id: 'f2-calf', floor: 2, level: 8, nameKo: '방울 없는 송아지', canon: false,
    summaryKo: '마로메의 소몰이 하니는 울타리 안의 소를 세지 않고도 안다. 한 마리가 모자란다.',
    lead: { town: MAROME, textKo: '마로메의 울타리 위에 한 아이가 올라서서 사바나 쪽으로 방울을 흔들고 있었다. 대답하는 방울이 없다.' },
    giver: { nameKo: '소몰이 하니', town: MAROME },
    steps: [
      {
        id: 'bell', nameKo: '대답 없는 방울', requirement: search(SAVANNA, 40, 'tremblingCow'), requirementKo: '암소를 해치지 않고 사바나에서 송아지 찾기',
        textKo: '“한 마리가 모자라요. 셀 필요도 없어요, 소리가 비었어요.” 하니가 끊어진 방울 끈을 내밀었다. 송아지가 어젯밤에 울타리를 넘었다고 한다. “들에 있는 암소들은 치지 마세요. 걔들이 달려드는 건 새끼 때문이에요. 새끼 찾는 사람이라는 걸 알면 비켜 줄 거예요.”',
      },
      {
        id: 'snare', nameKo: '풀숲의 올가미',
        textKo: '무릎까지 오는 풀 속에 송아지가 누워 있었다. 뒷다리에 줄이 감겨 있다. 짐승이 놓은 것이 아니라 손으로 엮은 올가미다. 조금 떨어진 곳에서 커다란 수소가 이쪽을 보고 있다. 뿔이 하나뿐이다. 덤비지도 비키지도 않는다. 밤새 저기 서 있었던 모양이다.',
        branches: [
          { id: 'carry', nameKo: '송아지를 안고 돌아간다', textKo: '다리를 보려면 마을에 가야 한다.', next: 'home' },
          { id: 'loose', nameKo: '줄만 끊고 물러선다', textKo: '지키고 있던 쪽이 있으니 맡겨 본다.', next: 'field' },
        ],
      },
      {
        id: 'home', nameKo: '따라오는 발굽', requirement: meet(MAROME), requirementKo: '송아지를 안고 마로메로 가기', actionKo: '송아지 내려놓기', next: 'end:stall',
        textKo: '송아지는 안기자마자 조용해졌다. 등 뒤에서 무거운 발소리가 따라온다. 멈추면 멈추고, 걸으면 걷는다. 마을의 울타리가 보일 때까지 그랬다. 뒤를 돌아보았을 때 수소는 언덕 위에 서 있었다. 더 오지 않는다. 울타리가 무엇인지 아는 것이다.',
      },
      {
        id: 'field', nameKo: '일어서는 다리', requirement: meet(MAROME), requirementKo: '마로메의 하니에게 알리기', actionKo: '본 것을 말해 주기', next: 'end:herd',
        textKo: '줄이 끊어지자 송아지가 비틀거리며 일어섰다. 두 번 넘어지고 세 번째에 섰다. 수소가 다가와 코로 한 번 밀었다. 그러고는 앞장서서 걷기 시작했다. 송아지가 절뚝거리면 멈춰서 기다린다. 풀이 둘을 가릴 때까지 지켜보았다. 하니에게 뭐라고 말할지 생각하면서.',
      },
    ],
    endings: [
      {
        id: 'stall', nameKo: '언덕 위의 그림자', reward: { xp: 450, col: 540, items: { creamBread: 2 } },
        textKo: '하니는 송아지 다리에 천을 감고 새 방울을 달았다. 딸랑, 하고 소리가 채워지자 그제야 울타리에서 내려왔다. 저녁마다 언덕 위에 그림자가 하나 선다. 하니는 그쪽을 보고 방울을 한 번 흔든다. “잘 있다고 알려 줘야죠.” 빵에는 갓 저은 크림이 두껍게 올라가 있었다.',
        trace: { town: MAROME, textKo: '해 질 무렵 울타리에서 방울이 한 번 울린다. 언덕 위의 그림자가 돌아선다.' },
      },
      {
        id: 'herd', nameKo: '비워 둔 자리', reward: { xp: 450, col: 540, items: { creamBread: 2 } },
        textKo: '이야기를 다 듣고 하니는 한참 사바나를 보았다. “그럼 제 소가 아니네요. 처음부터.” 울지는 않았다. 외양간의 빈자리는 치우지 않았다. 며칠 뒤 아침, 울타리 밖에 작은 발자국이 나 있었다. 들어오려던 것이 아니라 인사하러 온 것 같다고 한다. 크림 바른 빵을 반으로 갈라 주었다.',
        trace: { town: MAROME, textKo: '외양간에 비워 둔 자리가 하나 있다. 가끔 울타리 밖에 작은 발자국이 난다.' },
      },
    ],
  },
  {
    id: 'f2-one-horn', floor: 2, level: 9, nameKo: '외뿔', canon: false,
    summaryKo: '밤새 마로메의 울타리가 부서졌다. 목장주 도겔은 뿔이 하나뿐인 수소의 짓이라고 한다.',
    lead: { town: MAROME, level: 8, after: ['f2-calf'], textKo: '마로메의 울타리가 스무 걸음쯤 통째로 누워 있었다. 목장주 도겔이 부러진 말뚝을 세고 있다.' },
    giver: { nameKo: '목장주 도겔', town: MAROME },
    steps: [
      {
        id: 'fence', nameKo: '누운 울타리', requirement: search(SAVANNA, 30), requirementKo: '사바나에서 울타리를 부순 발자국 쫓기',
        textKo: '“말뚝을 새로 박은 게 사흘 전이야.” 도겔의 손에는 굳은살보다 상처가 많다. 부러진 자리마다 한쪽으로만 들이받힌 자국이 있다. “사람들은 그놈이 늙은 왕이라느니 뭐라느니 하지. 나한테는 말뚝 스무 개야. 뿔을 가져오게. 아니면 다시는 안 온다는 증거라도.”',
      },
      {
        id: 'tracks', nameKo: '두 발로 걷는 자국', tells: { [`town:${TARAN}:place`]: 1 },
        textKo: '발자국은 하나가 아니었다. 무거운 발굽 뒤로 소 떼의 자국이 이어지고, 그 양옆에 두 발로 걷는 것들의 자국이 있다. 무리를 몰아간 것이다. 자국은 협곡으로 들어가고, 그 너머로 마을의 연기 한 줄기가 보인다. 울타리는 몰이를 막아선 자리에서 부서졌다. 부순 것은 외뿔이 맞다. 지키려고 부순 것이다.',
        branches: [
          { id: 'face', nameKo: '외뿔과 겨룬다', textKo: '까닭이 무엇이든 울타리는 또 무너질 것이다.', next: 'duel' },
          { id: 'drive', nameKo: '몰아간 것들을 쫓는다', textKo: '쫓는 것이 없으면 도망칠 것도 없다.', next: 'gorge' },
        ],
      },
      {
        id: 'duel', nameKo: '기울인 고개', requirement: quarry(SAVANNA, 'oneHorn'), requirementKo: '사바나에서 외뿔과 겨루기', next: 'fallen',
        textKo: '물가에서 기다리자 해가 기울 때쯤 나타났다. 등에 오래된 칼자국이 여럿이고, 부러진 뿔 자리는 돌처럼 닳았다. 외뿔은 이쪽을 보더니 고개를 한쪽으로 기울였다. 달려들기 전에 늘 그러는 모양이다. 무리는 물러서 있다. 말리지도 돕지도 않는다.',
      },
      {
        id: 'fallen', nameKo: '물가의 저녁', requirement: meet(MAROME), requirementKo: '마로메의 도겔에게 뿔 가져가기', actionKo: '뿔 내려놓기', next: 'end:horn',
        textKo: '외뿔은 무릎부터 꺾었다. 쓰러진 뒤에도 고개는 협곡 쪽을 향해 있었다. 무리가 다가와 한 마리씩 코를 대고 지나갔다. 서두르는 소는 없었다. 다 지나간 뒤에야 뿔을 거두었다. 생각보다 가벼웠다. 안쪽이 거의 비어 있었다.',
      },
      {
        id: 'gorge', nameKo: '채찍 소리', requirement: slay(GORGE, 18, 'hornDrover'), requirementKo: '협곡에서 소 떼를 몰아가는 것들 쓰러뜨리기', next: 'quiet',
        textKo: '협곡에 들어서자 벽을 타고 채찍 소리가 울렸다. 소 떼가 한 줄로 몰려가고, 그 뒤를 뿔 달린 것들이 두 발로 따라간다. 떼의 맨 뒤에서 외뿔이 돌아서 있다. 혼자서 길을 막고 있다. 얼마나 오래 이렇게 해 왔는지, 벽의 긁힌 자국이 대신 말해 준다.',
      },
      {
        id: 'quiet', nameKo: '돌아가는 무리', requirement: meet(MAROME), requirementKo: '마로메의 도겔에게 알리기', actionKo: '협곡에서 본 것 말하기', next: 'end:wide',
        textKo: '채찍 소리가 그쳤다. 소 떼는 한동안 어쩔 줄 모르다가 온 길로 돌아서기 시작했다. 외뿔은 마지막 한 마리가 지나갈 때까지 비켜서 있었다. 그러고는 이쪽을 한 번 보았다. 고개를 기울이지는 않았다.',
      },
    ],
    endings: [
      {
        id: 'horn', nameKo: '문설주의 뿔', reward: { xp: 620, col: 880, items: { healingPotion: 4 } },
        textKo: '도겔은 뿔을 받아 들고 안쪽을 들여다보았다. “늙었었군.” 울타리 이야기는 꺼내지 않았다. 이튿날 뿔은 목장 문설주에 걸렸다. 부러진 쪽 문설주는 비워 두었다. 그 뒤로 울타리는 멀쩡하다. 대신 밤에 소들이 자주 운다. 도겔은 창을 열어 놓고 잔다.',
        trace: { town: MAROME, textKo: '목장 문설주 한쪽에 커다란 뿔이 걸려 있다. 다른 쪽은 비어 있다.' },
      },
      {
        id: 'wide', nameKo: '넓혀 세운 울타리', reward: { xp: 620, col: 880, items: { healingPotion: 4 } },
        textKo: '도겔은 끝까지 듣고 말뚝을 다시 세었다. 그리고 울타리를 마흔 걸음 바깥에 세웠다. 물가까지 들어오게. 문은 달지 않았다. “들어올 놈은 들어오라지.” 밤에 무리가 그 안에서 잔다. 맨 바깥쪽에 뿔이 하나뿐인 그림자가 눕는다.',
        trace: { town: MAROME, textKo: '울타리가 물가까지 넓어졌고 한쪽은 트여 있다. 밤이면 들소들이 들어와 잔다.' },
      },
    ],
  },

  /* ------------------------------------------------------------ Taran */
  {
    id: 'f2-downstairs', floor: 2, level: 9, nameKo: '내려가는 사람', canon: false,
    summaryKo: '모두가 올라가는 마을에서 한 사람이 짐을 싸고 있다. 이안은 검을 팔고 1층으로 돌아가려 한다.',
    lead: { town: TARAN, textKo: '타란의 여관 문간에 짐을 다 싼 사람이 앉아 있었다. 허리에 검집만 있고 검이 없다.' },
    giver: { nameKo: '검을 판 이안', town: TARAN },
    steps: [
      {
        id: 'road', nameKo: '빈 검집', requirement: search(GORGE, 30), requirementKo: '이안을 지키며 뿔자국 협곡 지나기',
        textKo: '“내려가려고요. 1층으로.” 이안은 묻기도 전에 말했다. 이미 여러 번 말해 본 투다. “검은 어제 팔았어요. 들고 있으면 또 하루 미룰 것 같아서.” 광장 쪽에서 누가 비겁하다고 했다고 한다. 틀린 말은 아니라고도 했다. “협곡까지만 같이 가 주실래요. 혼자는 무서워서요.”',
      },
      {
        id: 'fire', nameKo: '협곡의 모닥불',
        textKo: '협곡 끝에서 불을 피웠다. 이안은 불을 잘 피운다. 물도 잘 찾고, 밤에 귀도 밝다. “이런 건 다 잘해요. 뽑는 것만 못 하겠어요. 언제부턴가 손이 안 올라가요.” 불빛에 손바닥이 보인다. 굳은살이 이쪽보다 두껍다. 할 말이 더 있는 얼굴로 장작을 뒤적인다.',
        branches: [
          { id: 'hush', nameKo: '말없이 장작을 보탠다', textKo: '하고 싶은 말이면 저절로 나온다.', next: 'hush' },
          { id: 'ask', nameKo: '왜 올라왔었는지 묻는다', textKo: '떠나는 까닭보다 온 까닭이 궁금하다.', next: 'ask' },
        ],
      },
      {
        id: 'hush', nameKo: '새벽까지', requirement: meet(URBUS), requirementKo: '울바스의 전이문까지 바래다주기', actionKo: '문 앞에서 배웅하기', next: 'end:teacher',
        textKo: '이안은 끝내 아무 말도 하지 않았다. 그런데 자는 숨소리가 어제 여관에서 들리던 것과 다르다. 새벽에 일어나 보니 모닥불이 그대로 살아 있었다. 밤새 지킨 것이다. “불침번은 제가 제일 잘 섰어요.” 짐을 메는 어깨가 조금 가벼워 보인다. 전이문까지는 하룻길이다.',
      },
      {
        id: 'ask', nameKo: '둘이서 센 층', requirement: meet(URBUS), requirementKo: '울바스의 전이문까지 바래다주기', actionKo: '문 앞에서 배웅하기', next: 'end:name',
        textKo: '“친구가 백 층까지 세자고 했어요. 하나 올라갈 때마다 벽에 줄을 긋자고.” 이안이 품에서 분필을 꺼냈다. 거의 새것이다. “둘을 긋고 걔가 없어졌어요. 셋째 줄을 그으려고 여기까지 왔는데, 저 혼자 그으면 그건 제 줄이잖아요.” 불이 잦아들 때까지 분필을 쥐고 있었다. 전이문까지는 하룻길이다.',
      },
    ],
    endings: [
      {
        id: 'teacher', nameKo: '불 피우는 법', reward: { xp: 540, col: 640, items: { healingPotion: 3 } },
        textKo: '전이문의 빛 앞에서 이안이 처음으로 웃었다. “올라올 때는 여기서 토했는데.” 보름쯤 지나 편지가 왔다. 시작의 도시에서 밖에 나가 자 본 적 없는 사람들에게 불 피우는 법과 물 찾는 법을 가르친다고 한다. 끝에 한 줄이 더 있다. ‘아무도 검은 언제 뽑느냐고 묻지 않아요. 그건 다른 사람이 가르쳐요.’',
        trace: { town: TARAN, textKo: '여관 문간에 의자가 하나 놓였다. 내려갈 사람이 앉으면 누군가 같이 걸어 준다.' },
      },
      {
        id: 'name', nameKo: '셋째 줄', reward: { xp: 540, col: 640, items: { healingPotion: 3 } },
        textKo: '전이문 옆 벽에 줄 둘이 나란히 그어져 있었다. 이안은 그 앞에 한참 서 있다가 분필을 이쪽 손에 쥐여 주었다. “셋째는 그쪽이 올라가서 그어 주세요. 이름은 안 써도 돼요.” 빛 속으로 들어가는 걸음은 빠르지도 느리지도 않았다. 그 뒤로 벽의 줄 옆에 다른 사람들의 줄이 늘기 시작했다.',
        trace: { town: TARAN, textKo: '광장 벽에 줄이 둘씩 그어져 있다. 셋째 줄 자리는 비어 있다.' },
      },
    ],
  },
  {
    // the one skill nobody in a town teaches (A69, C42): the rock is what teaches it
    id: 'f2-rock', floor: 2, level: 8, nameKo: '세 겹 바위', canon: false,
    summaryKo: '타란 뒤 벼랑 위에서 무른 것이 돌을 치는 소리가 난다. 하루도 쉰 적이 없다고 한다.',
    lead: { map: { areaId: GORGE, cells: 10 }, textKo: '뿔자국 협곡의 벽 위쪽에서 둔한 소리가 고르게 내려왔다. 쇠가 돌을 치는 소리가 아니다. 그보다 무른 것이다.' },
    steps: [
      {
        id: 'climb', nameKo: '열을 세면 한 번', requirement: search(GORGE, 30), requirementKo: '뿔자국 협곡에서 벼랑으로 오르는 길 찾기',
        textKo: '소리는 열을 세면 한 번 난다. 멎기를 기다려도 멎지 않는다. 벽을 따라 발 디딜 데가 드문드문 이어져 있다. 계단이라기에는 높고 벼랑이라기에는 모서리가 닳았다. 누가 오래 다닌 길이다. 가까워질수록 땅이 먼저 울리고 소리가 나중에 온다.',
      },
      {
        id: 'rock', nameKo: '검은 거기 두게', requirement: { kind: 'strike', town: TARAN, layers: 3, minutes: 180 }, requirementKo: '타란 뒤 벼랑에서 맨손으로 바위 깨기',
        textKo: '벼랑 위에 돌집이 한 채 있고, 마당에 키 두 배쯤 되는 바위가 서 있다. 그 앞에 선 노인의 주먹에는 천이 스무 겹쯤 감겨 있다. “검은 거기 두게. 부러진 날부터 나도 안 들어.” 오도라고 했다. “세 겹이야. 맨손으로 다 벗기면 가르칠 것도 없이 배운 걸세. 한 겹을 다 못 깨고 내려가면, 간 금은 아침에 메워져 있네. 이 산이 그래.”',
        asidesKo: [
          '“첫 겹은 다들 깨. 화가 나 있거든.”',
          '“힘으로 치지 말고. 발바닥에서 오는 거야.”',
          '“어깨가 아프면 잘못 치는 걸세. 손이 아파야지.”',
          '“그날 검이 부러지고도 셋을 셀 틈이 있었네. 손이 둘이나 남아 있었는데.”',
          '“소리가 달라졌지. 이제 바위가 듣는 거야.”',
          '“다 왔네. 여기서부터는 나도 몇 번 못 가 봤어.”',
        ],
      },
      {
        id: 'core', nameKo: '바위가 쥐고 있던 것',
        textKo: '마지막 겹은 깨진 것이 아니라 열렸다. 가운데에 주먹만 한 빈자리가 있고, 그 안에 부러진 검 끝이 하나 들어 있다. 노인이 오래 들여다본다. “여기 있었구먼.” 같이 있던 사람의 것이라고 했다. 셋을 세는 동안 놓쳐 버린 사람. 산이 그날 이후로 이것을 쥐고 자란 모양이다.',
        branches: [
          { id: 'raise', nameKo: '검 끝을 도로 넣고 새 바위를 세운다', textKo: '다음에 올라올 사람이 있을 것이다.', next: 'end:raise' },
          { id: 'rest', nameKo: '검 끝을 노인의 손에 쥐여 준다', textKo: '이제 치지 않아도 되는 사람이 있다.', next: 'end:rest' },
        ],
      },
    ],
    endings: [
      {
        id: 'raise', nameKo: '아직 금이 없는 바위', reward: { skill: 'martialArts', xp: 520, col: 200 },
        textKo: '빈자리에 검 끝을 넣고, 둘이서 새 바위를 밀어 그 위에 세웠다. 해가 넘어갈 때까지 걸렸다. 노인이 손바닥으로 바위를 한 번 두드렸다. “다음 사람은 자네보다 빨리 깰 걸세. 이번엔 내가 더 잘 가르칠 테니까.” 내려오는 길에 등 뒤에서 소리가 다시 시작되었다. 열을 세면 한 번. 전보다 가벼운 소리였다.',
        trace: { town: TARAN, textKo: '벼랑 위에서 둔한 소리가 고르게 내려온다. 새 바위에는 아직 금이 없다.' },
      },
      {
        id: 'rest', nameKo: '볕에 편 손', reward: { skill: 'martialArts', xp: 520, col: 200 },
        textKo: '노인은 검 끝을 쥐고 한참 있다가 주먹의 천을 풀었다. 풀고 나니 손이 생각보다 작았다. “이제 뭘 하지.” 물은 것이 아니라서 대답하지 않았다. 나란히 앉아 타란의 지붕에 불이 켜지는 것을 세었다. 그날 밤 벼랑 위에서는 아무 소리도 나지 않았다. 마을 사람들이 하나둘 창을 열고 위를 올려다보았다고 한다.',
        trace: { town: TARAN, textKo: '벼랑 위가 조용하다. 낮이면 노인이 볕에 두 손을 펴 놓고 앉아 있다.' },
      },
    ],
  },
  {
    id: 'f2-bell', floor: 2, level: 9, party: 2, nameKo: '울지 않는 쇠', canon: false,
    summaryKo: '타란의 종탑에는 종이 없다. 종장이 에드나는 탑 둘레에서 날아오는 고리의 소리에 귀를 기울인다.',
    lead: { town: TARAN, map: { areaId: TOWER, cells: 3 }, textKo: '타란의 종탑에 종 대신 솥이 걸려 있었다. 한 사람이 그것을 두드려 보고 고개를 젓는다.' },
    giver: { nameKo: '종장이 에드나', town: TARAN },
    steps: [
      {
        id: 'rings', nameKo: '날아올 때 우는 것', requirement: slay(TOWER, 14, 'taurusRingHurler'), requirementKo: '탑 둘레에서 고리를 던지는 것들 쓰러뜨리기',
        textKo: '“탑 둘레는 돌이 다 똑같이 생겼어. 어두워지면 나오는 길을 못 찾아.” 에드나는 솥을 다시 두드렸다. 둔한 소리가 난다. “소리를 따라오게 하면 되는데 이 층의 쇠는 울지를 않아. 그런데 저것들이 던지는 고리, 그건 날아올 때 울더라고. 맞아 본 사람은 알지.” 에드나의 왼쪽 귀에는 흉터가 있다.',
      },
      {
        id: 'cast', nameKo: '식는 동안', requirement: wait(8 * 60), requirementKo: '종이 식기를 기다리기',
        textKo: '모아 온 고리가 도가니에서 하나로 풀어졌다. 에드나는 틀에 쇳물을 붓고 아무도 가까이 오지 못하게 했다. 식는 동안 두드리면 금이 간다고 한다. 여덟 시간은 걸린다. 탑에서 돌아온 사람들이 하나둘 종탑 아래에 앉았다. 소리를 기다리는 것인지, 불이 따뜻해서인지는 모르겠다.',
      },
      {
        id: 'inscribe', nameKo: '안쪽의 글자',
        textKo: '틀을 깨자 검은 종이 나왔다. 예쁘지는 않다. 에드나는 치기 전에 정과 망치를 내밀었다. “안쪽에 한 줄 새길 수 있어. 칠 때마다 그게 같이 울려. 미신이야. 그래도 종장이는 다 그렇게 해.” 종탑 아래 앉아 있던 사람들이 이쪽을 본다. 아무도 나서서 말하지는 않는다.',
        branches: [
          { id: 'names', nameKo: '못 돌아온 이름을 새긴다', textKo: '앉아 있는 사람들에게 하나씩 묻는다.', next: 'end:names' },
          { id: 'word', nameKo: '‘이쪽이다’라고 새긴다', textKo: '지금 안개 속에 있는 사람에게 하는 말이다.', next: 'end:word' },
        ],
      },
    ],
    endings: [
      {
        id: 'names', nameKo: '열한 개의 이름', reward: { xp: 560, col: 760, items: { healingPotion: 3 } },
        textKo: '이름은 열하나였다. 마지막 사람은 이름을 모른다고 했다. 에드나는 그 자리에 점을 하나 찍었다. 해가 지자 첫 종이 울렸다. 낮고 길었다. 탑 쪽에서 횃불 두 개가 방향을 바꾸는 것이 보였다. 종탑 아래에서 누군가 이름 하나를 작게 따라 불렀다.',
        trace: { town: TARAN, textKo: '해가 지면 검은 종이 낮게 운다. 안쪽에 이름 열하나와 점 하나가 있다.' },
      },
      {
        id: 'word', nameKo: '이쪽이다', reward: { xp: 560, col: 760, items: { healingPotion: 3 } },
        textKo: '글자는 비뚤게 새겨졌다. 에드나는 고치지 않았다. 해가 지고 첫 종이 울리자 탑 쪽에서 횃불 두 개가 멈췄다가 방향을 바꾸었다. 한 시간 뒤에 광장으로 들어온 사람들이 말했다. “누가 부르는 줄 알았어요.” 에드나는 흉터 있는 귀를 만지며 웃었다. “불렀지.”',
        trace: { town: TARAN, textKo: '해가 지면 검은 종이 울린다. 안개 속에서 들으면 누가 부르는 소리 같다고 한다.' },
      },
    ],
  },
  {
    id: 'f2-door', floor: 2, level: 10, party: 3, nameKo: '안에서 닫힌 문', canon: false,
    summaryKo: '원통 미궁의 바깥벽을 재던 측량사 페트라가 지도에 없는 문을 찾았다. 문은 안에서 닫혀 있다.',
    lead: { map: { areaId: TOWER, cells: 8 }, textKo: '탑의 바깥벽에 분필로 숫자가 적혀 있었다. 숫자를 따라가자 측량사가 벽에 귀를 대고 있다.' },
    steps: [
      {
        id: 'round', nameKo: '모자라는 열 걸음', requirement: mapped(TOWER, 18), requirementKo: '원통 미궁 외곽의 지도 18칸 그리기',
        textKo: '“밖을 한 바퀴 돌면 사백 걸음이에요. 안을 다 더하면 삼백구십이고요.” 페트라는 숫자가 맞지 않으면 잠을 못 잔다고 한다. 열 걸음이 어디엔가 있다. 둘레를 마저 재야 하는데, 혼자서는 줄 한쪽을 잡아 줄 사람이 없다. 줄을 받아 들자 페트라가 처음으로 숨을 길게 내쉬었다.',
      },
      {
        id: 'watch', nameKo: '벽 앞의 파수', requirement: slay(TOWER, 16, 'taurusIronGuard'), requirementKo: '탑의 벽을 지키는 철갑 입은 것들 쓰러뜨리기',
        textKo: '열 걸음은 북쪽 벽에 있었다. 이끼를 걷자 이음매가 드러났다. 문이다. 그 앞을 철갑 입은 것들이 떠나지 않는 까닭을 이제 알겠다. 드나드는 사람을 막는 것이 아니라 이 앞을 막고 있었다. 페트라가 줄을 감으며 말했다. “그럼 안쪽에 뭐가 있다는 거네요.”',
      },
      {
        id: 'listen', nameKo: '문 너머의 숨소리',
        textKo: '문에 귀를 대자 소리가 났다. 아주 크고 느린 숨소리다. 하나가 아니다. 빗장은 안쪽에 있고, 틈으로 더운 바람이 샌다. 여기로 들어가면 층계를 다 건너뛸 수 있을지도 모른다. 아니면 아무도 준비하지 못한 채 한가운데로 들어가게 된다. 페트라가 지도의 빈 자리와 이쪽 얼굴을 번갈아 본다.',
        branches: [
          { id: 'draw', nameKo: '지도에 그대로 그린다', textKo: '아는 것은 모두가 알아야 한다. 숨소리도 적는다.', next: 'drawn' },
          { id: 'blank', nameKo: '문을 이끼로 덮어 둔다', textKo: '급한 사람이 먼저 보면 혼자 들어갈 것이다.', next: 'covered' },
        ],
      },
      {
        id: 'drawn', nameKo: '붉은 글씨', requirement: meet(TARAN), requirementKo: '타란의 광장에 지도 붙이기', actionKo: '지도 붙이기', next: 'end:open',
        textKo: '페트라는 문을 그리고 그 옆에 붉은 글씨로 적었다. ‘안에서 닫힘. 숨소리 둘 이상. 열지 말 것.’ 한참 보다가 마지막 말을 지우고 다시 썼다. ‘열려거든 여럿이서.’ 광장의 게시판에 붙이러 가는 동안 두 번 멈춰 서서 숫자를 다시 더했다. 사백이 맞다.',
      },
      {
        id: 'covered', nameKo: '비워 둔 열 걸음', requirement: meet(TARAN), requirementKo: '타란으로 돌아가 페트라와 약속하기', actionKo: '약속하기', next: 'end:shut',
        textKo: '이끼를 다시 붙이는 데 한나절이 걸렸다. 페트라는 지도의 그 자리에 아무것도 그리지 않았다. 대신 뒷면에 작게 날짜를 적었다. “공략하는 사람들이 준비가 되면 그때 말해요. 저 혼자 알고 있으면 못 참을 것 같으니까, 둘이서 알고 있기로 해요.” 탑을 등지고 걷는 동안 한 번도 돌아보지 않았다.',
      },
    ],
    endings: [
      {
        id: 'open', nameKo: '맞아떨어진 숫자', reward: { xp: 640, col: 940, items: { teleportCrystal: 1 } },
        textKo: '게시판 앞에 사람들이 모였다. 그날 밤에 혼자 짐을 싸던 사람이 있었는데, 다른 셋이 옆에 앉아 같이 짐을 풀었다고 한다. 지도는 베껴져서 하루 만에 온 마을에 퍼졌다. 페트라는 오랜만에 푹 잤다. “틀린 지도로 죽는 사람은 있어도, 맞는 지도로는 적어도 알고 가잖아요.”',
        trace: { town: TARAN, textKo: '게시판 한가운데에 탑의 둘레 지도가 있다. 북쪽에 붉은 글씨가 적혀 있다.' },
      },
      {
        id: 'shut', nameKo: '둘이 아는 자리', reward: { xp: 640, col: 940, items: { teleportCrystal: 1 } },
        textKo: '페트라의 지도는 광장에서 가장 잘 팔린다. 누가 북쪽 벽이 왜 비었느냐고 물으면 “거기는 더 재 봐야 해요.” 하고 대답한다. 그러고는 이쪽을 보고 눈을 한 번 깜박인다. 숫자가 맞지 않는 지도를 파는 것이 처음이라, 요즘 잠을 설친다고 한다. 그래도 아직 아무도 그 문으로 들어가지 않았다.',
        trace: { town: TARAN, textKo: '광장에서 파는 탑 지도에는 북쪽 벽이 비어 있다. 아는 사람은 묻지 않는다.' },
      },
    ],
  },
];
