import { withParticle } from '@aincrad/shared';

/**
 * The meeting on Tolbana's square before the first boss (A72): the last step of the floor's main quest, gone through as a scene.
 * What is said follows from what is so: who has gone up there before, what the player's account knows and what the player brought.
 * One question is put to everybody, and whoever has something to say to it says it. Nothing of it changes a fight. All of the
 * people and words are ours. Server-only: the client is sent the acts as they are played.
 */
export const MEETING = {
  quest: 'f1-strategy', step: 'meeting', town: 'f1-tolbana',
  /** who stands before the map, and the two who get up: one would go at once, the other would rather wait */
  speaker: '게일', bold: '마틸', wary: '로만',
} as const;

export interface MeetingLine { who: string; textKo: string }
export interface MeetingAct {
  id: 'door' | 'known' | 'apart' | 'opened';
  titleKo: string;
  /** what one sees, before anybody speaks and after */
  sceneKo: string;
  lines: MeetingLine[];
  afterKo?: string;
}
export interface MeetingTruth {
  name: string;
  /** the boss has fallen already: there is nothing left to settle */
  opened: boolean;
  /** raids that have gone in and come back without having opened the door */
  tries: number;
  /** how many lines about the boss the player's account can put on the board */
  known: number;
  /** what the player did before the meeting (the branches of the step before) */
  brought: string | null;
  /** how the story of the six who went first ended for the player, if it has */
  six: string | null;
  /** how many sit on the steps besides whoever speaks */
  people: number;
}
/** What the steps look like from the top: the more towns stand by the player, the fuller they are. */
const STEPS: readonly (readonly [from: number, textKo: string])[] = [
  [28, '톨바나 광장의 돌계단이 사람으로 찼다.'], [12, '톨바나 광장의 돌계단이 반쯤 찼다.'], [0, '톨바나 광장의 돌계단에 사람들이 띄엄띄엄 앉아 있다.'],
];

const BROUGHT: Record<string, (name: string) => string> = {
  scout: (name) => `맨 위에 붙은 것은 ${withParticle(name, '이', '가')} 미궁 외곽에서 적어 온 기록이다.`,
  supply: (name) => `계단 아래에는 ${withParticle(name, '이', '가')} 가져온 회복 포션이 놓여 있다. 앞줄부터 하나씩 돌아간다.`,
  vanguard: (name) => `“외곽 길이 뚫렸습니다. ${withParticle(name, '이', '가')} 앞장섰습니다.” 누군가의 말에 앞줄 몇이 돌아보고 고개를 숙인다.`,
};
const SIX: Record<string, string> = {
  six: '그 가운데 한 사람이 오늘 이 계단에 앉아 있습니다. 나머지 다섯의 이름은 지도 귀퉁이에 있습니다.',
  word: '그 여섯이 남긴 말은 저 지도에 적어 두었습니다. 읽고 들어가 주십시오.',
};

export function meetingActs(t: MeetingTruth): MeetingAct[] {
  const { speaker, bold, wary } = MEETING;
  if (t.opened) return [{
    id: 'opened', titleKo: '문이 열린 뒤',
    sceneKo: '광장의 돌계단은 반쯤 비어 있다. 공략 지도에는 보스의 방까지 가는 길이 굵게 그어져 있고, 그 끝에 누군가 ‘열림’이라고 적어 두었다.',
    lines: [{ who: speaker, textKo: '이 층의 문은 열렸습니다. 그래도 이 자리는 치우지 않습니다. 위층에서도 누군가는 이렇게 모여 앉아야 하니까요. 지도를 베낄 분은 앞으로 나오십시오.' }],
  }];
  return [
    {
      id: 'door', titleKo: '문을 찾은 이야기',
      sceneKo: `${STEPS.find(([from]) => t.people >= from)![1]} 맨 아래에 세운 공략 지도 앞에서 정찰병 게일이 목소리를 가다듬는다.`,
      lines: [
        { who: speaker, textKo: '미궁 맨 위에서 보스의 방을 찾았습니다. 찾은 것은 우리가 아니라 먼저 간 여섯 사람입니다. 우리는 그 발자국을 따라 걸었을 뿐입니다.' },
        { who: speaker, textKo: SIX[t.six ?? ''] ?? '여섯은 아직 돌아오지 않았습니다. 미궁 앞 계단에는 오늘도 등불을 켜 두었습니다.' },
        { who: speaker, textKo: t.tries ? `그 뒤로 공략대가 ${t.tries}번 들어갔습니다. 문은 아직 닫혀 있습니다.` : '그 뒤로 저 문 안에 들어간 공략대는 아직 없습니다.' },
      ],
    },
    {
      id: 'known', titleKo: '아는 것과 모르는 것',
      sceneKo: [t.known ? '게일이 지도 옆에 세운 판을 두드린다. 사람들이 가져온 이야기가 한 줄씩 적혀 있다.' : '게일이 지도 옆에 세운 판을 두드린다. 판에는 아직 한 줄도 없다.',
        BROUGHT[t.brought ?? '']?.(t.name)].filter(Boolean).join(' '),
      lines: [{ who: speaker, textKo: t.known ? '여기까지가 우리가 아는 전부입니다. 더 있는지 없는지는, 솔직히 아무도 모릅니다.'
        : '아는 것이 없다는 것도 알아 둘 일입니다. 미궁 안쪽을 더 걸어 보면 흔적이라도 나옵니다.' }],
    },
    {
      id: 'apart', titleKo: '모르는 것이 나오면',
      sceneKo: '게일이 말을 마치기 전에 두 사람이 일어선다. 창을 든 길잡이 마틸과, 도끼를 멘 목수 로만이다.',
      lines: [
        { who: bold, textKo: '그러니까 들어가 봐야 아는 겁니다. 사람은 오늘이 제일 많아요. 미루면 줄기만 합니다.' },
        { who: wary, textKo: '먼저 간 여섯도 그렇게 말하고 갔어. 문은 도망가지 않아. 안 돌아오는 건 사람이지.' },
        { who: speaker, textKo: '모르는 것이 나오면 어떻게 할지, 그것부터 정합시다. 더 할 말 있는 분 계십니까?' },
      ],
      afterKo: '아무도 입을 열지 않는다. 게일의 눈이 이쪽에서 멈춘다.',
    },
  ];
}

/** How it closes for somebody who only listened; whoever spoke reads the ending of the quest instead. */
export const MEETING_QUIET = '말이 몇 번 더 오갔다. 정해진 것은 하나였다. 들어갈 사람은 들어가고, 남을 사람은 불을 켜 둔다.';
/** what the speaker says last */
export const meetingClose = (opened: boolean, parties: number, people: number): string => (opened ? '위층에서 뵙겠습니다. 살아서요.'
  : `들어갈 분은 오늘부터 공략대를 꾸려 주십시오. ${parties}개 파티, ${people}명까지입니다. 적은 수로는 저 문을 못 지나갑니다.`);
