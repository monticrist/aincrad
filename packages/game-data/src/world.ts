/**
 * What goes on in the world by itself (A55, docs/WORLD.md): the words for it. The rules are in the engine (world.ts there), the
 * numbers in BALANCE.world. Server-only: a ground, a town or a trouble is told of only to whoever knows the place, and no line
 * names a creature the reader may not have met.
 */
export type GroundMood = 'calm' | 'stir' | 'swarm';
export type TownMood = 'easy' | 'uneasy' | 'dire';

/** A trouble that everybody on a floor can lend a hand with: so many kills on one ground before the time is up. */
export interface IncidentDef {
  id: string;
  floor: number;
  nameKo: string;
  areaId: string;
  /** whose trouble it is: who tells of it, and who is grateful */
  town: string;
  /** steps of the world it lasts */
  steps: number;
  /** what one hears when it begins, and once it is half over */
  startKo: string;
  laterKo: string;
  won: { textKo: string; then?: string };
  lost: { textKo: string; then?: string };
}

const CITY = 'f1-town-of-beginnings', HORUNKA = 'f1-horunka', RAZEL = 'f1-razel', MEDAI = 'f1-medai', TOLBANA = 'f1-tolbana', FERRY = 'f1-reed-ferry', LAMPS = 'f1-lamp-dell';
const URBUS = 'f2-urbus', MAROME = 'f2-marome', HOLLOW = 'f2-white-hollow', TARAN = 'f2-taran';
const ZUMFUT = 'f3-zumfut', KILN = 'f3-kiln-hollow', DESSEL = 'f3-dessel';
const ROVIA = 'f4-rovia', SLUICE = 'f4-sluice-dell', USCO = 'f4-usco';
const KARLUIN = 'f5-karluin', MOSS = 'f5-moss-wall', MANANA = 'f5-mananarena';

