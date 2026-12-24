# 확인에 쓴 도구

2026-12-24의 [이어받기 문서](../../../HANDOFF_2026-12-24.md)에 나오는 숫자를 다시 만드는 스크립트다. 게임이나 테스트가 쓰지 않으며, 이어받기가 끝나면 지워도 된다.
모두 저장소의 맨 위에서 돌린다. 새 사냥에 서버가 주는 규칙(`liveState`)으로 잰다.

| 도구 | 하는 일 |
|---|---|
| `trait-hold.mjs` | 적의 공격을 보면 기다리는 특성: 새 캐릭터 가운데 몇이나 그런지, 사냥할수록 얼마나 느는지, 얼마나 덜 버는지 |
| `waits.mjs` | 첫 기술 앞의 대기 칸을 0~5로 바꿔 종마다 견준다 |
| `waits-by-species.mjs` | 1층의 모든 종에서, 화면의 단추가 알려 주는 칸 수가 정말 가장 좋은지 |
| `aptitude-part.mjs` | `weapon-aptitude.mjs`를 무기 하나씩 나눠 돌린다 |
| `floor1-tables/` | 1층 문서의 표를 한 번에 다시 잰다 |

```bash
node --import tsx docs/handoff/2026-12-24/tools/trait-hold.mjs share
node --import tsx docs/handoff/2026-12-24/tools/trait-hold.mjs field ruins 150                     # west, forest, ruins
node --import tsx docs/handoff/2026-12-24/tools/trait-hold.mjs grown f1-west-field 0 40 12         # 사냥터, 첫 번호, 몇 명, 몇 시간 [none|aggressive]
node --import tsx docs/handoff/2026-12-24/tools/waits.mjs 300 frenzyBoar,ruinKoboldTrooper new 0,1,2,3 # 종의 id, 규칙(old, new), 대기 칸
node --import tsx docs/handoff/2026-12-24/tools/waits-by-species.mjs 300 0 6                       # 여섯으로 나눈 것 가운데 첫째
node --import tsx docs/handoff/2026-12-24/tools/aptitude-part.mjs oneHandedSword 24 data/aptitude.json
```

## 1층의 표를 다시 잴 때

`packages/game-data/src/monsters.ts`의 1층 몬스터, 사냥 규칙, 스트레스와 야영을 고치면 `docs/FIRST_FLOOR_FIELD.md`와 `docs/QUESTS.md`의 표를 다시 재야 한다.
끝난 칸은 건너뛰므로 멈췄다가 이어서 돌려도 된다. 처리기가 88 % 넘게 차 있으면 새 칸을 띄우지 않는다. 다른 시험이 함께 돌면 `--max 2`로 돌린다.

```bash
K=docs/handoff/2026-12-24/tools/floor1-tables
node $K/measure.mjs data/floor1 ground traits --max 10   # 결과는 data/floor1 (git이 무시한다)
node $K/tables.mjs data/floor1 ground traits             # 문서에 그대로 옮길 수 있는 행
```

| 묶음 | 칸 | 쓰이는 곳 |
|---|---:|---|
| `ground` | 36 | `docs/FIRST_FLOOR_FIELD.md` 사냥터 표, `docs/MILESTONES.md` 「Survival in the field」 |
| `traits` | 36 | 그 표 아래 타고난 특성 문장 |
| `away` | 24 | 5분마다 정산할 때와 15초마다 정산할 때의 차이 |
| `two` | 12 | `docs/MILESTONES.md`의 둘이 갈 때 |
| `gate` | 1 | 시작의 도시만 아는 셋이 미궁 외곽까지 갈 때 |
| `night` | 23 | 「하룻밤」 표와 미궁의 여섯 |
| `rests` | 4 | 「쉬는 기준」 표, `docs/GAME_DESIGN.md` 5.1.0a의 90 % 문장 |
| `towns` | 6 | 「마을을 찾는 데 걸리는 시간」 |
| `species` | 1 | 종 하나씩의 세기 (`monsters.ts`의 주석과 견줄 때) |
| `life` | 3 | `docs/LIFE_SKILLS.md`의 하룻밤 표 (둘째 행은 `night`의 `wind-grassland.lv5`) |
| `stories` | 32 | `docs/QUESTS.md` 7절의 이야기 표 |
| `duels` | 6 | 같은 절의 이름 있는 괴물 표 |
| `scout` | 6 | 정보수집으로 나가면 더 안전하다는 문장 |
| `levels` | 18 | 기준에 못 미치는 이야기를 한 단계, 세 단계 위에서 |
| `grown` | 13 | 이야기를 실제 캐릭터에 가까운 사냥꾼으로 |
| `grownUp` | 8 | 같은 사냥꾼으로 세 단계 위에서 (「돌아온 한 사람」은 두 단계) |
| `grownDuels` | 3 | 이름 있는 괴물을 같은 사냥꾼이 혼자 만날 때 |
| `spare` | 8 | `docs/QUESTS.md` 3절(죽이지 말아야 할 것), 특정 종 피하기 |
| `tech` | 30 | `docs/MILESTONES.md`의 소드 스킬 비교 |

- 측정용 사냥꾼에게는 실제 캐릭터의 타고난 특성과 레벨마다 고르는 성장이 없다. 둘을 넣은 값은 사냥터가 `traits`, 이야기가 `grown`과 `grownUp`이다.
- `var/`의 네 파일은 저장소의 `ground-trials`, `endurance-trials`, `species-trials`, `story-trials`를 조금 늘린 것이다. 원래 스크립트를 고치면 함께 고친다.
- `extra.mjs <결과 폴더>`는 문서가 문장으로만 전하는 값을 찍는다. 첫 표의 「A48 이전」 칸은 그때의 코드로 잰 결과가 있어야 채워진다.
- 의뢰의 표(`docs/QUESTS.md` 8절)는 저장소의 `scripts/story-trials.mjs`를 `ERRANDS`로 돌려 잰다.
