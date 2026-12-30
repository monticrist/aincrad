import type { AttributeKey, WayId } from '@aincrad/shared';

/**
 * Ways of fighting (A67, original): what a person has made a habit of. One is chosen every few levels and stays for life. A way
 * gives something at a moment one can see, and takes something for it; it also trains two attributes until the next is chosen.
 * How much each gives and takes is BALANCE.ways, how it is told is `ko.ways`. Players only: a companion never grows by the player.
 */
export interface WayDef {
  id: WayId;
  nameKo: string;
  /** what it is about: striking, standing up to blows, or making use of how a fight goes. A choice offers one of each. */
  kind: 'strike' | 'hold' | 'flow';
  trains: readonly [AttributeKey, AttributeKey];
  /** a way that takes away what this one lives by: whoever has the one is never offered the other */
  against?: WayId;
}

export const WAYS: readonly WayDef[] = [
  { id: 'again', nameKo: '겹쳐 베기', kind: 'strike', trains: ['agility', 'combination'] },
  { id: 'heavy', nameKo: '무겁게 치기', kind: 'strike', trains: ['strength', 'endurance'] },
  { id: 'finish', nameKo: '숨통 끊기', kind: 'strike', trains: ['strength', 'skillExecution'] },
  { id: 'lead', nameKo: '먼저 치기', kind: 'strike', trains: ['reaction', 'detection'] },
  { id: 'riposte', nameKo: '받아치기', kind: 'hold', trains: ['parrying', 'guarding'], against: 'slip' },
  { id: 'slip', nameKo: '스쳐 지나기', kind: 'hold', trains: ['evasion', 'agility'], against: 'riposte' },
  { id: 'reread', nameKo: '눈에 익히기', kind: 'hold', trains: ['anticipation', 'observation'] },
  { id: 'stand', nameKo: '버티고 서기', kind: 'hold', trains: ['composure', 'concealment'] },
  { id: 'opening', nameKo: '빈틈 찌르기', kind: 'flow', trains: ['accuracy', 'judgment'] },
  { id: 'sweep', nameKo: '휩쓸어 베기', kind: 'flow', trains: ['spatialAwareness', 'strength'] },
  { id: 'rush', nameKo: '기세 몰기', kind: 'flow', trains: ['reaction', 'adaptability'] },
  { id: 'link', nameKo: '이어 치기', kind: 'flow', trains: ['cooperation', 'skillExecution'] },
];

const BY_ID = new Map(WAYS.map((w) => [w.id, w]));
export const getWay = (id: string): WayDef | undefined => BY_ID.get(id as WayId);
