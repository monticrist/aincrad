import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { references, WEAPON_TYPES, type WeaponType } from '@aincrad/shared';
import { Button } from '../../components/ui/Button.tsx';
import { Plate } from '../../components/ui/Plate.tsx';
import {
  adaptStageView,
  compileChoreography,
  createPresentationClock,
  DEFAULT_MOTION_ATTRIBUTES,
  MASTERY_PRESETS,
  stepPresentationClock,
  SWORD_SKILL_CATALOG,
  WEAPON_PROFILES,
  type ChoreographyFrame,
  type MasteryPreset,
  type MotionAttributes,
  type MotionPhase,
  type QualityTier,
} from '../../choreography/index.ts';
import { ChoreographyCanvas } from './ChoreographyCanvas.tsx';
import {
  buildScenarioFixture,
  CHOREOGRAPHY_SCENARIOS,
  ENEMY_PRESETS,
  SCENARIO_CATALOG,
  type ChoreographyScenarioId,
} from './fixtures.ts';
import './choreography-lab.css';

const FRAME_MS = 1000 / 60;

const ATTR_LABELS: { key: keyof MotionAttributes; label: string; desc: string }[] = [
  { key: 'strength', label: '근력 (STR)', desc: '중량 가속 · 자세 안정 · 반동 저항' },
  { key: 'agility', label: '민첩 (AGI)', desc: '대시 가속 · 백스텝 · 착지 효율' },
  { key: 'reaction', label: '반응 (REA)', desc: '방어 반응 전환' },
  { key: 'skillExecution', label: '기술 습득력 (SKL)', desc: '준비 정밀도 · 실행 효율' },
  { key: 'combination', label: '연계 (CMB)', desc: '연속 타격 간 군더더기 축소' },
  { key: 'cooperation', label: '협동 (COP)', desc: '스위치 교차 동기화' },
];

const QUALITY_LABELS: { tier: QualityTier; label: string }[] = [
  { tier: 'primary', label: '주 전투 (Primary)' },
  { tier: 'nearby', label: '근접 주변 (Nearby)' },
  { tier: 'distant', label: '원거리 (Distant)' },
  { tier: 'background', label: '배경/비활성 (Background)' },
];

const PHASE_LABELS: Record<MotionPhase, string> = {
  ready: '준비 태세',
  anticipation: '예비 동작',
  weaponPrep: '무기 준비',
  activation: '발동',
  acceleration: '가속',
  approach: '접근 돌진',
  strike: '타격',
  impact: '접촉',
  hitStop: '히트스톱',
  followThrough: '팔로우스루',
  recovery: '후딜레이',
  retreat: '공중 이탈',
  landing: '착지',
  transition: '자세 전환',
};

