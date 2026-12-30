/**
 * The night before a floor boss (A71): what is said by the fires before a raid sets out. A player picks one of the lines that are
 * true for them; whoever was hired says their own. Nothing of it changes the fight. Our own people and words.
 * Server-only: some lines speak of what a player may not have met yet, so only those that hold are ever sent.
 */
export type EveTruth = 'leads' | 'seeksLast' | 'again' | 'mourns' | 'first' | 'full' | 'town' | 'blade' | 'fists' | 'metBack' | 'metWrite' | 'metNames';
export interface EveLine { id: string; textKo: string; /** for whom it is true; without it, for anybody */ when?: EveTruth }

/** Those that say something about whoever speaks come first; of them only as many are offered as `BALANCE.raid.eve.own`. */
export const EVE_LINES: readonly EveLine[] = [
  { id: 'together', when: 'leads', textKo: '다 같이 들어가서, 다 같이 나오자.' },
  { id: 'last', when: 'seeksLast', textKo: '마지막 일격은 내가 맡을게.' },
  // what one said at the meeting (A72) comes back by the fire
  { id: 'met-back', when: 'metBack', textKo: '모르는 게 나오면 물러나는 거야. 회의에서 정한 대로.' },
  { id: 'met-write', when: 'metWrite', textKo: '한 줄이라도 더 적자. 나와서, 꼭 나와서.' },
  { id: 'met-names', when: 'metNames', textKo: '이름은 다 외웠어. 부르면 대답해 줘.' },
  { id: 'door', when: 'again', textKo: '저 문은 한 번 열어 봤어. 이번에는 지나가자.' },
  { id: 'before-us', when: 'mourns', textKo: '먼저 간 사람이 있어. 그 몫까지 걷고 올게.' },
  { id: 'first', when: 'first', textKo: '보스는 처음이야. 옆에 있어 줘.' },
  { id: 'eight', when: 'full', textKo: '혼자 시작했는데, 지금은 불이 여덟 개네.' },
  { id: 'promise', when: 'town', textKo: '마을 사람들까지 와 줬어. 다 같이 데리고 돌아가야지.' },
  { id: 'weapon', when: 'blade', textKo: '저 문 하나 보고 손봐 온 무기야.' },
  { id: 'fists', when: 'fists', textKo: '무기가 부러지면 주먹이 있어.' },
  { id: 'back', textKo: '돌아와서 마저 이야기하자.' },
  { id: 'sky', textKo: '문이 열리면 위층 하늘부터 볼래.' },
  { id: 'afraid', textKo: '무서워. 그래도 같이 갈게.' },
  { id: 'log', textKo: '(말없이 장작을 하나 더 넣었다)' },
];
export const eveLine = (id: string | null | undefined): EveLine | undefined => EVE_LINES.find((l) => l.id === id);

/** What an adventurer who was hired for the raid says. One each, for everybody who lives on a floor whose boss can be fought. */
export const EVE_WORDS: Readonly<Record<string, string>> = {
  'npc-tank-1': '맞는 건 내가 할게. 치는 건 맡긴다.',
  'npc-tank-2': '짐은 다 실었다. 이제 사람만 챙기면 돼.',
  'npc-striker-1': '길게 끌지 말자. 짧게, 여러 번.',
  'npc-striker-2': '내가 치면 바로 이어 줘. 숨 한 번 사이야.',
  'npc-support-1': '다치면 제 쪽으로 오세요. 부끄러운 일 아니에요.',
  'npc-support-2': '돌아오는 길은 제가 외우고 있어요. 앞만 보세요.',
  'npc-b-tabi': '방문 여는 데 석 주 걸렸거든요. 저 문은 더 빨리 열고 싶어요.',
  'npc-b-marta': '멧돼지보다 크다는 말만 하지 말아 줘요.',
  'npc-b-harin': '허수아비는 되받아친 적이 없는데. 그래도 해 볼게요.',
  'npc-b-ode': '하루 묵을 값은 벌어 뒀어. 그러니 하루는 더 살아야지.',
  'npc-b-gren': '나는 맨 뒤에서 세면서 걷겠네. 나올 때도 같은 수여야 해.',
  'npc-h-ibel': '바람이 문 쪽으로 분다. 나쁘지 않아.',
  'npc-h-losk': '좋은 검은 양보했지만 이 자리는 양보 안 해.',
  'npc-r-neri': '망은 내가 볼게. 다들 조금이라도 자 둬.',
  'npc-r-paros': '큰 놈 하나를 쫓는 거라면 늘 하던 일이야.',
  'npc-m-kadrin': '아직 한 사람도 안 잃었어. 이번에도 그럴 거고.',
  'npc-m-sorel': '신발 끈부터 다시 묶어. 서두를 일 아니야.',
  'npc-t-bram': '이날만 기다렸다. 그러니까 천천히 먹자.',
  'npc-t-eka': '이번에는 물러나라면 물러날게. 정말로.',
  'npc-t-yute': '풍차 아래 침대를 다 비워 두고 왔어요. 쓸 일이 없게 해 주세요.',
  'npc-f-karel': '땅이 안 흔들리니 영 어색하네. 보스가 흔들어 주려나.',
  'npc-f-brena': '건널 때 사람을 세어 뒀어. 돌아올 때 또 셀 거야.',
  'npc-l-hoge': '천장이 무너져도 내 등이 먼저다. 걱정 마.',
  'npc-l-minna': '문에 귀를 대 봤어. 저쪽도 잠을 못 자던데.',
};
