import type { StatusId } from './statuses.ts';
export type FeatureAction = 'short' | 'heavy' | 'basic' | 'hold' | 'guard' | 'parry' | 'evade' | 'variety' | 'switch' | 'cover';
export type FeatureDomain = 'combat' | 'cognition' | 'party' | 'exploration' | 'social';
export interface FeatureDefinition {
  name: string; domain: FeatureDomain; description: string;
  preferences: Partial<Record<FeatureAction, number>>;
  development: Partial<Record<StatusId, number>>;
}
const f = (name: string, domain: FeatureDomain, description: string, preferences: FeatureDefinition['preferences'], development: FeatureDefinition['development']): FeatureDefinition => ({name,domain,description,preferences,development});
/** Traits bias choices, never grant free damage or growth. Unimplemented preference channels are design data. */
export const FEATURES = {
  firstStrike: f("선제공격주의자", 'combat', "먼저 공격하여 주도권을 확보합니다.", {"short":3}, {"reflex":3,"agility":2,"bodyControl":1}),
  counterattacker: f("반격주의자", 'combat', "공격을 기다렸다가 짧은 기술로 대응합니다.", {"short":3,"hold":3}, {"anticipation":3,"reflex":2,"timingSense":1}),
  comboLover: f("연격 애호가", 'combat', "빠른 연속 기술을 선호합니다.", {"short":4}, {"timingSense":3,"bodyControl":2,"agility":1}),
  heavyHitter: f("일격주의자", 'combat', "강력한 일격을 선호합니다.", {"heavy":4}, {"strength":3,"concentration":2,"balance":1}),
  quickFinish: f("속전속결", 'combat', "전투를 빠르게 끝내려 합니다.", {"heavy":2,"short":2}, {"agility":3,"judgment":2,"timingSense":1}),
  ironWall: f("철벽주의자", 'combat', "안정적인 자세와 방어를 우선합니다.", {"hold":3,"guard":3}, {"balance":3,"bodyControl":2,"composure":1}),
  deflector: f("쳐내기 애호가", 'combat', "공격을 무기로 쳐내는 대응을 선호합니다.", {"parry":4,"short":1}, {"reflex":3,"dynamicVision":2,"distanceSense":1}),
  dancer: f("무희", 'combat', "받아내기보다 움직여 피하려 합니다.", {"evade":4,"short":1}, {"agility":3,"balance":2,"bodyControl":1}),
  duelist: f("결투광", 'combat', "강한 단일 적과 교전하려 합니다.", {"short":1,"heavy":1}, {"distanceSense":3,"concentration":2,"reflex":1}),
  gambler: f("승부사", 'combat', "허용된 위험 내에서 큰 이득을 추구합니다.", {"heavy":3}, {"judgment":3,"intuition":2,"composure":1}),
  opportunist: f("기회주의자", 'combat', "적이 빈틈을 드러낼 때 공격합니다.", {"hold":4,"short":2}, {"observation":3,"timingSense":2,"anticipation":1}),
  pressure: f("압박주의자", 'combat', "상대에게 정비할 기회를 주지 않으려 합니다.", {"short":3,"basic":2}, {"endurance":3,"agility":2,"timingSense":1}),
  analyst: f("분석주의자", 'cognition', "근거를 확보한 뒤 행동합니다.", {"hold":2}, {"analysis":3,"observation":2,"judgment":1}),
  empiricist: f("경험주의자", 'cognition', "실제 행동에서 새 사실을 알아냅니다.", {"short":1,"heavy":1}, {"adaptability":3,"learning":2,"observation":1}),
  intuitive: f("직관주의자", 'cognition', "불완전한 정보에도 빠르게 결정합니다.", {"short":2}, {"intuition":3,"judgment":2,"reflex":1}),
  perfectionist: f("완벽주의자", 'cognition', "익숙한 기술을 정교하게 반복합니다.", {"short":1}, {"concentration":3,"bodyControl":2,"learning":1}),
  researcher: f("탐구자", 'cognition', "새로운 정보를 적극적으로 찾습니다.", {}, {"learning":3,"analysis":2,"observation":1}),
  reviewer: f("복기주의자", 'cognition', "과거 성공과 실패를 검토합니다.", {}, {"memory":3,"analysis":2,"observation":1}),
  pragmatist: f("실용주의자", 'cognition', "검증된 효율적 행동을 우선합니다.", {"short":1,"hold":1}, {"judgment":3,"restraint":2,"adaptability":1}),
  unorthodox: f("변칙주의자", 'cognition', "같은 행동보다 다양한 대응을 선호합니다.", {"variety":3}, {"adaptability":3,"anticipation":2,"learning":1}),
  cautious: f("신중론자", 'cognition', "근거가 부족하면 위험한 행동을 보류합니다.", {"hold":3}, {"restraint":3,"observation":2,"judgment":1}),
  switchLover: f("스위치 애호가", 'party', "단독 공격보다 교대 공격을 선호합니다.", {"short":2,"switch":3}, {"cooperation":3,"timingSense":2,"reflex":1}),
  protector: f("수호자", 'party', "위험한 아군을 우선 보호합니다.", {"guard":2,"hold":2,"cover":3}, {"cooperation":3,"spatialAwareness":2,"balance":1}),
  commander: f("지휘관", 'party', "파티 행동을 계획하고 조율합니다.", {}, {"leadership":3,"tacticalPlanning":2,"cooperation":1}),
  loneWolf: f("독고다이", 'party', "타인에게 의존하지 않는 행동을 선호합니다.", {"basic":1}, {"selfManagement":3,"judgment":2,"adaptability":1}),
  selfless: f("희생정신", 'party', "안전 기준 내에서 아군의 손해를 줄이려 합니다.", {"cover":3}, {"cooperation":3,"composure":2,"endurance":1}),
  helper: f("조력자", 'party', "아군이 활약할 기회를 만듭니다.", {"hold":2,"cover":2}, {"cooperation":3,"observation":2,"judgment":1}),
  rival: f("경쟁자", 'party', "다른 모험가보다 나은 성과를 추구합니다.", {"heavy":1}, {"learning":3,"concentration":2,"agility":1}),
  loyal: f("충실한 가신", 'party', "리더의 전술적 지시를 우선합니다.", {}, {"cooperation":3,"restraint":2,"composure":1}),
  pioneer: f("개척자", 'exploration', "미탐사 지역에 접근하려 합니다.", {}, {"spatialAwareness":3,"intuition":2,"observation":1}),
  survivalist: f("생존주의자", 'exploration', "성과보다 안전한 귀환을 중시합니다.", {"hold":3,"evade":2}, {"selfManagement":3,"judgment":2,"restraint":1}),
  collector: f("수집가", 'exploration', "미확보 아이템과 정보를 추구합니다.", {}, {"observation":3,"resourceManagement":2,"learning":1}),
  tracker: f("추적자", 'exploration', "특정 목표를 지속해서 탐색합니다.", {}, {"observation":3,"concentration":2,"detection":1}),
  wanderer: f("방랑자", 'exploration', "다양한 지역을 방문하려 합니다.", {}, {"adaptability":3,"spatialAwareness":2,"agility":1}),
  frugal: f("절약주의자", 'exploration', "안전 기준 내에서 소모품을 아끼려 합니다.", {"hold":1}, {"resourceManagement":3,"restraint":2,"selfManagement":1}),
  prepared: f("준비주의자", 'exploration', "정보와 물자를 준비한 뒤 출발합니다.", {"hold":1}, {"tacticalPlanning":3,"selfManagement":2,"judgment":1}),
  adventurous: f("모험가", 'exploration', "익숙한 환경보다 새로운 경험을 선호합니다.", {"variety":2}, {"adaptability":3,"learning":2,"observation":1}),
  negotiator: f("협상가", 'social', "갈등에서 거래와 타협을 우선합니다.", {}, {"eloquence":3,"persuasion":2,"judgment":1}),
  socialite: f("사교가", 'social', "다른 모험가와 관계를 형성합니다.", {}, {"eloquence":3,"empathy":2,"cooperation":1}),
  broker: f("정보상", 'social', "인간관계에서 유용한 정보를 찾습니다.", {}, {"eloquence":3,"analysis":2,"observation":1}),
  leader: f("지도자", 'social', "다른 사람에게 방향을 제시합니다.", {}, {"leadership":3,"persuasion":2,"cooperation":1}),
  mediator: f("중재자", 'social', "대립하는 이해관계를 조율합니다.", {}, {"empathy":3,"judgment":2,"composure":1}),
  profitSeeker: f("이익주의자", 'social', "행동의 실질적인 보상을 중시합니다.", {}, {"resourceManagement":3,"analysis":2,"judgment":1}),
} as const satisfies Record<string, FeatureDefinition>;
export type FeatureId = keyof typeof FEATURES;
export const FEATURE_IDS: readonly FeatureId[] = Object.keys(FEATURES) as FeatureId[];
export const FEATURE_CONFLICTS: readonly (readonly [FeatureId, FeatureId])[] = [
 ['firstStrike','counterattacker'], ['firstStrike','opportunist'], ['heavyHitter','comboLover'], ['ironWall','dancer'], ['gambler','cautious'], ['gambler','survivalist'], ['loneWolf','switchLover'], ['loneWolf','protector'],
];

/** Sparse behavioral evidence lives with a character, not an account. */
export interface FeatureHistory {
  acquired: FeatureId[];
  evidence: Partial<Record<FeatureId,number>>;
  changes: { gained:FeatureId; replaced?:FeatureId }[];
}
