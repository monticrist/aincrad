/**
 * Server-only floor quests (they reference monsters and fragments). Original content (A24); the strategy meeting at
 * Tolbana before the floor-1 boss is canon (C03). Requirement labels are written so they reveal nothing undiscovered.
 */

export type QuestRequirement =
  | { kind: 'level'; level: number }
  | { kind: 'knowledge'; fragmentId: string; min: 'observed' | 'inferred' | 'verified' }
  | { kind: 'deliver'; itemId: string; quantity: number }
  /** kills in one area, over hunts started after the quest was accepted (a party's kills count) */
  | { kind: 'kills'; areaId: string; count: number };

export interface QuestReward {
  xp?: number;
  col?: number;
  /** account knowledge granted (observations) */
  knowledge?: Record<string, number>;
}

export interface QuestChoiceDef {
  id: string;
  nameKo: string;
  textKo: string;
  requirement: QuestRequirement;
  requirementKo: string;
  reward: QuestReward;
  rewardKo: string;
}

export interface QuestStepDef {
  id: string;
  nameKo: string;
  textKo: string;
  /** a step either has one requirement or a choice of branches */
  requirement?: QuestRequirement;
  requirementKo?: string;
  reward?: QuestReward;
  rewardKo?: string;
  branches?: QuestChoiceDef[];
}

export interface QuestDef {
  id: string;
  floor: number;
  nameKo: string;
  summaryKo: string;
  steps: QuestStepDef[];
  /** completing it lets the character form a raid against this floor's boss */
  unlocksBossRaid?: boolean;
  canon: boolean;
  canonRef?: string[];
}

export const QUESTS: readonly QuestDef[] = [
  {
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
        textKo: '톨바나의 광장에 공략대가 모였다. 보스 방의 위치와 분담이 정해진다. 이제 레이드를 꾸려 보스에 도전할 수 있다.',
        requirement: { kind: 'level', level: 3 }, requirementKo: '회의에 참석',
        reward: { xp: 100, knowledge: { 'monster:koboldLord:sighted': 1 } }, rewardKo: '경험치 100 · 보스 레이드 결성 자격',
      },
    ],
  },
];

export function getQuest(id: string): QuestDef | undefined {
  return QUESTS.find((q) => q.id === id);
}
