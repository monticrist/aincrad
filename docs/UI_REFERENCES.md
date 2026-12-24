# UI Reference Register

We study *specific screens* for interaction patterns. We do not copy layouts wholesale, artwork, icons, or assets.

Verification column: **Live** = inspected in a browser and notes taken this project; **Prior** = from the team's prior
familiarity, pending a live inspection pass (Playwright or game UI databases). Update rows when inspected.

| # | Source | Screen | Pattern we take | Where it applies | Verification |
|---|---|---|---|---|---|
| R01 | IdleMMO (web.idle-mmo.com) | Persistent current-activity strip | Always-visible current action + timer across pages | `ActivityBar` | Prior |
| R02 | Milky Way Idle | Action queue & skill panel | Current action with progress, compact skill XP rows | `ActivityPanel`, `SkillMasteryRow` | Prior |
| R03 | Melvor Idle | Left skill sidebar with levels | Grouped navigation rail with inline levels/badges | App shell rail | Prior |
| R04 | Melvor Idle | Combat area selection | Area list with monster preview + requirement lock reasons | `HuntingLocation` (M2) | Prior |
| R05 | Football Manager 2024 | Player profile attributes | 1-column-per-group attribute table, values coloured by band, no bars | `AttributeTable` | Prior |
| R06 | Football Manager 2024 | Tactics screen (team instructions by phase) | Instructions grouped by category, each toggle shows effect text | `TacticalDirective` (M4) | Prior |
| R07 | Football Manager 2024 | Match day touchline shouts / instructions | Change one category live without pausing | `RaidCommandPanel` (M5) | Prior |
| R08 | Football Manager 2024 | Match analysis / highlights | Event-linked replay with filters | Combat replay (M4) | Prior |
| R09 | Final Fantasy XII: The Zodiac Age | Gambit editor | Ordered condition → action rules, locked slots visible | Directive priority lists (M4) | Prior |
| R10 | Monster Hunter: World | Hunter's Notes | Monster facts revealed piece by piece by research level | `MonsterKnowledgeGrid` (M3) | Prior |
| R11 | Guild Wars 2 | World map exploration | Fog of war, discovered points distinct from unexplored area | `MapKnowledgeCell` (M3) | Prior |
| R12 | Slay the Spire | Card reward / map | Pick exactly one of three; branching visible choices | `LevelUpChoice` | Prior |
| R13 | EVE Online | Regional market | Buy/sell order books, history chart, quantity/price columns | Marketplace (M3) | Prior |
| R14 | Milky Way Idle | Marketplace | Simple accessible buy/sell order entry | Marketplace (M3) | Prior |
| R15 | gameuidatabase.com | Screen-type search (HUD, map, inventory) | Cross-game comparison per screen type | All | Prior |
| R16 | interfaceingame.com | Screen catalogue | Same as above | All | Prior |

## Page structure of idle games · 2026-12-24

Structure only; no artwork or interface asset is taken. Read as articles, reviews and wikis, not inspected live.