export const INCIDENTS: readonly IncidentDef[] = [
  {
    id: 'f1-boar-drive', floor: 1, nameKo: '내려오는 발굽', areaId: 'f1-west-field', town: CITY, steps: 2,
    startKo: '서쪽 평원의 풀이 한 방향으로 누웠다. 큰 무리가 성벽 쪽으로 내려오고 있다.',
    laterKo: '성벽 아래 텃밭에서 발굽 소리가 들린다. 텃밭지기가 종을 치고 있다.',
    won: { textKo: '무리는 성벽 앞에서 흩어졌다. 텃밭지기가 문을 열어 두고 감자를 굽는다.' },
    lost: { textKo: '텃밭이 짓밟혔다. 며칠은 먹을 것이 비싸겠다고 한다.', then: 'f1-empty-stalls' },
  },
  {
    id: 'f1-empty-stalls', floor: 1, nameKo: '빈 좌판', areaId: 'f1-north-plain', town: CITY, steps: 2,
    startKo: '텃밭을 잃은 뒤로 곡식은 북문 너머에서 온다. 수레가 평원에서 자꾸 멈춘다.',
    laterKo: '수레 셋이 평원에 서 있다. 바퀴 밑에 돌을 괴어 놓고 밤을 새운다고 한다.',
    won: { textKo: '수레가 줄지어 북문을 지났다. 좌판에 다시 검은 빵이 쌓인다.' },
    lost: { textKo: '수레는 돌아갔다. 시장 골목의 좌판이 절반은 비어 있다.' },
  },
  {
    id: 'f1-forest-smoke', floor: 1, nameKo: '숲의 연기', areaId: 'f1-horunka-forest', town: HORUNKA, steps: 2,
    startKo: '숲으로 약초를 캐러 간 사람들이 돌아오지 않고 연기만 피워 올린다. 길이 막혔다는 신호다.',
    laterKo: '연기가 가늘어졌다. 태울 것이 떨어진 모양이다.',
    won: { textKo: '약초꾼들이 얼굴이 새까매져서 돌아왔다. 바구니는 가득 차 있다.', then: 'f1-grove-bloom' },
    lost: { textKo: '약초꾼들은 바구니를 버리고 밤길로 빠져나왔다. 약방의 선반이 비었다.' },
  },
  {
    id: 'f1-grove-bloom', floor: 1, nameKo: '한꺼번에 핀 꽃', areaId: 'f1-nepent-grove', town: HORUNKA, steps: 2,
    startKo: '군락지 쪽에서 단내가 마을까지 내려온다. 한꺼번에 피면 한꺼번에 움직인다.',
    laterKo: '단내가 짙어졌다. 마을 사람들이 창을 젖은 천으로 막고 있다.',
    won: { textKo: '단내가 걷혔다. 아이들이 다시 숲 어귀까지 나가 논다.' },
    lost: { textKo: '군락이 숲길까지 뿌리를 뻗었다. 돌아가는 길이 두 배로 길어졌다.' },
  },
  {
    id: 'f1-howling', floor: 1, nameKo: '사흘째 우는 바람', areaId: 'f1-wind-grassland', town: RAZEL, steps: 2,
    startKo: '라젤의 양들이 울타리 한쪽에만 몰려 선다. 바람 부는 쪽에 무언가 모여 있다.',
    laterKo: '밤번을 서는 사람이 둘에서 다섯으로 늘었다. 아무도 담요를 덮지 않는다.',
    won: { textKo: '바람 소리만 남았다. 밤번을 서던 사람들이 한낮까지 잤다.' },
    lost: { textKo: '양 우리가 비었다. 라젤에서는 해가 지면 문을 열어 주지 않는다.', then: 'f1-dust-wall' },
  },
  {
    id: 'f1-dust-wall', floor: 1, nameKo: '서 있는 먼지', areaId: 'f1-barren-terrace', town: RAZEL, steps: 2,
    startKo: '단구 위에 흙먼지가 벽처럼 서서 움직이지 않는다. 우물 물이 누렇게 변했다.',
    laterKo: '먼지 벽이 마을 쪽으로 한 걸음 다가왔다. 우물에 뚜껑을 덮었다.',
    won: { textKo: '먼지가 주저앉았다. 우물 밑바닥이 다시 보인다.' },
    lost: { textKo: '먼지가 마을을 지나갔다. 쓸어 낸 흙이 문 앞마다 무릎 높이로 쌓였다.' },
  },
  {
    id: 'f1-rockfall', floor: 1, nameKo: '구르는 돌', areaId: 'f1-east-pass', town: MEDAI, steps: 2,
    startKo: '돌산길에 하루 세 번 돌이 구른다. 저절로 구르는 돌이 아니다.',
    laterKo: '길이 한 군데 끊겼다. 짐꾼들이 돌을 치우고 싶어도 위를 볼 사람이 없다.',
    won: { textKo: '짐꾼들이 끊긴 길을 이었다. 새로 놓은 돌에 이름을 하나씩 새겼다.' },
    lost: { textKo: '돌산길은 한동안 사람만 겨우 지난다. 메다이의 창고가 가벼워졌다.' },
  },
  {
    id: 'f1-cut-moorings', floor: 1, nameKo: '끊긴 뱃줄', areaId: 'f1-reed-marsh', town: FERRY, steps: 2,
    startKo: '아침마다 배가 한 척씩 떠내려간다. 줄은 삭은 것이 아니라 잘려 있다.',
    laterKo: '남은 배가 네 척이다. 밤마다 물 밑에서 방울 소리가 난다.',
    won: { textKo: '떠내려간 배들이 갈대밭에서 나왔다. 뱃머리에 새 줄을 매고 등을 달았다.', then: 'f1-lake-lights' },
    lost: { textKo: '배가 두 척 남았다. 나루에서는 볼일을 모아 한 번에 건넌다.' },
  },
  {
    id: 'f1-lake-lights', floor: 1, nameKo: '물 밑의 불빛', areaId: 'f1-mist-lake', town: FERRY, steps: 2,
    startKo: '호수 밑에서 불빛이 떼로 올라온다. 물고기가 모두 얕은 데로 도망쳤다.',
    laterKo: '불빛이 말뚝 밑까지 왔다. 마루 틈으로 빛이 샌다.',
    won: { textKo: '불빛이 깊은 데로 내려갔다. 그물이 다시 무겁다.' },
    lost: { textKo: '그물이 모두 찢겼다. 나루의 저녁상에 며칠째 생선이 없다.' },
  },
  {
    id: 'f1-buried-lamps', floor: 1, nameKo: '갱도의 두드림', areaId: 'f1-dim-mine', town: LAMPS, steps: 2,
    startKo: '무너진 갱도 안에서 두드리는 소리가 난다. 셋을 세고 쉬고, 다시 셋을 센다.',
    laterKo: '두드리는 소리가 둘을 세고 쉰다. 등잔골 사람들이 삽을 들고 서 있다.',
    won: { textKo: '갱도에서 다섯 사람이 걸어 나왔다. 그날 밤 등잔골은 등을 하나도 끄지 않았다.' },
    lost: { textKo: '두드리는 소리가 그쳤다. 등잔골의 등 다섯 개에 검은 천이 덮였다.' },
  },
  {
    id: 'f1-keep-fires', floor: 1, nameKo: '성채의 모닥불', areaId: 'f1-fallen-keep', town: TOLBANA, steps: 2,
    startKo: '무너진 성채터에 모닥불이 열두 개 켜졌다. 사람은 그렇게 많이 간 적이 없다.',
    laterKo: '모닥불이 스무 개로 늘었다. 톨바나로 오던 편지가 이틀째 끊겼다.',
    won: { textKo: '성채터의 불이 꺼졌다. 잃어버린 짐 몇 개가 주인에게 돌아왔다.' },
    lost: { textKo: '톨바나로 가는 길에 통행세를 걷는 것들이 생겼다. 받는 쪽은 사람이 아니다.', then: 'f1-crow-bells' },
  },
  {
    id: 'f1-crow-bells', floor: 1, nameKo: '풍차 위의 검은 구름', areaId: 'f1-windmill-vale', town: TOLBANA, steps: 2,
    startKo: '풍차 날개에 검은 것들이 내려앉아 날개가 돌지 못한다. 방앗간이 멈췄다.',
    laterKo: '풍차 넷이 섰다. 톨바나의 빵이 얇아졌다.',
    won: { textKo: '풍차가 차례로 다시 돌았다. 마지막 것이 돌 때 광장에서 손뼉을 쳤다.' },
    lost: { textKo: '날개 하나가 부러졌다. 고칠 나무를 구할 때까지 골짜기가 조용하다.' },
  },
  {
    id: 'f1-gate-watch', floor: 1, nameKo: '미궁의 문지기들', areaId: 'f1-labyrinth-outskirts', town: TOLBANA, steps: 2,
    startKo: '미궁 입구 둘레에 야영 자국이 겹겹이 생겼다. 안에 있던 것들이 밖으로 나와 있다.',
    laterKo: '입구까지 가던 길이 막혔다. 탑을 재러 간 사람들이 톨바나로 돌아왔다.',
    won: { textKo: '입구가 다시 비었다. 공략을 준비하는 사람들이 지도를 이어 그린다.', then: 'f1-hall-drums' },
    lost: { textKo: '입구 둘레에 말뚝 울타리가 섰다. 저쪽에서 세운 것이다.' },
  },
  {
    id: 'f1-hall-drums', floor: 1, nameKo: '아래층의 북소리', areaId: 'f1-labyrinth-halls', town: TOLBANA, steps: 3,
    startKo: '미궁 아래층에서 북소리가 올라온다. 누가 수를 세고 있다.',
    laterKo: '북소리가 빨라졌다. 등을 들고 들어간 사람들이 뛰어서 나온다.',
    won: { textKo: '북소리가 멎었다. 아래층의 벽에 돌아올 길이 다시 그어졌다.' },
    lost: { textKo: '북소리는 며칠째 그치지 않는다. 미궁 안에서 자는 사람이 없어졌다.' },
  },
  {
    id: 'f2-stampede', floor: 2, nameKo: '황금빛 물결', areaId: 'f2-savanna', town: MAROME, steps: 2,
    startKo: '사바나의 풀이 물결처럼 눕는다. 바람은 없다.',
    laterKo: '울타리의 첫 줄이 넘어갔다. 마로메 사람들이 둘째 줄에 어깨를 대고 있다.',
    won: { textKo: '떼는 물가에서 멈춰 섰다. 이튿날 아침 우유 통이 모자랐다.' },
    lost: { textKo: '울타리가 두 줄 다 넘어갔다. 마로메는 소를 찾으러 다니느라 비어 있다.', then: 'f2-drowned-fence' },
  },
  {
    id: 'f2-drowned-fence', floor: 2, nameKo: '물에 뜬 울타리', areaId: 'f2-wet-pasture', town: MAROME, steps: 2,
    startKo: '젖은 목장의 소들이 물 밖으로 나오지 못한다. 물가가 온통 웅웅거린다.',
    laterKo: '소들이 목까지 잠겼다. 목동들이 연기를 피우며 울타리를 따라 걷는다.',
    won: { textKo: '소들이 제 발로 걸어 나왔다. 아이들이 연기 냄새가 밴 우유를 찾는다.' },
    lost: { textKo: '말뚝이 물에 떠다닌다. 마로메는 남은 소를 산기슭으로 옮기고 있다.' },
  },
  {
    id: 'f2-hollow-breath', floor: 2, nameKo: '굴이 숨을 들이쉴 때', areaId: 'f2-echo-cave', town: HOLLOW, steps: 2,
    startKo: '하얀굴 안쪽으로 바람이 빨려 든다. 등불이 모두 안쪽으로 눕는다.',
    laterKo: '치즈 선반을 문가로 옮겼다. 안쪽 굴에는 둘씩 짝을 지어 들어간다.',
    won: { textKo: '바람이 바깥으로 돌아섰다. 선반을 제자리에 놓고 빈 칸에 이름을 적는다.' },
    lost: { textKo: '안쪽 굴을 널빤지로 막았다. 하루에 한 번씩 안에서 두드리는 소리가 난다.' },
  },
  {
    id: 'f2-iron-rain', floor: 2, nameKo: '쇠로 된 비', areaId: 'f2-mesa-top', town: URBUS, steps: 2,
    startKo: '울바스의 꼭대기에 쇠로 된 깃이 떨어진다. 빨래를 널던 사람들이 층계로 뛰어 들어왔다.',
    laterKo: '꼭대기로 가는 문을 닫았다. 지붕을 때리는 소리가 밤새 그치지 않는다.',
    won: { textKo: '비가 그쳤다. 아이들이 깃을 주우러 꼭대기로 올라간다.' },
    lost: { textKo: '꼭대기 층을 비웠다. 하늘을 보려면 아래쪽 문까지 내려가야 한다.' },
  },
  {
    id: 'f2-empty-seats', floor: 2, nameKo: '빈 자리의 발소리', areaId: 'f2-arena', town: TARAN, steps: 3,
    startKo: '투기장에서 발 구르는 소리가 타란까지 온다. 아무도 앉아 있지 않은 자리에서 나는 소리다.',
    laterKo: '발소리에 박자가 생겼다. 광장의 사람들이 저도 모르게 발을 맞추고 있다.',
    won: { textKo: '소리가 그쳤다. 모래판이 다시 반반해졌다고 한다.' },
    lost: { textKo: '투기장의 문이 안에서 잠겼다. 소리는 그치지 않는다.' },
  },
  {
    id: 'f2-shelf-roots', floor: 2, nameKo: '선반이 우는 밤', areaId: 'f2-ledge-wood', town: URBUS, steps: 2,
    startKo: '도시 아래 숲에서 나무가 갈라지는 소리가 난다. 울바스의 바닥이 조금 떨렸다.',
    laterKo: '계단 하나에 금이 갔다. 석공들이 밤새 쐐기를 박고 있다.',
    won: { textKo: '숲이 조용해졌다. 금이 간 계단에는 쐐기가 열아홉 개 박혀 있다.' },
    lost: { textKo: '아래쪽 문이 닫혔다. 숲으로 가려면 산을 빙 돌아야 한다.' },
  },
  {
    id: 'f2-wing-storm', floor: 2, nameKo: '돌을 깎는 날개', areaId: 'f2-east-crags', town: URBUS, steps: 2,
    startKo: '바위산이 온종일 웅웅거린다. 바위 그늘에 있던 것들이 한꺼번에 나왔다.',
    laterKo: '바위산을 넘던 짐이 모두 울바스에 묶였다. 광장이 상자로 가득하다.',
    won: { textKo: '바위산이 잠잠해졌다. 상자가 하나씩 광장을 떠난다.', then: 'f2-gorge-whips' },
    lost: { textKo: '짐꾼들이 협곡 쪽으로 돌아간다. 하룻길이 사흘이 되었다.' },
  },
  {
    id: 'f2-gorge-whips', floor: 2, nameKo: '협곡의 채찍 소리', areaId: 'f2-horn-gorge', town: TARAN, steps: 2,
    startKo: '협곡에서 채찍 소리가 벽을 타고 온다. 하루에 몇 번인지 세던 사람이 세기를 그만두었다.',
    laterKo: '타란의 물통이 협곡에서 돌아오지 않는다. 마을이 우물 하나로 버틴다.',
    won: { textKo: '물통이 모두 돌아왔다. 통 하나에 들꽃이 꽂혀 있다.', then: 'f2-tower-gate' },
    lost: { textKo: '타란의 우물에 차례를 적은 판이 걸렸다. 한 집에 하루 두 통이다.' },
  },
  {
    id: 'f2-tower-gate', floor: 2, nameKo: '탑이 내보낸 것들', areaId: 'f2-labyrinth', town: TARAN, steps: 3,
    startKo: '탑 둘레의 발자국이 이번에는 모두 바깥쪽을 향한다.',
    laterKo: '타란의 들것이 하루 종일 벽에 서 있지 못했다. 종이 밤에도 운다.',
    won: { textKo: '발자국이 다시 탑 쪽으로 돌아섰다. 들것 셋이 벽에 나란히 서 있다.' },
    lost: { textKo: '탑 앞의 야영지를 버렸다. 불씨만 겨우 들고 나왔다고 한다.' },
  },
  {
    id: 'f3-fog-tide', floor: 3, nameKo: '지붕을 넘은 안개', areaId: 'f3-mist', town: ZUMFUT, steps: 2,
    startKo: '안개가 줌푸트의 셋째 층까지 찼다. 숲에서 걷는 소리가 나는데 사람 걸음이 아니다.',
    laterKo: '아래층 사람들이 위층으로 옮겼다. 계단에 앉아서 자는 사람이 많다.',
    won: { textKo: '안개가 숲으로 물러났다. 계단에 두고 간 담요를 서로 찾아 준다.' },
    lost: { textKo: '아래 세 층의 문을 못질했다. 나머지 층에 두 배로 모여 산다.' },
  },
  {
    id: 'f3-white-lines', floor: 3, nameKo: '한곳에 모이는 실', areaId: 'f3-thicket', town: ZUMFUT, steps: 2,
    startKo: '수림의 흰 실이 하룻밤 사이에 길 쪽으로 옮겨 왔다. 길이 하얗게 막혔다.',
    laterKo: '나무꾼들이 도끼를 두고 돌아왔다. 도끼가 실에 붙어 떨어지지 않는다고 한다.',
    won: { textKo: '실을 걷어 낸 자리에 길이 다시 났다. 도끼 다섯 자루가 모두 돌아왔다.', then: 'f3-tower-roots' },
    lost: { textKo: '수림을 지나는 길을 버렸다. 데셀까지 가는 데 이틀이 더 걸린다.' },
  },
  {
    id: 'f3-stone-night', floor: 3, nameKo: '능선이 구르는 밤', areaId: 'f3-goat-ridge', town: KILN, steps: 2,
    startKo: '능선에서 밤새 돌이 굴러 내린다. 숯막골 사람들이 가마 앞에 통나무를 쌓았다.',
    laterKo: '통나무가 두 줄 무너졌다. 가마의 연기가 자꾸 끊긴다.',
    won: { textKo: '능선이 조용해졌다. 굴러온 돌로 가마에 새 담을 둘렀다.' },
    lost: { textKo: '가마 하나가 무너졌다. 안개 위로 오르는 연기가 절반이 되었다.', then: 'f3-fog-tide' },
  },
  {
    id: 'f3-deep-breath', floor: 3, nameKo: '늪이 내쉰 것', areaId: 'f3-breathing-marsh', town: DESSEL, steps: 2,
    startKo: '늪의 안개가 때가 되어도 내려가지 않는다. 데셀의 문이 온종일 닫혀 있다.',
    laterKo: '집집마다 문틈을 젖은 천으로 막았다. 기침 소리가 담을 넘는다.',
    won: { textKo: '안개가 제때 내려갔다. 데셀의 문이 한꺼번에 열렸다.' },
    lost: { textKo: '우물 뚜껑을 못질했다. 물을 끓이지 않고는 마시지 못한다.' },
  },
  {
    id: 'f3-tower-roots', floor: 3, nameKo: '문을 감은 뿌리', areaId: 'f3-labyrinth', town: DESSEL, steps: 3,
    startKo: '탑의 뿌리가 데셀 쪽으로 자란다. 어제 박은 말뚝이 오늘은 뿌리 밑에 있다.',
    laterKo: '동쪽 문짝에 뿌리가 닿았다. 밤낮으로 도끼 소리가 난다.',
    won: { textKo: '뿌리가 탑 쪽으로 오그라들었다. 동쪽 문에 도끼 자국만 남았다.' },
    lost: { textKo: '동쪽 문을 열 수 없게 되었다. 탑에 가려면 담을 넘어야 한다.' },
  },
  {
    id: 'f4-high-water', floor: 4, nameKo: '숲까지 찬 물', areaId: 'f4-bear-wood', town: ROVIA, steps: 2,
    startKo: '강이 넘쳐 곰의 숲이 잠겼다. 갈 데를 잃은 것들이 로비아 쪽 둑으로 올라온다.',
    laterKo: '물가의 집들이 짐을 지붕에 올렸다. 배를 탄 채로 자는 사람이 많다.',
    won: { textKo: '물이 숲으로 돌아갔다. 지붕에 올렸던 짐을 내리며 서로 거든다.' },
    lost: { textKo: '물가의 골목 셋을 비웠다. 거기까지는 아직 배로만 갈 수 있다.' },
  },
  {
    id: 'f4-corridor-claws', floor: 4, nameKo: '계단을 오르는 집게', areaId: 'f4-sunken', town: ROVIA, steps: 2,
    startKo: '물에 잠긴 회랑에서 딱딱한 것들이 줄을 지어 올라온다. 로비아의 우물마다 거품이 인다.',
    laterKo: '우물에 뚜껑을 덮고 돌을 얹었다. 밤이면 뚜껑이 들썩거린다.',
    won: { textKo: '우물물이 맑아졌다. 회랑의 안쪽 문이 처음으로 드러났다.', then: 'f4-rising-tower' },
    lost: { textKo: '우물 넷을 메웠다. 마실 물을 배로 실어 온다.' },
  },
  {
    id: 'f4-jammed-gates', floor: 4, nameKo: '돌지 않는 수문', areaId: 'f4-otter-rapids', town: SLUICE, steps: 2,
    startKo: '여울의 것들이 수문마다 끼어들었다. 수문골의 바퀴가 하나도 돌지 않는다.',
    laterKo: '물금이 문턱까지 올랐다. 바퀴에 여덟 사람이 매달려도 꿈쩍하지 않는다.',
    won: { textKo: '바퀴가 한꺼번에 돌았다. 그 소리에 온 골짜기가 깼다가 도로 잠들었다.' },
    lost: { textKo: '수문 하나가 터졌다. 넘친 물이 아래로, 아래로 내려간다.', then: 'f4-high-water' },
  },
  {
    id: 'f4-drifting-seeds', floor: 4, nameKo: '물에 뜬 씨앗', areaId: 'f4-crescent-lake', town: USCO, steps: 2,
    startKo: '호수에 씨주머니가 가득 떠서 우스코 쪽으로 밀려온다. 건드리면 터진다.',
    laterKo: '마을을 띄운 통나무에까지 뿌리가 붙었다. 우스코가 한쪽으로 기울었다.',
    won: { textKo: '호수가 다시 하늘빛이다. 우스코가 반듯하게 떴다.' },
    lost: { textKo: '뿌리가 붙은 다리 둘을 끊어 떠나보냈다. 우스코가 그만큼 작아졌다.' },
  },
  {
    id: 'f4-rising-tower', floor: 4, nameKo: '탑이 토하는 물', areaId: 'f4-labyrinth', town: USCO, steps: 3,
    startKo: '탑의 문에서 물이 쏟아진다. 물과 함께 걸어 나오는 것들이 있다.',
    laterKo: '나루의 배를 모두 안쪽에 묶었다. 등지기가 밤새 불을 끄지 못한다.',
    won: { textKo: '탑의 물이 그쳤다. 젖은 계단이 마르기를 기다리는 배가 줄을 섰다.' },
    lost: { textKo: '탑으로 가는 나루가 떠내려갔다. 새로 놓을 때까지 멀리 돌아간다.' },
  },
  {
    id: 'f5-wailing-streets', floor: 5, nameKo: '골목에 든 울음', areaId: 'f5-undercity', town: KARLUIN, steps: 2,
    startKo: '유적 밑의 울음이 카를루인의 골목까지 올라왔다. 이름을 부르는 소리 같다고들 한다.',
    laterKo: '문마다 솜을 끼웠다. 밤길에 혼자 나선 사람이 아침에 유적 입구에 서 있었다.',
    won: { textKo: '골목이 조용해졌다. 밤에 창을 여는 집이 하나둘 늘어난다.' },
    lost: { textKo: '유적 입구에 쇠사슬을 걸었다. 안에서 울음이 사슬을 흔든다.' },
  },
  {
    id: 'f5-empty-plinths', floor: 5, nameKo: '비어 버린 받침대', areaId: 'f5-stone-hall', town: KARLUIN, steps: 2,
    startKo: '석상 회랑의 받침대가 하룻밤 새 절반이나 비었다. 무거운 발자국이 문 쪽으로 이어진다.',
    laterKo: '카를루인의 광장에 밤사이 석상 하나가 와서 서 있었다. 아무도 옮길 엄두를 못 낸다.',
    won: { textKo: '받침대가 도로 찼다. 광장에 온 석상 하나는 그대로 두기로 했다.', then: 'f5-tower-fists' },
    lost: { textKo: '회랑으로 가는 길에 석상이 줄지어 서 있다. 모두 이쪽을 본다.' },
  },
  {
    id: 'f5-falling-stairs', floor: 5, nameKo: '구르는 층계', areaId: 'f5-root-stairs', town: MOSS, steps: 2,
    startKo: '숲의 돌계단이 밤마다 저절로 굴러 내린다. 이끼담의 옛 벽에 금이 갔다.',
    laterKo: '집집마다 침대를 벽에서 떼어 놓았다. 담이 우는 소리가 난다고 한다.',
    won: { textKo: '숲이 멎었다. 굴러온 층계로 마을 뒤에 새 계단을 놓았다.' },
    lost: { textKo: '옛 담의 한쪽이 무너졌다. 그 자리로 유적의 바람이 들어온다.', then: 'f5-wailing-streets' },
  },
  {
    id: 'f5-sand-breath', floor: 5, nameKo: '골목을 채운 모래', areaId: 'f5-niche-lane', town: MANANA, steps: 2,
    startKo: '벽감마다 모래가 쏟아져 골목을 메운다. 마나레나의 계단에도 고운 모래가 쌓인다.',
    laterKo: '맨 밑의 집들이 문을 위로 냈다. 하루에 한 칸씩 모래가 오른다.',
    won: { textKo: '모래가 그쳤다. 퍼 올린 모래로 아이들이 광장에 산을 쌓았다.' },
    lost: { textKo: '맨 밑의 두 층을 모래에 내주었다. 광장이 두 칸 높아졌다.' },
  },
  {
    id: 'f5-tower-fists', floor: 5, nameKo: '맞부딪는 주먹', areaId: 'f5-labyrinth', town: MANANA, steps: 3,
    startKo: '미궁 앞의 거상들이 주먹을 맞부딪는다. 한 번 칠 때마다 마나레나의 벽에서 흙이 떨어진다.',
    laterKo: '벽에 붙은 집마다 버팀목을 세웠다. 밥그릇이 상 위에서 저 혼자 걷는다.',
    won: { textKo: '주먹 소리가 멎었다. 버팀목을 헐어 광장에 긴 의자를 만들었다.' },
    lost: { textKo: '벽의 집 다섯 채를 비웠다. 떨어진 흙이 계단을 반쯤 덮었다.' },
  },
];

