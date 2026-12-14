# SAO Rising — Combat Motion Patch

## 적용 방법
원본 `SAO_rising` 프로젝트 루트에 이 ZIP의 내용물을 압축 해제합니다.
`apps`, `tests`, `.claude` 폴더가 기존 프로젝트와 병합되도록 하고, 동일한 파일은 덮어씁니다.
기존 .env, 서버 데이터베이스, Git 기록, node_modules는 이 패치에 포함하지 않으며 변경하지 않습니다.

개발 서버에서 확인: `npm run dev`
기존 배포용 dist를 사용하는 경우: `npm run build` 후 기존 방식으로 재시작.
새 의존성은 없습니다.

## 변경
- HuntingStage.tsx: 기록 기반 선행 돌진, 정확한 이벤트 시점 hit-stop, 스위치 구간 슬로모션, 실제 진형 위치, 방향성 잔상, 반동.
- combatMotion.ts: 모션/진형/재생 시계의 순수 계산 모듈.
- fieldScene.ts: 무기 스윙과 이동 분리, 점프/착지/그림자, 피격 몸체 변형.
- tests/combat-motion.test.mjs: Node 내장 테스트 9개.
- .claude/skills/aincrad-combat-motion/SKILL.md: 향후 개발용 모션 규칙 및 점검 기준.

## 검증
- 원본에 포함된 TypeScript와 타입 의존성을 별도 검증 디렉터리에 복원하여 웹 workspace typecheck 통과.
- Node v22.16.0: `node --experimental-strip-types --test tests/combat-motion.test.mjs` — 9/9 통과.
- 실제 로그인 및 파티 사냥의 브라우저 영상 검증, production build, 전체 통합 테스트는 수행하지 않음.
- 원본 서버/게임 엔진, API, 전투 수치 및 판정 로직은 수정하지 않음.
- 적용 범위: 사냥 화면 HuntingStage. 별도 레이드/전술 리플레이 TacticalBattlefield는 변경하지 않음.
- Switch는 실제 서버 이벤트가 있을 때만 실행. 기본 표시 진형은 0,3,1,4,2,5,6 순으로 전후열을 배치.
  두 유닛이 같은 열에 있었던 경우에도 서버에서 지정한 두 유닛의 표시 위치를 교환.
  650ms 내 실제 후속 공격이 없으면 공격을 만들어내지 않고 교대만 표시.
