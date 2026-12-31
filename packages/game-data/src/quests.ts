import { STORIES } from './stories.ts';
import { STORIES_2 } from './stories2.ts';
import { STORIES_3 } from './stories3.ts';
import { STORIES_4 } from './stories4.ts';
import { STORIES_5 } from './stories5.ts';
import { STORIES_1_FOUND, STORIES_2_FOUND } from './storiesFound.ts';

/**
 * Server-only floor quests (they reference monsters and fragments). The strategy quest is original content (A24); the
 * meeting at Tolbana before the floor-1 boss is canon (C03). Everything else is a story one has to come upon (A46,
 * docs/QUESTS.md). Labels are written so they reveal nothing undiscovered.
 */

/** What an ordinary hunt fills by itself, also while the player is away. */
export type QuestGoal =
  /** time on the ground; looking rather than fighting counts more. A creature to be spared restarts it when it is killed */
  | { kind: 'search'; areaId: string; minutes: number; spare?: string }
  | { kind: 'map'; areaId: string; cells: number }
  /** kills since the step opened, the party's included */
  | { kind: 'slay'; count: number; areaId?: string; monsterId?: string }
  /** one named monster, which shows itself only to someone who has decided to go after it */
  | { kind: 'quarry'; areaId: string; monsterId: string }
  | { kind: 'wait'; minutes: number }
  /**
   * a rock behind that town, struck with bare hands (A69): so many layers, each so many minutes for somebody of middling build. Only
   * standing before it fills it, and a layer that is left before it has come off is whole again
   */
  | { kind: 'strike'; town: string; layers: number; minutes: number };

/** What takes the player: it waits for them. */
export type QuestAsk =
  | { kind: 'level'; level: number }
  | { kind: 'knowledge'; fragmentId: string; min: 'observed' | 'inferred' | 'verified' }
  /** handed over for good, to whoever waits in `town` */
  | { kind: 'deliver'; itemId: string; quantity: number; town?: string }
  /** standing in that town */
  | { kind: 'meet'; town: string }
  /** kills in one area, over hunts started after the quest was accepted (a party's kills count) */
  | { kind: 'kills'; areaId: string; count: number };

export type QuestRequirement = QuestGoal | QuestAsk;

export interface QuestReward {
  xp?: number;
  col?: number;
  /** account knowledge granted (observations) */
  knowledge?: Record<string, number>;
  items?: Record<string, number>;
  /** a weapon of this line, of the type one is carrying */
  /** a skill nobody in a town teaches */
  skill?: 'martialArts';
  weaponLine?: 'anneal' | `road${1 | 2 | 3 | 4 | 5}`;
}

/** Where a step or a choice leads: a step's id, or `end:` and an ending's. Default: the step after it, or the end. */
export type QuestNext = string;

export interface QuestChoiceDef {
  id: string;
  nameKo: string;
  textKo: string;
  requirement?: QuestAsk;
  requirementKo?: string;
  reward?: QuestReward;
  rewardKo?: string;
  next?: QuestNext;
  /** taking this way turns a hunt that is under way home to that town, and the choice says so */
  homeward?: string;
}

export interface QuestStepDef {
  id: string;
  nameKo: string;
  /** what is read when the step opens */
  textKo: string;
  /** a step either has one requirement or a choice of branches */
  requirement?: QuestRequirement;
  requirementKo?: string;
  /** what the player does to finish a step that waits for them */
  actionKo?: string;
  reward?: QuestReward;
  rewardKo?: string;
  branches?: QuestChoiceDef[];
  next?: QuestNext;
  /** what one is told as it opens, such as the way to a town (observations) */
  tells?: Record<string, number>;
  /** what is said at one's side while it goes on, from its beginning to its end */
  asidesKo?: string[];
  /** it is gone through as a scene on a page of its own (A72) */
  scene?: 'meeting';
  /** what one may say as one finishes it, and the ending that leads to; whoever says nothing finishes it as well */
  answers?: QuestAnswerDef[];
}
export interface QuestAnswerDef { id: string; nameKo: string; next: `end:${string}` }

export interface QuestEndingDef {
  id: string;
  nameKo: string;
  textKo: string;
  reward: QuestReward;
  /** what stays behind: a line about the town from then on */
  trace: { town: string; textKo: string };
}