/** What is said of a ground that swarms, and of one that has gone quiet. Without a line of its own a ground gets a common one. */
const GROUND_LINES: Readonly<Record<string, readonly [swarmKo: string, calmKo: string]>> = {
  'f1-west-field': ['풀밭이 온통 들쑤셔져 있다. 처음 나서는 사람은 말리는 편이 낫다.', '아이들이 성문 앞까지 나와 논다.'],
  'f1-north-plain': ['평원의 길이 사람 발자국보다 다른 발자국으로 덮였다.', '수레가 혼자서도 평원을 건넌다.'],
  'f1-east-pass': ['돌산길에서 하루 종일 돌 구르는 소리가 난다.', '돌산길에 짐꾼들의 노랫소리가 난다.'],
  'f1-horunka-forest': ['숲이 밤에도 버석거린다. 약초꾼들이 어귀에서 되돌아온다.', '숲 어귀에 약초 말리는 자리가 펴졌다.'],
  'f1-nepent-grove': ['군락지의 단내가 멀리까지 난다.', '군락지에 바람이 지나는 소리만 난다.'],
  'f1-wind-grassland': ['바람 속에 울음소리가 섞여 있다.', '초원에 양 떼가 나와 있다.'],
  'f1-barren-terrace': ['단구에 흙먼지가 가라앉을 틈이 없다.', '단구 위로 멀리까지 보인다.'],
  'f1-reed-marsh': ['갈대밭 여기저기서 물이 튄다.', '갈대밭에 낚싯대를 드리운 사람이 있다.'],
  'f1-mist-lake': ['안개 속에서 물 치는 소리가 잇따른다.', '호수에 달이 흔들리지 않고 떠 있다.'],
  'f1-dim-mine': ['갱도 입구까지 긁는 소리가 올라온다.', '갱도에서 물 떨어지는 소리만 난다.'],
  'f1-fallen-keep': ['성채터의 불빛이 밤새 옮겨 다닌다.', '성채터에 불빛이 하나도 없다.'],
  'f1-windmill-vale': ['골짜기 하늘이 검은 깃으로 어둡다.', '풍차가 모두 돈다.'],
  'f1-labyrinth-outskirts': ['미궁 둘레에 새 야영 자국이 늘었다.', '미궁까지 가는 길이 비어 있다.'],
  'f1-labyrinth-halls': ['미궁 아래층에서 발소리가 겹쳐 들린다.', '미궁 아래층의 등불이 꺼지지 않고 있다.'],
  'f2-savanna': ['사바나의 물가가 발굽으로 진창이 되었다.', '사바나에서 떼가 천천히 풀을 뜯는다.'],
  'f2-ledge-wood': ['선반 숲의 아래 단에서 무언가 자꾸 뛰어내린다.', '선반 숲에서 나무하는 소리가 난다.'],
  'f2-east-crags': ['바위산에서 날개 소리가 그치지 않는다.', '바위산을 짐꾼들이 오르내린다.'],
  'f2-wet-pasture': ['젖은 목장의 물가가 하루 종일 웅웅거린다.', '젖은 목장에 소들이 한가로이 서 있다.'],
  'f2-echo-cave': ['굴에서 소 우는 소리가 겹쳐 울린다.', '굴에서 물 떨어지는 소리만 돌아온다.'],
  'f2-mesa-top': ['고원의 하늘에서 쇠 스치는 소리가 난다.', '고원의 풀이 바람에 고르게 눕는다.'],
  'f2-arena': ['투기장에서 밤새 발 구르는 소리가 난다.', '투기장의 모래에 새 발자국이 없다.'],
  'f2-horn-gorge': ['협곡에서 채찍 소리가 겹쳐 울린다.', '협곡에서 물소리가 들린다.'],
  'f2-labyrinth': ['탑 둘레의 안개 속에서 쇠 부딪는 소리가 난다.', '탑 앞 야영지에 불이 켜져 있다.'],
  'f3-mist': ['안개 숲에서 나무가 갈라지는 소리가 이어진다.', '안개 숲에 햇살이 줄을 그으며 든다.'],
  'f3-thicket': ['수림의 나무마다 흰 실이 새로 걸렸다.', '수림에서 새소리가 난다.'],
  'f3-goat-ridge': ['능선에서 뿔 부딪는 소리가 밤새 난다.', '능선 위로 멀리 탑이 보인다.'],
  'f3-breathing-marsh': ['늪의 안개가 노랗게 뜬다.', '늪의 물이 하늘을 비춘다.'],
  'f3-labyrinth': ['탑 둘레의 뿌리가 눈에 띄게 꿈틀거린다.', '탑 앞의 안개가 걷혀 벽이 다 보인다.'],
  'f4-bear-wood': ['숲의 나무마다 새 발톱 자국이 났다.', '숲에서 톱질하는 소리가 난다.'],
  'f4-otter-rapids': ['여울에서 물 튀는 소리가 밤새 이어진다.', '여울의 물이 바닥까지 들여다보인다.'],
  'f4-sunken': ['잠긴 회랑에서 거품이 줄지어 오른다.', '잠긴 회랑의 물이 거울처럼 잔잔하다.'],
  'f4-crescent-lake': ['호수의 갈대가 바람 없이 흔들린다.', '호수에 낚싯배가 여럿 떠 있다.'],
  'f4-labyrinth': ['탑의 계단에 젖은 발자국이 늘었다.', '탑의 계단이 마른 채로 있다.'],
  'f5-undercity': ['유적 밑에서 우는 소리가 겹쳐 들린다.', '유적 밑에서 물 떨어지는 소리만 난다.'],
  'f5-root-stairs': ['숲에서 돌 구르는 소리가 그치지 않는다.', '숲의 계단에 이끼가 새로 앉았다.'],
  'f5-stone-hall': ['회랑의 발소리가 밖에서도 들린다.', '회랑의 석상이 모두 제자리에 서 있다.'],
  'f5-niche-lane': ['골목의 벽감이 거의 다 차 있다.', '골목의 벽감에 새가 둥지를 틀었다.'],
  'f5-labyrinth': ['미궁 앞의 땅이 하루에도 몇 번씩 울린다.', '미궁 앞의 먼지에 발자국이 하나도 없다.'],
};
const ANY_GROUND = { swarm: '사냥터가 들끓고 있다.', stir: '평소보다 기척이 많다.', calm: '한동안 조용하다.' } as const;

