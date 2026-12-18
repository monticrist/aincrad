# Illfang — rig prototype v0.1

실제 GLB 2종과 애니메이션 검수용 HTML입니다. 기존 게임에 아직 연결되지 않았습니다.

- `illfang_axe.glb`: 오른손 도끼/왼손 방패. 8,836 triangles, 18 joints.
- `illfang_spear.glb`: 양손 창. 8,724 triangles, 18 joints. 양손의 창 그립을 따라가는 IK 계산 결과를 30Hz 키프레임에 굽습니다.
- `illfang_viewer.html`: 두 GLB 내장, WebGL2 직접 렌더, 페이즈/클립/재생속도/시점 제어. 자동 브라우저 시험은 시간 초과되어 실제 브라우저 동작 미검증.
- `build_illfang.py`: 절차적 메시/스킨/모션 원본 생성기 (Python, numpy, scipy, Pillow).
- `preview_*.png`: 동일 모델 메시를 CPU로 투영한 정지 검수 이미지.

## 좌표/스킨
Y-up, +Z forward, 단위 m. Root는 제자리이며 기존 엔진이 실제 위치와 방향을 제어합니다. 스킨은 18개 관절에 부위별 단일 본 가중치를 부여한 초기 모델로, 수작업 유연한 웨이트 페인팅은 아직 없습니다. 두 페이즈는 같은 관절 이름과 계층을 가진 별도 GLB입니다. 몸체/무기는 재질별 메시로 묶여 있어 무기 탈착 전환 시 두 GLB를 교체하거나 제작기를 수정하여 무기 메시를 분리해야 합니다.

## Animation clips
| phase | clip | seconds |
|---|---|---:|
| axe | axe_idle | 1.3 |
| axe | axe_walk | 1.0 |
| axe | axe_stagger | 1.1 |
| axe | axe_cleave | 2.6 |
| axe | axe_overhead | 2.45 |
| axe | axe_spin | 3.1 |
| spear | spear_idle | 1.3 |
| spear | spear_walk | 1.0 |
| spear | spear_stagger | 1.1 |
| spear | spear_thrust | 1.75 |
| spear | spear_charge | 1.5 |
| spear | spear_flurry | 2.1 |

## AINCRAD integration
Keep authoritative combat positions, facing, hit order and timing. Use a boss-specific renderer in apps/web/src/components/game/stage/painter.ts, with camera projection matching projection.ts. Adapt observable phase/attack events via motionScript.ts and sampler.ts; seek clips by replay time rather than freely advancing an independent clock. Map axe_cleave/overhead/spin to existing attack patterns. Spear phase is new gameplay; its attacks must be authored and versioned in engine data separately. Do not infer hitboxes from the prototype weapon mesh or let visual animation change combat outcomes. Match weapon contact to shared trajectory; current clips are provisional visual motions, not validated against authoritative contact timing. Implement depth-ordered compositing with existing canvas figures. Keep the current renderer as fallback.

## Validation
Both GLBs were loaded by trimesh; custom checks passed for GLB header/length, finite vertex positions, joint index bounds, normalized skin weights and quaternion rotations, monotonically increasing animation times and matching sample counts. No actual raid integration or visual contact-sync test has been performed. Blender was unavailable, so the rig was generated programmatically; no .blend file is supplied. The optional browser viewer's headless Chromium run timed out.
