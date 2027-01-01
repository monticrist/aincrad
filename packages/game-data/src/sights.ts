import type { SightLook } from '@aincrad/shared';

/**
 * Places worth stopping at (A77, docs/WORLD.md §8). Each has a cell of its ground's map and is come upon by walking over it on an
 * ordinary hunt. Where a chest holds things, a place leaves nothing but what one now knows, and that stays with the account for
 * good, as all knowledge does: from a height one sees the cells around it, tracks tell how a creature of the ground moves, a post
 * tells the way to a town, and at some of them a story begins. What is read here is never more than a guess (it is raised to
 * `inferred`): whoever wants to be sure has to see for itself.
 *
 * Server-only: a place nobody has come upon is not said to exist, not even as a mark on the map. A map bought in town shows the
 * cell, not what stands on it.
 */
export interface SightDef {
  /** its cell, as in `map:<area>:<x>.<y>` */
  areaId: string;
  x: number;
  y: number;
  /** what stands there, for its picture */
  look: SightLook;
  nameKo: string;
  noteKo: string;
  /** seen from here: the cells all around */
  view?: true;
  /** facts raised to a guess: about creatures of this ground, or cells of its map */
  teaches?: readonly string[];
  /** a town whose way is shown, one the ground has a road to */
  town?: string;
}

type Gives = Pick<SightDef, 'view' | 'teaches' | 'town'>;
const at = (areaId: string, x: number, y: number, look: SightLook, nameKo: string, noteKo: string, gives: Gives = {}): SightDef => ({ areaId, x, y, look, nameKo, noteKo, ...gives });
const VIEW: Gives = { view: true };
const reads = (...facts: string[]): Gives => ({ teaches: facts.map((f) => `monster:${f}`) });
const camp = (areaId: string, x: number, y: number): Gives => ({ teaches: [`map:${areaId}:${x}.${y}`] });