/**
 * The same story gone through with a companion at one's side (A61): its steps, forks and endings are the same ones; what reads
 * otherwise, what goes quicker because somebody knows where to look, and what is given sooner is written over them.
 */
export interface QuestBeside {
  /**
   * The companions it can be, the first of them living the one it is. The texts are written with the name of the first; whoever
   * steps in for them is put in its place, so all of these names end in a vowel.
   */
  who: string[];
  /** what they say when they ask one along, when one has grown for the first time, and when it is over */
  asksKo: string;
  grownKo: string;
  partsKo: string;
  /** what they add for whoever comes after somebody they went out of this gate with; {name} is the one who did not come back (A66) */
  mournsKo: string;
  steps: Record<string, Partial<Pick<QuestStepDef, 'textKo' | 'requirement' | 'requirementKo' | 'asidesKo'>> & { branches?: Record<string, Pick<QuestChoiceDef, 'reward' | 'homeward'>> }>;
  endings: Record<string, Partial<Pick<QuestEndingDef, 'textKo' | 'reward'>>>;
}

/** How one comes to hear of a story. Everything named has to hold at once. */
export interface QuestLead {
  textKo: string;
  /** standing in this town */
  town?: string;
  /** this much of a ground mapped */
  map?: { areaId: string; cells: number };
  level?: number;
  /** carrying one of these */
  itemId?: string;
  /** this fragment known */
  knows?: string;
  /** these stories seen to an end */
  after?: string[];
}

export interface QuestDef {
  id: string;
  floor: number;
  nameKo: string;
  summaryKo: string;
  steps: QuestStepDef[];
  /** completing it lets the character form a raid against this floor's boss */
  unlocksBossRaid?: boolean;
  /** absent: everybody knows of it */
  lead?: QuestLead;
  /** who asks, and the town one takes it in; absent: it can be taken up anywhere on the floor */
  giver?: { nameKo: string; town: string };
  endings?: QuestEndingDef[];
  /** hours from taking it on; if a step of `steps` is still open then, the story goes on at `late` */
  limit?: { hours: number; steps: string[]; late: string };
  /** the level it is meant for: there nineteen in twenty come through with five potions (scripts/story-trials.mjs) */
  level?: number;
  /** how many it takes for that; absent: one hunter alone will do */
  party?: number;
  /** stories that belong together share one of these */
  arcKo?: string;
  beside?: QuestBeside;
  canon: boolean;
  canonRef?: string[];
}

