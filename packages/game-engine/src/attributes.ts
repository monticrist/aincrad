import type { AttributeKey } from '@aincrad/shared';

export interface AttributeEffect {
  consumer: string;
  description: string;
  status: 'implemented' | 'planned';
  milestone: number;
}

/**
 * Attribute → simulation contract. Every attribute must have at least one consumer; a test enforces it.
 * When a consumer is implemented, flip its status and reference the function.
 */
export const ATTRIBUTE_EFFECTS: Record<AttributeKey, AttributeEffect[]> = {
  strength: [{ consumer: 'statusRules.handlingMultiplier', description: '무기 관성에 따른 공격 간격; 장비 공격력 직접 보정 없음', status: 'implemented', milestone: 2 }],
  agility: [{ consumer: 'hunting.attackIntervalMs / fleeChance', description: '공격 간격, 이탈 성공률', status: 'implemented', milestone: 2 }],
  endurance: [
    { consumer: 'character.maxHpFor', description: '최대 HP', status: 'implemented', milestone: 1 },
    { consumer: 'combat.fatigue', description: '장기전 성능 저하 완화', status: 'planned', milestone: 2 },
  ],
  reaction: [{ consumer: 'hunting.telegraphAvoid', description: '예비 동작이 있는 강공격(돌진·내려찍기) 회피', status: 'implemented', milestone: 2 }, { consumer: 'telegraphResponse.responseLatency', description: '소드 스킬 전조 대응 시 행동 개시 지연 단축', status: 'implemented', milestone: 2 }, { consumer: 'combat.telegraphResponse', description: '예상 못 한 예비 동작에 대한 반응 지연(레이드)', status: 'planned', milestone: 4 }],
  accuracy: [{ consumer: 'statusRules.hitRating / parryRating', description: '동체시력: 명중 및 공격 궤적 파악', status: 'implemented', milestone: 2 }, { consumer: 'perception.noticeChance', description: '동체시력: 움직이는 적의 소드 스킬 준비 동작 포착(관찰력과 함께)', status: 'implemented', milestone: 14 }],
  parrying: [{ consumer: 'statusRules.parryRating / hitRating', description: '거리감: 반사신경·동체시력과 함께 접촉 시점 판단', status: 'implemented', milestone: 2 }, { consumer: 'perception.estimateSpreadMs', description: '거리감: 적 공격이 도달하는 시점 추정 오차 감소(예측과 함께)', status: 'implemented', milestone: 14 }],
  guarding: [{ consumer: 'statusRules.guardActionRating', description: '균형감각: 방어 동작 수행; 방어구 피해 감소와 별도', status: 'implemented', milestone: 2 }],
  evasion: [{ consumer: 'statusRules.evadeRating / hitRating', description: '신체 제어: 회피·명중·방어 동작 수행', status: 'implemented', milestone: 2 }],
  skillExecution: [
    { consumer: 'activity.trainingAptitude', description: '연습에서 숙련도를 얻는 효율', status: 'implemented', milestone: 1 },
    { consumer: 'hunting.grow', description: '사냥 중 무기·보조 스킬의 숙련도 획득량 증가', status: 'implemented', milestone: 2 },
  ],
  combination: [{ consumer: 'hunting.followUp', description: '소드 스킬 적중 후 추가 연격 확률', status: 'implemented', milestone: 2 }, { consumer: 'combat.switch', description: '스위치 후속 피해', status: 'planned', milestone: 4 }],
  judgment: [{ consumer: 'hunting.react', description: '포션·후퇴·크리스털 기준을 넘었을 때 실제로 행동하기까지의 지연', status: 'implemented', milestone: 2 }, { consumer: 'telegraphResponse.responseLatency', description: '전조를 보고 대응 가능성을 판단하는 시간 단축', status: 'implemented', milestone: 2 }],
  anticipation: [
    { consumer: 'familiarity.attackBonus', description: '익힌 공격 방식과 상대 무기에 대한 회피 보정 강화', status: 'implemented', milestone: 2 },
    { consumer: 'perception.estimateSpreadMs', description: '적 소드 스킬이 도달하는 시점 추정 오차 감소(거리감과 함께)', status: 'implemented', milestone: 14 },
    { consumer: 'combat.knownPatternRead', description: '알려진 공격 패턴 읽기(지식 필요)', status: 'planned', milestone: 3 },
  ],
  composure: [{ consumer: 'hunting.composurePenalty', description: 'HP 50% 미만에서 명중·방어 저하 완화', status: 'implemented', milestone: 2 }],
  cooperation: [{ consumer: 'hunting.switch', description: '스위치 교대 시 이전 공격자의 위협도 감소', status: 'implemented', milestone: 4 }],
  adaptability: [{ consumer: 'hunting.knownBand', description: '파악한 약점으로 공격할 때 명중률 증가', status: 'implemented', milestone: 5 }],
  positioning: [{ consumer: 'statusRules.awarenessRating', description: '이전 위치 선정 기록은 공간 인지에 반영', status: 'implemented', milestone: 4 }],
  observation: [
    { consumer: 'hunting.observe', description: '몬스터 능력 지식 조각 기록 확률', status: 'implemented', milestone: 2 },
    { consumer: 'familiarity.learnAttack', description: '내 무기와 상대 무기, 공격 방식의 이해도 성장 속도', status: 'implemented', milestone: 2 },
    { consumer: 'perception.noticeChance', description: '적의 소드 스킬 준비 동작 포착; 놓치면 끊기 대응 불가', status: 'implemented', milestone: 14 },
  ],
  detection: [{ consumer: 'hunting.ambush', description: '기습(몬스터 선공) 방지', status: 'implemented', milestone: 2 }],
  concealment: [{ consumer: 'statusRules.selfCareMultiplier', description: '자기관리: 휴식 중 회복 효율', status: 'implemented', milestone: 2 }],
  spatialAwareness: [{ consumer: 'hunting.returnBouts', description: '귀환 경로 단축', status: 'implemented', milestone: 2 }, { consumer: 'knowledge.mapFragmentChance', description: '지도 조각 기록', status: 'planned', milestone: 3 }],
};