| Source | What we take |
|---|---|
| Melvor Idle ([overview](https://www.yekbot.com/game/melvor-idle/), [guide](https://wiki.melvoridle.com/w/Beginners_Guide)) | Places as tabs above equipment and numbers; a summary on return; the running fight stays visible on other pages |
| IdleMMO reviews ([App Store](https://apps.apple.com/app/idlemmo-online-idle-rpg/id6469646231), [GameBrain](https://gamebrain.co/game/idlemmo-online-idle-rpg), [IncrementalDB](https://www.incrementaldb.com/community/review/10481)) | A warning: players complain about digging through menus to equip something, so nothing sits deeper than two clicks |
| [Mind Studios on idle games](https://games.themindstudios.com/post/idle-clicker-game-design-and-monetization/) | Visits are short: one glance, one decision |
| [GCAP 2017 talk](https://gcap2017.sched.com/event/2961e59bb5e8bad84ff6c38cb3ed290c) | In a game of numbers the screen is the game |
| Bottom navigation ([Material](https://m1.material.io/components/bottom-navigation.html), [Smashing Magazine](https://smashingmagazine.com/2016/11/the-golden-rules-of-mobile-navigation-design), [Visa](https://design.visa.com/components/tab-bar/usage/)) | Three to five top-level places at the foot of a phone, a side menu on wide screens |

## 아인크라드 프론트엔드 레퍼런스 · 2026-12-13

**Live**는 브라우저에서 화면이나 동작을 직접 확인한 자료다. **Source**는 가이드, 장면 목록, 매뉴얼 또는 예제 문서에서 확인했다. 적용안은 이 프로젝트를 위한 제안이며 아래 링크의 이미지와 코드는 가져오지 않았다.

| # | 화면과 출처 | 확인할 부분 | AINCRAD 적용안 | 확인 |
|---|---|---|---|---|
| R17 | [애니 1기 1화](https://swordartonline.fandom.com/wiki/Category%3AS1E01_Screenshots) · [9화](https://swordartonline.fandom.com/wiki/Category%3AS1E09_Screenshots) 팬 아카이브 | 1화에서 `Kirito HP 1`, `Frenzy Boar Results`, 9화에서 `Dual Blades Stats` 검색 | 현황에서는 캐릭터와 장소가 보이게 두고, 사냥 결과는 종료 시점에만 별도 창으로 표시한다. | Source |
| R18 | [SAO UI Experiment](https://warrenuhrich.github.io/SAO-UI/) · 팬 데모 | PC에서 검은 여백을 아래로 드래그한 뒤 오른쪽 2번 선택. 흰 원형 버튼이 금색으로 바뀌고 초대창이 열린다. | `AppShell`은 아이콘 옆에 한글 메뉴명을 유지한다. `ConfirmDialog`는 수락·거절을 글자로 병기한다. 메뉴를 클릭이나 키보드로도 연다. | Live |
| R19 | [SAO HP Bar CSS](https://qwqcode.github.io/SAO-UI/SAO_HP_Bar_CSS.html) · 팬 데모 | 사선 끝의 게이지, 아래쪽의 현재 HP / 최대 HP와 레벨. 390px 폭에서는 화면 전체가 축소돼 숫자가 작다. | `HealthBar`에서 게이지 폭만 가변으로 두고 수치와 회복·이탈·귀환 기준선을 유지한다. `ActivityBar`의 현재 활동과 위험도는 좁은 화면에서 두 번째 줄로 보낸다. | Live |
| R20 | [할로우 리얼라이제이션 공식 스킬 트리](https://hr.sao-game.jp/system/extra/skill-tree/) · [슬랜트 화면](https://hr.sao-game.jp/images/system/extra/skill-tree/skill-tree-image-2.png) | 왼쪽 무기 계열과 숙련도, 가운데 습득 상태, 아래 선택 기술 정보가 구분된다. | `MasteryTables`에서 무기 스킬을 고르면 해당 소드 스킬과 다음 해금 조건을 표시한다. 연결선은 실제 선행 관계가 있을 때만 쓴다. | Live |
| R21 | [에코스 오브 아인크라드 공식 시스템](https://eoa.sao-game.jp/system/) | WEAPON 섹션의 무기 종류 전환과 숙련도 설명 | `SwordSkillSelect`에서 현재 선택한 무기 계열을 표시하고, 기술 선택과 단련 시작을 분리한다. 제공할 계열과 수치는 프로젝트 데이터에 따른다. | Source |
| R22 | [공식 무기 선택 화면](https://static.bandainamcoent.eu/high/sword-art-online/echoes-of-aincrad/03-news/EoA-Tutorial-Article/Menu_weapon_selection_chara_1.jpg) · [공식 파우치 화면](https://static.bandainamcoent.eu/high/sword-art-online/echoes-of-aincrad/03-news/EoA-Tutorial-Article/Pouch_Menu.jpg) · [가이드](https://www.bandainamcoent.com/news/echoes-of-aincrad-demo-guide) | 무기 선택과 소모품 배정 화면을 나란히 비교한다. | `EquipmentPage`와 `InventoryPage`에서 현재 장착과 선택 후보를 구분한다. 교체 전후 수치와 사냥 중 잠금 사유를 해당 슬롯에 붙인다. | Source |
| R23 | 할로우 리얼라이제이션 공식 매뉴얼 [메뉴 9쪽](https://sao-hr.channel.or.jp/pdf/saohr_ps4manual.pdf#page=9) · [장비 10쪽](https://sao-hr.channel.or.jp/pdf/saohr_ps4manual.pdf#page=10) · [스킬 24쪽](https://sao-hr.channel.or.jp/pdf/saohr_ps4manual.pdf#page=24) | 메뉴에서 장비와 스킬로 이동할 때 캐릭터 상태와 선택 정보가 어디에 남는지 비교한다. | `CharacterPage`에서 장비·숙련으로 이동해도 캐릭터와 현재 활동을 상단에 유지한다. | Source |
| R24 | [에코스 오브 아인크라드 공식 탐험 가이드](https://www.bandainamcoent.com/news/echoes-of-aincrad-a-guide-to-aincrad) | 지도에서 안전 지대와 이동 지점을 구별하는 방법 | `WorldMapPage`에서 현재 위치와 선택한 사냥터를 구분한다. `HuntingLocation`에 알려진 위험도와 진입 조건을 붙인다. | Source |
| R25 | [인테그럴 팩터 CBT 화면 · 전격 온라인](https://dengekionline.com/elem/000/001/610/1610464/) | 터치 메뉴와 장비 세트 전환 단축 조작 | 모바일에서는 자주 쓰는 단련·사냥 진입을 짧게 유지한다. 전투 중 조작은 기존 방침과 파티 지시 단위로 한정한다. | Source |
| R26 | [Football Manager 공식 선수 프로필 사례](https://www.footballmanager.com/the-dugout/dominate-dual-strikers-fm26) · FM26 | 신체·기술·정신 능력치를 구분해 읽는 사례. R05의 FM24와 다른 버전이다. | `FamiliarityTable`은 내 무기 이해·상대 무기 이해·공격 방식 이해를 세 그룹으로 유지한다. 같은 열에 1~20 수치를 맞추고 선택한 행의 관찰 횟수와 효과를 펼친다. | Source |
| R27 | [W3C 탭 조작 예제](https://www.w3.org/WAI/ARIA/apg/patterns/tabs/examples/tabs-manual/) · [shadcn/ui 반응형 대화창](https://ui.shadcn.com/docs/components/radix/drawer#responsive-dialog) | 키보드 초점과 선택 구분, PC 대화창과 모바일 하단 창 전환 | 무기 탭 이동은 방향키, 선택은 Enter 또는 Space로 지원한다. 상세 창을 닫으면 선택한 기술 행으로 초점을 돌린다. | Source |

### 먼저 비교할 화면 · 한손검 단련

1. **PC**에서 상단에 현재 활동과 HP를 남긴다. 왼쪽에서 한손검을 선택하면 숙련도(0~1000)와 다음 해금 조건이 보인다. 가운데에서 슬랜트를 고르면 오른쪽에 개별 숙련(1~20), 사용 횟수, 발동·후딜과 ‘슬랜트 단련’ 버튼이 나타난다.
2. **390 × 844**에서는 계열과 기술 목록을 한 열로 쌓는다. 슬랜트를 누르면 상세 정보와 같은 단련 버튼을 하단 창에 표시한다. 닫을 때 목록 위치와 선택을 유지한다.
3. **시각적 구분**은 선택한 원형 버튼과 열린 창의 제목에 한정해 밝은 황금색으로 표시한다. 위험 상태는 별도 아이콘과 문구로 구별한다. 무기 이해도는 능력치에서 따로 확인한다.

## 프로젝트 전용 그림

`apps/web/public/skyreach.jpg`와 `apps/web/public/traveler.png`는 이번 화면용으로 생성한 배경과 공용 초상이다. 초상은 장비 외형이나 캐릭터 설정을 나타내지 않는다.
`apps/web/public/ruin-kobold-sentinel.png`도 이 게임을 위해 생성한 그림이다 (파일 안의 제작 정보: gpt-image, 2026-12-19). 원작이나 다른 게임의 그림을 옮기지 않았다.

## Third-party assets in use
| Asset | License | Attribution location |
|---|---|---|
| Pretendard | SIL OFL 1.1 | `apps/web/public/licenses/` (bundled via npm `pretendard`) |
| Noto Serif KR | SIL OFL 1.1 | via `@fontsource/noto-serif-kr` |
| Lucide icons | ISC | via `lucide-react` |
