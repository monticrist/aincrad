import type { WeaponType } from '@aincrad/shared';

export const prototypes = {greatSword:'양손검', greatAxe:'양손도끼', saber:'한손곡검', katana:'카타나', scythe:'양손대낫'} as const;
export type RigWeapon = WeaponType | keyof typeof prototypes;
export function isLiveWeapon(w:RigWeapon): w is WeaponType { return !(w in prototypes); }
export const lengths: Record<RigWeapon,number> = {
  oneHandedSword:30, rapier:33, dagger:15, mace:22, spear:43,
  greatSword:40, greatAxe:32, saber:30, katana:34, scythe:40,
};

// Local wrist relative to the chest, blade pitch/yaw/roll in degrees, and foot placement.
// These are visual targets only. No skill unlocks, stat modifiers or server-side weapon IDs.
function pose(name:string, hint:string, side:number, reach:number, height:number, pitch:number, yaw:number,
  lean:number, bend:number, width:number, step:number, roll=0) {
  const deg = Math.PI/180;
  return {name,hint,side,reach,height,pitch:pitch*deg,yaw:yaw*deg,lean,bend,width,step,roll:roll*deg};
}
export const stances = {
  oneHandedSword: [
    pose('뉴트럴 Neutral', '검을 몸 앞에 비스듬히 배치. 오른쪽 팔꿈치를 가볍게 굽힘', -6, 10, -6, -43, -14, 4, 4, 6, 8),
    pose('폼탁 Vom Tag', '오른쪽 어깨 위로 검을 높이 들어 올림', -8, -4, 8, -121, -8, 1, 4, 6, 9),
    pose('옥스 Ochs', '오른쪽 관자놀이 옆에 손잡이. 검끝은 전방으로 돌출', -8, 6, 14.8, 3, 9, 3, 4, 6, 9),
    pose('플루크 Pflug', '오른쪽 허리 앞에 손잡이. 검끝은 전방 위쪽', -6, 6, -13, -27, 6, 4, 6, 6, 9),
    pose('알버 Alber', '검을 몸 앞 아래로 내려 검끝이 지면을 향함', -4, 11, -11, 48, 0, 5, 3, 6, 8),
  ],
  rapier: [
    pose('앙가르드 En Garde', '검을 전방에 두고 팔꿈치를 굽힘. 왼팔은 뒤쪽', -6, 11, -5, -13, 2, 3, 5, 4, 10),
    pose('프리마 Prima', '무기 손을 눈높이 부근까지 올림. 손바닥은 바깥쪽', -7, 13, 11, 17, 10, 3, 4, 4, 9, 98),
    pose('세콘다 Seconda', '오른팔을 전방으로 내밀고 손바닥은 아래쪽', -8, 16, -2, -6, -10, 7, 6, 4, 11, 177),
    pose('테르차 Terza', '검을 가슴 높이에서 전방으로 뻗고 손목은 자연스럽게 유지', -6, 15, 0, 1, 9, 1, 4, 4, 10, 52),
    pose('콰르타 Quarta', '손바닥이 위쪽을 향하고 검이 몸의 안쪽에 가까움', 1, 9, -3, -33, 30, 3, 6, 5, 9, -84),
  ],
  dagger: [
    pose('메차 포르타 Mezza Porta', '정수 파지. 단검을 허리 앞에 두고 왼손은 가슴 앞', -7, 7, -10, -40, -16, 5, 5, 6, 8),
    pose('비페라 Vipera', '역수 파지. 단검을 오른쪽 어깨 아래에 둠. 왼손은 전방', -10, 5, -2, 107, -18, 8, 7, 7, 9, 180),
    pose('린체 Lince', '정수 파지. 단검을 몸 측면에 두고 상체를 낮춤', -13, 1, -11, -14, -50, 9, 10, 9, 11),
    pose('옴브라 Ombra', '단검을 오른쪽 허리 뒤에 배치. 몸통을 측면으로 돌림', -7, -9, -11, 26, -160, 4, 5, 4, 6),
    pose('스코르피오네 Scorpione', '역수 파지. 오른팔을 높이 굽혀 단검을 어깨 뒤쪽에 배치', -9, -2, 11, 109, -36, 6, 6, 6, 9, 180),
  ],
  mace: [
    pose('바흐트 Wacht', '둔기를 오른쪽 가슴 앞에 세움', -7, 10, -6, -76, -4, 4, 4, 7, 8),
    pose('도너 Donner', '둔기 머리를 오른쪽 어깨 위에 배치. 팔꿈치가 높음', -9, 0, 9, -134, -12, 1, 6, 8, 9),
    pose('암보스 Amboss', '둔기를 몸통 앞에 대각선으로 배치. 왼팔은 가슴 앞', -7, 10, -11, -50, 54, 6, 9, 9, 10),
    pose('빌벨 Wirbel', '둔기를 오른쪽 허리 바깥에 두고 몸통을 회전', -11, -7, -8, -22, -146, 5, 6, 8, 9),
  ],
  spear: [
    pose('포르타 디 페로 Porta di Ferro', '양손으로 창을 낮게 잡고 몸 앞에 대각선 배치', -6, 0, -12, -23, 22, 4, 5, 6, 9),
    pose('세르펜티나 Serpentina', '창대를 허리 높이에서 전방으로 길게 뻗음', -3, 6, -8, -3, 11, 5, 6, 5, 11),
    pose('베라 크로체 Vera Croce', '창대를 몸통 앞에 교차하듯 배치', -8, 6, -9, -50, 66, 3, 6, 8, 8),
    pose('젠기아로 Zenghiaro', '창대를 낮은 위치에서 전방 위쪽으로 향하게 배치', -6, -3, -13, -19, 10, 10, 9, 7, 12),
    pose('피네스트라 Fenestra', '양손을 어깨와 머리 부근까지 올리고 창끝을 전방에 둠', -8, 0, 14, 2, 14, 3, 5, 7, 9),
  ],
  greatSword: [
    pose('미텔후트 Mittelhut', '양손으로 검을 몸 앞에 비스듬히 배치', -2, 11, -5, -42, 0, 4, 5, 6, 9),
    pose('폼탁 Vom Tag', '양손으로 검을 머리 위 또는 오른쪽 어깨 위에 듦', -3, 4, 15, -135, 2, 0, 4, 6, 10),
    pose('랑오르트 Langort', '양팔과 검을 전방으로 길게 뻗음', -2, 17, 0, -4, 0, 6, 5, 5, 11),
    pose('네벤후트 Nebenhut', '검을 오른쪽 골반 바깥 아래로 내림', -7, -3, -12, 18, -156, 4, 5, 7, 9),
    pose('크론 Kron', '손잡이를 이마 앞까지 높이고 검을 위쪽으로 세움', -2, 10, 10, -84, 0, 2, 6, 7, 10),
  ],
  greatAxe: [
    pose('바흐트 Wacht', '도끼대를 몸 앞에 대각선으로 유지', -7, 3, -10, -47, 26, 5, 6, 8, 10),
    pose('케일러 Keiler', '도끼 머리를 앞쪽 어깨 높이에 배치하고 상체를 숙임', -6, 3, -9, -23, 13, 10, 10, 8, 13),
    pose('돈너슈라크 Donnerschlag', '도끼를 머리 뒤쪽까지 높이 들어 올림', -6, 0, 9, -135, -6, -2, 7, 9, 11),
    pose('슈투름 Sturm', '도끼대를 허리 높이에서 가로 방향으로 배치', -8, 3, -12, -5, 78, 6, 7, 9, 10),
  ],
  saber: [
    pose('과르디아 Guardia', '검을 몸 앞에 비스듬히 세움. 왼손은 허리 근처', -6, 10, -7, -54, 5, 4, 5, 6, 9),
    pose('팔코네 Falcone', '검을 오른쪽 어깨 위로 올리고 상체를 전방으로 기울임', -9, 1, 8, -111, -6, 8, 6, 6, 11),
    pose('템페스타 Tempesta', '검을 몸 바깥쪽으로 넓게 뻗고 왼팔도 펼침', -16, 1, -2, -12, -120, 5, 6, 8, 10),
    pose('몰리넬로 Molinello', '손잡이를 어깨 높이에 두고 검끝은 몸 측면 아래쪽', -9, 6, 3, 57, -50, 3, 4, 6, 10),
  ],
  katana: [
    pose('추단 Chūdan', '양손으로 검을 배 앞에 두고 검끝은 전방 위쪽', -2, 10, -10, -22, 0, 4, 5, 6, 9),
    pose('조단 Jōdan', '양손으로 검을 머리 위까지 높임', -2, 3, 15, -125, 0, 1, 4, 6, 10),
    pose('게단 Gedan', '추단에서 검끝을 낮춰 전방 아래쪽으로 향하게 함', -2, 11, -11, 33, 2, 4, 6, 6, 10),
    pose('핫소 Hassō', '검을 오른쪽 얼굴 옆에 거의 수직으로 세움', -8, 11, 5, -86, 2, 2, 4, 5, 10),
    pose('와키가마에 Waki-gamae', '검을 오른쪽 골반 뒤에 두고 검끝이 뒤쪽 아래를 향함', -7, -5, -11, 23, -163, 4, 5, 6, 9),
  ],
  scythe: [
    pose('미텔후트 Mittelhut', '낫대를 몸 앞에 대각선으로 배치. 낫날은 어깨 위쪽', -7, 1, -11, -41, 29, 5, 6, 7, 10),
    pose('슈니터 Schnitter', '낫대를 허리 높이에서 옆으로 길게 배치', -9, 6, -10, -3, 77, 6, 7, 8, 11),
    pose('하켄 Haken', '낫대와 굽은 낫날을 몸 전방에 배치', -4, 4, -8, -14, 9, 8, 6, 6, 12),
    pose('몬트 Mond', '낫대를 비스듬히 세우고 낫날이 머리 위쪽에 초승달 형태를 형성', -7, 4, -4, -68, 21, 2, 5, 7, 10),
    pose('토텐탄츠 Totentanz', '낫대를 몸 뒤쪽으로 비스듬히 배치하고 상체와 골반을 회전', -9, -6, -6, -24, -153, 5, 7, 8, 11),
  ],
} as const;

export function readyStance(w:RigWeapon, index:number|undefined, look:number, parry=false) {
  const poses=stances[w];
  const block = {oneHandedSword:2, rapier:4, mace:2, spear:2, dagger:1} as const;
  return poses[parry && isLiveWeapon(w) ? block[w] : index ?? (look%poses.length)] ?? poses[0];
}
