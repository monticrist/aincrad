import type { QuestReward } from './quests.ts';

/**
 * Chests left behind on the grounds (A68). Server-only: where one lies is known to whoever has drawn its cell of the map, what
 * is in it only once it is open. Every character finds each of them once. Whoever walks over the cell of a plain one opens it;
 * a sealed one is a decision, because opening it calls in what lives there.
 *
 * What is written in them stays with the account. On the first floor nine are in the same pencil: somebody mapped the floor on
 * foot, from the wall of the first town to the halls of the tower, and left each time what the next one would need.
 */
export interface ChestDef {
  /** its cell, as in `map:<area>:<x>.<y>` */
  areaId: string;
  x: number;
  y: number;
  sealed?: true;
  nameKo: string;
  noteKo: string;
  holds: QuestReward;
}

const at = (areaId: string, x: number, y: number, nameKo: string, noteKo: string, holds: QuestReward): ChestDef => ({ areaId, x, y, nameKo, noteKo, holds });
const sealed = (...c: Parameters<typeof at>): ChestDef => ({ ...at(...c), sealed: true });
const potions = (n: number) => ({ healingPotion: n });
const crystals = (n: number) => ({ teleportCrystal: n });

export const CHESTS: readonly ChestDef[] = [
  at('f1-west-field', 3, 0, '홀로 선 나무 밑의 상자', '연필로 눌러 쓴 쪽지. “첫날. 성벽에서 이 나무까지 삼백 걸음. 지도는 걸어 본 만큼만 그리기로 한다. 뒤에 오는 사람은 이걸 마시고 걸어라.”',
    { items: { ...potions(2), blackBread: 2 } }),
  at('f1-north-plain', 2, 1, '덤불 속의 상자', '빵을 쌌던 천에 누군가 셈을 적어 두었다. 멧돼지 열둘, 늑대 둘, 무사히 돌아온 날 열하루.', { col: 70 }),
  at('f1-east-pass', 7, 0, '낙석 틈의 상자', '연필 쪽지. “엿새째. 돌이 굴러 길이 두 번 바뀌었다. 그때마다 고쳐 그렸다. 틀린 지도보다 빈 지도가 낫다.”', { col: 80, items: potions(1) }),
  at('f1-horunka-forest', 0, 0, '속 빈 나무 안의 상자', '연필 쪽지. “아흐레째. 숲에서는 걸음을 세지 못했다. 나무에 번호를 새겼는데, 열일곱 번째 나무에서 길을 잃었다.”', { col: 90 }),
  at('f1-horunka-forest', 6, 4, '숲속 바위 뒤의 상자', '약초꾼의 표식이 찍혀 있다. 물약을 담근 날짜와 함께 ‘아픈 사람이 먼저’라고 적혀 있다.', { items: potions(3) }),
  at('f1-labyrinth-outskirts', 7, 4, '무너진 벽감의 상자', '쇳조각이 가득하다. 코볼트가 모은 것인지, 코볼트에게서 모은 것인지는 알 수 없다.', { items: { ...potions(3), koboldScrap: 4 } }),
  sealed('f1-labyrinth-outskirts', 4, 1, '쇠사슬을 감은 상자', '쇠사슬 안쪽에 방울이 달려 있었다. 여는 사람에게 알리려던 것이 아니라, 여는 사람을 알리려던 것이다.', { col: 300, items: potions(5) }),
  at('f1-wind-grassland', 4, 0, '풀에 덮인 상자', '연필 쪽지. “열이틀째. 바람이 세서 종이를 돌로 눌렀다. 이 들판은 그릴 것이 없어서 좋다. 하루 종일 위층의 바닥을 올려다보았다.”', { col: 110 }),
  at('f1-barren-terrace', 0, 4, '마른 우물의 상자', '물통은 비어 있고 물약만 남아 있다. 바닥에 ‘물보다 이게 먼저 필요했다’고 긁혀 있다.', { items: { ...potions(3), dustCrystal: 3 } }),
  at('f1-nepent-grove', 0, 4, '뿌리에 감긴 상자', '뿌리를 잘라 내자 단내가 번진다. 밑씨 하나가 젖은 천에 싸여 있다. 천에는 아이 이름이 수놓여 있다.', { col: 60, items: { nepenthesOvule: 1 } }),
  at('f1-reed-marsh', 3, 0, '말뚝에 묶인 상자', '연필 쪽지. “스무 날째. 발이 빠지지 않는 곳에만 말뚝을 박았다. 말뚝과 말뚝 사이는 책임지지 않는다.”', { col: 120, items: { trapCord: 2 } }),
  at('f1-fallen-keep', 7, 0, '무기고 구석의 상자', '성채 수비대의 교대표. 마지막 줄의 이름 셋에는 ‘돌아오지 않음’ 대신 ‘아직’이라고 적혀 있다.', { col: 130, items: { lootedTrinket: 2 } }),
  sealed('f1-fallen-keep', 3, 1, '성채 문장이 찍힌 상자', '길을 떠나는 사람에게 주려던 무기다. 손잡이에 감은 가죽이 새것 그대로다.', { weaponLine: 'road1' }),
  at('f1-mist-lake', 7, 0, '물가에 밀려온 상자', '연필 쪽지. “스무엿새째. 안개가 걷히지 않아 소리로 물가를 그렸다. 물새가 우는 쪽이 얕다.”', { col: 140, items: { silverChar: 2 } }),
  at('f1-dim-mine', 0, 4, '광부의 도시락 상자', '도시락 대신 광석이 들어 있다. 겉에 ‘내일 가져갈 것’이라고 적혀 있다.', { items: { ...potions(2), oreShard: 4 } }),
  sealed('f1-dim-mine', 7, 1, '갱도 끝의 상자', '연필 쪽지. “서른하루째. 등이 꺼졌다. 크리스털은 두고 간다. 이걸 쓸 만큼 급한 사람이 나만은 아닐 것이다.”', { col: 250, items: crystals(1) }),
  at('f1-windmill-vale', 3, 0, '방앗간 축대의 상자', '크림 단지와 흑맥 자루. 풍차지기가 쥐를 피해 숨긴 것이라면, 쥐보다 사람이 먼저 찾은 셈이다.', { col: 60, items: { cream: 3, rye: 4 } }),
  at('f1-labyrinth-halls', 0, 0, '벽돌 뒤의 상자', '앞서 온 파티가 남긴 물약이다. ‘돌아가는 길에 찾자’는 글 옆에 다른 글씨로 ‘그러지 못했다’고 적혀 있다.', { col: 150, items: potions(4) }),
  sealed('f1-labyrinth-halls', 4, 2, '탑을 향해 놓인 상자', '연필 쪽지. “마흔 날째. 여기까지가 내 지도다. 이 위는 비워 두었다. 빈 종이 한 장을 함께 넣는다. 다음 사람이 그려라.”', { col: 450, items: crystals(1) }),

  at('f2-savanna', 5, 0, '풀 무더기 속의 상자', '소 방울이 있던 자리만 비어 있다. ‘방울을 단 소는 우리 소니 건드리지 말 것.’', { col: 220, items: potions(3) }),
  at('f2-east-crags', 2, 0, '채석장의 연장 상자', '정은 모두 닳았는데 장갑은 한 번도 쓰지 않았다. 장갑의 주인은 맨손이 편했던 모양이다.', { col: 260, items: potions(2) }),
  at('f2-ledge-wood', 7, 1, '선반 위의 상자', '나무 선반이 다섯 단이나 이어진다. 맨 위 선반에 ‘여기까지 올라온 사람 몫’이라고 적혀 있다.', { items: potions(5) }),
  at('f2-horn-gorge', 7, 0, '뿔에 긁힌 상자', '겉은 뿔자국투성이인데 자물쇠는 멀쩡하다. 붉은 천 밑에 크리스털 하나가 숨겨져 있다.', { items: crystals(1) }),
  at('f2-wet-pasture', 0, 0, '물에 뜬 상자', '바닥에 구멍이 났는데도 가라앉지 않았다. 빈 물약병으로 속을 채운 덕이다. 넷은 비어 있지 않다.', { items: potions(4) }),
  at('f2-echo-cave', 3, 4, '소 방울이 든 상자', '방울이 열한 개. 하나마다 다른 집의 표식이 찍혀 있다. 훔친 것을 이렇게 곱게 싸 두는 도둑도 있다.', { col: 240, items: potions(2) }),
  sealed('f2-echo-cave', 6, 0, '벽 속의 상자', '훔친 소 열둘, 판 소 없음. 그 밑에 ‘울지 않게 하느라 먹이값이 더 들었다’고 적혀 있다.', { col: 300, items: crystals(1) }),
  at('f2-mesa-top', 0, 0, '깃에 박힌 상자', '쇠 깃 일곱 개가 뚜껑에 꽂혀 있다. ‘상자를 방패로 썼다. 덕분에 살았으니 속은 두고 간다.’', { col: 200, items: potions(3) }),
  at('f2-arena', 4, 0, '관중석 밑의 상자', '던지지 못한 꽃다발이 말라 있다. 리본에 ‘이기든 지든’이라고 적혀 있다.', { col: 300, items: potions(2) }),
  sealed('f2-arena', 1, 3, '검투사의 궤짝', '뚜껑 안쪽에 줄이 서른아홉 개 그어져 있다. 마흔 번을 이기면 문을 열어 주기로 했다고 한다.', { col: 380, items: potions(5) }),
  at('f2-labyrinth', 0, 4, '기둥 밑의 상자', '투기장 구경꾼의 내기 장부. 사람에게 건 이름은 한 줄뿐이고, 그 줄이 이겼다고 적혀 있다.', { col: 320, items: potions(3) }),
  sealed('f2-labyrinth', 4, 3, '고리를 채운 상자', '고리는 당겨서는 풀리지 않고 돌려야 풀렸다. 고갯길을 넘던 사람의 무기가 들어 있다.', { weaponLine: 'road2' }),

  at('f3-mist', 7, 4, '이끼 덮인 상자', '실타래가 들어 있다. 한쪽 끝은 상자에 묶였고, 다른 쪽 끝은 안개 속으로 이어지다 끊겨 있다.', { col: 330, items: potions(3) }),
  at('f3-thicket', 0, 0, '거미줄에 싸인 상자', '거미줄을 걷어 내자 안은 깨끗하다. 아무것도 들어가지 못했고 아무것도 나오지 못했다.', { items: potions(6) }),
  at('f3-goat-ridge', 0, 0, '바람받이의 상자', '산지기의 기록. “큰뿔은 먼저 부딪치고 나중에 생각한다. 사람도 그런 날이 있다.”', { col: 420 }),
  at('f3-breathing-marsh', 7, 4, '떠올랐다 가라앉는 상자', '늪이 숨을 쉴 때마다 상자가 조금 떠오른다. 이번에 건지지 못했다면 다음 숨을 기다려야 했을 것이다.', { items: crystals(1) }),
  at('f3-labyrinth', 0, 4, '나무 벽 속의 상자', '벽에서 자란 가지가 상자를 안고 있다. 잎을 한 장 뜯어낸 자국마다 날짜가 적혀 있다.', { col: 460, items: potions(3) }),
  sealed('f3-labyrinth', 4, 3, '잎맥이 새겨진 상자', '안개 속을 오가던 전령의 무기다. 전할 말은 남지 않았고 무기만 남았다.', { weaponLine: 'road3' }),

  at('f4-bear-wood', 7, 0, '발톱 자국이 난 상자', '꿀을 찾던 곰이 먼저 열어 보려 한 모양이다. 꿀은 없고 물약만 있다.', { items: potions(6) }),
  at('f4-sunken', 0, 0, '물때가 낀 상자', '물이 찬 날마다 벽에 줄이 그어져 있다. 상자는 마지막 줄보다 한 뼘 위에 있었다.', { col: 560, items: potions(3) }),
  sealed('f4-sunken', 4, 2, '회랑 끝의 잠긴 상자', '잠근 사람은 물보다 사람을 걱정했다. 방수포에 싼 크리스털이 둘 들어 있다.', { items: crystals(2) }),
  at('f4-otter-rapids', 0, 4, '자갈밭의 상자', '수달이 모은 조개껍데기 사이에 동전이 섞여 있다. 수달에게는 같은 값이었던 것 같다.', { col: 620 }),
  at('f4-crescent-lake', 3, 0, '뒤집힌 배 밑의 상자', '뱃사공의 쪽지. “배는 다시 만들면 된다. 먼저 뭍에 올라라.”', { items: crystals(1) }),
  at('f4-labyrinth', 0, 4, '수문 옆의 상자', '수문을 여는 순서가 적혀 있다. 마지막 줄은 ‘그리고 뛰어라’다.', { col: 700, items: potions(4) }),
  sealed('f4-labyrinth', 4, 3, '물레바퀴에 묶인 상자', '바퀴가 도는 동안에는 열 수 없게 되어 있었다. 물길을 오가던 사람의 무기가 들어 있다.', { weaponLine: 'road4' }),

  at('f5-undercity', 7, 4, '지하 가게의 상자', '가격표만 남은 가게다. 물건값보다 ‘등불 빌려드림’이 더 크게 적혀 있다.', { col: 760, items: potions(4) }),
  sealed('f5-undercity', 2, 3, '글자가 지워진 상자', '지워진 글자 위에 손때가 묻어 있다. 여러 사람이 읽어 보려고 더듬은 자리다.', { items: crystals(2) }),
  at('f5-stone-hall', 0, 4, '석상 발치의 상자', '석상마다 꽃이 한 송이씩 놓여 있다. 상자 앞의 꽃만 마르지 않았다.', { col: 840 }),
  sealed('f5-stone-hall', 3, 1, '석상이 품은 상자', '석상의 팔을 내리자 먼지가 쏟아진다. 팔 안쪽에 ‘잘 지켰다’고 새겨져 있다.', { col: 900, items: crystals(1) }),
  at('f5-root-stairs', 7, 0, '뿌리 틈의 상자', '계단을 오르던 사람이 짐을 덜어 놓았다. ‘내려올 때 필요하면 쓰세요.’', { items: potions(8) }),
  at('f5-niche-lane', 0, 0, '벽감 속의 상자', '촛대와 빈 이름표가 들어 있다. 누구의 이름이든 적을 수 있게 펜이 함께 놓여 있다.', { col: 880, items: potions(3) }),
  sealed('f5-niche-lane', 4, 1, '막힌 벽감의 상자', '벽감 하나만 벽돌로 막혀 있었다. 벽돌을 쌓은 사람은 안쪽에 있던 것이 나오지 않기를 바랐다.', { col: 1800 }),
  at('f5-labyrinth', 0, 4, '거상 그늘의 상자', '거상의 그림자가 하루에 한 번 이 상자를 덮는다. 그 시간에만 열었는지 뚜껑 안쪽이 서늘하다.', { col: 950, items: potions(4) }),
  sealed('f5-labyrinth', 3, 3, '거상의 발밑 상자', '거상이 한 발만 옮기면 부서질 자리다. 잿길을 걸어온 사람의 무기가 들어 있다.', { weaponLine: 'road5' }),
];

/** Told to a client only with the cell it is on, so the cell may be its name. */
export const chestId = (c: Pick<ChestDef, 'areaId' | 'x' | 'y'>): string => `${c.areaId}:${c.x}.${c.y}`;
export const chestsOn = (areaId: string): ChestDef[] => CHESTS.filter((c) => c.areaId === areaId);
export const getChest = (id: string): ChestDef | undefined => CHESTS.find((c) => chestId(c) === id);