export default function ChoreographyLab() {
  const [scenario, setScenario] = useState<ChoreographyScenarioId>('prep_hit_delay');
  const [weapon, setWeapon] = useState<WeaponType>('oneHandedSword');
  const [skillId, setSkillId] = useState<string>('vertical');
  const [enemyId, setEnemyId] = useState<string>('frenzyBoar');

  const [attributes, setAttributes] = useState<MotionAttributes>({ ...DEFAULT_MOTION_ATTRIBUTES });
  const [mastery, setMastery] = useState<MasteryPreset>('adept');

  // Side-by-Side Comparison Profile B
  const [compareMode, setCompareMode] = useState<boolean>(false);
  const [weaponB, setWeaponB] = useState<WeaponType>('oneHandedSword');
  const [masteryB, setMasteryB] = useState<MasteryPreset>('master');
  const [attributesB, setAttributesB] = useState<MotionAttributes>({
    strength: 16,
    agility: 16,
    reaction: 15,
    skillExecution: 17,
    combination: 16,
    cooperation: 16,
  });

  // Playback & Render Controls
  const [playing, setPlaying] = useState<boolean>(true);
  const [speed, setSpeed] = useState<number>(1);
  const [loop, setLoop] = useState<boolean>(true);
  const [vfxEnabled, setVfxEnabled] = useState<boolean>(true);
  const [showDebugOverlay, setShowDebugOverlay] = useState<boolean>(true);
  const [qualityTier, setQualityTier] = useState<QualityTier>('primary');
  const [reducedMotion, setReducedMotion] = useState<boolean>(() =>
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );

  // Clock & Live Telemetry
  const clockRef = useRef(createPresentationClock(0));
  const [simTimeMs, setSimTimeMs] = useState<number>(0);
  const [presentationTimeMs, setPresentationTimeMs] = useState<number>(0);
  const [frameA, setFrameA] = useState<ChoreographyFrame | null>(null);
  const [frameCostMs, setFrameCostMs] = useState<number>(0);

  const availableSkills = useMemo(() => {
    const all = Object.values(SWORD_SKILL_CATALOG);
    const matching = all.filter((s) => s.weapon === weapon);
    return matching.length ? matching : all;
  }, [weapon]);

  // Keep skill selection valid when switching weapons
  const activeSkillId = useMemo(() => {
    if (availableSkills.some((s) => s.skillId === skillId)) return skillId;
    return availableSkills[0]?.skillId ?? 'slant';
  }, [availableSkills, skillId]);

  const activeSkillDef = SWORD_SKILL_CATALOG[activeSkillId] ?? SWORD_SKILL_CATALOG.slant!;

  const stagePacket = useMemo(
    () =>
      buildScenarioFixture(scenario, {
        weapon,
        skillId: activeSkillId,
        skillNameKo: activeSkillDef.nameKo,
        enemyId,
      }),
    [scenario, weapon, activeSkillId, activeSkillDef.nameKo, enemyId],
  );

  const encounter = useMemo(() => adaptStageView(stagePacket, 0), [stagePacket]);

  const compiledA = useMemo(
    () =>
      compileChoreography(encounter, {
        weaponOverride: weapon,
        skillOverrideId: activeSkillId,
        attributes,
        mastery,
      }),
    [encounter, weapon, activeSkillId, attributes, mastery],
  );

  const compiledB = useMemo(
    () =>
      compileChoreography(encounter, {
        weaponOverride: weaponB,
        skillOverrideId:
          SWORD_SKILL_CATALOG[activeSkillId]?.weapon === weaponB
            ? activeSkillId
            : Object.values(SWORD_SKILL_CATALOG).find((s) => s.weapon === weaponB)?.skillId ?? activeSkillId,
        attributes: attributesB,
        mastery: masteryB,
      }),
    [encounter, weaponB, activeSkillId, attributesB, masteryB],
  );

  const durationMs = compiledA.durationMs;

  const seekTo = useCallback(
    (ms: number) => {
      const clamped = Math.max(0, Math.min(durationMs, ms));
      clockRef.current = createPresentationClock(clamped);
      setSimTimeMs(clamped);
      setPresentationTimeMs(clamped);
    },
    [durationMs],
  );

  const handleScenarioChange = (next: ChoreographyScenarioId) => {
    setScenario(next);
    const meta = SCENARIO_CATALOG[next];
    if (meta.defaultSkillId && SWORD_SKILL_CATALOG[meta.defaultSkillId]) {
      const def = SWORD_SKILL_CATALOG[meta.defaultSkillId]!;
      setWeapon(def.weapon);
      setSkillId(def.skillId);
    }
    if (meta.suggestCompare) {
      setCompareMode(true);
      setMastery('novice');
      setAttributes({ strength: 6, agility: 6, reaction: 6, skillExecution: 5, combination: 6, cooperation: 6 });
      setMasteryB('master');
      setAttributesB({ strength: 17, agility: 17, reaction: 16, skillExecution: 18, combination: 17, cooperation: 17 });
    }
    clockRef.current = createPresentationClock(0);
    setSimTimeMs(0);
    setPresentationTimeMs(0);
    setPlaying(true);
  };

  // Playback loop (presentation-only time dilation; simulation timestamps never mutated)
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = now - last;
      last = now;
      const next = stepPresentationClock(
        clockRef.current,
        dt,
        speed,
        durationMs,
        compiledA.beats,
        reducedMotion,
        loop,
      );
      clockRef.current = next;
      setSimTimeMs(next.simTimeMs);
      setPresentationTimeMs(next.presentationTimeMs);
      if (!loop && next.simTimeMs >= durationMs) {
        setPlaying(false);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed, durationMs, compiledA.beats, reducedMotion, loop]);

  const onFrameA = useCallback((frame: ChoreographyFrame, costMs: number) => {
    setFrameA(frame);
    setFrameCostMs(costMs);
  }, []);

  const stepFrame = (dir: -1 | 1) => {
    setPlaying(false);
    seekTo(clockRef.current.simTimeMs + dir * FRAME_MS);
  };

  const trackActorIndices = useMemo(() => {
    const ids = encounter.hunters.map((h) => ({ id: h.actorIndex, label: h.name }));
    ids.push({ id: -1, label: encounter.enemy.name });
    return ids;
  }, [encounter]);

  return (
    <main className="clab">
      <header className="clab-header">
        <div>
          <h1>AINCRAD Combat Choreography Lab</h1>
          <p className="clab-sub">
            개발 전용 격리 실험실 · 서버 권위 타임스탬프 불변 · 조합형 포즈 전환 및 시각 검증
          </p>
        </div>
        <div className="clab-header-selectors">
          <label>
            시나리오
            <select
              aria-label="시나리오"
              value={scenario}
              onChange={(e) => handleScenarioChange(e.target.value as ChoreographyScenarioId)}
            >
              {CHOREOGRAPHY_SCENARIOS.map((id) => (
                <option key={id} value={id}>
                  {SCENARIO_CATALOG[id].nameKo}
                </option>
              ))}
            </select>
          </label>
          <label>
            무기
            <select
              aria-label="무기"
              value={weapon}
              onChange={(e) => setWeapon(e.target.value as WeaponType)}
            >
              {WEAPON_TYPES.map((w) => (
                <option key={w} value={w}>
                  {WEAPON_PROFILES[w].nameKo}
                </option>
              ))}
            </select>
          </label>
          <label>
            소드 스킬
            <select
              aria-label="소드 스킬"
              value={activeSkillId}
              onChange={(e) => setSkillId(e.target.value)}
            >
              {availableSkills.map((s) => (
                <option key={s.skillId} value={s.skillId}>
                  {s.nameKo} ({s.supportedHits}타)
                </option>
              ))}
            </select>
          </label>
          <label>
            적 몬스터
            <select
              aria-label="적 몬스터"
              value={enemyId}
              onChange={(e) => setEnemyId(e.target.value)}
            >
              {ENEMY_PRESETS.map((en) => (
                <option key={en.id} value={en.id}>
                  {en.nameKo}
                </option>
              ))}
            </select>
          </label>
        </div>
      </header>

      <div className="clab-layout">
        <section className="clab-main">
          <Plate
            title={SCENARIO_CATALOG[scenario].nameKo}
            meta={
              <span className="num">
                {Math.round(simTimeMs)} / {Math.round(durationMs)} ms ·{' '}
                {frameA ? `${frameA.timeScale.toFixed(2)}×` : '1.00×'}
              </span>
            }
          >
            <p className="clab-scenario-desc">{SCENARIO_CATALOG[scenario].summaryKo}</p>

            <div className={compareMode ? 'clab-stage-pair' : 'clab-stage-single'}>
              <ChoreographyCanvas
                compiled={compiledA}
                simTimeMs={simTimeMs}
                presentationTimeMs={presentationTimeMs}
                vfxEnabled={vfxEnabled}
                showDebugOverlay={showDebugOverlay}
                qualityTier={qualityTier}
                reducedMotion={reducedMotion}
                badge={compareMode ? `프로필 A · ${WEAPON_PROFILES[weapon].nameKo} · ${MASTERY_PRESETS[mastery].nameKo}` : undefined}
                onFrameEvaluated={onFrameA}
              />
              {compareMode && (
                <ChoreographyCanvas
                  compiled={compiledB}
                  simTimeMs={simTimeMs}
                  presentationTimeMs={presentationTimeMs}
                  vfxEnabled={vfxEnabled}
                  showDebugOverlay={showDebugOverlay}
                  qualityTier={qualityTier}
                  reducedMotion={reducedMotion}
                  badge={`프로필 B · ${WEAPON_PROFILES[weaponB].nameKo} · ${MASTERY_PRESETS[masteryB].nameKo}`}
                />
              )}
            </div>

            <div className="clab-scrubber">
              <input
                aria-label="타임라인 위치"
                type="range"
                min={0}
                max={durationMs}
                step={1}
                value={Math.round(simTimeMs)}
                onChange={(e) => {
                  setPlaying(false);
                  seekTo(Number(e.target.value));
                }}
              />
            </div>

            <div className="clab-transport">
              <Button
                kind="primary"
                onClick={() => {
                  if (simTimeMs >= durationMs) seekTo(0);
                  setPlaying((p) => !p);
                }}
              >
                {playing ? '일시 정지' : '재생'}
              </Button>
              <Button onClick={() => stepFrame(-1)}>-1 프레임</Button>
              <Button onClick={() => stepFrame(1)}>+1 프레임</Button>
              <Button
                onClick={() => {
                  seekTo(0);
                  setPlaying(true);
                }}
              >
                처음부터
              </Button>
              <label className="clab-inline-field">
                배속
                <select
                  aria-label="재생 속도"
                  value={speed}
                  onChange={(e) => setSpeed(Number(e.target.value))}
                >
                  {[0.25, 0.5, 1, 1.5, 2].map((sp) => (
                    <option key={sp} value={sp}>
                      {sp}×
                    </option>
                  ))}
                </select>
              </label>
              <label className="clab-inline-field">
                품질 등급
                <select
                  aria-label="렌더링 품질"
                  value={qualityTier}
                  onChange={(e) => setQualityTier(e.target.value as QualityTier)}
                >
                  {QUALITY_LABELS.map((q) => (
                    <option key={q.tier} value={q.tier}>
                      {q.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="clab-toggles">
              <label className="clab-check">
                <input type="checkbox" checked={loop} onChange={(e) => setLoop(e.target.checked)} />
                반복 재생
              </label>
              <label className="clab-check">
                <input type="checkbox" checked={vfxEnabled} onChange={(e) => setVfxEnabled(e.target.checked)} />
                시각 효과 (VFX)
              </label>
              <label className="clab-check">
                <input
                  type="checkbox"
                  checked={showDebugOverlay}
                  onChange={(e) => setShowDebugOverlay(e.target.checked)}
                />
                궤적·접촉·발 디버그 표시
              </label>
              <label className="clab-check">
                <input
                  type="checkbox"
                  checked={reducedMotion}
                  onChange={(e) => setReducedMotion(e.target.checked)}
                />
                동작 줄이기 (Reduced Motion)
              </label>
              <label className="clab-check">
                <input
                  type="checkbox"
                  checked={compareMode}
                  onChange={(e) => setCompareMode(e.target.checked)}
                />
                2프로필 나란히 비교 (Side-by-Side)
              </label>
            </div>
          </Plate>

          <Plate title="액터별 애니메이션 트랙" meta={`${compiledA.tracks.length} 구간`}>
            <div className="clab-tracks">
              {trackActorIndices.map((actor) => {
                const segs = compiledA.tracks.filter((tr) => tr.actorIndex === actor.id);
                return (
                  <div key={actor.id} className="clab-track-row">
                    <span className="clab-track-name">{actor.label}</span>
                    <div className="clab-track-bar">
                      {segs.map((seg, idx) => {
                        const left = `${(seg.startMs / Math.max(1, durationMs)) * 100}%`;
                        const width = `${Math.max(1, ((seg.endMs - seg.startMs) / Math.max(1, durationMs)) * 100)}%`;
                        return (
                          <button
                            key={idx}
                            type="button"
                            className="clab-track-seg"
                            data-phase={seg.phase}
                            data-outcome={seg.outcome ?? ''}
                            style={{ left, width }}
                            title={`${seg.label} (${seg.startMs}–${seg.endMs} ms)`}
                            onClick={() => {
                              setPlaying(false);
                              seekTo(seg.startMs);
                            }}
                          >
                            <span>{seg.label}</span>
                          </button>
                        );
                      })}
                      <span
                        className="clab-track-cursor"
                        style={{ left: `${(simTimeMs / Math.max(1, durationMs)) * 100}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </Plate>

          <div className="clab-controls-grid">
            <Plate title="프로필 A · 속성 및 숙련도 (실험실 프리셋)" meta={MASTERY_PRESETS[mastery].nameKo}>
              <p className="clab-note">
                실험실 전용 연출 프리셋입니다. 서버가 확정한 공격·피격 타임스탬프는 변경하지 않습니다.
              </p>
              <label className="clab-field-row">
                숙련도 프리셋
                <select
                  aria-label="숙련도 프리셋"
                  value={mastery}
                  onChange={(e) => setMastery(e.target.value as MasteryPreset)}
                >
                  {(['novice', 'adept', 'veteran', 'master'] as MasteryPreset[]).map((m) => (
                    <option key={m} value={m}>
                      {MASTERY_PRESETS[m].nameKo}
                    </option>
                  ))}
                </select>
              </label>
              <div className="clab-sliders">
                {ATTR_LABELS.map((item) => (
                  <label key={item.key} className="clab-slider-row">
                    <div>
                      <span>{item.label}</span>
                      <span className="num">{attributes[item.key]}</span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={20}
                      value={attributes[item.key]}
                      aria-label={item.label}
                      onChange={(e) =>
                        setAttributes((prev) => ({ ...prev, [item.key]: Number(e.target.value) }))
                      }
                    />
                    <small>{item.desc}</small>
                  </label>
                ))}
              </div>
            </Plate>

            {compareMode && (
              <Plate title="프로필 B · 비교 대상 (실험실 프리셋)" meta={MASTERY_PRESETS[masteryB].nameKo}>
                <div className="clab-pair-head">
                  <label className="clab-field-row">
                    비교 무기
                    <select
                      aria-label="비교 무기"
                      value={weaponB}
                      onChange={(e) => setWeaponB(e.target.value as WeaponType)}
                    >
                      {WEAPON_TYPES.map((w) => (
                        <option key={w} value={w}>
                          {WEAPON_PROFILES[w].nameKo}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="clab-field-row">
                    비교 숙련도
                    <select
                      aria-label="비교 숙련도"
                      value={masteryB}
                      onChange={(e) => setMasteryB(e.target.value as MasteryPreset)}
                    >
                      {(['novice', 'adept', 'veteran', 'master'] as MasteryPreset[]).map((m) => (
                        <option key={m} value={m}>
                          {MASTERY_PRESETS[m].nameKo}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="clab-sliders">
                  {ATTR_LABELS.map((item) => (
                    <label key={item.key} className="clab-slider-row">
                      <div>
                        <span>{item.label}</span>
                        <span className="num">{attributesB[item.key]}</span>
                      </div>
                      <input
                        type="range"
                        min={1}
                        max={20}
                        value={attributesB[item.key]}
                        aria-label={`비교 ${item.label}`}
                        onChange={(e) =>
                          setAttributesB((prev) => ({ ...prev, [item.key]: Number(e.target.value) }))
                        }
                      />
                    </label>
                  ))}
                </div>
              </Plate>
            )}
          </div>
        </section>

        <aside className="clab-aside">
          <Plate title="실시간 모션 인스펙터" meta={frameA ? `${frameA.actors.length} 액터` : '-'}>
            <div className="clab-telemetry-bar num">
              <div>
                <span>프레임 평가</span>
                <strong>{frameCostMs.toFixed(2)} ms</strong>
              </div>
              <div>
                <span>직렬화 픽스처 (비압축 UTF-8)</span>
                <strong>{encounter.serializedBytes} B</strong>
              </div>
              <div>
                <span>진형 슬롯</span>
                <strong>[{frameA ? frameA.formationSlots.join(', ') : encounter.initialSlots.join(', ')}]</strong>
              </div>
            </div>

            {frameA && (
              <div className="clab-actor-list">
                {frameA.actors.map((a) => (
                  <div key={a.actorIndex} className="clab-actor-card">
                    <div className="clab-actor-head">
                      <strong>
                        {a.name} {a.role === 'hunter' ? `(슬롯 ${a.slotIndex})` : '(적)'}
                      </strong>
                      <span className="clab-phase-pill" data-phase={a.phase}>
                        {PHASE_LABELS[a.phase]} ({a.phase})
                      </span>
                    </div>
                    <dl className="clab-kv num">
                      <div>
                        <dt>지면 / 고도</dt>
                        <dd>
                          ({Math.round(a.groundPos.x)}, {Math.round(a.groundPos.y)}) · +{a.elevation.toFixed(1)}px
                        </dd>
                      </div>
                      <div>
                        <dt>자세 (기울기/웅크림/비틀림)</dt>
                        <dd>
                          {a.posture.lean.toFixed(2)} rad / {a.posture.crouch.toFixed(1)}px / {a.posture.twist.toFixed(2)}
                        </dd>
                      </div>
                      <div>
                        <dt>무기 각도 / 발광</dt>
                        <dd>
                          {((a.weaponState.angle * 180) / Math.PI).toFixed(0)}° / {Math.round(a.weaponState.glow * 100)}%
                        </dd>
                      </div>
                      <div>
                        <dt>발 접지 / 준비 결과</dt>
                        <dd>
                          {a.feet.planted} · {a.prepOutcome ?? '-'}
                        </dd>
                      </div>
                      <div>
                        <dt>임팩트 / 모션 ID</dt>
                        <dd>
                          {a.impactMarker?.active ? a.impactMarker.kind : '-'} · {a.activeMotionId ?? '-'}
                        </dd>
                      </div>
                    </dl>
                  </div>
                ))}
              </div>
            )}
          </Plate>

          <Plate title="권위 이벤트 타임라인" meta={`${frameA?.activeEventCount ?? 0} / ${encounter.events.length}`}>
            <div className="clab-events num">
              <div className="clab-events-head">
                <span>#</span>
                <span>시각</span>
                <span>유형</span>
                <span>참조</span>
              </div>
              {encounter.events.map((ev, idx) => {
                const { actor, target } = references(ev);
                const passed = ev.t <= simTimeMs;
                const current = (frameA?.activeEventCount ?? 0) === idx + 1;
                return (
                  <button
                    key={idx}
                    type="button"
                    aria-current={current}
                    data-passed={passed ? 'true' : 'false'}
                    onClick={() => {
                      setPlaying(false);
                      seekTo(ev.t);
                    }}
                  >
                    <span>{idx}</span>
                    <span>{ev.t} ms</span>
                    <span>{ev.k}</span>
                    <span>
                      {actor} → {target}
                    </span>
                  </button>
                );
              })}
            </div>
          </Plate>
        </aside>
      </div>
    </main>
  );
}
