import type { AttributeKey } from './attributes.ts';

/** Additional abilities are deliberately separate from the original attribute allocation budget.
 * Stable IDs are a persistence contract. Never rename a saved ID for a display-label change. */
export const ACTIVE_ABILITY_IDS = ['tracking', 'intuition', 'disengagement', 'analysis', 'riskAssessment', 'openingRecognition', 'attackRestraint', 'emergencyResponse', 'resourceManagement', 'navigation', 'memory', 'leadership', 'tacticalPlanning'] as const;
export type ActiveAbilityId = typeof ACTIVE_ABILITY_IDS[number];
export interface AbilityProgress { value: number; encounters: number }
export type AbilityPractice = Partial<Record<ActiveAbilityId, AbilityProgress>>;
export const ABILITY_MAX = 50;
export type AbilityDefinition =
  | { id: AttributeKey; kind: 'attribute'; name: string; description: string }
  | { id: 'searching' | 'hiding'; kind: 'utility'; name: string; description: string }
  | { id: ActiveAbilityId; kind: 'active'; name: string; description: string; practice: string }
  | { id: string; kind: 'planned'; name: string; description: string };

const attr = (id: AttributeKey, name: string, description: string): AbilityDefinition => ({ id, kind: 'attribute', name, description });
const utility = (id: 'searching' | 'hiding', name: string, description: string): AbilityDefinition => ({ id, kind: 'utility', name, description });
const active = (id: ActiveAbilityId, name: string, description: string, practice: string): AbilityDefinition => ({ id, kind: 'active', name, description, practice });
const planned = (id: string, name: string, description: string): AbilityDefinition => ({ id, kind: 'planned', name, description });