export const SIGHTS: readonly SightDef[] = [
  at('f1-west-field', 5, 3, 'hill', '성벽이 보이는 둔덕', '돌아보면 시작의 도시 성벽이 손바닥만 하다. 풀 위에 앉았던 자리가 여럿 나 있다. 처음 나온 사람은 다들 여기서 한 번 돌아보는 모양이다.', VIEW),
  at('f1-west-field', 1, 4, 'tree', '껍질이 벗겨진 나무', '나무껍질이 허리 높이까지 벗겨졌다. 둘레의 흙에는 앞발로 긁은 줄이 나란하고, 그 끝마다 곧게 달려 나간 자국이 이어진다. 긁고 나서 달린다.', reads('frenzyBoar:ability:charge')),
  at('f1-west-field', 2, 3, 'paws', '셋씩 찍힌 앞발 자국', '풀이 둥글게 누운 한가운데에 앞발 자국이 셋씩 겹쳐 있다. 셋, 셋, 또 셋. 한 번만 친 자리는 없다. 첫 번째를 피했다고 마음 놓을 일이 아니다.', reads('drumHare:ability:drumRoll')),
  at('f1-west-field', 7, 1, 'lid', '물가에 엎어 둔 솥뚜껑', '누가 두고 간 솥뚜껑인 줄 알았다. 칼자국이 여럿 났는데 깊이 들어간 것이 없다. 목이 나오는 틈에만 깊은 자국이 하나 있다.', reads('lidTurtle:ability:potLid')),
  at('f1-north-plain', 4, 0, 'sign', '큰길의 이정표', '화살표 셋 가운데 둘은 비바람에 지워졌다. 남은 하나에 ‘톨바나’라고 적혀 있고, 누가 그 밑에 ‘빵이 맛있음’이라고 보태 두었다.', { town: 'f1-tolbana' }),
  at('f1-north-plain', 5, 3, 'stones', '뒤집힌 돌', '사람 머리만 한 돌이 줄지어 뒤집혀 있다. 모두 아래에서 위로 들린 자국이다. 뿔이 땅에 닿을 만큼 낮아지면, 다음은 위쪽이다.', reads('hornBeetle:ability:hornLift')),
  at('f1-north-plain', 3, 1, 'mounds', '반들반들한 흙더미', '구멍마다 앞에 흙더미가 있고, 꼭대기가 발자국 두 개만큼 반들반들하다. 여기 선 보초가 길게 불면 구멍에서 하나씩 나온다. 끊으려면 다 불기 전이다.', reads('whistleMarmot:ability:lookoutWhistle')),
  at('f1-north-plain', 1, 3, 'swept', '쓸어 낸 듯한 빈터', '누가 비로 쓴 것처럼 둥근 빈터다. 자갈이 모두 테두리로 밀려나 있다. 발자국은 한가운데뿐이고, 그 둘레에는 비켜설 자리가 없다.', reads('broomTail:ability:tailSweep')),
  at('f1-east-pass', 3, 0, 'hill', '바람목의 돌무더기', '고갯마루를 넘은 사람마다 돌을 하나씩 얹었다. 맨 위의 것에는 아직 이끼가 없다. 여기서는 구르는 돌보다 소리가 먼저 온다.', VIEW),
  at('f1-east-pass', 7, 2, 'lamp', '돌 틈의 등잔', '벼랑 틈에 등잔이 걸려 있다. 낮인데 불이 켜져 있고 기름도 넉넉하다. 그을음이 번진 쪽으로 좁은 길이 이어진다.', { town: 'f1-lamp-dell' }),
  at('f1-east-pass', 2, 3, 'heap', '크기가 같은 돌들', '벼랑 위에 고르다 만 돌이 쌓여 있다. 벼랑 밑에도 같은 돌이 흩어졌는데, 위쪽 바위에도 맞은 자국이 있다. 누가 되받아친 모양이다.', reads('rockMonkey:ability:stoneThrow')),
  at('f1-east-pass', 6, 1, 'coat', '뒷덜미가 찢긴 외투', '바위에 외투가 걸려 있다. 앞은 멀쩡하고 뒷덜미만 세 줄로 찢겼다. 그 앞의 흙에는 날개로 쓸린 자국이 넓다. 내려앉고 나서 한참 퍼덕인 모양이다.', reads('napeKite:ability:napeDive')),
  at('f1-horunka-forest', 3, 4, 'tree', '열일곱 번째 나무', '나무마다 번호가 새겨져 있는데 열일곱 번째 나무에만 두 번 새겨졌다. 같은 자리로 돌아온 사람이 여기서부터 다시 센 것이다. 덕분에 둘레의 길은 믿을 만하다.', VIEW),
  at('f1-horunka-forest', 6, 2, 'log', '녹아내린 줄기', '줄기 한쪽이 녹아 속이 비었다. 녹은 자국은 부채꼴이고, 부채의 손잡이 쪽에는 뿌리째 뒤로 젖힌 흔적이 있다. 뱉기 전에 몸을 젖힌다.', reads('littleNepenthes:ability:acidSpit')),
  at('f1-horunka-forest', 4, 3, 'hearth', '재를 덮은 불자리', '돌로 두른 불자리에 재가 고르게 덮여 있다. 불을 덮고 떠난 사람은 다시 올 생각이 있는 사람이다. 바로 위가 바람을 막는 빈터다.', camp('f1-horunka-forest', 4, 2)),
  at('f1-horunka-forest', 1, 1, 'coils', '홈이 세 줄 감긴 나무', '어린나무에 같은 간격으로 홈이 세 줄 감겼다. 맨 아래 것이 가장 얕다. 처음에는 걸치기만 한다는 뜻이다. 그때 빠져나오지 못하면 두 번 더 죈다.', reads('vineSnake:ability:coil')),
  at('f1-labyrinth-outskirts', 4, 2, 'pillar', '쓰러진 기둥 위', '기둥에 올라서면 탑의 벽이 하늘을 반쯤 가린다. 꼭대기가 구름에 가린 것이 아니다. 저 위에서 하늘이 끝난다.', VIEW),
  at('f1-labyrinth-outskirts', 1, 3, 'marks', '도끼 자국이 겹친 벽', '돌벽에 똑같은 자국이 일곱 번 겹쳐 있다. 모두 어깨 위에서 시작해 무릎 높이에서 끝난다. 코볼트가 여기서 도끼 쓰는 법을 배웠다.', reads('ruinKoboldTrooper:ability:heavyCleave')),
  at('f1-labyrinth-outskirts', 5, 3, 'heap', '골라 놓은 돌더미', '주먹만 한 돌이 크기대로 쌓여 있다. 더미에서 더미까지 작은 발자국이 오간다. 다 던지고 나면 다음 더미까지 걸어가야 한다.', reads('koboldSlinger:interval', 'koboldSlinger:ability:stoneVolley')),
  at('f1-labyrinth-outskirts', 3, 1, 'shield', '앞만 팬 방패', '버려진 방패의 앞은 움푹 팼는데 테두리는 새것 같다. 방패 하나로는 한쪽밖에 막지 못한다. 옆에 선 사람이 있었다면 달랐을 것이다.', reads('koboldShieldbearer:ability:shieldWall')),
  at('f1-wind-grassland', 6, 1, 'bed', '누운 자리', '풀이 사람 등 모양으로 눌려 있다. 누워 보면 하늘이 아니라 위층의 바닥이 보인다. 오래 보고 있으면 저 위에도 누가 누워 있을 것 같다.', VIEW),
  at('f1-wind-grassland', 3, 4, 'reeds', '침 자국이 난 풀줄기', '굵은 풀줄기마다 침에 찔린 구멍이 두 개씩, 같은 간격으로 나 있다. 한 번 찌르고, 숨을 고르고, 한 번 더 찌른다.', reads('yellowWasp:interval')),
  at('f1-wind-grassland', 2, 0, 'mown', '한 박자 늦게 베인 풀', '풀이 비스듬히 베였다. 발자국은 제때 옆으로 비켜섰는데, 베인 자리는 바로 그 비켜선 곳이다. 낫은 한 박자 늦게 왔다. 먼저 움직인 쪽이 베였다.', reads('pauseMantis:ability:heldCut')),
  at('f1-barren-terrace', 4, 0, 'scarecrow', '맨 윗단의 밭', '돌로 쌓은 단마다 마른 밭이다. 맨 윗단에 서면 바람이 없는 날에도 먼지가 어디서 이는지 보인다. 밭 가운데 허수아비만 아직 일을 한다.', VIEW),
  at('f1-barren-terrace', 2, 1, 'swirl', '모래에 남은 소용돌이', '모래 위에 같은 크기의 소용돌이가 셋 남았다. 가운데는 하나같이 발자국 없이 깨끗하다. 먼지가 일어도 그 한가운데는 앞이 보인다는 뜻이다.', reads('dustElemental:ability:dustVeil')),
  at('f1-barren-terrace', 5, 3, 'quills', '가시가 박힌 흙벽', '흙벽에 가시가 빽빽이 박혀 있다. 높이가 모두 같고, 발자국은 벽까지 뒷걸음으로 왔다. 그 앞에서 한참 맴돌았다. 빼는 데 오래 걸린 모양이다.', reads('burrPorcupine:ability:quillBack')),
  at('f1-nepent-grove', 3, 0, 'fruit', '열매가 터진 자리', '붉은 껍질 조각 둘레로 풀이 둥글게 누웠다. 그 둘레에 뿌리 끌린 자국이 여러 겹이다. 냄새를 맡고 모인 것이다. 열매는 건드리지 않는 편이 낫다.', reads('littleNepenthes:ability:fruit')),
  at('f1-nepent-grove', 5, 1, 'stump', '녹아 부러진 그루터기', '셋이 둘러앉을 만한 그루터기다. 잘린 것이 아니라 녹아서 부러졌다. 녹은 자국이 사람 키의 두 배 높이에서 시작한다.', reads('largeNepenthes:ability:acidSpit')),
  at('f1-reed-marsh', 4, 2, 'tower', '갈대 위의 망대', '통나무 셋을 묶어 세운 망대다. 널빤지가 하나 빠졌지만 한 사람은 버틴다. 올라서면 갈대가 눕지 않는 줄이 보인다. 물길은 거기 있다.', VIEW),
  at('f1-reed-marsh', 0, 3, 'posts', '흰 칠을 한 말뚝', '말뚝 하나를 찾으면 다음 말뚝이 보인다. 마지막 말뚝에 적혀 있다. ‘배는 종을 쳐서 부를 것. 세 번 넘게 치지 말 것. 들린다.’', { town: 'f1-reed-ferry' }),
  at('f1-reed-marsh', 6, 2, 'posts', '물 밑의 밧줄', '물 밑 밧줄을 따라가면 방울이 하나, 말뚝이 둘, 그리고 뒷걸음질한 발자국이 나온다. 달아나는 척하는 쪽을 따라가면 밧줄에 걸린다.', reads('swampKoboldTrapper:ability:snareLure')),
  at('f1-fallen-keep', 4, 0, 'gate', '성문이었던 자리', '문짝은 없고 문틀만 남았다. 지키던 사람이 서 있던 돌이 신발 모양으로 닳았다. 거기 서 보면 성채터가 한눈에 들어온다.', VIEW),
  at('f1-fallen-keep', 5, 4, 'hole', '빈 주머니가 든 구멍', '돌 밑에 판 구멍마다 빈 주머니가 하나씩 들어 있다. 주머니마다 끈이 잘렸고, 잘린 쪽이 모두 허리 뒤다. 도굴꾼은 앞에서 오지 않는다.', reads('goblinLooter:ability:cutpurse')),
  at('f1-mist-lake', 5, 2, 'posts', '줄지어 선 말뚝', '안개가 걷히자 말뚝 사이로 지붕이 보인다. 배 한 척이 종을 한 번 치고 지나간다. 물 위의 마을까지 길이 이어져 있다.', { town: 'f1-reed-ferry' }),
  at('f1-mist-lake', 2, 2, 'ford', '깃털이 떠 있는 여울', '왜가리가 서 있던 자리에는 물결도 발자국도 없다. 긴 깃털 하나와, 물 밑 바위에 뚫린 구멍 하나뿐이다. 움직이지 않을 때가 가장 위험하다.', reads('spearHeron:ability:stillSpear')),
  at('f1-dim-mine', 2, 3, 'plan', '벽에 새긴 갱도 그림', '벽에 갱도 그림이 새겨져 있다. 막힌 굴에는 가위표를, 물이 나는 굴에는 물방울을 그렸다. 가위표 하나는 나중에 누가 지웠다.', VIEW),
  at('f1-dim-mine', 4, 0, 'lamp', '아직 따뜻한 등잔', '꺼진 등잔 가운데 하나만 따뜻하다. 유리에 날개 자국이 찍혀 있다. 박쥐는 사람보다 불을 먼저 친다. 불이 흔들리면 곧 온다.', reads('mineBat:ability:lampSnuff')),
  at('f1-dim-mine', 5, 4, 'stones', '솟아오른 바닥', '바닥 돌이 한 장씩 솟아 있다. 솟은 돌마다 먼저 튄 모래가 둥글게 남았다. 발밑에서 모래가 튀면 그 자리에 서 있지 말아야 한다.', reads('oreMole:ability:underPush')),
  at('f1-windmill-vale', 2, 0, 'mill', '날개 없는 풍차', '날개를 떼어 낸 풍차인데 사다리는 튼튼하다. 꼭대기 창으로 골짜기가 다 보인다. 풍차는 모두 같은 쪽을 보고, 하나만 반대쪽을 본다.', VIEW),
  at('f1-windmill-vale', 4, 4, 'glints', '반짝이는 것이 떨어진 자리', '단추와 유리 조각이 한 줄로 흩어져 있다. 모두 해가 있는 쪽에서 떨어졌다. 큰까마귀는 해를 등지고 내려온다.', reads('valeCrow:ability:swoop')),
  at('f1-labyrinth-halls', 5, 3, 'stairs', '숯으로 그린 계단', '벽에 누가 숯으로 계단을 그렸다. 한 층에 한 사람씩 서 있고 얼굴은 없다. 그림 밑에 이 회랑의 갈림길이 빠짐없이 적혀 있다.', VIEW),
  at('f1-labyrinth-halls', 3, 1, 'statue', '어깨가 깎인 석상', '석상의 어깨가 위에서 아래로 깎여 나갔다. 깎인 깊이가 모두 같다. 무거운 팔은 한번 들면 내리칠 때까지 멈추지 못한다.', reads('toughElemental:ability:heavyCleave')),

  at('f2-savanna', 6, 1, 'hill', '소들이 돌아가는 둔덕', '소 떼가 이 둔덕만 돌아서 간다. 올라가 보니 까닭을 알겠다. 여기서는 사바나가 다 보이고, 사바나에서도 이쪽이 다 보인다.', VIEW),
  at('f2-savanna', 5, 3, 'tracks', '길게 밀린 발굽 자국', '깊은 자국 둘이 나란하고 그 뒤로 흙이 길게 밀렸다. 뒷발에 힘을 실은 자리다. 고개를 숙이고 뒷발을 고르면 곧 달려온다.', reads('tremblingCow:ability:charge', 'tremblingOx:ability:charge')),
  at('f2-savanna', 0, 1, 'bed', '이슬이 없는 자리', '풀밭 한가운데 소 한 마리만큼 이슬이 없다. 누웠던 자리는 늘 여기인데, 걸어온 발굽 자국은 날마다 다른 쪽에서 온다.'),
  at('f2-savanna', 2, 2, 'hops', '한자리에 겹친 발굽', '네 발이 한꺼번에 깊이 찍힌 자국이 한자리에 세 번 겹쳤다. 그다음 자국부터는 곧게 멀어진다. 달아나기 전에 꼭 제자리에서 먼저 뛰는 모양이다.', reads('springAntelope:ability:springAway')),
  at('f2-savanna', 4, 2, 'groove', '갈수록 넓어지는 홈', '풀밭에 홈이 한 줄 났다. 손가락만 하던 것이 점점 넓어져 수레바퀴만 해진다. 중간에 부서진 경단이 하나 있고, 거기서부터 홈은 다시 손가락만 하다.', reads('dungRoller:ability:rollBall')),
  at('f2-east-crags', 4, 0, 'hill', '버린 돌의 언덕', '도시를 파내고 남은 돌을 여기까지 끌어다 버렸다. 돌마다 정으로 새긴 번호가 있다. 번호가 끝나는 곳에서 사바나가 시작된다.', VIEW),
  at('f2-east-crags', 4, 3, 'shield', '움푹 팬 방패', '방패 한가운데가 그릇처럼 움푹하다. 주인은 길게 밀린 다음에야 넘어졌다. 껍데기를 낮추면 버티지 말고 비켜야 한다.', reads('redSpottedBeetle:ability:shellRam')),
  at('f2-east-crags', 2, 2, 'bones', '투구가 놓인 바위', '넓은 바위에 쪼개진 뼈가 흩어져 있고, 그 사이에 정수리가 움푹한 투구가 하나 있다. 옆에서 맞은 자국은 없다. 모두 하늘에서 떨어진 것이다.', reads('helmBreaker:ability:boneDrop')),
  at('f2-ledge-wood', 5, 1, 'ladder', '매듭마다 천을 묶은 사다리', '단과 단 사이에 밧줄 사다리가 걸려 있다. 매듭마다 천을 묶어 두었는데 붉은 천은 잡지 말라는 뜻이다. 내려다보면 숲이 층층이 접혀 있다.', VIEW),
  at('f2-ledge-wood', 3, 4, 'tracks', '앞뒤에서 온 발자국', '큰 발자국은 앞에서, 작은 발자국은 뒤에서 왔다. 앞의 것은 한 번도 뛰지 않았다. 보이는 놈은 눈길을 끌고, 무는 놈은 따로 있다.', reads('ledgeJackal:ability:flank')),
  at('f2-ledge-wood', 5, 2, 'mask', '뒤통수에 쓰는 탈', '말뚝에 눈이 큰 나무 탈이 걸려 있다. 끈을 보니 뒤통수에 쓰는 것이다. 안쪽에 적혀 있다. ‘칼을 크게 휘두르는 그때만 온다. 손이 비어 있으면 기다리기만 한다.’', reads('creviceLynx:ability:creviceLeap')),
  at('f2-wet-pasture', 4, 0, 'posts', '꼬리털이 엉킨 말뚝', '말뚝에 소의 꼬리털이 뭉쳐 있다. 등에를 떼려고 비빈 자리다. 등에는 꼬리가 닿지 않는 곳에 앉고, 한번 앉으면 비벼도 떨어지지 않는다.', reads('cattleGadfly:ability:latch')),
  at('f2-wet-pasture', 4, 3, 'hearth', '물 가운데 마른 섬', '사방이 물인데 여기만 마르다. 소가 누웠던 자리에 사람이 누웠던 자리가 겹쳐 있다. 불을 피운 자국도 있다.', camp('f2-wet-pasture', 5, 3)),
  at('f2-wet-pasture', 2, 1, 'pool', '송아지가 없는 웅덩이', '소 발굽 자국이 사방에서 이 웅덩이로 모였다가 그냥 돌아갔다. 송아지 우는 소리를 들은 모양이다. 가장자리에 눌린 자리는 넓적하고, 물갈퀴가 찍혀 있다.', reads('bellowFrog:ability:cowCall')),
  at('f2-echo-cave', 1, 3, 'tracks', '나가기만 한 발자국', '굴 바닥의 발굽 자국은 모두 밖을 향한다. 세어 보니 열한 마리가 나갔는데 들어온 자국은 한 줄도 없다. 안에서 소가 한 번 운다.'),
  at('f2-echo-cave', 4, 0, 'gate', '소리가 돌아오는 방', '손뼉을 치면 네 번 돌아온다. 네 번째가 가장 크다. 그쪽에 굴이 더 있다는 뜻이다. 소리로 둘레를 다 그릴 수 있을 것 같다.', VIEW),
  at('f2-echo-cave', 4, 1, 'hollow', '누웠다 간 자국', '먼지 위에 벌렁 누운 짐승의 자국이 또렷하다. 부서진 조각은 하나도 없다. 발치에서 시작된 발자국이 굴 안쪽으로 달아났는데, 걸음이 아주 넓다.', reads('slyRaccoonDog:ability:playDead')),
  at('f2-mesa-top', 6, 1, 'vent', '도시의 굴뚝', '땅에서 김이 올라온다. 귀를 대면 아래에서 그릇 부딪치는 소리가 난다. 울바스의 지붕 위에 서 있는 셈이다.', VIEW),
  at('f2-mesa-top', 4, 3, 'quills', '깃이 박힌 통나무', '통나무 한쪽에만 쇠 깃이 빽빽하다. 반대쪽은 풀이 사람 하나 웅크린 모양으로 눌려 있다. 누군가 여기서 비가 그치기를 기다렸다.', reads('bronzeQuill:ability:quillRain')),
  at('f2-mesa-top', 2, 2, 'nest', '쇠 깃을 두른 둥지', '둥지에 청동 깃을 빙 둘러 꽂았다. 안에 가지런한 단추 다섯은 모두 한 외투에서 나왔다. 지나는 사람이 많은데 한 사람만 따라다닌 것이다. 얼굴도 손버릇도 외우는 새다.', reads('keenMagpie:ability:keenEye')),
  at('f2-horn-gorge', 5, 3, 'holds', '벼랑의 발판', '벼랑에 발 하나씩 디딜 홈이 나 있다. 소가 지나가는 동안 여기 매달려 있던 사람이 여럿이었던 듯, 턱이 반들반들하다. 위에서는 협곡이 다 보인다.', VIEW),
  at('f2-horn-gorge', 4, 1, 'marks', '걸음 수가 적힌 벽', '긁힌 자국마다 사람이 그은 금이 붙어 있고, 금마다 걸음 수가 적혀 있다. 채찍 소리를 듣고 이만큼 안에 벽에 붙으면 피한다고 한다.', reads('hornDrover:ability:charge', 'tremblingOx:ability:charge')),
  at('f2-horn-gorge', 2, 2, 'dents', '나란히 팬 벽', '벽에 깊은 홈 셋이 나란하고, 하나에는 돌이 박혀 있다. 그 앞의 발굽 자국은 벽을 등지고 섰다. 등을 돌렸다고 달아나는 것은 아니다. 하나가 왔으면 둘이 더 온다.', reads('stoneKicker:ability:backKick')),
  at('f2-labyrinth', 2, 1, 'bull', '소머리 석상', '소머리 석상 둘이 입구를 보고 있다. 망치는 둘 다 어깨 위에 들렸고, 받침돌에는 내리칠 자리가 미리 파여 있다.', reads('lesserTaurusStriker:ability:heavyCleave')),
  at('f2-labyrinth', 6, 3, 'ring', '벽에 박힌 쇠고리', '쇠고리가 벽에 반쯤 박혀 있다. 그 앞의 바닥에 발을 벌리고 돌아선 자국이 깊다. 고리는 한 바퀴 돌고 나서야 날아온다.', reads('taurusRingHurler:ability:ringThrow')),
  at('f2-arena', 3, 0, 'seats', '맨 윗줄의 방석', '관중석 맨 윗줄에 방석이 하나 남아 있다. 모래판이 다 내려다보인다. 앉은 자리 앞의 돌만 손톱으로 긁혀 있다.', VIEW),
  at('f2-arena', 5, 4, 'net', '아래쪽이 찢어진 그물', '그물의 구멍은 모두 아래쪽에 났다. 걸린 사람이 앉아서 자른 것이다. 그물잡이가 어깨를 크게 돌리면 먼저 비켜야 한다.', reads('netFighter:ability:netCast')),
  at('f2-arena', 4, 2, 'marks', '이름을 깎아 낸 돌', '모래판 가장자리의 돌에 이긴 횟수만 적혀 있다. 서른아홉. 이름이 있어야 할 자리는 누가 일부러 깎아 냈다.'),
];

export const sightId = (s: Pick<SightDef, 'areaId' | 'x' | 'y'>): string => `${s.areaId}:${s.x}.${s.y}`;
export const sightsOn = (areaId: string): SightDef[] => SIGHTS.filter((s) => s.areaId === areaId);
export const getSight = (id: string): SightDef | undefined => SIGHTS.find((s) => sightId(s) === id);
