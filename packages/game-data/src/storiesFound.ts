import type { QuestDef } from './quests.ts';
import { deliver, meet, quarry, search, slay } from './stories.ts';

/**
 * Nine more stories of the first two floors (A78, docs/QUESTS.md), written by the rules at the top of ./stories.ts. All of it is
 * ours. Most of them begin at a place somebody has stood at (A77, ./sights.ts) and answer what was odd about it; what the chests
 * of A68 and A75 have in them fits. They are lighter than those before them: people who quarrel, cheat and are cheated for good.
 *
 * Those of the first floor pay no experience: what its stories bring all told already stands at the most it may
 * (stories.test.ts), and hunting is to stay the main road.
 */
const BEGINNINGS = 'f1-town-of-beginnings', HORUNKA = 'f1-horunka', TOLBANA = 'f1-tolbana', FERRY = 'f1-reed-ferry', LAMPS = 'f1-lamp-dell';
const NORTH = 'f1-north-plain', FOREST = 'f1-horunka-forest', TERRACE = 'f1-barren-terrace', MARSH = 'f1-reed-marsh', MINE = 'f1-dim-mine';
const URBUS = 'f2-urbus', MAROME = 'f2-marome', HOLLOW = 'f2-white-hollow', TARAN = 'f2-taran';
const SAVANNA = 'f2-savanna', CAVE = 'f2-echo-cave', MESA = 'f2-mesa-top', GORGE = 'f2-horn-gorge', ARENA = 'f2-arena';
const place = (areaId: string, cell: string) => `sight:${areaId}:${cell}`;
const cells = (areaId: string, ...at: string[]) => Object.fromEntries(at.map((c) => [`map:${areaId}:${c}`, 1]));

