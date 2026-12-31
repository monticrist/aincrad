import type { AttributeKey, FeatureId, WeaponType } from '@aincrad/shared';
import { BALANCE } from './balance.ts';
import { NPC_ADVENTURERS, type NpcAdventurerDef } from './companions.ts';

/**
 * The people of a town who go along to the boss's door (A64). Six to a town: those of its adventurers whom nobody in the
 * raid has hired, then neighbours who are not for hire. They come for whoever has seen one of the town's stories through to
 * its end, and somebody out of that story says why. Our own people, none of the source works'. Server-only: the
 * client is told of a town's people by the API, once it knows the town.
 */
interface Kind { weapon: WeaponType; item: string; focus: AttributeKey[]; features: readonly FeatureId[]; supplies: number }
const KINDS = {
  shield: { weapon: 'oneHandedSword', item: 'ironSword', focus: ['guarding', 'parrying', 'endurance'], features: ['ironWall', 'loyal'], supplies: 0 },
  axe: { weapon: 'battleAxe', item: 'ironBattleAxe', focus: ['endurance', 'guarding', 'strength'], features: ['heavyHitter', 'protector'], supplies: 0 },
  spear: { weapon: 'spear', item: 'ironSpear', focus: ['accuracy', 'strength', 'evasion'], features: ['pragmatist', 'prepared'], supplies: 0 },
  blade: { weapon: 'curvedSword', item: 'ironCurvedSword', focus: ['agility', 'combination', 'accuracy'], features: ['switchLover', 'cautious'], supplies: 0 },
  care: { weapon: 'dagger', item: 'ironDagger', focus: ['cooperation', 'observation', 'reaction'], features: ['helper', 'prepared'], supplies: 6 },
} satisfies Record<string, Kind>;
type Neighbour = readonly [nameKo: string, trade: string, kind: keyof typeof KINDS];

const NEIGHBOURS: Record<string, readonly Neighbour[]> = {
  'f1-town-of-beginnings': [['에밀', '성문지기', 'shield'], ['소피', '구조대원', 'care']],
  'f1-horunka': [['구스타', '나무꾼', 'axe'], ['욜란', '덫꾼', 'spear'], ['베른', '숯장이', 'shield'], ['핀', '약초꾼', 'care']],
  'f1-razel': [['아르노', '불침번', 'shield'], ['바르트', '방앗간 일꾼', 'axe'], ['힐데', '양치기', 'spear'], ['로코', '울타리장이', 'blade']],
  'f1-medai': [['바스코', '산길 짐꾼', 'shield'], ['리타', '말몰이', 'blade'], ['오토', '사냥꾼', 'spear'], ['둔야', '둑지기', 'axe']],
  'f1-tolbana': [['게일', '정찰병', 'shield'], ['마틸', '길잡이', 'spear'], ['로만', '목수', 'axe']],
  'f1-reed-ferry': [['얀', '뱃사공', 'shield'], ['시그', '그물꾼', 'axe'], ['타냐', '작살꾼', 'spear'], ['펠릭', '갈대꾼', 'blade']],
  'f1-lamp-dell': [['우도', '갱부', 'shield'], ['그레타', '갱부', 'axe'], ['카야', '발파꾼', 'spear'], ['빌렘', '등잔지기', 'care']],
};
/** The towns that send people, in the order of the road up to the door. */
export const COMPANY_TOWNS: readonly string[] = ['f1-town-of-beginnings', 'f1-horunka', 'f1-razel', 'f1-medai', 'f1-reed-ferry', 'f1-lamp-dell', 'f1-tolbana'];

const neighbour = (town: string, [nameKo, trade, kind]: Neighbour, i: number): NpcAdventurerDef => {
  const { focus, ...k } = KINDS[kind], { level, proficiency } = BALANCE.raid.companies;
  return {
    id: `town:${town}:${i + 1}`, nameKo, floor: 1, home: town, way: 'homebody', level, reach: level, proficiency, command: 1,
    seed: 600 + COMPANY_TOWNS.indexOf(town) * 10 + i, armor: 'leatherCoat', noteKo: trade, ...k, focus: [...focus],
  };
};
/** Whoever lives in this town and could stand in its company: its adventurers first, then the neighbours. */
export const companyOf = (town: string): readonly NpcAdventurerDef[] =>
  [...NPC_ADVENTURERS.filter((n) => n.home === town), ...(NEIGHBOURS[town] ?? []).map((n, i) => neighbour(town, n, i))];

/** What somebody out of a story says at the meeting, once that story has been seen through; it holds whichever way it ended. */
export const COMPANY_WORDS: Readonly<Record<string, { who: string; textKo: string }>> = {
  'f1-runaway': { who: '미오', textKo: '루카가 성문까지 따라 나왔어요. 이번에는 문 안에서 기다리겠대요.' },
  'f1-fisher': { who: '저수지의 낚시꾼', textKo: '의자 셋은 펴 둔 채로 왔네. 앉을 사람이 돌아와야지.' },
  'f1-supply': { who: '도르카', textKo: '오늘은 솥이 둘이다. 식기 전에 돌아와.' },
  'f1-forge': { who: '엘로', textKo: '나가시는 분들 검은 어젯밤에 다 봤어요. 부러지면 또 가져오세요.' },
  'f1-medicine': { who: '이벨', textKo: '끝 집 창에 불이 켜져 있더군. 그거면 됐지. 같이 가자.' },
  'f1-letters': { who: '오린', textKo: '다들 한 장씩 써 주세요. 전할 일이 없으면 돌아와서 도로 가져가시고요.' },
  'f1-grey-muzzle': { who: '토비아', textKo: '밤마다 깨어 있던 게 버릇이 됐어. 망은 우리가 보지.' },
  'f1-cream': { who: '베르타', textKo: '빵은 사람 수대로 구웠어요. 크림은 돌아온 사람 몫이고요.' },
  'f1-well': { who: '우물지기', textKo: '물은 여섯 통을 길어 두었습니다. 모자라면 또 긷겠습니다.' },
  'f1-witness': { who: '테온', textKo: '여섯 사람 몫으로 왔습니다. 문은 제가 잡고 있겠습니다.' },
  'f1-three-days': { who: '오르샤', textKo: '약병은 세어서 줬어요. 빈 병까지 도로 가져오세요. 들고 올 사람도요.' },
  'f1-names': { who: '마그다', textKo: '이름표를 하나씩 새겼네. 무겁거든 살아 있는 줄 알아.' },
  'f1-saddle': { who: '이베트', textKo: '노새 방울은 떼지 않았어요. 돌아오는 소리가 들려야 하니까.' },
  'f1-windmill': { who: '헨릭', textKo: '풍차는 사흘 치를 미리 돌려 뒀네. 굶고 싸우는 사람은 없어야지.' },
  'f1-lamps': { who: '로엔', textKo: '계단에 등불을 놓아 두겠습니다. 오늘은 사람 수만큼요.' },
  'f1-post': { who: '티모', textKo: '배 여섯 척을 물가에 대 놨어요. 다친 사람은 저한테 먼저 보내세요!' },
  'f1-eighteen': { who: '구스타', textKo: '도끼는 나무 말고 다른 데도 쓸 줄 안다네. 이번에는 본 사람도 많을 테고.' },
  'f1-fourth-bell': { who: '얀', textKo: '급하면 종을 쳐. 세 번이든 네 번이든, 이제는 그냥 간다.' },
  'f1-tally': { who: '페르', textKo: '벽에 금은 긋지 않기로 했습니다. 며칠씩 걸릴 일이 아니니까요.' },
};