export const QUESTS: readonly QuestDef[] = [
  {
    // the floor's main quest: always known, always first
    id: 'f1-strategy',
    floor: 1,
    nameKo: '제1층 공략 준비',
    summaryKo: '미궁 앞 마을 톨바나에서 보스 공략 회의가 열린다는 소문이 돈다. 회의에 낄 자격을 갖추고, 공략에 무엇을 보탤지 정한다.',
    unlocksBossRaid: true,
    canon: false,
    canonRef: ['C03'],
    steps: [
      {
        id: 'rumor', nameKo: '톨바나의 소문',
        textKo: '광장에서 누군가 미궁 최상층의 보스 방을 찾았다고 한다. 회의에 나가려면 적어도 혼자 몸은 지킬 줄 알아야 한다.',
        requirement: { kind: 'level', level: 3 }, requirementKo: '레벨 3 이상',
        reward: { xp: 60 }, rewardKo: '경험치 60',
      },
      {
        id: 'prepare', nameKo: '공략에 보탤 것',
        textKo: '회의 전에 각자 할 일을 고른다. 하나만 고를 수 있고, 고른 길에 따라 얻는 것이 다르다.',
        branches: [
          {
            id: 'scout', nameKo: '정찰', textKo: '미궁 외곽을 돌며 적의 움직임을 기록한다. 정찰대는 보스 방 앞에서 들은 이야기를 나눠 준다.',
            requirement: { kind: 'knowledge', fragmentId: 'monster:ruinKoboldTrooper:interval', min: 'observed' },
            requirementKo: '미궁 외곽 적의 공격 간격을 한 번 이상 관찰',
            reward: { xp: 150, knowledge: { 'monster:koboldLord:sighted': 1, 'monster:koboldLord:ability:lordSweep': 2 } },
            rewardKo: '경험치 150 · 보스에 관한 지식 조각 2개',
          },
          {
            id: 'supply', nameKo: '보급', textKo: '공략대가 쓸 회복 포션을 모아 회의에 가져간다.',
            requirement: { kind: 'deliver', itemId: 'healingPotion', quantity: 5 },
            requirementKo: '회복 포션 5개 전달 (전달하면 사라집니다)',
            reward: { xp: 120, col: 400 }, rewardKo: '경험치 120 · 400 콜',
          },
          {
            id: 'vanguard', nameKo: '선발대', textKo: '미궁 외곽을 지키는 적을 사냥해 공략대가 지날 길을 연다.',
            requirement: { kind: 'kills', areaId: 'f1-labyrinth-outskirts', count: 12 },
            requirementKo: '퀘스트를 받은 뒤 새로 시작한 사냥에서 「미궁 구역 외곽」의 적 12마리 처치',
            reward: { xp: 350, knowledge: { 'monster:ruinKoboldSentinel:sighted': 1 } }, rewardKo: '경험치 350 · 지식 조각 1개',
          },
        ],
      },
      {
        id: 'meeting', nameKo: '공략 회의',
        textKo: '톨바나 광장의 돌계단에 사람들이 모인다. 보스의 방에 대해 아는 것을 한데 적고, 함께 들어갈 사람을 찾는 자리다.',
        requirement: { kind: 'level', level: 3 }, requirementKo: '회의에 참석',
        reward: { xp: 100, knowledge: { 'monster:koboldLord:sighted': 1 } }, rewardKo: '경험치 100 · 보스 레이드 결성 자격',
        scene: 'meeting', tells: { 'town:f1-tolbana:place': 1 },
        answers: [
          { id: 'back', nameKo: '모르는 게 나오면 물러납시다.', next: 'end:back' },
          { id: 'write', nameKo: '한 줄이라도 더 적어서 나옵시다.', next: 'end:write' },
          { id: 'names', nameKo: '옆에 앉은 사람 이름부터 물읍시다.', next: 'end:names' },
        ],
      },
    ],
    // what the meeting settled, for whoever spoke up (A72)
    endings: [
      {
        id: 'back', nameKo: '모르면 물러난다', reward: {},
        textKo: '마틸이 입을 열었다가 도로 앉았다. 게일은 지도 맨 위에 한 줄을 적었다. ‘모르면 물러난다.’ 로만이 주머니에서 못을 꺼내 그 줄 위아래에 하나씩 박았다. “이건 지우지 맙시다.”',
        trace: { town: 'f1-tolbana', textKo: '광장의 공략 지도 맨 위에 ‘모르면 물러난다’고 적혀 있다.' },
      },
      {
        id: 'write', nameKo: '비워 둔 판', reward: {},
        textKo: '마틸이 창을 고쳐 쥐었다. 로만은 한참 말이 없었다. “나와서 적는 거다. 꼭 나와서.” 게일이 지도 옆에 빈 판을 하나 더 세웠다. 다음에 나올 사람이 채울 자리다.',
        trace: { town: 'f1-tolbana', textKo: '광장의 공략 지도 옆에 빈 판이 하나 더 서 있다. 다음에 나올 사람이 채울 자리다.' },
      },
      {
        id: 'names', nameKo: '옆 사람의 이름', reward: {},
        textKo: '잠깐 조용하더니 계단 여기저기서 이름이 들리기 시작했다. 마틸과 로만도 그날 처음 서로의 이름을 물었다. 게일은 지도 뒷면에 들리는 대로 받아 적었다. “부를 수 있으면 데리고 나올 수 있습니다.”',
        trace: { town: 'f1-tolbana', textKo: '광장의 공략 지도 뒷면에 사람 이름이 빼곡히 적혀 있다.' },
      },
    ],
  },
  ...STORIES,
  ...STORIES_1_FOUND,
  ...STORIES_2,
  ...STORIES_2_FOUND,
  ...STORIES_3, ...STORIES_4, ...STORIES_5,
];

/** The story every new character is asked into at the west gate, before anything else (A61). */
export const OPENING_STORY = 'f1-runaway';

export function getQuest(id: string): QuestDef | undefined {
  return QUESTS.find((q) => q.id === id);
}
