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
  strength: [{ consumer: 'combat.damage', description: '기본 피해, 중량 무기 취급, 가드 브레이크 저항', status: 'planned', milestone: 2 }],
  agility: [{ consumer: 'combat.timing', description: '이동 속도, 공격 간격', status: 'planned', milestone: 2 }],
  endurance: [
    { consumer: 'character.maxHpFor', description: '최대 HP', status: 'implemented', milestone: 1 },
    { consumer: 'combat.fatigue', description: '장기전 성능 저하 완화', status: 'planned', milestone: 2 },
  ],
  reaction: [{ consumer: 'combat.telegraphResponse', description: '예상 못 한 예비 동작에 대한 반응 지연', status: 'planned', milestone: 4 }],
  accuracy: [{ consumer: 'combat.hitChance', description: '명중, 약점 조준', status: 'planned', milestone: 2 }],
  parrying: [{ consumer: 'combat.parry', description: '무기로 근접 공격을 쳐냄', status: 'planned', milestone: 2 }],
  guarding: [{ consumer: 'combat.block', description: '방어 시 피해 감소', status: 'planned', milestone: 2 }],
  evasion: [{ consumer: 'combat.evade', description: '이동 가능할 때 공격 완전 회피', status: 'planned', milestone: 2 }],
  skillExecution: [
    { consumer: 'activity.trainingAptitude', description: '연습에서 숙련도를 얻는 효율', status: 'implemented', milestone: 1 },
    { consumer: 'combat.swordSkill', description: '소드 스킬 시동 속도, 경직 감소', status: 'planned', milestone: 2 },
  ],
  combination: [{ consumer: 'combat.chain', description: '연속 공격·스위치 후속 피해', status: 'planned', milestone: 4 }],
  judgment: [{ consumer: 'ai.utilityNoise', description: '목표 선택, 회복·후퇴 시점 판단의 질', status: 'planned', milestone: 2 }],
  anticipation: [{ consumer: 'combat.knownPatternRead', description: '알려진 공격 패턴 읽기(지식 필요)', status: 'planned', milestone: 3 }],
  composure: [{ consumer: 'combat.pressurePenalty', description: '저HP·다수 적 상황의 성능 유지', status: 'planned', milestone: 2 }],
  cooperation: [{ consumer: 'combat.switch', description: '스위치 성공률, 위협 분담', status: 'planned', milestone: 4 }],
  adaptability: [{ consumer: 'combat.tacticTransition', description: '전술 변경 시 전환 속도', status: 'planned', milestone: 5 }],
  positioning: [{ consumer: 'ai.positionScore', description: '안전·유효 위치 선택, 범위 공격 회피', status: 'planned', milestone: 4 }],
  observation: [{ consumer: 'knowledge.monsterFactChance', description: '몬스터 지식 조각 기록 확률', status: 'planned', milestone: 3 }],
  detection: [{ consumer: 'exploration.detect', description: '함정·매복·숨은 길 발견', status: 'planned', milestone: 3 }],
  concealment: [{ consumer: 'hunting.aggroAvoid', description: '원치 않는 어그로 회피, 후퇴 성공', status: 'planned', milestone: 2 }],
  spatialAwareness: [{ consumer: 'knowledge.mapFragmentChance', description: '지도 조각 기록, 탈출로 신뢰도', status: 'planned', milestone: 3 }],
};