export const STORIES_1_FOUND: readonly QuestDef[] = [
  {
    id: 'f1-signpost', floor: 1, level: 3, nameKo: '이정표의 말다툼', canon: false,
    summaryKo: '북문 대평원의 이정표에 누가 빵이 맛있다고 적었다. 그 밑에 답이 달렸다. 아침저녁으로 한 줄씩 는다.',
    lead: { knows: place(NORTH, '4.0'), textKo: '이정표의 낙서에 답이 달려 있었다. ‘빵이 맛있음.’ ‘거짓말.’ ‘먹어 보고 말할 것.’ ‘먹었음.’ 맨 아랫줄은 아직 나뭇밥이 묻어 있다.' },
    steps: [
      {
        id: 'lines', nameKo: '두 사람의 글씨', requirement: search(NORTH, 25), requirementKo: '북문 대평원에서 이정표 지켜보기',
        textKo: '글씨는 둘이다. 하나는 둥글고, 홈마다 흰 가루가 끼어 있다. 하나는 반듯하고, 획 끝을 꼭 한 번 더 눌렀다. 둥근 쪽은 저녁에, 반듯한 쪽은 새벽에 쓰는 모양이다. 어제 저녁 줄은 이렇다. ‘식어서 그렇지, 따뜻할 때 먹으면 다름.’ 그 밑에 오늘 새벽 줄. ‘변명.’ 적을 자리가 얼마 남지 않았다.',
      },
      {
        id: 'dawn', nameKo: '밀방망이를 든 사람', requirement: slay(NORTH, 10), requirementKo: '북문 대평원에서 새벽의 큰길 지키기',
        textKo: '새벽에 온 사람은 앞치마를 두르고 밀방망이를 쥐고 있었다. 시작의 도시에서 빵을 굽는 롤프라고 한다. “손님들이 다 저 위로 가서는 안 돌아와요. 돌아온 사람은 톨바나 빵이 맛있었다고 하고.” 성문 밖에는 나와 본 적이 없었다고 한다. 저 줄 이야기를 듣기 전까지는. 등 뒤의 풀숲이 움직인다. 본인은 전혀 모르는 얼굴이다.',
      },
      {
        id: 'loaf', nameKo: '식은 빵 한 덩이', requirement: meet(TOLBANA), requirementKo: '톨바나의 빵집에 빵 한 덩이 가져가기', actionKo: '빵 내려놓기',
        textKo: '롤프는 제 빵을 한 덩이 싸 주었다. “그쪽에도 먹어 보라고 해요. 식은 걸로. 공평하게.” 그러고는 밀방망이를 어깨에 메고 성문 쪽으로 걸어갔다. 뒤에서 보니 꽤 의기양양하다. 성 밖이 무서워 꼼짝 못 한다던 빵집 주인이, 욕을 한 줄 적으려고 날마다 들판을 걸어왔다 걸어간다.',
      },
      {
        id: 'mona', nameKo: '흰 가루의 주인',
        textKo: '톨바나의 빵집 주인 모나는 식은 빵을 한입 먹고 아무 말도 하지 않았다. 한입 더 먹고는 장부를 펴서 무언가 적었다. “소금이 좋네요. 분하게.” 모나도 저녁마다 이정표까지 걸어갔다 온다. 가게를 연 뒤로 마을을 나선 적이 없었다고 한다. 두 사람은 벌써 열이틀째, 서로 욕을 하려고 들판을 반씩 건너고 있다.',
        branches: [
          { id: 'noon', nameKo: '한낮에 둘 다 오라고 적는다', textKo: '싸울 거라면 얼굴을 보고 싸우게 한다.', next: 'noon' },
          { id: 'carry', nameKo: '따뜻한 빵을 날라 준다', textKo: '말보다 빵이 낫다. 이번에는 식기 전에 닿는다.', next: 'carry' },
        ],
      },
      {
        id: 'noon', nameKo: '마지막 빈자리', requirement: meet(BEGINNINGS), requirementKo: '시작의 도시에서 롤프 데려오기', actionKo: '빵집 문 두드리기', next: 'end:noon',
        textKo: '이정표의 마지막 빈자리에 적었다. ‘내일 한낮. 둘 다 올 것.’ 저녁에 둥근 글씨가 ‘좋음’이라고 적었고, 새벽에 반듯한 글씨도 ‘좋음’이라고 적었다. 그런데 한낮이 다 되어도 시작의 도시 쪽 길에 아무도 보이지 않는다. 모나는 벌써 와서 바구니를 안고 앉아 있다. 누가 가서 데려와야 할 것 같다.',
      },
      {
        id: 'carry', nameKo: '식기 전에', requirement: meet(BEGINNINGS), requirementKo: '시작의 도시로 따뜻한 빵 나르기', actionKo: '뛰어 들어가기', next: 'end:warm',
        textKo: '모나는 화덕에서 막 꺼낸 빵을 천으로 세 겹 싸고, 그 위에 제 외투를 덮었다. “뛰세요.” 그 말뿐이었다. 등에 닿은 자리가 뜨겁다. 큰길을 달리는 동안 냄새를 맡은 것들이 자꾸 따라붙는다. 이정표를 지나칠 때 보니 새 줄이 하나 있다. ‘내일은 비 옴. 나오지 말 것.’ 반듯한 글씨다.',
      },
    ],
    endings: [
      {
        id: 'noon', nameKo: '이정표의 좌판', reward: { col: 240, items: { creamBread: 3 } },
        textKo: '롤프는 빵을 스무 덩이째 굽고 있었다. “첫인상이 중요하잖아요.” 한낮은 한참 지났다. 이정표 앞에서 두 사람은 인사도 없이 서로의 빵부터 뜯었다. 그리고 해가 질 때까지 싸웠다. 반죽을 몇 번 접느냐로. 며칠 뒤 그 자리에 좌판이 하나 생겼다. 빵은 두 가지이고, 어느 쪽이 맛있느냐고 물으면 둘 다 대답한다.',
        trace: { town: TOLBANA, textKo: '빵집 문에 ‘한낮에는 이정표에 있음’이라고 적혀 있다.' },
      },
      {
        id: 'warm', nameKo: '한 줄짜리 답장', reward: { col: 240, items: { creamBread: 3 } },
        textKo: '빵은 아직 따뜻했다. 롤프는 선 채로 다 먹고, 손가락에 묻은 부스러기까지 먹고, 한참 제 화덕을 보고 있었다. 이튿날 새벽 이정표에 반듯한 글씨로 한 줄이 늘었다. ‘맛있음.’ 저녁에 둥근 글씨가 답을 달았다. ‘알고 있음.’ 그 밑에 아주 작게. ‘그쪽 것도.’ 그 뒤로 새 줄은 생기지 않았다. 두 빵집의 소금이 같아졌다는 말이 있다.',
        trace: { town: BEGINNINGS, textKo: '빵집에 톨바나 빵이 한 줄 놓인다. 이름표에 ‘식어도 괜찮음’이라고 적혀 있다.' },
      },
    ],
  },
  {
    // its tree is the one on the back of the floor's great beast (A76): what is said of it is so whether that still walks or not
    id: 'f1-eighteen', floor: 1, level: 5, nameKo: '열여덟 번째 나무', canon: false,
    summaryKo: '번호를 새긴 나무들 사이에 열여덟 번째가 없다. 호른카의 나무꾼은 베지 않았다고 한다.',
    lead: { knows: place(FOREST, '3.4'), level: 4, textKo: '열일곱 번째 나무 다음은 열아홉 번째였다. 열여덟은 어디에도 없다. 호른카의 나무꾼 구스타가 도둑으로 몰렸다고 한다.' },
    giver: { nameKo: '나무꾼 구스타', town: HORUNKA },
    steps: [
      {
        id: 'count', nameKo: '도끼를 든 사람', requirement: search(FOREST, 30), requirementKo: '호른카 숲에서 열여덟 번째 나무의 자리 찾기',
        textKo: '“사람들은 내가 벤 줄 알아. 도끼를 든 사람이 나뿐이니까.” 구스타는 억울한 얼굴로 제 도끼를 내려다보았다. 숲에서 길을 찾는 사람은 누구나 저 번호를 따라 걷는다. 그런데 보름쯤 전부터 열여덟에서 다들 길을 잃는다. “하나가 없으면 그 뒤가 다 틀리거든. 그루터기라도 찾아 줘. 톱밥이 없으면 내가 아니야.”',
      },
      {
        id: 'pit', nameKo: '톱밥 없는 구덩이', requirement: search(TERRACE, 30), requirementKo: '메마른 단구까지 꽃잎 따라가기',
        textKo: '그루터기도 톱밥도 없었다. 둥근 구덩이만 하나 있고, 뿌리는 끊긴 데 없이 통째로 빠져나갔다. 누가 뽑은 것이 아니다. 흙이 안에서 밖으로 밀려 있다. 일어선 것이다. 구덩이 옆에 발굽 자국이 넷, 그 옆으로 보랏빛 꽃잎이 한 줄로 이어진다. 구스타가 한참 보다가 말했다. “나무는 발굽이 없지. 그건 내가 알아.”',
      },
      {
        id: 'seen', nameKo: '번호가 간 곳',
        textKo: '꽃잎이 끝나는 언덕에서 멀리 낮은 나무 한 그루가 보였다. 줄기에 또렷하게 열여덟. 그 밑에 엄니가 둘 있다. 번호를 새긴 사람은 몰랐을 것이다. 등에 나무가 자랄 만큼 오래 자는 것도 있다는 것을. 지금 쉬는 중인지 아주 멈춘 것인지는 여기서 알 수 없다. 저 나무가 걸어서 온 것만은 틀림없다.',
        branches: [
          { id: 'sign', nameKo: '빈자리에 팻말을 세운다', textKo: '나무가 없는 까닭을 적어 둔다. 돌아올지도 모르니까.', next: 'sign' },
          { id: 'carve', nameKo: '번호를 새로 매긴다', textKo: '길을 잃는 사람이 없는 것이 먼저다.', next: 'carve' },
        ],
      },
      {
        id: 'sign', nameKo: '사실대로 쓰기', requirement: meet(HORUNKA), requirementKo: '호른카에서 구스타와 팻말 만들기', actionKo: '팻말 세우기', next: 'end:sign',
        textKo: '구스타는 널빤지를 깎아 놓고 한 시간째 첫 글자를 고르고 있다. ‘나무 없음’이라고 썼다가 지우고, ‘내가 안 벴음’이라고 썼다가 지웠다. “사실대로 쓰면 아무도 안 믿을 텐데.” 그래도 본 사람이 둘이나 되니 사실대로 쓰기로 했다. 맞춤법은 이쪽이 보기로 했다.',
      },
      {
        id: 'carve', nameKo: '다시 세는 숲', requirement: meet(HORUNKA), requirementKo: '호른카에서 구스타와 새 번호 새기러 가기', actionKo: '끌 받아 들기', next: 'end:carve',
        textKo: '옆 나무에 열여덟을 새기면 끝날 줄 알았다. 그런데 구스타가 고개를 저었다. “그럼 열아홉이 스물이 돼야지.” 하나를 옮기면 그 뒤가 다 밀린다. 숲 끝까지 스물여섯 그루를 모두 깎고 새로 새겨야 한다. 구스타는 벌써 끌을 갈고 있다. 도둑으로 몰렸던 사람이 숲의 번호를 새로 매긴다. 싫은 얼굴은 아니다.',
      },
    ],
    endings: [
      {
        id: 'sign', nameKo: '산책 중', reward: { col: 280, items: { healingPotion: 2 }, knowledge: cells(FOREST, '2.4', '3.3', '4.4', '2.3') },
        textKo: '‘18번 나무는 산책 중. 돌아오면 이 팻말은 치울 것.’ 사람들은 팻말 앞에서 한 번 웃고, 열아홉이 어느 쪽인지 적힌 화살표를 보고 지나간다. 구스타를 의심하는 사람은 없어졌다. 대신 다들 묻는다. 정말이냐고. 그럴 때마다 구스타는 도끼를 내려놓고 두 손으로 엄니를 만들어 보인다. 엄니는 날마다 조금씩 커진다.',
        trace: { town: HORUNKA, textKo: '숲에 ‘18번 나무는 산책 중’이라는 팻말이 서 있다. 누가 그 밑에 물을 한 그릇 놓아 둔다.' },
      },
      {
        id: 'carve', nameKo: '스물여섯 그루', reward: { col: 280, items: { healingPotion: 2 }, knowledge: cells(FOREST, '2.4', '3.3', '4.4', '2.3') },
        textKo: '이틀이 걸렸다. 마지막 나무까지 새기고 돌아 나오는 동안 한 번도 길을 잃지 않았다. 구스타가 빈 구덩이 앞에서 모자를 벗었다. “이 자리는 비워 두자. 제 번호를 달고 다니는데, 돌아왔을 때 자리가 없으면 안 되잖아.” 숲에는 이제 열여덟이 둘이다. 하나는 여기 서 있고, 하나는 어디에 있든 열여덟이다.',
        trace: { town: HORUNKA, textKo: '숲의 번호가 모두 새로 새겨졌다. 빈 구덩이 하나에는 아무도 발을 들이지 않는다.' },
      },
    ],
  },
  {
    id: 'f1-fourth-bell', floor: 1, level: 5, nameKo: '네 번째 종', canon: false,
    summaryKo: '갈밭나루의 배는 종을 세 번 쳐서 부른다. 요즘 밤마다 종이 네 번 울리고, 가 보면 아무도 없다.',
    lead: { knows: place(MARSH, '0.3'), textKo: '습지 끝의 종이 네 번 울렸다. 갈밭나루에서 배가 나왔다가 빈 채로 돌아간다. 사공이 이쪽에 대고 소리친다. “장난치지 마!”' },
    giver: { nameKo: '뱃사공 얀', town: FERRY },
    steps: [
      {
        id: 'watch', nameKo: '빈 배', requirement: search(MARSH, 30), requirementKo: '갈대 습지에서 밤의 종 지켜보기',
        textKo: '“세 번은 손님이야. 네 번은 치지 말라고 내가 써 붙였고.” 종이 네 번 울리면 습지의 것들이 잠을 깬다. 그런데 열흘 전부터 밤마다 꼭 네 번이다. 저어 가 보면 아무도 없고, 돌아와 보면 바구니의 고기가 한 마리 빈다고 한다. “귀신이 배도 고픈가.” 얀은 웃지 않는다. 종 곁에 하룻밤 있어 볼 사람을 찾고 있다.',
      },
      {
        id: 'woken', nameKo: '잠을 깬 것들', requirement: slay(MARSH, 14), requirementKo: '갈대 습지에서 종소리를 듣고 온 것들 쫓기',
        textKo: '달이 기울 무렵 종이 울렸다. 세 번, 조금 쉬고, 한 번. 사람은 없었다. 갈대 사이로 긴 그림자가 성큼성큼 물러나는 것만 보였다. 뒤를 밟으려는데 발밑의 물이 먼저 움직였다. 말뚝의 글은 사실이었다. 들린다. 습지의 것들이 종 둘레로 모여든다. 멀리서 노 젓는 소리가 난다. 얀이 또 속아서 오고 있다.',
      },
      {
        id: 'bird', nameKo: '길들여진 사람',
        textKo: '얀의 배가 닿자 그림자의 주인이 나타났다. 늙은 물새 한 마리다. 부리로 줄을 당겨 종을 치고, 사공이 손님을 찾아 갈대밭을 헤매는 동안 배로 걸어 들어가 고기를 한 마리 문다. 바쁠 것도 없다. 오늘은 제일 큰 놈을 골랐다. 얀은 노를 쥔 채 오래 말이 없었다. “그러니까 열흘 동안, 저놈이 종을 치면 내가 밥을 날라다 준 거네.”',
        branches: [
          { id: 'high', nameKo: '종줄을 높이 묶는다', textKo: '부리가 닿지 않게 한다. 종은 사람 것이다.', next: 'end:high' },
          { id: 'share', nameKo: '새의 몫을 따로 정한다', textKo: '하루에 한 마리. 대신 종은 세 번만 친다.', next: 'end:share' },
        ],
      },
    ],
    endings: [
      {
        id: 'high', nameKo: '지나가던 길', reward: { col: 300, items: { saltTrout: 2 } },
        textKo: '사흘 동안 종은 울리지 않았다. 얀은 푹 잤고, 고기는 한 마리도 비지 않았다. 나흘째 밤에 얀은 저도 모르게 노를 쥐고 습지로 나가 있었다. 새가 종 밑에 서서 이쪽을 보고 있었다고 한다. “그냥 지나가던 길이었어.” 그렇게 말하지만 바구니는 한 마리가 비어 있었다. 줄은 지금도 높이 묶여 있다. 배는 밤마다 한 번 나간다.',
        trace: { town: FERRY, textKo: '종은 울리지 않는데 밤마다 배가 한 척 나갔다 온다. 사공은 지나가던 길이었다고 한다.' },
      },
      {
        id: 'share', nameKo: '새는 무료', reward: { col: 300, items: { saltTrout: 2 } },
        textKo: '새는 하루 만에 알아들었다. 해가 지면 종을 세 번 치고 제 몫을 받아 간다. 보름쯤 지난 밤에 종이 쉬지 않고 울렸다. 얀이 노를 저어 가 보니 진흙에 허리까지 빠진 그물꾼이 있었고, 새가 그 옆에서 줄을 당기고 있었다. 그날 새는 바구니를 통째로 받았다. 나루의 뱃삯표에 한 줄이 늘었다. ‘새: 무료.’',
        trace: { town: FERRY, textKo: '뱃삯표 맨 밑에 ‘새: 무료’라고 적혀 있다. 해 질 무렵이면 종이 세 번 울린다.' },
      },
    ],
  },
  {
    // found where it happens: seven people before a wall
    id: 'f1-seven-maps', floor: 1, level: 5, nameKo: '하나뿐인 보물지도', canon: false,
    summaryKo: '등 꺼진 갱도의 막다른 벽 앞에 일곱 사람이 모였다. 저마다 하나뿐인 보물지도를 들고 있다.',
    lead: { map: { areaId: MINE, cells: 6 }, textKo: '막다른 갱도에 일곱 사람이 곡괭이를 들고 서로를 노려보고 있었다. 손에 든 지도가 모두 같다. 먹물 튄 자리까지 같다.' },
    steps: [
      {
        id: 'same', nameKo: '똑같은 가위표', requirement: search(MINE, 30), requirementKo: '등 꺼진 갱도에서 가위표 자리 찾기',
        textKo: '“하나뿐이라고 했어요.” “나한테도 그랬는데.” “나한테는 할아버지 유품이라던데.” 등잔골에서 백 콜씩 주고 샀다고 한다. 판 사람은 늙은 갱부다. 한참 다툰 끝에 결론이 났다. 어차피 일곱이 알았으니 같이 파서 나누자. 그런데 지도가 하도 서툴러서 가위표가 어느 벽인지 아무도 모른다. 찾아 주면 여덟째로 끼워 주겠다고 한다.',
      },
      {
        id: 'noise', nameKo: '여덟 사람의 곡괭이', requirement: slay(MINE, 14), requirementKo: '등 꺼진 갱도에서 소리를 듣고 오는 것들 막기',
        textKo: '가위표는 두드리면 소리가 비는 벽이었다. 여덟이 한꺼번에 파기 시작하자 갱도가 통째로 울렸다. 어느새 박자가 맞는다. 누가 노래까지 시작했다. 문제는 그 소리를 듣는 것이 사람만은 아니라는 점이다. 노래하던 사람이 제일 먼저 눈치챘다. “저기요, 지금 박수 친 사람 있어요?” 아무도 치지 않았다. 천장 쪽이다.',
      },
      {
        id: 'behind', nameKo: '벽 너머에서 온 것',
        textKo: '벽이 무너졌다. 금은 없었다. 바람이 불어왔다. 누워 있던 횃불이 벌떡 일어섰다. 등 뒤에 늙은 갱부가 모자를 벗고 서 있었다. 올렉이라고 했다. “바람이 막혀서 등이 꺼지는 거였어. 혼자 파면 삼 년이야. 도와 달라고 했더니 아무도 안 오고, 보물이라고 했더니 일곱이 왔지.” 지도 판 돈은 자루에 그대로 있다. 한 닢도 쓰지 않았다.',
        branches: [
          { id: 'back', nameKo: '지도값을 돌려주게 한다', textKo: '속은 것은 속은 것이다. 셈부터 하고 웃는다.', next: 'end:back' },
          { id: 'again', nameKo: '지도를 더 그리게 한다', textKo: '막힌 벽은 아직 여럿이다. 다음 일곱을 부른다.', next: 'again' },
        ],
      },
      {
        id: 'again', nameKo: '이번에는 진짜', requirement: meet(LAMPS), requirementKo: '등잔골 어귀에 새 지도 내걸기', actionKo: '지도 내걸기', next: 'end:again',
        textKo: '올렉이 그린 지도는 여전히 서툴다. 그래서 일곱이 달려들어 고쳤다. 한 사람은 가위표를 더 수상하게 그렸고, 한 사람은 가장자리를 촛불에 그을렸다. “유품 이야기는 제가 할게요. 눈물도 나와요.” 속은 사람들이 제일 신이 났다. 남은 일은 등잔골 어귀에 내거는 것이다. 값은 그대로 백 콜이다.',
      },
    ],
    endings: [
      {
        id: 'back', nameKo: '받지 않은 한 사람', reward: { col: 340, items: { healingPotion: 2 } },
        textKo: '올렉은 이름을 불러 가며 백 콜씩 돌려주었다. 일곱의 이름을 다 외우고 있었다. 여섯이 받고 하나는 받지 않았다. “저는 재미있었는데요.” 그날 밤 갱도의 등잔에 불을 붙이자 꺼지지 않았다. 여덟이 나란히 서서 켜진 등을 세었다. 올렉은 남은 백 콜로 모두에게 저녁을 샀다. 모자라서 조금씩 보탰다.',
        trace: { town: LAMPS, textKo: '갱도 안쪽의 등잔이 이제 꺼지지 않는다. 그 밑에 곡괭이 여덟 자루가 걸려 있다.' },
      },
      {
        id: 'again', nameKo: '하나뿐인 지도, 열한 장', reward: { col: 340, items: { healingPotion: 2 } },
        textKo: '‘하나뿐임. 유품.’ 사흘 만에 열한 장이 팔렸다. 사는 사람들은 지도를 보고 한 번 웃고, 값을 보고 한 번 더 웃고, 곡괭이를 빌려 들어갔다. 누가 소문을 낸 것이다. 속아서 파는 날이 등잔골에서 제일 재미있는 날이라고. 벽이 하나 뚫릴 때마다 등잔이 한 줄씩 다시 켜진다. 올렉은 요즘 진짜 보물이 나올까 봐 걱정이라고 한다.',
        trace: { town: LAMPS, textKo: '어귀에 ‘하나뿐인 보물지도’가 늘 대여섯 장 걸려 있다. 다들 알고 산다.' },
      },
    ],
  },
];

