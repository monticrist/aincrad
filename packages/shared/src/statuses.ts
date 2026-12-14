import type { AttributeKey, Attributes } from './attributes.ts';
import type { ActiveAbilityId } from './abilities.ts';

/** Public capacities; storage keys are retained for existing saves. */
export const STATUS_GROUPS = [
  {
    "id": "physical",
    "name": "신체",
    "ids": [
      "strength",
      "agility",
      "endurance",
      "reflex",
      "balance",
      "bodyControl"
    ]
  },
  {
    "id": "perception",
    "name": "감각",
    "ids": [
      "observation",
      "dynamicVision",
      "detection",
      "spatialAwareness",
      "distanceSense"
    ]
  },
  {
    "id": "cognition",
    "name": "정신·인지",
    "ids": [
      "judgment",
      "memory",
      "analysis",
      "anticipation",
      "intuition",
      "concentration",
      "composure",
      "adaptability"
    ]
  },
  {
    "id": "tactics",
    "name": "전술",
    "ids": [
      "timingSense",
      "restraint",
      "tacticalPlanning",
      "resourceManagement"
    ]
  },
  {
    "id": "social",
    "name": "사회·협동",
    "ids": [
      "leadership",
      "cooperation",
      "eloquence",
      "empathy",
      "persuasion"
    ]
  },
  {
    "id": "development",
    "name": "성장·관리",
    "ids": [
      "learning",
      "selfManagement"
    ]
  }
] as const;
export type StatusId = typeof STATUS_GROUPS[number]['ids'][number];
type StatusSource = { kind: 'attribute'; key: AttributeKey } | { kind: 'mastery'; key: ActiveAbilityId } | { kind: 'planned' };
export interface StatusDefinition { name: string; description: string; source: StatusSource }
export const STATUS_DEFINITIONS: Record<StatusId, StatusDefinition> = {
  strength: {"name":"근력","description":"무기 관성 제어; 장비 공격력 직접 보정 없음","source":{"kind":"attribute","key":"strength"}},
  agility: {"name":"민첩성","description":"행동 간격과 이동","source":{"kind":"attribute","key":"agility"}},
  endurance: {"name":"지구력","description":"최대 HP와 지속 활동","source":{"kind":"attribute","key":"endurance"}},
  reflex: {"name":"반사신경","description":"전조 대응과 패링·회피","source":{"kind":"attribute","key":"reaction"}},
  balance: {"name":"균형감각","description":"자세 유지와 방어 동작","source":{"kind":"attribute","key":"guarding"}},
  bodyControl: {"name":"신체 제어","description":"정밀한 움직임과 자세 전환","source":{"kind":"attribute","key":"evasion"}},
  observation: {"name":"관찰력","description":"대상 행동과 특징 관찰","source":{"kind":"attribute","key":"observation"}},
  dynamicVision: {"name":"동체시력","description":"움직이는 대상과 무기 궤적 추적","source":{"kind":"attribute","key":"accuracy"}},
  detection: {"name":"기척 감지","description":"접근 위협과 기습 발견","source":{"kind":"attribute","key":"detection"}},
  spatialAwareness: {"name":"공간 인지","description":"주변 공간과 범위 공격 대응","source":{"kind":"attribute","key":"spatialAwareness"}},
  distanceSense: {"name":"거리감","description":"접촉 거리 및 공격 간격 판단","source":{"kind":"attribute","key":"parrying"}},
  judgment: {"name":"판단력","description":"상황에 적절한 행동 결정","source":{"kind":"attribute","key":"judgment"}},
  memory: {"name":"기억력","description":"기존 지식 인출","source":{"kind":"mastery","key":"memory"}},
  analysis: {"name":"분석력","description":"관찰 정보 검증","source":{"kind":"mastery","key":"analysis"}},
  anticipation: {"name":"예측력","description":"공격 패턴 예상","source":{"kind":"attribute","key":"anticipation"}},
  intuition: {"name":"직감","description":"불확실한 위험 징후 감지","source":{"kind":"mastery","key":"intuition"}},
  concentration: {"name":"집중력","description":"방해 속 행동 집중","source":{"kind":"planned"}},
  composure: {"name":"침착성","description":"위기 중 수행 안정성","source":{"kind":"attribute","key":"composure"}},
  adaptability: {"name":"적응력","description":"약점에 맞춘 행동 조정","source":{"kind":"attribute","key":"adaptability"}},
  timingSense: {"name":"타이밍 감각","description":"기술 연결과 후속 행동 시점","source":{"kind":"attribute","key":"combination"}},
  restraint: {"name":"절제력","description":"위험한 자동 공격 보류","source":{"kind":"mastery","key":"attackRestraint"}},
  tacticalPlanning: {"name":"전술 설계","description":"조건부 복합 지휘 해금","source":{"kind":"mastery","key":"tacticalPlanning"}},
  resourceManagement: {"name":"자원 관리","description":"소모품 사용 효율","source":{"kind":"mastery","key":"resourceManagement"}},
  leadership: {"name":"통솔력","description":"동의된 파티 교대 명령 범위 확장","source":{"kind":"mastery","key":"leadership"}},
  cooperation: {"name":"협동","description":"아군 행동 조율","source":{"kind":"attribute","key":"cooperation"}},
  eloquence: {"name":"화술","description":"대화 방식과 선택지","source":{"kind":"planned"}},
  empathy: {"name":"공감","description":"타인의 감정과 의도 파악","source":{"kind":"planned"}},
  persuasion: {"name":"설득력","description":"제안 수용 유도","source":{"kind":"planned"}},
  learning: {"name":"학습력","description":"실제 기술 습득 효율","source":{"kind":"attribute","key":"skillExecution"}},
  selfManagement: {"name":"자기관리","description":"휴식과 회복 관리","source":{"kind":"attribute","key":"concealment"}},
};
export const STATUS_IDS: readonly StatusId[] = STATUS_GROUPS.flatMap<StatusId>(g => [...g.ids]);
/** Positive historic positioning points continue to contribute; new allocation uses spatial awareness. */
export function spatialRating(a: Attributes): number { return a.spatialAwareness + Math.max(0,a.positioning-8); }