/** Public catalog contains no hidden monster, map or drop data. Planned entries have no gameplay effects. */
export const ABILITY_CATALOG: readonly { id: string; name: string; abilities: readonly AbilityDefinition[] }[] = [
  { id: 'physical', name: '신체', abilities: [
    attr('strength','근력','기존 무기 피해 계수'), attr('agility','민첩','공격 간격과 이탈'), attr('endurance','지구력','최대 HP와 장기 활동'), attr('reaction','반응속도','공격 전조에 대한 신체 반응 지연 및 기존 강공격 회피'),
    planned('balance','균형감각','불안정한 자세와 착지'), planned('bodyControl','신체 제어','정밀한 자세 전환'), planned('flexibility','유연성','동작 가동 범위'), planned('fatigueManagement','피로 관리','활동 중 피로 조절'),
  ]},
  { id: 'offense', name: '공격 기술', abilities: [
    attr('accuracy','명중','명중 판정'), attr('skillExecution','기술 수행','기술 습득 효율'), attr('combination','연계','연속 기술 수행'),
    planned('weaponControl','무기 제어','무기 회수와 자세 연결'), planned('distanceSense','거리감','적절한 공격 거리'), planned('attackTiming','공격 타이밍','공격 개시 시점'), planned('counterattack','반격','유효한 반격 기회'), active('attackRestraint','공격 절제','균형형 자동 공격에서 저체력일 때 위험한 주기 발동 자제','안전한 빈틈이 없는 기술 사용 기회를 실제로 보류'),
  ]},
  { id: 'defense', name: '방어 기술', abilities: [
    attr('guarding','가드','방어 피해 감소'), attr('parrying','패링','무기로 공격 쳐내기'), attr('evasion','회피','공격 회피'),
    planned('defensiveRecovery','방어 후 복구','방어 후 자세 전환'), active('disengagement','전투 이탈','이탈·교전 회피 확률에 제한된 보정','실제 이탈 또는 교전 회피 시도; 성공 시 더 많이 성장'),
    active('emergencyResponse','긴급 대응','후퇴·전이 조건 충족 후 판단 지연 완화','위기 조건을 만족한 실제 행동 판단'), planned('shockRecovery','충격 대응','피격 후 복구'), planned('defenseTransition','방어 전환','방어 방식 전환'),
  ]},
  { id: 'perception', name: '감각·탐색', abilities: [
    attr('observation','관찰력','몬스터 정보 획득과 전투 이해'), attr('detection','기척 감지','기습 대응'), attr('concealment','은폐 능력','노출과 이탈'), attr('spatialAwareness','공간 인지','귀환 경로'),
    utility('searching','색적','기존 색적 스킬의 숙련도'), utility('hiding','은신','기존 은폐 스킬의 숙련도'), active('tracking','추적','몬스터 집중 정찰 시 정보 관찰 확률 보정','몬스터 추적을 지정한 실제 정찰 조우'), active('navigation','길찾기','지역 중심 정찰의 지도 관찰 확률 향상','휴식이 아닌 지역 중심 정찰에서 미검증 지도 칸을 실제 관찰'),
  ]},
  { id: 'mental', name: '정신·인지', abilities: [
    attr('judgment','판단력','전조의 대응 가능 여부를 결정하는 시간 및 기존 위험 대응'), attr('anticipation','예측력','전투 이해도에 따른 회피'), attr('composure','침착성','저체력 수행 안정성'), attr('adaptability','적응력','파악한 약점 활용'),
    active('intuition','직감','기습 확률에 제한된 보정; 숨겨진 정보는 공개하지 않음','정찰 또는 소극적 탐색의 실제 위험 확인'), planned('concentration','집중력','지속 행동 집중'), active('analysis','분석력','이미 관찰·추론한 몬스터 정보의 재관찰 확률 향상','미검증 공격 정보·공격 주기·능력을 실제로 재관찰'), active('memory','기억력','이미 관찰한 기술의 기억 인출 시간을 단축; 미확인 기술에는 효과 없음','이전에 관찰한 소드 스킬 전조를 실제로 인지하여 대응 판단'),
  ]},
  { id: 'tactics', name: '전술', abilities: [
    attr('positioning','위치 선정','범위 공격 회피'), planned('targetSelection','표적 선정','우선 공격 대상 선택'), active('openingRecognition','빈틈 포착','이미 관찰한 공격 주기의 불확실성 여유 감소','적의 준비 동작을 실제로 공략하거나 끊음'), planned('threatManagement','위협도 관리','적의 공격 대상 조절'),
    active('resourceManagement','자원 관리','개인 포션 사용 동작 시간 단축; 회복량과 소비량 유지','실제로 개인 회복 포션을 사용'), planned('engagementManagement','교전 관리','교전과 정찰 선택'), active('riskAssessment','위험 평가','소극적 탐색의 추가 포위 위험 감소','포위 위험이 있는 지역에서 소극적 탐색으로 실제 조우'), active('tacticalPlanning','전술 설계','조건부 복합 지휘 해금','리더가 실제 준비된 교대 또는 보호 교대를 경험'),
  ]},
  { id: 'leadership', name: '협동·통솔', abilities: [
    attr('cooperation','협동','기존 스위치 위협도 조율'), active('leadership','통솔력','조건부 교대 지휘 해금','리더가 실제 파티 교대를 경험'), planned('tacticalCommunication','전술 전달','명령 전달과 이해'), planned('roleExecution','역할 수행','지정 역할 수행'),
    planned('offensiveSwitch','공격형 스위치','공격 교대 협력'), planned('defensiveSwitch','방어형 스위치','방어 교대 협력'), planned('allyProtection','아군 보호','위험한 아군 보호'), planned('supportTiming','지원 타이밍','지원 행동 시점'),
  ]},
  { id: 'social', name: '사회·교섭', abilities: [
    planned('eloquence','화술','의미 있는 NPC 대화 선택지'), planned('negotiation','협상','NPC 거래 조건'), planned('persuasion','설득','NPC 제안과 요청'), planned('empathy','공감','NPC의 감정과 요구 파악'),
    planned('rapport','친화력','관계 형성'), planned('informationBrokerage','정보 교섭','대화를 통한 정보 획득'), planned('deception','기만','NPC 상대 위장'), planned('mediation','갈등 조정','분쟁 중재'),
  ]},
  { id: 'survival', name: '성장·생존', abilities: [
    planned('learning','학습력','새로운 행동 학습'), planned('reflection','복기 능력','검증된 전투 경험의 분석'), planned('inquiry','탐구력','정보 연구'), planned('trainingHabit','훈련 습관','계획적 훈련'),
    planned('equipmentCare','장비 관리','장비 유지 관리'), planned('firstAid','응급처치','치료 지원'), planned('gathering','채집','필드 자원 확보'), planned('survivalKnowledge','생존 지식','환경별 위험 대응'),
  ]},
];