/** One line for each mood of a town, as somebody who lives there would put it. */
const TOWN_LINES: Readonly<Record<string, readonly [easyKo: string, uneasyKo: string, direKo: string]>> = {
  [CITY]: ['시장 골목이 밤늦게까지 환하다.', '성문 앞에서 사람들이 소식을 묻는다.', '성문을 해 지기 전에 닫는다.'],
  [HORUNKA]: ['집집마다 창가에 약초를 널었다.', '숲 쪽 창문은 닫아 두었다.', '숲에 들어가는 사람에게 돌아올 시각을 적게 한다.'],
  [RAZEL]: ['우물가에 모여 앉아 양털을 고른다.', '밤번을 서는 사람이 한 사람 늘었다.', '마을 둘레에 불을 피워 밤을 새운다.'],
  [MEDAI]: ['세공방의 망치 소리가 골목마다 난다.', '짐을 풀지 않고 문간에 쌓아 둔다.', '돌산을 넘어온 사람이 이틀째 없다.'],
  [TOLBANA]: ['광장에서 공략 이야기가 한창이다.', '광장의 긴 의자가 반쯤 비었다.', '풍차지기들이 꼭대기에서 망을 본다.'],
  [FERRY]: ['말뚝 사이로 배가 분주히 오간다.', '배를 두 척씩 묶어서 띄운다.', '나루의 배가 모두 매여 있다.'],
  [LAMPS]: ['처마의 등잔이 모두 켜져 있다.', '기름을 아끼느라 등을 하나 걸러 켠다.', '갱도 앞에 삽을 든 사람들이 서 있다.'],
  [URBUS]: ['창마다 빨래가 널려 있다.', '아래쪽 문에 파수를 세웠다.', '복도에 피난 온 사람들이 앉아 있다.'],
  [MAROME]: ['아침부터 우유 통 부딪는 소리가 난다.', '소들을 안쪽 울타리로 옮겼다.', '울타리에 사람들이 기대어 밤을 새운다.'],
  [HOLLOW]: ['굴마다 문을 열고 치즈 냄새를 내보낸다.', '안쪽 굴에 등불을 하나 더 켰다.', '선반을 비우고 굴 어귀에 모여 잔다.'],
  [TARAN]: ['광장 벽에 들것이 나란히 서 있다.', '종을 치는 간격이 짧아졌다.', '광장에 앉을 자리가 없다.'],
  [ZUMFUT]: ['층마다 창을 열어 두고 아래층과 이야기한다.', '아래층 창에 덧문을 달았다.', '맨 위층까지 사람이 가득하다.'],
  [KILN]: ['가마마다 연기가 곧게 오른다.', '장작을 지키는 사람을 따로 세웠다.', '가마 하나에만 불이 있고 모두 그 옆에서 잔다.'],
  [DESSEL]: ['동쪽 문이 활짝 열려 있다.', '문을 두드리면 이름부터 묻는다.', '문을 못질하고 담 위로만 드나든다.'],
  [ROVIA]: ['물길마다 배가 노래를 부르며 지난다.', '배를 문 앞에 바짝 붙여 묶어 둔다.', '아래층을 비우고 위층 창으로 드나든다.'],
  [SLUICE]: ['바퀴 도는 소리가 고르게 난다.', '물금을 보는 사람이 둘로 늘었다.', '온 마을이 바퀴 옆에서 잔다.'],
  [USCO]: ['뜬 다리에 앉아 발을 담그고 논다.', '배마다 등을 하나씩 더 달았다.', '마을을 묶은 밧줄을 두 겹으로 감았다.'],
  [KARLUIN]: ['노점이 골목 끝까지 늘어섰다.', '해가 지면 노점을 바로 걷는다.', '유적 쪽 문을 돌로 막아 두었다.'],
  [MOSS]: ['담 밑에 앉아 저녁을 먹는다.', '담에 귀를 대 보고 나서 문을 연다.', '담 안쪽에 통나무를 한 겹 더 세웠다.'],
  [MANANA]: ['계단마다 화분이 나와 있다.', '맨 밑의 아이들을 위층에서 재운다.', '모두 맨 위의 계단에 모여 있다.'],
};
const ANY_TOWN = ['사람들이 한가하게 오간다.', '사람들이 문단속을 서두른다.', '밤새 불을 끄지 않는다.'] as const;

export const incident = (id: string | undefined): IncidentDef | undefined => INCIDENTS.find((i) => i.id === id);
export const groundLine = (areaId: string, mood: GroundMood): string => {
  const own = GROUND_LINES[areaId];
  return (mood === 'swarm' ? own?.[0] : mood === 'calm' ? own?.[1] : undefined) ?? ANY_GROUND[mood];
};
export const townLine = (town: string, mood: TownMood): string => (TOWN_LINES[town] ?? ANY_TOWN)[mood === 'easy' ? 0 : mood === 'uneasy' ? 1 : 2]!;

/** the town that bakes the cake that brings luck (A70, C43) */
export const CAKE_TOWN = 'f2-urbus';
