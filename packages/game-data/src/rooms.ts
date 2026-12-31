/**
 * Where one stays in a town (A74): a room, seen while nothing else is going on. Everybody has one in every town and nothing is paid
 * for it; what stands in it are the things one has brought home (services/room.ts), and they come along to the next town.
 */
export type RoomLook = 'attic' | 'loft' | 'stone' | 'farm' | 'water' | 'tree' | 'inn';
export interface RoomDef { nameKo: string; lineKo: string; look: RoomLook }

const ROOMS: Readonly<Record<string, RoomDef>> = {
  'f1-town-of-beginnings': { nameKo: '여관 다락방', lineKo: '천장이 낮아서 일어날 때마다 조심한다. 창을 열면 시장 소리가 먼저 들어온다.', look: 'attic' },
  'f1-horunka': { nameKo: '약초 말리는 이층', lineKo: '들보마다 약초가 걸려 있다. 자고 일어나면 옷에서 풀 냄새가 난다.', look: 'loft' },
  'f1-razel': { nameKo: '문이 안 닫히는 헛간', lineKo: '바람이 불면 문이 덜컹거린다. 여기서는 신발을 신고 잔다.', look: 'loft' },
  'f1-medai': { nameKo: '짐꾼들의 쉼터', lineKo: '산을 넘어온 사람들이 끈과 못을 두고 간다. 누구든 쓰라고 두는 것이다.', look: 'inn' },
  'f1-tolbana': { nameKo: '농가의 뒷방', lineKo: '창밖에서 풍차가 돈다. 옆에 욕조가 있고, 물은 직접 데워야 한다.', look: 'farm' },
  'f1-reed-ferry': { nameKo: '물 위의 방', lineKo: '바닥 틈으로 물이 보인다. 배가 지나가면 잔이 조금 흔들린다.', look: 'water' },
  'f1-lamp-dell': { nameKo: '바위 속 방', lineKo: '낮과 밤을 등잔 기름으로 안다. 벽을 만지면 늘 조금 따뜻하다.', look: 'stone' },
  'f2-urbus': { nameKo: '산속 층계참의 방', lineKo: '산을 파낸 방이라 발소리가 오래 남는다. 창은 하나뿐이고 하늘만 보인다.', look: 'stone' },
  'f2-marome': { nameKo: '외양간 위층', lineKo: '아침마다 젖 짜는 소리에 깬다. 우유 한 잔은 방값에 들어 있다.', look: 'farm' },
  'f2-white-hollow': { nameKo: '치즈 굴 옆방', lineKo: '벽이 희고 서늘하다. 하룻밤이면 옷에 냄새가 배고, 사흘이면 그 냄새가 좋아진다.', look: 'stone' },
  'f2-taran': { nameKo: '광장 옆 여관방', lineKo: '탑에 오르려는 사람들이 밤늦도록 떠든다. 귀를 기울이면 쓸 만한 이야기도 있다.', look: 'inn' },
  'f3-zumfut': { nameKo: '나무 속 방', lineKo: '벽에 나이테가 그대로 있다. 바람이 세면 방이 아주 천천히 기운다.', look: 'tree' },
  'f3-kiln-hollow': { nameKo: '가마 뒤편의 방', lineKo: '벽 너머가 숯가마라 겨울에도 이불이 필요 없다. 콧속은 까맣게 된다.', look: 'loft' },
  'f3-dessel': { nameKo: '문가의 여관방', lineKo: '안개가 옅어지면 아래층이 먼저 시끄러워진다. 그 소리에 맞춰 일어난다.', look: 'inn' },
  'f4-rovia': { nameKo: '물길 옆 이층', lineKo: '천장에 물빛이 어른거린다. 아래에서 뱃사공이 손님을 부른다.', look: 'water' },
  'f4-sluice-dell': { nameKo: '바퀴 소리 나는 방', lineKo: '밤새 물레바퀴가 돈다. 그 소리가 그치면 일어나야 한다.', look: 'water' },
  'f4-usco': { nameKo: '뜬 집의 뱃머리 방', lineKo: '집이 물 위에 떠 있어 아침마다 창밖이 조금 다르다.', look: 'water' },
  'f5-karluin': { nameKo: '유적에 기댄 방', lineKo: '한쪽 벽이 유적이다. 글씨가 있는데 아무도 읽지 못한다.', look: 'stone' },
  'f5-moss-wall': { nameKo: '이끼 낀 담 안쪽', lineKo: '벽 하나는 누가 쌓았는지 모른다. 이끼가 폭신해서 기대기 좋다.', look: 'tree' },
  'f5-mananarena': { nameKo: '벽에 붙은 방', lineKo: '문을 열면 바로 허공이다. 해는 한낮에만 바닥까지 내려간다.', look: 'stone' },
};
const PLAIN: RoomDef = { nameKo: '여관의 작은 방', lineKo: '침대와 탁자 하나. 하룻밤 묵기에는 모자라지 않다.', look: 'inn' };

export const roomIn = (townId: string): RoomDef => ROOMS[townId] ?? PLAIN;
export const ROOM_TOWNS = Object.keys(ROOMS);