export const STORIES_2_FOUND: readonly QuestDef[] = [
  /* ------------------------------------------------------------ the white caves */
  {
    // eleven tracks, eleven bells, twelve cows: the place, the chests of the cave and this say the same (A75, A77)
    id: 'f2-backwards', floor: 2, level: 8, nameKo: '들어온 적 없는 소', canon: false,
    summaryKo: '굴 앞의 발자국은 모두 밖을 향한다. 하얀굴의 치즈장이는 젖을 댈 소가 없어 빈 선반을 닦고 있다.',
    lead: { knows: place(CAVE, '1.3'), textKo: '나간 소가 열한 마리인데 굴 안에서 소가 운다. 하얀굴의 치즈장이 모르텐은 마로메에서 오던 젖이 끊겼다고 한다.' },
    giver: { nameKo: '치즈장이 모르텐', town: HOLLOW },
    steps: [
      {
        id: 'heel', nameKo: '깊은 뒤꿈치', requirement: search(CAVE, 35), requirementKo: '되울림 굴에서 소 울음소리 따라가기',
        textKo: '“밤마다 한 마리씩 없어졌대. 집집이 하나씩, 딱 열하나.” 모르텐은 빈 선반을 닦으며 말했다. 다들 굴 앞에서 놓쳤다고 한다. 자국이 모두 밖으로 나 있어서. 그런데 다시 보니 이상하다. 앞코보다 뒤꿈치가 깊다. 제 발로 나가는 소는 이렇게 걷지 않는다. 누가 꼬리를 잡고 뒤로 끌었다. 나간 것이 아니다. 열한 마리가 모두 들어갔다.',
      },
      {
        id: 'soles', nameKo: '거꾸로 댄 신발창', requirement: slay(CAVE, 14, 'backStepper'), requirementKo: '되울림 굴에서 뒤로 걷는 것들 쫓아내기',
        textKo: '안으로 들어갈수록 울음소리가 여러 겹으로 돌아온다. 어느 것이 진짜인지는 대답하는 소리로 알 수 있다. 하나가 울면 하나가 받는다. 그 사이에 섞인 발소리는 소의 것이 아니다. 신발창을 거꾸로 댄 것들이 벽을 따라 뒷걸음으로 지나간다. 저것들에게 발자국 내는 법을 배운 사람이 있는 모양이다.',
      },
      {
        id: 'hall', nameKo: '안쪽의 외양간',
        textKo: '넓은 방에 마른풀이 깔렸고 소들이 나란히 누워 있었다. 방울은 하나씩 벗겨 천으로 싸 두었다. 장부를 든 아이가 앞을 막아선다. 마로메에서 심부름을 하는 토바라고 했다. “협곡의 몰이꾼들이 끌고 가면 다시는 안 돌아와요. 말했는데 아무도 안 믿었어요. 그래서 먼저 훔쳤어요.” 방울은 열하나인데, 세어 보니 소는 열두 마리다.',
        branches: [
          { id: 'owners', nameKo: '주인들을 굴로 부른다', textKo: '혼나더라도 제 입으로 말하게 한다. 이쪽이 옆에 선다.', next: 'owners' },
          { id: 'night', nameKo: '밤에 몰래 돌려보낸다', textKo: '훔친 솜씨로 돌려준다. 이번에는 앞으로 걷게 한다.', next: 'night' },
        ],
      },
      {
        id: 'owners', nameKo: '무엇부터 말할까', requirement: meet(MAROME), requirementKo: '마로메에서 소 주인들 불러 모으기', actionKo: '굴로 데려가기', next: 'end:owners',
        textKo: '토바는 같이 가겠다고 했다. 마로메까지 가는 동안 할 말을 여러 번 연습했다. “죄송합니다부터 할까요, 협곡부터 할까요?” 죄송합니다부터 하기로 했다. 그다음이 협곡이고, 먹이값 이야기는 하지 않기로 했다. 장부에 적힌 먹이값은 이 아이의 석 달 치 품삯이다. 마을이 보이자 연습한 것을 다 잊어버렸다고 한다.',
      },
      {
        id: 'night', nameKo: '앞으로 걷는 소', requirement: search(SAVANNA, 40, 'tremblingCow'), requirementKo: '암소를 해치지 않고 사바나를 건너 소 몰기', next: 'doors',
        textKo: '방울을 천으로 싼 채로 소들을 굴 밖으로 몰았다. 이번에는 앞으로 걷는다. 토바가 앞에서 걷고 이쪽이 맨 뒤에 섰다. 들의 암소들이 고개를 들고 이쪽을 본다. 저 소들과 시비가 붙으면 온 사바나가 깬다. 제일 작은 것은 걸음이 느려서 자꾸 뒤처진다. 방울이 없는 놈이다. 바깥을 처음 보는지 별마다 멈춰 선다.',
      },
      {
        id: 'doors', nameKo: '방울 다는 밤', requirement: meet(MAROME), requirementKo: '마로메의 외양간마다 소 돌려놓기', actionKo: '빗장 열기', next: 'end:night',
        textKo: '마로메는 불이 꺼져 있다. 토바는 어느 외양간이 누구네 것인지 눈을 감고도 안다. 훔칠 때 다 외웠다고 한다. 천을 풀어 방울을 도로 달 때가 제일 어렵다. 한 번이라도 딸랑거리면 끝이다. 소들은 제집 냄새를 맡자 저희가 먼저 서둘렀다. 열한 집을 다 돌고 나면 한 마리가 남는다.',
      },
    ],
    endings: [
      {
        id: 'owners', nameKo: '열한 집의 외양간', reward: { xp: 460, col: 560, items: { hollowCheese: 3 } },
        textKo: '몽둥이를 들고 온 사람도 있었다. 굴 어귀에서 제 소가 우는 소리를 듣고는 아무도 들지 않았다. 열한 집이 제 방울을 찾아 달고, 한 마리가 남았다. 장부에는 ‘훔친 소 열둘’이라고 적혀 있다. 토바가 얼굴을 붉혔다. “하나는 안 훔쳤어요. 여기서 태어났어요.” 그 굴은 이제 열한 집이 같이 쓴다. 협곡이 시끄러운 밤이면 다들 그리로 소를 몬다. 뒷걸음으로.',
        trace: { town: HOLLOW, textKo: '되울림 굴 안에 열한 집의 외양간이 있다. 들어간 발자국은 하나도 없다.' },
      },
      {
        id: 'night', nameKo: '딴청', reward: { xp: 460, col: 560, items: { hollowCheese: 3 } },
        textKo: '이튿날 마로메가 발칵 뒤집혔다. 없어진 소가 모두 돌아와 있고, 털에는 빗질한 자국이 있고, 살이 쪄 있었다. 도둑을 욕하던 사람들이 할 말을 잃었다. 남은 한 마리는 토바를 따라다닌다. 장부에 ‘훔친 소 열둘’이라고 적은 것은 잘못 쓴 것이라고 한다. 하나는 굴에서 태어났다. 들어온 적이 없는 소다. 하얀굴의 선반에는 다시 치즈가 찬다.',
        trace: { town: MAROME, textKo: '심부름하는 아이 뒤를 송아지가 따라다닌다. 어디서 났느냐고 물으면 둘 다 딴청을 피운다.' },
      },
    ],
  },

  /* ------------------------------------------------------------ Marome */
  {
    id: 'f2-lie-down', floor: 2, level: 8, nameKo: '소가 눕는 자리', canon: false,
    summaryKo: '울바스에서 방을 얻지 못한 여덟 사람이 수레를 끌고 마로메에 왔다. 집 지을 자리를 소에게 묻겠다고 한다.',
    lead: { knows: place(SAVANNA, '0.1'), textKo: '이슬이 없는 자리를 보고 온 날, 마로메에서 여덟 사람이 소 한 마리를 둘러싸고 회의를 하고 있었다. 소가 의장 같았다.' },
    giver: { nameKo: '수레의 헤다', town: MAROME },
    steps: [
      {
        id: 'follow', nameKo: '소에게 묻는 법', requirement: search(SAVANNA, 45, 'tremblingCow'), requirementKo: '들의 암소를 해치지 않고 사바나에서 소 따라가기',
        textKo: '“소를 앞세우고 걷다가, 소가 눕는 데다 집을 지으래요. 우리 할머니 말이에요.” 헤다는 진지하다. 울바스에서는 방을 못 얻었고, 지붕 밑에서 자 본 지 스무 날이 넘었다. 다른 의견이 없어서 그렇게 정했다고 한다. 들의 암소들이 놀라면 이쪽 소도 놀라 달아난다. 조용히 앞을 봐 줄 사람이 필요하다.',
      },
      {
        id: 'line', nameKo: '느린 행렬', requirement: deliver('corkVineMaterial', 6, MAROME), requirementKo: '지붕에 얹을 코르크 껍질 6장 건네기 (건네면 사라집니다)', actionKo: '껍질 건네기',
        textKo: '소가 걷고, 여덟 사람이 걷고, 수레가 걸었다. 소가 풀을 뜯으면 모두 섰다. 지나가던 사람이 누구 장례냐고 물었다. 해 질 녘에야 소가 누웠다. 이슬이 없던 그 자리다. 흙을 걷자 반듯한 돌이 나왔다. 그을린 부뚜막 돌이다. 땅 밑이 아직 따뜻하다. 아주 오래전에 누가 같은 방법으로 여기를 찾은 것이다. “이제 지붕만 있으면 돼요.”',
      },
      {
        id: 'spot', nameKo: '의장의 자리',
        textKo: '기둥을 세우려는데 소가 또 와서 누웠다. 집의 한가운데다. 밀어도 당겨도 꼼짝하지 않는다. 여덟 사람이 둘러서서 다시 회의를 했다. 부뚜막도 여기 있고 따뜻한 땅도 여기뿐이다. “소한테 물었으면 소 말을 들어야죠.” “눕는 데 지으라고 했지, 누운 소 위에 지으라고는 안 했어요.” 결론이 나지 않자 모두 이쪽을 본다.',
        branches: [
          { id: 'beside', nameKo: '여덟 걸음 옆에 짓는다', textKo: '이 자리는 처음부터 소의 것이었다.', next: 'end:beside' },
          { id: 'around', nameKo: '소를 둘러싸고 짓는다', textKo: '기둥을 넓게 세우면 된다. 문은 소가 드나들 만큼.', next: 'end:around' },
        ],
      },
    ],
    endings: [
      {
        id: 'beside', nameKo: '소네 옆집', reward: { xp: 440, col: 580, items: { healingPotion: 3 } },
        textKo: '여덟 걸음 옆은 조금 덜 따뜻했다. 대신 아침마다 문을 열면 김이 오르는 자리에 소가 누워 있다. 헤다는 첫 빵을 굽고 맨 먼저 옆집에 한 조각을 가져다주었다. 며칠 뒤 지나던 사람 셋이 묻지도 않고 수레를 세웠다. 이제는 집이 넷이다. 마을 이름을 정하는 회의가 열렸다. 소는 이름이 나올 때마다 고개를 저었다.',
        trace: { town: MAROME, textKo: '사바나에 연기가 네 줄 오른다. 가운데 빈자리에는 아무도 집을 짓지 않는다.' },
      },
      {
        id: 'around', nameKo: '가운데 방', reward: { xp: 440, col: 580, items: { healingPotion: 3 } },
        textKo: '문은 넓고 천장은 높다. 소는 해가 지면 걸어 들어와 한가운데에 눕고, 여덟 사람이 그 둘레에 눕는다. 따뜻하기는 이쪽이 더하다. 한밤에 소가 한숨을 쉬면 여덟이 한꺼번에 깬다. 누가 집주인이냐고 물으면 모두 같은 쪽을 가리킨다. 울바스의 복도에도 소문이 갔다. 자리가 하나 있는데, 냄새는 좀 난다고.',
        trace: { town: MAROME, textKo: '사바나에 지붕이 하나 섰다. 문이 이상할 만큼 넓다.' },
      },
    ],
  },
  {
    id: 'f2-leaper', floor: 2, level: 9, nameKo: '삼백열두 번', canon: false,
    summaryKo: '마로메의 마이라는 젊을 때 소의 뿔을 짚고 넘던 사람이다. 삼백열두 번 넘고, 그다음은 넘지 않았다.',
    lead: { town: MAROME, level: 8, textKo: '마로메의 울타리 위에서 백발의 노인이 물구나무를 서 있었다. 구경꾼은 황소 한 마리뿐인데, 꽤 열심히 보고 있다.' },
    giver: { nameKo: '뿔 넘던 마이라', town: MAROME },
    steps: [
      {
        id: 'still', nameKo: '첫 수업', requirement: search(SAVANNA, 40, 'tremblingOx'), requirementKo: '사바나에서 황소를 해치지 않고 그 앞에 서 보기',
        textKo: '“배우고 싶으면 먼저 서 있어. 황소 앞에. 아무것도 하지 말고.” 그게 다냐고 묻자 마이라가 웃었다. “그게 제일 어려워. 다들 뭘 하다가 받히거든.” 지팡이로 흙에 소를 한 마리 그리고, 그 옆에 점을 찍었다. 소의 눈이 닿지 않는 자리라고 한다. 점은 생각보다 소에 가깝다. 황소에게 검을 뽑지 않는 것이 수업료다.',
      },
      {
        id: 'signs', nameKo: '세 번의 신호', requirement: slay(GORGE, 12, 'tremblingOx'), requirementKo: '뿔자국 협곡에서 달려드는 황소 쓰러뜨리기',
        tells: { 'monster:tremblingOx:ability:charge': 1 },
        textKo: '하루를 서 있다 보니 보였다. 소는 말없이 달려오지 않는다. 먼저 옆모습을 보인다. 이만큼 크다고. 그다음 고개를 낮춘다. 마지막으로 앞발로 흙을 긁는다. “셋까지 기다려 주는 거야. 사람보다 예의가 있지.” 다음은 협곡이다. 거기 소들은 쫓기느라 셋을 다 세어 주지 않는다. 신호 하나를 보고 움직여야 산다.',
      },
      {
        id: 'last', nameKo: '마지막 수업',
        textKo: '마이라가 제 황소를 들판 가운데로 데려왔다. 울타리에서 구경하던 그 소다. 스무 해를 같이 살았다고 한다. “얘는 셋을 다 세고 반 박자 더 기다려 줘. 늙어서.” 삼백열두 번째에 발이 미끄러졌을 때, 소가 고개를 비틀어 뿔을 치웠다고 한다. 그래서 둘 다 그만두었다. 소가 옆모습을 보인다. 고개를 낮춘다. 흙을 긁는다.',
        branches: [
          { id: 'leap', nameKo: '뿔을 짚고 넘는다', textKo: '셋을 다 셌다. 이제 앞으로 간다.', next: 'end:leap' },
          { id: 'stand', nameKo: '끝까지 서 있는다', textKo: '첫 수업에서 배운 것을 한다.', next: 'end:stand' },
        ],
      },
    ],
    endings: [
      {
        id: 'leap', nameKo: '삼백열세 번째', reward: { xp: 560, col: 640, knowledge: { 'monster:tremblingOx:ability:charge': 2, 'monster:hornDrover:ability:charge': 2 } },
        textKo: '손바닥에 뿔이 닿았다. 생각보다 따뜻했다. 하늘이 한 바퀴 돌고, 소의 등이 발밑을 지나가고, 풀이 무릎에 닿았다. 박수 소리가 났다. 마이라가 지팡이를 놓치고 두 손으로 치고 있었다. “삼백열셋.” 제 것으로 세겠다고 한다. 황소는 그날 내내 뽐내며 걸었다. 저도 반은 넘긴 셈이니 틀린 말은 아니다.',
        trace: { town: MAROME, textKo: '울타리에 금이 삼백열세 개 있다. 마지막 하나만 새것이다.' },
      },
      {
        id: 'stand', nameKo: '반 박자', reward: { xp: 560, col: 640, knowledge: { 'monster:tremblingOx:ability:charge': 2, 'monster:hornDrover:ability:charge': 2 } },
        textKo: '소가 달려왔다. 땅이 먼저 오고 바람이 나중에 왔다. 움직이지 않았다. 뿔이 양옆으로 지나가고, 젖은 코가 가슴에 와서 멎었다. 콧김이 아주 천천히, 한 번. 마이라가 한참 말이 없었다. “나는 삼백열두 번을 넘으면서 그건 한 번도 못 해 봤어.” 이튿날부터 아이들이 줄을 선다. 넘으려는 것이 아니라 서 있어 보려고.',
        trace: { town: MAROME, textKo: '해 질 녘이면 아이들이 늙은 황소 앞에 한 줄로 서 있다. 먼저 웃는 쪽이 진다.' },
      },
    ],
  },

  /* ------------------------------------------------------------ Urbus and the roof of it */
  {
    id: 'f2-chimney', floor: 2, level: 8, nameKo: '굴뚝 위의 손님', canon: false,
    summaryKo: '고원의 굴뚝에 밧줄이 묶여 있다. 당기면 아래에서 바구니가 올라온다. 누군가의 저녁밥이 들어 있다.',
    lead: { knows: place(MESA, '6.1'), textKo: '도시의 굴뚝에 밧줄이 하나 묶여 있었다. 당겨 보니 아래에서 누가 두 번 당긴다. 바구니가 올라온다. 따뜻하다.' },
    steps: [
      {
        id: 'basket', nameKo: '남의 저녁밥', requirement: meet(URBUS), requirementKo: '울바스에서 밧줄 끝의 부엌 찾기', actionKo: '빈 그릇 돌려주기',
        textKo: '바구니에는 국 한 그릇과 쪽지가 들어 있었다. ‘오늘은 짠지가 잘됐음. 그릇은 씻어서 보낼 것.’ 받을 사람이 따로 있는 밥이다. 한참 기다려도 아무도 오지 않는다. 국이 식는다. 버리는 것은 예의가 아니라고 생각하기로 했다. 맛있었다. 그릇은 씻었다. 이제 도시 어딘가에 있는 부엌을 찾아가 사과할 차례다.',
      },
      {
        id: 'cook', nameKo: '얼굴 모르는 손님', requirement: search(MESA, 35), requirementKo: '탁상 고원에서 밧줄의 주인 찾기',
        textKo: '부엌은 울바스에서 가장 안쪽에 있었다. 요리사 브리타는 이쪽을 보자 국자를 떨어뜨렸다. “손님이…… 젊네요?” 보름 전에 굴뚝으로 목소리가 떨어졌다고 한다. ‘냄새가 좋다.’ 그래서 한 그릇을 올려 보냈고, 그릇은 늘 닦여서 돌아왔다. 그런데 사흘 전부터 밥이 그대로 돌아온다. 오늘 것이 사흘 만의 빈 그릇이었다.',
      },
      {
        id: 'quills', nameKo: '깃에 막힌 문', requirement: slay(MESA, 14, 'bronzeQuill'), requirementKo: '탁상 고원에서 움막 위를 맴도는 것들 쫓기',
        textKo: '굴뚝에서 백 걸음 떨어진 바위 그늘에 움막이 있었다. 지붕이 없다. 벽만 있고 하늘이 그대로 보인다. 그 벽에 쇠로 된 깃이 빽빽하게 박혀 문이 열리지 않는다. 안에서 정으로 돌을 쪼는 소리가 난다. 살려 달라는 소리가 아니라 그냥 일하는 소리다. 머리 위에서 무언가 날개를 펴는 소리가 난다.',
      },
      {
        id: 'mason', nameKo: '지붕이 없는 집',
        textKo: '안에 있던 사람은 늙은 석공이었다. 다그라고 했다. 젊을 때 저 아래 도시를 팠고, 어느 날 천장이 내려앉았다. 그 뒤로는 지붕 밑에서 자지 못한다. 사흘을 굶고도 그릇 걱정부터 한다. 씻어서 못 보냈다고. 무릎에 접시가 하나 있다. 돌을 깎아 만든 것이다. 하루에 한 장씩, 밥값이라고 한다. “그런데 이걸 바구니에 실으면 줄이 끊어지더라고.”',
        branches: [
          { id: 'down', nameKo: '부엌까지 같이 내려간다', textKo: '천장이 무서우면 손을 잡는다. 문은 열어 둔다.', next: 'down' },
          { id: 'up', nameKo: '요리사를 위로 부른다', textKo: '이번에는 바구니 말고 사람이 올라온다.', next: 'up' },
        ],
      },
      {
        id: 'down', nameKo: '백이십 계단', requirement: meet(URBUS), requirementKo: '다그와 함께 울바스의 부엌까지 내려가기', actionKo: '문 열어 두기', next: 'end:down',
        textKo: '다그는 계단을 내려가며 천장을 한 번씩 두드려 보았다. “여긴 내가 팠어. 여기도.” 제가 판 데서는 걸음이 조금 빨라진다. 남이 판 데서는 눈을 감는다. 그럴 때마다 옆에서 계단을 세어 주었다. 백을 넘기자 아래에서 냄새가 올라왔다. 다그가 눈을 뜨더니 먼저 내려가기 시작했다. 배가 무서움을 이긴 것 같다.',
      },
      {
        id: 'up', nameKo: '셋이 앉을 자리', requirement: meet(URBUS), requirementKo: '울바스의 브리타에게 알리기', actionKo: '솥 들어 주기', next: 'end:up',
        textKo: '다그는 접시가 몇 장인지 다시 세고, 움막 앞의 돌을 굴려 자리를 만들었다. 의자가 셋이다. 하나는 아까까지 없었다. “여럿이 앉아 본 적이 없어서.” 해가 지면 하늘이 천장이라고, 그건 내려앉지 않더라고 했다. 이제 저 아래 부엌에 가서 말하면 된다. 손님이 밥값을 내고 싶어 한다고. 그런데 무거워서 못 내려보낸다고.',
      },
    ],
    endings: [
      {
        id: 'down', nameKo: '문간의 자리', reward: { xp: 460, col: 560, items: { highlandStew: 2 } },
        textKo: '브리타는 국자를 든 채로 한참 서 있다가 물었다. “짠지는 입에 맞았어요?” 다그는 문간에 앉아 먹었다. 사흘째에는 의자 하나만큼 들어와 앉았다. 요즘은 부엌 천장을 손보고 있다. 아무도 부탁하지 않았는데. “여기가 내려앉으면 국은 누가 끓여.” 그릇은 모두 돌접시로 바뀌었다. 무거워서 아무도 가져가지 않는다.',
        trace: { town: URBUS, textKo: '안쪽 부엌의 문은 늘 열려 있다. 문간 자리에는 아무도 앉지 않는다. 임자가 있다.' },
      },
      {
        id: 'up', nameKo: '하늘 밑의 식탁', reward: { xp: 460, col: 560, items: { highlandStew: 2 } },
        textKo: '브리타는 솥을 지고 고원까지 올라왔다. 도시 밖에서 밥을 먹는 것은 처음이라고 했다. 셋이 앉아 먹는 동안 하늘이 천천히 어두워졌다. 다그는 돌접시를 한 장씩 내밀며 이건 첫날, 이건 이튿날, 하고 날짜를 댔다. 브리타는 그날부터 이레에 한 번 솥을 지고 올라간다. 굴뚝에는 여전히 밧줄이 있다. 이제는 내려오는 쪽이 더 무겁다.',
        trace: { town: URBUS, textKo: '이레에 한 번 안쪽 부엌에 ‘지붕 없는 집에 있음’이라는 쪽지가 붙는다.' },
      },
    ],
  },

  /* ------------------------------------------------------------ the arena */
  {
    // the chest of the arena says what forty wins were to be worth, the ledger by the tower who laid a bet on a human (A75)
    id: 'f2-fortieth', floor: 2, level: 10, party: 3, nameKo: '마흔 번째', canon: false,
    summaryKo: '무너진 투기장의 모래를 누가 밤마다 고른다. 싸우러 오는 사람이 끊긴 지 오래인데도.',
    lead: { knows: place(ARENA, '4.2'), textKo: '이름을 깎아 낸 돌 앞에 꽃이 한 송이 놓여 있었다. 아직 시들지 않았다. 둘레의 모래에는 갈퀴 자국이 새로 나 있다.' },
    steps: [
      {
        id: 'rake', nameKo: '갈퀴 자국', requirement: search(ARENA, 35), requirementKo: '무너진 투기장에서 모래 고르는 사람 찾기',
        textKo: '갈퀴 자국은 관중석 밑에서 시작해 모래판을 한 바퀴 돌고 돌 앞에서 끝난다. 발자국은 작고, 한쪽이 조금 끌린다. 돌에는 이긴 횟수만 남아 있다. 이름을 깎아 낸 자리를 손으로 만져 보면 안쪽이 매끄럽다. 깎아 낸 뒤로도 누가 오래 만진 것이다. 제 이름을 만지는 손처럼.',
      },
      {
        id: 'bettor', nameKo: '사람에게 건 사람', requirement: slay(ARENA, 14), requirementKo: '무너진 투기장의 모래판 비우기',
        textKo: '갈퀴를 든 사람은 등이 굽은 노인이었다. 젊을 때 여기서 내기를 했다고 한다. 모두 소에게 걸 때 혼자 사람에게 걸었다. “서른아홉 번 땄지. 마흔 번째에 걸 돈도 모아 놨는데, 그날부터 아무도 안 왔어. 상대도, 관중도.” 마흔 번을 이기면 문을 열어 주기로 했다. 그 사람은 아직 안에서 기다린다. 모래판이 시끄러우면 나오지 않는다고 한다.',
      },
      {
        id: 'choose', nameKo: '쇠창살 너머',
        textKo: '모래판이 비자 맞은편 쇠창살 너머에서 발소리가 났다. 한 걸음, 멈추고, 한 걸음. 뿔 달린 가면을 쓴 사람이 빛이 닿는 데까지만 나와 섰다. 이쪽을 보고 무기를 한 번 들었다가 내린다. 인사다. 노인이 작게 말했다. “상대가 왔다고 생각하는 거야.” 창살 옆에는 녹슨 감개가 있다. 이쪽에서는 손이 닿는다.',
        branches: [
          { id: 'duel', nameKo: '마흔 번째 상대가 된다', textKo: '오래 기다린 싸움이다. 봐주지 않는다.', next: 'duel' },
          { id: 'winch', nameKo: '녹슨 감개를 돌린다', textKo: '이겨야 열리는 문이라는 것부터가 잘못이다.', next: 'winch' },
        ],
      },
      {
        id: 'duel', nameKo: '한 자리가 찬 관중석', requirement: quarry(ARENA, 'thirtyNine'), requirementKo: '무너진 투기장에서 서른아홉과 겨루기', next: 'bow',
        textKo: '노인이 관중석 맨 윗줄에 앉아 방석을 탁탁 턴다. 저 사람에게는 이름이 없다. 노인은 서른아홉이라고 부른다. 마흔이 되면 이름을 돌려받기로 했다고 한다. 가면이 빈 관중석을 천천히 한 바퀴 돌아본다. 싸움은 늘 그렇게 시작했다고. 오늘은 한 자리가 차 있다. 고개가 거기서 잠깐 멈췄다.',
      },
      {
        id: 'bow', nameKo: '이긴 쪽에 열리는 문', requirement: meet(TARAN), requirementKo: '타란에서 노인에게 가면 돌려주기', actionKo: '가면 건네기', next: 'end:mask',
        textKo: '무릎을 꿇은 쪽이 먼저 웃었다. 가면 안쪽에서 나는 소리였다. “마흔 번째는 지는 날일 수도 있다고, 가끔 생각했지.” 쇠창살이 저절로 올라갔다. 문은 이긴 쪽에 열린다. 문 너머는 풀밭이었다. 모래판에서 스무 걸음도 되지 않는다. 그 사람은 그쪽으로 몇 걸음 걷다가 빛이 되어 흩어졌다. 풀 위에 가면이 남았다.',
      },
      {
        id: 'winch', nameKo: '넷이 돌리던 감개', requirement: slay(ARENA, 16), requirementKo: '감개를 돌리는 동안 무너진 투기장 지키기', next: 'out',
        textKo: '감개는 네 사람이 돌리게 만든 것이었다. 노인이 갈퀴를 지렛대로 끼웠다. “평생 구경만 했는데.” 한 뼘 올라갈 때마다 쇳소리가 온 투기장에 울린다. 관중석에서 발 구르는 소리가 따라 난다. 응원인지 항의인지는 모르겠다. 모래판 사방에서 다른 문들이 열린다. 이 문이 열리는 것을 바라지 않는 쪽도 있는 모양이다.',
      },
      {
        id: 'out', nameKo: '이기든 지든', requirement: meet(TARAN), requirementKo: '셋이 함께 타란까지 걷기', actionKo: '광장으로 들어가기', next: 'end:out',
        textKo: '창살이 다 올라갔는데도 그 사람은 나오지 않았다. “이기지 않았는데.” 처음 듣는 목소리였다. 노인이 품에서 꽃을 꺼냈다. 리본에 ‘이기든 지든’이라고 적혀 있다. 싸움마다 하나씩 샀는데 한 번도 던지지 못했다고 한다. 그 사람은 꽃을 받고, 한참 뒤에 가면을 벗었다. 문 너머는 풀밭이었다. 모래판에서 스무 걸음도 되지 않는다.',
      },
    ],
    endings: [
      {
        id: 'mask', nameKo: '돌아온 이름', reward: { xp: 640, col: 940, items: { healingPotion: 5 } },
        textKo: '가면 안쪽에 이름이 새겨져 있었다. 노인은 그것을 소리 내어 읽고, 한 번 더 읽었다. 이튿날 투기장의 돌에 깎여 나간 자리가 채워졌다. 이긴 횟수는 고치지 않았다. “서른아홉이면 됐지.” 노인은 이제 모래를 고르지 않는다. 문 너머 풀밭에 의자를 놓고 앉아 있다. 모아 둔 돈의 절반은 이쪽에 내밀었다. 마흔 번째에는 이쪽에 걸었다고 한다.',
        trace: { town: TARAN, textKo: '투기장의 돌에 이름이 돌아왔다. 누가 그 앞의 꽃을 날마다 갈아 준다.' },
      },
      {
        id: 'out', nameKo: '다시 세는 하나', reward: { xp: 640, col: 940, items: { healingPotion: 5 } },
        textKo: '타란의 광장에서 그 사람은 여관 간판을 한참 읽었다. 이름을 묻자 적어 둔 데가 없다며 웃었다. 깎아 내면서 잊었다고. 노인이 새로 지어 주었다. ‘하나’. 처음부터 다시 세라는 뜻이다. 며칠 뒤 광장의 모래밭에서 아이들과 씨름하는 것을 보았다. 세 번 지고 한 번 이겼다. 그 한 번을 노인에게 자랑하고 있었다.',
        trace: { town: TARAN, textKo: '광장 모래밭에서 덩치 큰 사람이 아이들에게 번번이 진다. 옆에서 세어 주는 노인이 있다.' },
      },
    ],
  },
];
