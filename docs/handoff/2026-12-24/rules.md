# 사용자가 정한 것과 일하는 방식

이어받는 Claude가 읽는 문서다. 2026-12-24까지 사용자가 말한 것 가운데 다른 문서만 보고는 놓치기 쉬운 것을 모았다. 전체 상황은
[HANDOFF_2026-12-24.md](../../HANDOFF_2026-12-24.md)에, 방향과 그 이유는 [memory/](memory/)의 메모에 있다.

## 답과 보고

- 한국어로 답한다. 일하는 동안에도 짧게 상황을 알린다.
- 확인하지 않은 것을 됐다고 하지 않는다. 배포는 실제로 확인한 뒤에만 됐다고 한다.
- 사용자가 스스로 정할 일은 근거와 권하는 안을 붙여 한 번 묻는다. 이미 지나친 물음은 다시 꺼내지 않는다(2층 보스를 만들지, 커밋을 GitHub에 올릴지).
- 예전에 바탕화면에 있던 다른 SAO 게임은 이 게임의 재료가 아니다. 꺼내지 않는다.

## 게임의 방향

- 여럿이 함께 탑을 오르는 방치형 MMO다. 플레이어는 자기가 있을 층을 고르고 거기서 사냥이나 레이드를 한다. 겨루는 것은 어느 레이드가 층을 돌파했는가뿐이다.
  개인 점수, 순위, 첫 발견 기록은 만들지 않는다.
- 쓰러진 층 보스에는 다시 도전할 수 없다. 레이드는 동시에 들어가지 않고 시각을 예약한다. 남는 것은 라스트 어택과 파티장들의 이름이다.
- 레이드의 세기는 8파티 48명으로 잰다. 한 파티로 이기지 못하는 것이 정상이다.
- 고용 동료는 플레이어가 자란다고 해서 직접 강해지지 않는다. 동료 한 명이 아는 것은 파티 모두에게 통한다.
- 사냥의 한계는 스트레스다. 회복 수단은 포션과 휴식이고, 회복 크리스털은 넣지 않는다. 쉬는 기준을 높게 잡으면 시간이 들어 손해여야 한다.
- **플레이어가 정한 설정은 그대로 지킨다.** 다른 규칙이 앞설 때는 화면에서 알린다.
- 사냥은 모두 사냥 버튼 하나로 시작한다.

## 사용자가 글로 준 제약 (원문)

- "Keep secrets in environment variables. Never commit OAuth secrets, database credentials, session signing keys, or production tokens to GitHub. Provide `.env.example` containing placeholder values only."
- "Verify domain ownership and current DNS configuration before connecting or modifying it. Do not overwrite an existing production service without explicit approval."
- "Do not claim successful production deployment unless it has actually been completed and verified."
- "Never send hidden authoritative monster data to the client."
- "Do not reveal undiscovered information through hidden tooltips, DOM attributes, client-side payloads, or predictable names."
- "Do not import copyrighted illustrations, game assets, or extensive novel text without appropriate authorization." "Do not copy copyrighted interface assets or artwork directly."
- "Do not fabricate canonical details for undocumented floors."
- 전투와 보스: "Do not restore hidden enemy timing information or silently compensate with numerical buffs." "Preserve historical replay compatibility."
  "Do not introduce artificial proximity-based damage penalties." "Do not compensate for excessive damage by introducing instant healing or guaranteed recovery."
  "Avoid mandatory clock-based switching." "Do not hardcode these probabilities." "Do not blindly substitute these coefficients without measuring actual HP loss."
  "Do not implement a universal minimum separation distance or an arbitrary attacker-count cap." "Do not allow Illfang to ignore attack cooldowns, committed facing,
  or recovery rules." "Do not grant the boss access to hidden future player movements."
- 소드 스킬과 여럿의 공격(combat-1.8)에서 하지 말 것: 정해진 연출을 박아 넣기, 동시나 차례 공격을 강제하기, 자리 수를 고정하기, 모든 기술에 같은 간격 주기, 불가능한
  공격을 허용하기, AI에게 앞일을 알려 주기, 취소로 재사용 시간을 되돌리기, 파티 배치를 무시하기, 피해 계산을 하나 더 만들기, 옛 재생을 바꾸기.

## 코드에서 지킬 것

- 엔진(`packages/game-engine`)은 순수하고 결정적이다. 입출력, 시계, `Math.random`을 쓰지 않고, 정산을 어떻게 나누든 결과가 같아야 한다. 판정은 서버가 한다.
- 이미 시작한 사냥이나 지난 전투의 결과를 바꾸는 수정에는 새 규칙 버전이 필요하다. 확인: `node --import tsx scripts/flow-fingerprint.mjs --check`.
- 균형 수치는 `packages/game-data/src/balance.ts`에만 둔다.
- 사냥을 재거나 시험할 때는 서버의 규칙(`liveState()`)과 진짜 사냥터(`HUNTING_AREAS`)를 쓴다. `makeState()`는 옛 규칙으로 돈다.
- 웹은 `@aincrad/game-data/public`과 엔진의 `/public`만 가져온다. 이야기, 의뢰, 길, 층과 마을, 사냥터, 몬스터의 자료는 서버만 안다
  (`apps/server/test/client-boundary.test.ts`가 지킨다).
- 원작에 관한 주장과 새로 만든 규칙은 `docs/CANON_REFERENCES.md`에 적는다. A49와 C32까지 썼다. 확인하지 못한 것은 상태 R로 둔다. 원작의 인물은 콘텐츠에 넣지 않는다.
- 테스트가 확인하는 내용을 낮춰서 통과시키지 않는다.

## GitHub와 배포

- 저장소는 **공개**다. 이름, 이메일, 비밀 값, 내 컴퓨터의 경로를 올리지 않는다.
- `render`에 올리면 사람들이 하고 있는 게임에 저절로 배포된다. 사용자가 하라고 할 때만 올린다.
- `main`에는 올리지 않고, 강제 푸시를 하지 않으며, 관계없는 브랜치를 합치지 않는다.
- `.env`, `.claude/launch.json`의 변경, 시험 결과물은 커밋하지 않는다.
- 커밋 메시지는 `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`로 끝낸다.
- 게임이 돌아가는 주소에는 계정을 만들지 않고, `production-check.mjs --play`를 그쪽으로 돌리지 않는다. 유료 결제와 외부 계정은 사용자가 직접 한다.
- 위키 가운데 Fandom, 아트위키, 나무위키, 니코니코, Melvor 위키는 자동으로 읽는 것을 막는다. 다시 시도하지 않는다.
