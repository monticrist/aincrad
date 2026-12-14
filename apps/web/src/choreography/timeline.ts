import type { WeaponType } from '@aincrad/shared';
import type {
  AdaptedEncounter,
  AdaptedSkillAction,
  AdaptedSwitch,
  HpKeyframe,
} from './adapter.ts';
import { basicAttackMotionFor, resolveSwordSkillMotion } from './catalog.ts';
import { evaluateTimeScaleAt, type PresentationBeat } from './clock.ts';
import {
  asymmetricApproach,
  asymmetricRetreatLift,
  asymmetricRetreatX,
  clamp,
  clamp01,
  easeInPow,
  easeOutPow,
  landingSquash,
  lerp,
  lerpFeet,
  lerpPoint,
  lerpPosture,
  lerpWeapon,
  recoilImpulse,
  smoothstep,
  staggerWave,
} from './curves.ts';
import { computeAttributeModifiers, DEFAULT_MOTION_ATTRIBUTES, WEAPON_PROFILES } from './profiles.ts';
import type {
  ActorPoseState,
  ActorTrackSegment,
  ActorVfxState,
  BodyPosture,
  ChoreographyFrame,
  FieldLayoutLike,
  FootPlacement,
  ImpactMarker,
  MasteryPreset,
  MotionAttributes,
  MotionPhase,
  Point,
  PrepHitOutcome,
  ResolvedMotionModifiers,
  SwordSkillMotionDef,
  WeaponMotionProfile,
  WeaponState,
} from './types.ts';

export interface CompileOptions {
  weaponOverride?: WeaponType;
  skillOverrideId?: string;
  enemySpriteOverride?: AdaptedEncounter['enemy']['sprite'];
  attributes?: MotionAttributes;
  mastery?: MasteryPreset;
}

export interface CompiledStroke {
  actorIndex: number;
  kind: 'skill' | 'basic';
  skillId: string;
  motionDef: SwordSkillMotionDef;
  actionSeq: number;
  /** Start of preparation (`act`) or basic anticipation */
  prepStartMs: number;
  /** Activation burst right before approach (null if cancelled before activation) */
  activationMs: number | null;
  /** Start of forward approach dash */
  approachStartMs: number | null;
  /** Ordered contact timestamps (1 for single-hit, N for multi-hit) */
  impacts: { atMs: number; dmg: number; missed: boolean; isSwitchIn: boolean; hitStopMs: number }[];
  /** End of post-impact follow-through after final strike */
  followThroughEndMs: number | null;
  /** End of recovery / start of airborne retreat */
  retreatStartMs: number | null;
  /** End of retreat + landing */
  retreatEndMs: number | null;
  /** Preparation hits with authoritative A/B/C outcomes */
  prepHits: { atMs: number; dmg: number; outcome: PrepHitOutcome; staggerMs: number; res: string }[];
  /** Explicit cancellation timestamp (`cut`) */
  cancelledAtMs: number | null;
  cutEndMs: number | null;
}

export interface CompiledSwitch {
  seq: number;
  from: number;
  to: number;
  declaredMs: number;
  cover: boolean;
  prepared: boolean;
  /** When outgoing actor starts curved airborne retreat */
  outgoingStartMs: number;
  outgoingEndMs: number;
  /** When incoming actor starts explosive approach/intercept */
  incomingStartMs: number;
  incomingArriveMs: number;
  incomingSettleMs: number;
  linkedImpactMs: number | null;
  interceptImpactMs: number | null;
}

export interface CompiledEnemyAction {
  foeIndex: number;
  windStartMs: number | null;
  windEndMs: number | null;
  ability: string | null;
  targetActor: number;
  approachStartMs: number | null;
  impactMs: number | null;
  retreatEndMs: number | null;
  brokenAtMs: number | null;
  res: string | null;
  dmg: number;
}

export interface CompiledChoreography {
  encounter: AdaptedEncounter;
  modifiers: ResolvedMotionModifiers;
  attributes: MotionAttributes;
  mastery: MasteryPreset;
  hunterWeapons: WeaponType[];
  enemySprite: AdaptedEncounter['enemy']['sprite'];
  strokesByHunter: CompiledStroke[][];
  enemyActions: CompiledEnemyAction[];
  switches: CompiledSwitch[];
  beats: PresentationBeat[];
  tracks: ActorTrackSegment[];
  durationMs: number;
}

export interface SampleOptions {
  reducedMotion?: boolean;
  presentationTimeMs?: number;
}

interface RawPose {
  phase: MotionPhase;
  reach: number;
  lateralPx: number;
  elevation: number;
  posture: BodyPosture;
  weapon: WeaponState;
  feet: FootPlacement;
  prepProgress: number;
  prepOutcome: PrepHitOutcome | null;
  activeSkillId: string | null;
  activeMotionId: string | null;
  vfx: ActorVfxState;
  impactMarker: ImpactMarker | null;
}

function emptyVfx(): ActorVfxState {
  return {
    sparks: 0,
    flash: 0,
    slashArc: false,
    arcColor: '#f0ffff',
    glowBurst: 0,
    guardRing: false,
    switchCall: null,
    cancelShatter: 0,
  };
}

function makeReadyPose(wp: WeaponMotionProfile, mods: ResolvedMotionModifiers, nowMs: number, actorIndex: number): RawPose {
  // Subtle breathing + novice footwork fidget vs master stillness
  const breath = Math.sin(nowMs / 340 + actorIndex * 1.4);
  const noviceSway = mods.mastery.footworkNoise * Math.sin(nowMs / 210 + actorIndex) * 0.045;
  const w = wp.stanceWidth;
  return {
    phase: 'ready',
    reach: 0,
    lateralPx: 0,
    elevation: 0,
    posture: {
      ...wp.readyPosture,
      lean: wp.readyPosture.lean + noviceSway,
      crouch: wp.readyPosture.crouch + breath * 0.55,
      coatLag: noviceSway * 1.4,
    },
    weapon: {
      offsetX: wp.readyWeapon.offsetX,
      offsetY: wp.readyWeapon.offsetY + breath * 0.4,
      angle: wp.readyWeapon.angle + noviceSway * 1.6,
      thrustExt: 0,
      glow: 0,
      glowColor: '#86f6ff',
      trailAlpha: 0,
      arcProgress: 0,
    },
    feet: {
      leadX: 5.5 * w,
      leadY: -0.5,
      rearX: -5.5 * w,
      rearY: 0,
      stanceWidth: w,
      planted: 'both',
    },
    prepProgress: 0,
    prepOutcome: null,
    activeSkillId: null,
    activeMotionId: null,
    vfx: emptyVfx(),
    impactMarker: null,
  };
}

/**
 * Compile an AdaptedEncounter into a deterministic, timestamp-samplable choreography plan.
 * Never mutates authoritative simulation timestamps.
 */
export function compileChoreography(encounter: AdaptedEncounter, options: CompileOptions = {}): CompiledChoreography {
  const attributes = options.attributes ?? DEFAULT_MOTION_ATTRIBUTES;
  const mastery = options.mastery ?? 'adept';
  const modifiers = computeAttributeModifiers(attributes, mastery);

  const hunterWeapons: WeaponType[] = encounter.hunters.map((h, i) =>
    i === 0 && options.weaponOverride ? options.weaponOverride : h.weapon,
  );
  const enemySprite = options.enemySpriteOverride ?? encounter.enemy.sprite;

  const strokesByHunter: CompiledStroke[][] = encounter.hunters.map(() => []);
  const beats: PresentationBeat[] = [];
  const tracks: ActorTrackSegment[] = [];

  // 1. Compile Sword Skill actions (including Preparation, Outcome A/B/C hits, and Multi-Hit chains)
  for (const sa of encounter.skillActions) {
    const weapon = hunterWeapons[sa.actorIndex] ?? 'oneHandedSword';
    const overrideId = sa.actorIndex === 0 && options.skillOverrideId ? options.skillOverrideId : sa.skillId;
    const motionDef = resolveSwordSkillMotion(overrideId, weapon);

    const impacts = sa.strikes.map((st, idx) => ({
      atMs: st.atMs,
      dmg: st.dmg,
      missed: st.missed,
      isSwitchIn: st.isSwitchIn,
      hitStopMs: st.missed
        ? 0
        : Math.round(motionDef.phases.hitStopMs * (idx === sa.strikes.length - 1 ? 1 : 0.65) * modifiers.impactPower),
    }));

    let activationMs: number | null = null;
    let approachStartMs: number | null = null;
    let followThroughEndMs: number | null = null;
    let retreatStartMs: number | null = null;
    let retreatEndMs: number | null = null;
    let cutEndMs: number | null = null;

    if (sa.cancelledAtMs !== null) {
      cutEndMs = sa.cancelledAtMs + Math.round(sa.cutRecoveryMs * modifiers.mastery.visualRecoveryScale);
      beats.push({
        startMs: sa.cancelledAtMs,
        endMs: sa.cancelledAtMs + 150,
        timeScale: 0.45,
        localActors: null,
        kind: 'interruption',
      });
    } else if (impacts.length > 0) {
      const firstImpact = impacts[0]!.atMs;
      const lastImpact = impacts[impacts.length - 1]!.atMs;
      const approachMs = Math.max(
        68,
        Math.round(motionDef.phases.approachMs / clamp(modifiers.retreatAgility, 0.85, 1.25)),
      );
      const accelMs = motionDef.phases.accelerationMs;
      // Ensure preparation stays visibly distinct before activation burst.
      const earliestApproach = Math.max(sa.startMs + 110, firstImpact - approachMs);
      approachStartMs = Math.min(firstImpact - 55, earliestApproach);
      activationMs = Math.max(sa.startMs + 70, approachStartMs - accelMs);

      const followMs = Math.round(motionDef.phases.followThroughMs * (0.85 + 0.15 * modifiers.mastery.visualRecoveryScale));
      const recMs = Math.round(motionDef.phases.recoveryMs * modifiers.mastery.visualRecoveryScale);
      // Retreat is explicitly much longer than forward approach (>= 2.2x).
      const retreatMs = Math.max(
        Math.round(approachMs * 2.4),
        Math.round((motionDef.phases.retreatMs + motionDef.phases.landingMs) / clamp(modifiers.retreatAgility, 0.82, 1.22)),
      );

      followThroughEndMs = lastImpact + followMs;
      retreatStartMs = followThroughEndMs + Math.round(recMs * 0.45);
      retreatEndMs = retreatStartMs + retreatMs;

      // Selective presentation-only time dilation: activation burst + impact hit-stop
      beats.push({
        startMs: activationMs,
        endMs: activationMs + 85,
        timeScale: 0.68,
        localActors: null,
        kind: 'skill_activate',
      });
      for (const imp of impacts) {
        if (imp.hitStopMs > 0) {
          beats.push({
            startMs: imp.atMs,
            endMs: imp.atMs + imp.hitStopMs,
            timeScale: 0.55,
            localActors: [sa.actorIndex, -1],
            kind: 'hit_stop',
          });
        }
      }
    }

    const compiled: CompiledStroke = {
      actorIndex: sa.actorIndex,
      kind: 'skill',
      skillId: motionDef.skillId,
      motionDef,
      actionSeq: sa.actionSeq,
      prepStartMs: sa.startMs,
      activationMs,
      approachStartMs,
      impacts,
      followThroughEndMs,
      retreatStartMs,
      retreatEndMs,
      prepHits: sa.prepHits.map((h) => ({
        atMs: h.atMs,
        dmg: h.dmg,
        outcome: h.outcome,
        staggerMs: h.staggerMs,
        res: h.res,
      })),
      cancelledAtMs: sa.cancelledAtMs,
      cutEndMs,
    };
    strokesByHunter[sa.actorIndex]?.push(compiled);
  }

  // 2. Compile Basic Attacks (ordinary attacks remain crisp at 1.0x without slow-mo)
  for (const bs of encounter.basicStrikes) {
    const weapon = hunterWeapons[bs.actorIndex] ?? 'oneHandedSword';
    const motionDef = basicAttackMotionFor(weapon);
    const approachMs = Math.max(66, Math.round(motionDef.phases.approachMs / clamp(modifiers.retreatAgility, 0.85, 1.2)));
    const anticMs = motionDef.phases.anticipationMs;
    const approachStartMs = Math.max(bs.earliestMs, bs.atMs - approachMs);
    const prepStartMs = Math.max(bs.earliestMs, approachStartMs - anticMs);
    const followMs = motionDef.phases.followThroughMs;
    const retreatMs = Math.max(
      Math.round(approachMs * 2.35),
      Math.round((motionDef.phases.retreatMs + motionDef.phases.landingMs) / clamp(modifiers.retreatAgility, 0.85, 1.2)),
    );
    const hitStopMs = bs.missed ? 0 : Math.round(motionDef.phases.hitStopMs * modifiers.impactPower);
    const compiled: CompiledStroke = {
      actorIndex: bs.actorIndex,
      kind: 'basic',
      skillId: 'basic',
      motionDef,
      actionSeq: bs.seq,
      prepStartMs,
      activationMs: approachStartMs - 16,
      approachStartMs,
      impacts: [{ atMs: bs.atMs, dmg: bs.dmg, missed: bs.missed, isSwitchIn: false, hitStopMs }],
      followThroughEndMs: bs.atMs + followMs,
      retreatStartMs: bs.atMs + followMs + 30,
      retreatEndMs: bs.atMs + followMs + 30 + retreatMs,
      prepHits: [],
      cancelledAtMs: null,
      cutEndMs: null,
    };
    strokesByHunter[bs.actorIndex]?.push(compiled);
    if (hitStopMs > 0) {
      beats.push({
        startMs: bs.atMs,
        endMs: bs.atMs + hitStopMs,
        timeScale: 0.72,
        localActors: [bs.actorIndex, -1],
        kind: 'hit_stop',
      });
    }
  }

  // Sort each hunter's strokes chronologically and clip overlapping recovery tails before next anticipation.
  for (const list of strokesByHunter) {
    list.sort((a, b) => a.prepStartMs - b.prepStartMs);
    for (let i = 0; i < list.length - 1; i++) {
      const cur = list[i]!;
      const nxt = list[i + 1]!;
      if (cur.retreatEndMs !== null && cur.retreatEndMs > nxt.prepStartMs) {
        cur.retreatEndMs = nxt.prepStartMs;
        if (cur.retreatStartMs !== null && cur.retreatStartMs > cur.retreatEndMs - 40) {
          cur.retreatStartMs = Math.max(cur.followThroughEndMs ?? cur.prepStartMs, cur.retreatEndMs - 40);
        }
      }
    }
  }

  // 3. Compile Switches (Offensive overlapping cross vs Defensive emergency interposition)
  const switches: CompiledSwitch[] = encounter.switches.map((sw: AdaptedSwitch) => {
    const syncScale = clamp(1 / modifiers.switchSync, 0.74, 1.25);
    if (sw.cover) {
      const incomingArriveMs = sw.interceptImpactMs !== null
        ? Math.min(sw.interceptImpactMs - 35, sw.declaredMs + Math.round(185 * syncScale))
        : sw.declaredMs + Math.round(190 * syncScale);
      beats.push({
        startMs: sw.declaredMs,
        endMs: sw.declaredMs + 145,
        timeScale: 0.52,
        localActors: null,
        kind: 'switch_defensive',
      });
      return {
        seq: sw.seq,
        from: sw.from,
        to: sw.to,
        declaredMs: sw.declaredMs,
        cover: true,
        prepared: sw.prepared,
        outgoingStartMs: sw.declaredMs + 25,
        outgoingEndMs: sw.declaredMs + Math.round(330 * syncScale),
        incomingStartMs: sw.declaredMs,
        incomingArriveMs: Math.max(sw.declaredMs + 85, incomingArriveMs),
        incomingSettleMs: Math.max(sw.declaredMs + 260, (sw.interceptImpactMs ?? sw.declaredMs + 220) + 180),
        linkedImpactMs: null,
        interceptImpactMs: sw.interceptImpactMs,
      };
    }

    // Offensive Switch: outgoing airborne retreat overlaps with incoming explosive approach!
    const outDur = Math.round(410 * syncScale);
    const outStart = sw.declaredMs + 15;
    const inStart = sw.declaredMs + Math.round(20 * syncScale);
    const inArrive = sw.linkedImpactMs !== null
      ? Math.max(inStart + 95, sw.linkedImpactMs - 15)
      : inStart + Math.round(210 * syncScale);
    const inSettle = Math.max(inArrive + 190, sw.declaredMs + Math.round(440 * syncScale));

    // Hand off outgoing hunter directly from its opening impact into overlapping curved airborne retreat
    // instead of stalling in stationary recovery at the frontline.
    const fromStrokes = strokesByHunter[sw.from] ?? [];
    const prevFrom = [...fromStrokes].reverse().find(
      (st) => st.impacts.length > 0 && st.impacts.at(-1)!.atMs <= sw.declaredMs + 40 && (st.retreatEndMs ?? 0) > outStart,
    );
    if (prevFrom) {
      prevFrom.followThroughEndMs = Math.min(prevFrom.followThroughEndMs ?? outStart, outStart);
      prevFrom.retreatStartMs = outStart;
      prevFrom.retreatEndMs = outStart + outDur;
    }

    beats.push({
      startMs: sw.declaredMs,
      endMs: sw.declaredMs + 190,
      timeScale: 0.48,
      localActors: null,
      kind: 'switch_offensive',
    });
    return {
      seq: sw.seq,
      from: sw.from,
      to: sw.to,
      declaredMs: sw.declaredMs,
      cover: false,
      prepared: sw.prepared,
      outgoingStartMs: outStart,
      outgoingEndMs: outStart + outDur,
      incomingStartMs: inStart,
      incomingArriveMs: inArrive,
      incomingSettleMs: inSettle,
      linkedImpactMs: sw.linkedImpactMs,
      interceptImpactMs: null,
    };
  });

  // 4. Compile Enemy actions (wind-up -> dash -> strike -> retreat, or broken wind-up recoil)
  const enemyActions: CompiledEnemyAction[] = encounter.enemyStrikes.map((es) => {
    const approachStartMs = es.impactMs !== null ? Math.max(es.windStartMs ?? 0, es.impactMs - 105) : null;
    const retreatEndMs = es.impactMs !== null ? es.impactMs + 340 : null;
    if (es.brokenAtMs !== null) {
      beats.push({
        startMs: es.brokenAtMs,
        endMs: es.brokenAtMs + 165,
        timeScale: 0.44,
        localActors: null,
        kind: 'interruption',
      });
    }
    return {
      foeIndex: es.foeIndex,
      windStartMs: es.windStartMs,
      windEndMs: es.brokenAtMs ?? es.impactMs ?? (es.windStartMs !== null ? es.windStartMs + es.windDurMs : null),
      ability: es.ability,
      targetActor: es.targetActor,
      approachStartMs,
      impactMs: es.impactMs,
      retreatEndMs,
      brokenAtMs: es.brokenAtMs,
      res: es.res,
      dmg: es.dmg,
    };
  });

  // 5. Build Actor-Specific Animation Track Segments (for Lab Inspector Gantt visualization)
  for (let h = 0; h < strokesByHunter.length; h++) {
    for (const st of strokesByHunter[h]!) {
      if (st.kind === 'skill') {
        const prepEnd = st.cancelledAtMs ?? st.activationMs ?? st.prepStartMs + 200;
        tracks.push({
          actorIndex: h,
          phase: 'weaponPrep',
          startMs: st.prepStartMs,
          endMs: prepEnd,
          label: `${st.motionDef.nameKo} 준비`,
          skillId: st.skillId,
          outcome: st.prepHits.at(-1)?.outcome,
        });
        for (const ph of st.prepHits) {
          if (ph.outcome === 'delay') {
            tracks.push({
              actorIndex: h,
              phase: 'recovery',
              startMs: ph.atMs,
              endMs: ph.atMs + ph.staggerMs,
              label: '경직 지연',
              skillId: st.skillId,
              outcome: 'delay',
            });
          } else if (ph.outcome === 'continue') {
            tracks.push({
              actorIndex: h,
              phase: 'impact',
              startMs: ph.atMs,
              endMs: ph.atMs + 150,
              label: '준비 유지 반동',
              skillId: st.skillId,
              outcome: 'continue',
            });
          }
        }
        if (st.cancelledAtMs !== null && st.cutEndMs !== null) {
          tracks.push({
            actorIndex: h,
            phase: 'recovery',
            startMs: st.cancelledAtMs,
            endMs: st.cutEndMs,
            label: '중단 경직 (CUT)',
            skillId: st.skillId,
            outcome: 'cancel',
          });
          continue;
        }
      } else {
        tracks.push({
          actorIndex: h,
          phase: 'anticipation',
          startMs: st.prepStartMs,
          endMs: st.approachStartMs ?? st.prepStartMs + 60,
          label: '예비 동작',
        });
      }

      if (st.activationMs !== null && st.approachStartMs !== null && st.kind === 'skill') {
        tracks.push({
          actorIndex: h,
          phase: 'activation',
          startMs: st.activationMs,
          endMs: st.approachStartMs,
          label: '발동',
          skillId: st.skillId,
        });
      }
      if (st.approachStartMs !== null && st.impacts.length > 0) {
        tracks.push({
          actorIndex: h,
          phase: 'approach',
          startMs: st.approachStartMs,
          endMs: st.impacts[0]!.atMs,
          label: '돌진 접근',
          skillId: st.skillId,
        });
        for (let k = 0; k < st.impacts.length; k++) {
          const imp = st.impacts[k]!;
          tracks.push({
            actorIndex: h,
            phase: 'impact',
            startMs: imp.atMs,
            endMs: imp.atMs + Math.max(40, imp.hitStopMs),
            label: st.impacts.length > 1 ? `타격 ${k + 1}/${st.impacts.length}` : '타격',
            skillId: st.skillId,
          });
        }
      }
      if (st.followThroughEndMs !== null && st.retreatStartMs !== null && st.retreatEndMs !== null) {
        tracks.push({
          actorIndex: h,
          phase: 'followThrough',
          startMs: st.impacts.at(-1)!.atMs,
          endMs: st.followThroughEndMs,
          label: '팔로우스루',
          skillId: st.skillId,
        });
        if (st.retreatStartMs > st.followThroughEndMs) {
          tracks.push({
            actorIndex: h,
            phase: 'recovery',
            startMs: st.followThroughEndMs,
            endMs: st.retreatStartMs,
            label: '후딜레이',
            skillId: st.skillId,
          });
        }
        tracks.push({
          actorIndex: h,
          phase: 'retreat',
          startMs: st.retreatStartMs,
          endMs: st.retreatEndMs,
          label: '공중 이탈·착지',
          skillId: st.skillId,
        });
      }
    }
  }

  for (const sw of switches) {
    tracks.push({
      actorIndex: sw.from,
      phase: 'retreat',
      startMs: sw.outgoingStartMs,
      endMs: sw.outgoingEndMs,
      label: sw.cover ? '보호 후퇴' : '스위치 이탈',
    });
    tracks.push({
      actorIndex: sw.to,
      phase: 'approach',
      startMs: sw.incomingStartMs,
      endMs: sw.incomingArriveMs,
      label: sw.cover ? '긴급 방어 개입' : '스위치 교대 진입',
    });
  }

  for (const ea of enemyActions) {
    if (ea.windStartMs !== null && ea.windEndMs !== null) {
      tracks.push({
        actorIndex: -1 - ea.foeIndex,
        phase: 'weaponPrep',
        startMs: ea.windStartMs,
        endMs: ea.windEndMs,
        label: ea.ability ? `예비: ${ea.ability}` : '적 예비 동작',
      });
    }
    if (ea.brokenAtMs !== null) {
      tracks.push({
        actorIndex: -1 - ea.foeIndex,
        phase: 'recovery',
        startMs: ea.brokenAtMs,
        endMs: ea.brokenAtMs + 420,
        label: '브레이크 경직',
      });
    } else if (ea.impactMs !== null && ea.retreatEndMs !== null) {
      tracks.push({
        actorIndex: -1 - ea.foeIndex,
        phase: 'strike',
        startMs: ea.approachStartMs ?? ea.impactMs - 80,
        endMs: ea.impactMs + 70,
        label: '적 공격',
      });
      tracks.push({
        actorIndex: -1 - ea.foeIndex,
        phase: 'retreat',
        startMs: ea.impactMs + 70,
        endMs: ea.retreatEndMs,
        label: '적 복귀',
      });
    }
  }

  return {
    encounter,
    modifiers,
    attributes,
    mastery,
    hunterWeapons,
    enemySprite,
    strokesByHunter,
    enemyActions,
    switches,
    beats,
    tracks,
    durationMs: encounter.durationMs,
  };
}

/** Evaluate pure Sword Skill preparation pose at normalized progress `p` (0..1) BEFORE hit overlays. */
function evalPurePrepPose(
  def: SwordSkillMotionDef,
  wp: WeaponMotionProfile,
  mods: ResolvedMotionModifiers,
  p: number,
  nowMs: number,
): { posture: BodyPosture; weapon: WeaponState; feet: FootPlacement; glow: number } {
  const ready = makeReadyPose(wp, mods, nowMs, 0);
  const enter = easeOutPow(clamp01(p * 3.8), 2.3);
  const commit = smoothstep(p);
  const exag = mods.mastery.prepExaggeration * (1.12 - mods.prepPrecision * 0.16);

  const pp = def.prepPose.posture;
  // Progressive commitment: body settles slightly deeper and coils tighter as activation approaches
  const targetPosture: BodyPosture = {
    lean: (pp.lean ?? wp.readyPosture.lean) * exag * (0.9 + 0.14 * commit),
    crouch: (pp.crouch ?? wp.readyPosture.crouch) * (0.85 + 0.25 * commit) * (0.9 + 0.12 * exag),
    twist: (pp.twist ?? -0.5) * exag * (0.92 + 0.12 * commit),
    squash: 0.04 * commit,
    headTilt: pp.headTilt ?? 0,
    shoulderShift: (pp.shoulderShift ?? 0) * exag,
    guardBrace: 0,
    coatLag: -0.18 * commit,
  };

  const targetWeapon: WeaponState = {
    offsetX: def.prepPose.weaponOffsetX,
    offsetY: def.prepPose.weaponOffsetY - commit * 1.4,
    angle: def.prepPose.weaponAngle * (0.92 + 0.08 * exag) - 0.08 * commit,
    thrustExt: def.trajectory.kind === 'thrust_linear' ? -4 * commit : 0,
    glow: clamp01(0.22 + 0.78 * easeOutPow(p, 1.5)),
    glowColor: def.prepPose.glowColor,
    trailAlpha: 0,
    arcProgress: 0,
  };

  const w = def.prepPose.stanceWidth * (0.94 + 0.08 * exag);
  const targetFeet: FootPlacement = {
    leadX: 6.8 * w,
    leadY: -0.5,
    rearX: -7.2 * w,
    rearY: 0.5,
    stanceWidth: w,
    planted: 'both',
  };

  const posture = lerpPosture(ready.posture, targetPosture, enter);
  const weapon = lerpWeapon(ready.weapon, targetWeapon, enter);
  const feet = lerpFeet(ready.feet, targetFeet, enter);
  return { posture, weapon, feet, glow: weapon.glow };
}

/**
 * Evaluate a hunter's active stroke (preparation, Outcome A/B/C hits, activation, approach,
 * single/multi-hit strike, follow-through, recovery, curved airborne retreat, landing).
 */
function evalHunterStroke(
  stroke: CompiledStroke,
  wp: WeaponMotionProfile,
  mods: ResolvedMotionModifiers,
  nowMs: number,
  actorIndex: number,
  reducedMotion: boolean,
): RawPose {
  const def = stroke.motionDef;
  const ready = makeReadyPose(wp, mods, nowMs, actorIndex);

  // ---- CASE 1: Sword Skill Preparation (including Outcome A / B / C hit transitions from exact interrupted pose)
  const prepEndMs = stroke.cancelledAtMs ?? stroke.activationMs ?? stroke.approachStartMs ?? stroke.prepStartMs;
  if (stroke.kind === 'skill' && (nowMs < prepEndMs || (stroke.cancelledAtMs !== null && stroke.cutEndMs !== null && nowMs < stroke.cutEndMs))) {
    const prepSpan = Math.max(120, prepEndMs - stroke.prepStartMs);
    const prepFrac = clamp01((nowMs - stroke.prepStartMs) / prepSpan);

    // Check Outcome C (Cancelled)
    if (stroke.cancelledAtMs !== null && nowMs >= stroke.cancelledAtMs) {
      const tCut = stroke.cancelledAtMs;
      const cutFrac = clamp01((tCut - stroke.prepStartMs) / prepSpan);
      const snap = evalPurePrepPose(def, wp, mods, cutFrac, tCut);
      const age = nowMs - tCut;
      const collapseDur = 175;
      const totalDur = Math.max(360, (stroke.cutEndMs ?? tCut + 500) - tCut);
      const recoverBlendStart = Math.max(collapseDur + 90, totalDur - 170);

      // Collapsed pose target
      const collapsedPosture: BodyPosture = {
        lean: -0.44 / mods.recoilResistance,
        crouch: snap.posture.crouch + def.interruptionBehavior.cancelDropPx,
        twist: -snap.posture.twist * 0.45,
        squash: 0.12,
        headTilt: 0.24,
        shoulderShift: -3.5,
        guardBrace: 0,
        coatLag: 0.72,
      };
      const collapsedWeapon: WeaponState = {
        offsetX: snap.weapon.offsetX - 3,
        offsetY: snap.weapon.offsetY + 9,
        angle: def.interruptionBehavior.cancelCollapseAngle,
        thrustExt: 0,
        glow: 0,
        glowColor: def.prepPose.glowColor,
        trailAlpha: 0,
        arcProgress: 0,
      };
      const collapsedFeet: FootPlacement = {
        leadX: snap.feet.leadX - 3.5,
        leadY: 0.5,
        rearX: snap.feet.rearX - 4.5,
        rearY: 1,
        stanceWidth: snap.feet.stanceWidth * 1.12,
        planted: 'rear',
      };

      const vfx = emptyVfx();
      if (age < collapseDur) {
        // Exact continuity at age === 0: k === 0 -> exact snap pose!
        const k = easeOutPow(age / collapseDur, 2.2);
        const posture = lerpPosture(snap.posture, collapsedPosture, k);
        const weapon = lerpWeapon(snap.weapon, collapsedWeapon, k);
        weapon.glow = snap.glow * (1 - easeOutPow(age / collapseDur, 1.8));
        vfx.cancelShatter = 1 - k;
        vfx.sparks = age < 90 ? 1 - age / 90 : 0;
        return {
          phase: 'impact',
          reach: -0.14 * k,
          lateralPx: 0,
          elevation: 0,
          posture,
          weapon,
          feet: lerpFeet(snap.feet, collapsedFeet, k),
          prepProgress: cutFrac * (1 - k),
          prepOutcome: 'cancel',
          activeSkillId: stroke.skillId,
          activeMotionId: def.motionId,
          vfx,
          impactMarker: age < 110
            ? { active: true, x: 0, y: 0, intensity: 1 - age / 110, kind: 'cut' }
            : null,
        };
      }
      if (age < recoverBlendStart) {
        const settle = clamp01((age - collapseDur) / Math.max(1, recoverBlendStart - collapseDur));
        const holdPosture: BodyPosture = {
          ...collapsedPosture,
          lean: lerp(collapsedPosture.lean, -0.18, settle * 0.5),
          squash: lerp(0.12, 0.02, settle),
          coatLag: lerp(0.72, 0.1, settle),
        };
        return {
          phase: 'recovery',
          reach: lerp(-0.14, -0.06, settle),
          lateralPx: 0,
          elevation: 0,
          posture: holdPosture,
          weapon: collapsedWeapon,
          feet: collapsedFeet,
          prepProgress: 0,
          prepOutcome: 'cancel',
          activeSkillId: stroke.skillId,
          activeMotionId: def.motionId,
          vfx,
          impactMarker: null,
        };
      }
      // Smooth transition from collapsed recovery back into ready stance
      const u = smoothstep((age - recoverBlendStart) / Math.max(1, totalDur - recoverBlendStart));
      return {
        phase: 'transition',
        reach: lerp(-0.06, 0, u),
        lateralPx: 0,
        elevation: 0,
        posture: lerpPosture(
          { ...collapsedPosture, lean: -0.18, squash: 0.02, coatLag: 0.1 },
          ready.posture,
          u,
        ),
        weapon: lerpWeapon(collapsedWeapon, ready.weapon, u),
        feet: lerpFeet(collapsedFeet, ready.feet, u),
        prepProgress: 0,
        prepOutcome: 'cancel',
        activeSkillId: null,
        activeMotionId: def.motionId,
        vfx,
        impactMarker: null,
      };
    }

    // Active preparation (no cancellation yet): check for Outcome A (continue) or Outcome B (delay) hits
    const latestPrepHit = [...stroke.prepHits].reverse().find((h) => nowMs >= h.atMs);
    const pure = evalPurePrepPose(def, wp, mods, prepFrac, nowMs);

    if (latestPrepHit && latestPrepHit.outcome === 'continue') {
      const age = nowMs - latestPrepHit.atMs;
      const recoilDur = 230;
      if (age < recoilDur) {
        // Exact continuity at age === 0: imp === 0 -> exact pure prep pose!
        const imp = recoilImpulse(age, recoilDur) / mods.recoilResistance;
        const posture: BodyPosture = {
          ...pure.posture,
          lean: pure.posture.lean - 0.28 * imp,
          crouch: pure.posture.crouch + 2.8 * imp,
          squash: pure.posture.squash + 0.09 * imp,
          headTilt: pure.posture.headTilt + 0.14 * imp,
          coatLag: pure.posture.coatLag + 0.45 * imp,
        };
        const weapon: WeaponState = {
          ...pure.weapon,
          angle: lerp(pure.weapon.angle, def.interruptionBehavior.continueRecoilAngle, imp * 0.65),
          offsetX: pure.weapon.offsetX - 2.2 * imp,
          // Weapon illumination flickers in response to impact, then restores
          glow: clamp01(pure.glow * (1 - 0.36 * imp)),
        };
        const vfx = emptyVfx();
        vfx.sparks = age < 90 ? 1 - age / 90 : 0;
        vfx.guardRing = latestPrepHit.res === 'guard';
        return {
          phase: age < 70 ? 'impact' : 'transition',
          reach: -0.07 * imp,
          lateralPx: 0,
          elevation: 0,
          posture,
          weapon,
          feet: pure.feet,
          prepProgress: prepFrac,
          prepOutcome: 'continue',
          activeSkillId: stroke.skillId,
          activeMotionId: def.motionId,
          vfx,
          impactMarker: age < 95
            ? { active: true, x: 0, y: 0, intensity: 1 - age / 95, kind: latestPrepHit.res === 'guard' ? 'guard' : 'hit' }
            : null,
        };
      }
    }

    if (latestPrepHit && latestPrepHit.outcome === 'delay') {
      const tHit = latestPrepHit.atMs;
      const age = nowMs - tHit;
      const staggerDur = Math.max(210, latestPrepHit.staggerMs);
      if (age < staggerDur) {
        const hitFrac = clamp01((tHit - stroke.prepStartMs) / prepSpan);
        const snap = evalPurePrepPose(def, wp, mods, hitFrac, tHit);
        const joltEnd = Math.min(115, staggerDur * 0.42);
        const disruptedPosture: BodyPosture = {
          lean: -0.38 / mods.recoilResistance,
          crouch: snap.posture.crouch + 5.2,
          twist: snap.posture.twist * 0.25,
          squash: 0.13,
          headTilt: 0.2,
          shoulderShift: -3.2,
          guardBrace: 0.18,
          coatLag: 0.68,
        };
        const disruptedWeapon: WeaponState = {
          ...snap.weapon,
          offsetX: snap.weapon.offsetX - 3.5,
          offsetY: snap.weapon.offsetY + 5.5,
          angle: def.interruptionBehavior.delayStaggerAngle,
          glow: snap.glow * 0.18,
        };
        const disruptedFeet: FootPlacement = {
          leadX: snap.feet.leadX - 2.5,
          leadY: 0.5,
          rearX: snap.feet.rearX - 3.8,
          rearY: 0.8,
          stanceWidth: snap.feet.stanceWidth * 1.08,
          planted: 'rear',
        };
        const vfx = emptyVfx();
        if (age < joltEnd) {
          // Exact continuity at age === 0: k === 0 -> exact snap pose!
          const k = easeOutPow(age / joltEnd, 2.3);
          vfx.sparks = age < 95 ? 1 - age / 95 : 0;
          return {
            phase: age < 65 ? 'impact' : 'recovery',
            reach: -0.13 * k,
            lateralPx: 0,
            elevation: 0,
            posture: lerpPosture(snap.posture, disruptedPosture, k),
            weapon: lerpWeapon(snap.weapon, disruptedWeapon, k),
            feet: lerpFeet(snap.feet, disruptedFeet, k),
            prepProgress: hitFrac * (1 - 0.5 * k),
            prepOutcome: 'delay',
            activeSkillId: stroke.skillId,
            activeMotionId: def.motionId,
            vfx,
            impactMarker: age < 100
              ? { active: true, x: 0, y: 0, intensity: 1 - age / 100, kind: 'hit' }
              : null,
          };
        }
        // Rebalance and re-anchor weapon smoothly back into restored preparation pose
        const u = smoothstep((age - joltEnd) / Math.max(1, staggerDur - joltEnd));
        const sway = staggerWave(age - joltEnd, staggerDur - joltEnd) * 0.08;
        const restored = evalPurePrepPose(def, wp, mods, prepFrac, nowMs);
        const posture = lerpPosture(disruptedPosture, restored.posture, u);
        posture.lean -= sway;
        return {
          phase: 'transition',
          reach: lerp(-0.13, 0, u),
          lateralPx: 0,
          elevation: 0,
          posture,
          weapon: lerpWeapon(disruptedWeapon, restored.weapon, u),
          feet: lerpFeet(disruptedFeet, restored.feet, u),
          prepProgress: lerp(hitFrac * 0.5, prepFrac, u),
          prepOutcome: 'delay',
          activeSkillId: stroke.skillId,
          activeMotionId: def.motionId,
          vfx,
          impactMarker: null,
        };
      }
    }

    const vfx = emptyVfx();
    vfx.glowBurst = prepFrac > 0.78 ? (prepFrac - 0.78) / 0.22 : 0;
    return {
      phase: nowMs < stroke.prepStartMs + 70 ? 'anticipation' : 'weaponPrep',
      reach: -0.06 * smoothstep(prepFrac),
      lateralPx: 0,
      elevation: 0,
      posture: pure.posture,
      weapon: pure.weapon,
      feet: pure.feet,
      prepProgress: prepFrac,
      prepOutcome: latestPrepHit?.outcome ?? null,
      activeSkillId: stroke.skillId,
      activeMotionId: def.motionId,
      vfx,
      impactMarker: null,
    };
  }

  // ---- CASE 2: Basic Anticipation (non-skill)
  if (stroke.kind === 'basic' && stroke.approachStartMs !== null && nowMs < stroke.approachStartMs) {
    const p = smoothstep((nowMs - stroke.prepStartMs) / Math.max(1, stroke.approachStartMs - stroke.prepStartMs));
    const posture: BodyPosture = {
      ...ready.posture,
      lean: lerp(ready.posture.lean, ready.posture.lean - 0.22, p),
      crouch: ready.posture.crouch + 3.2 * p,
      twist: lerp(ready.posture.twist, -0.58, p),
      squash: 0.08 * p,
      coatLag: -0.22 * p,
    };
    const weapon: WeaponState = {
      ...ready.weapon,
      angle: lerp(ready.weapon.angle, def.weaponOrientation.entryAngle, p),
      thrustExt: def.trajectory.kind === 'thrust_linear' ? -3 * p : 0,
    };
    return {
      phase: 'anticipation',
      reach: -0.1 * p,
      lateralPx: 0,
      elevation: 0,
      posture,
      weapon,
      feet: { ...ready.feet, leadX: ready.feet.leadX - 1.5 * p, rearX: ready.feet.rearX - 2 * p, planted: 'both' },
      prepProgress: 0,
      prepOutcome: null,
      activeSkillId: null,
      activeMotionId: def.motionId,
      vfx: emptyVfx(),
      impactMarker: null,
    };
  }

  // ---- CASE 3: Activation Burst (Sword Skill)
  if (
    stroke.kind === 'skill'
    && stroke.activationMs !== null
    && stroke.approachStartMs !== null
    && nowMs >= stroke.activationMs
    && nowMs < stroke.approachStartMs
  ) {
    const p = easeOutPow((nowMs - stroke.activationMs) / Math.max(1, stroke.approachStartMs - stroke.activationMs), 2.2);
    const prepEnd = evalPurePrepPose(def, wp, mods, 1, stroke.activationMs);
    const actPosture: BodyPosture = {
      ...prepEnd.posture,
      lean: def.activationPose.lean,
      crouch: def.activationPose.crouch,
      twist: def.activationPose.twist,
      squash: -0.06,
      coatLag: -0.55,
    };
    const actWeapon: WeaponState = {
      ...prepEnd.weapon,
      angle: def.activationPose.weaponAngle,
      glow: 1,
      trailAlpha: 0.35 * p,
    };
    const vfx = emptyVfx();
    vfx.glowBurst = 1;
    return {
      phase: p < 0.55 ? 'activation' : 'acceleration',
      reach: lerp(-0.06, 0.08, p),
      lateralPx: 0,
      elevation: 0,
      posture: lerpPosture(prepEnd.posture, actPosture, p),
      weapon: lerpWeapon(prepEnd.weapon, actWeapon, p),
      feet: { ...prepEnd.feet, planted: 'rear' },
      prepProgress: 1,
      prepOutcome: stroke.prepHits.at(-1)?.outcome ?? null,
      activeSkillId: stroke.skillId,
      activeMotionId: def.motionId,
      vfx,
      impactMarker: null,
    };
  }

  // ---- CASE 4: Forward Explosive Approach & Strike Into First Impact
  const impacts = stroke.impacts;
  if (impacts.length > 0 && stroke.approachStartMs !== null && nowMs < impacts[0]!.atMs) {
    const firstAt = impacts[0]!.atMs;
    const span = Math.max(1, firstAt - stroke.approachStartMs);
    const rawP = clamp01((nowMs - stroke.approachStartMs) / span);
    const reach = asymmetricApproach(rawP, mods.dashSharpness);
    const sub0 = def.subStrikes?.[0];
    const startAng = sub0 ? sub0.entryAngle : def.weaponOrientation.entryAngle;
    const contactAng = sub0 ? sub0.contactAngle : def.weaponOrientation.contactAngle;
    // Weapon swings decisively in the final 45% of approach so blade apex lands right at t === firstAt.
    const swingT = easeInPow(clamp01((rawP - 0.32) / 0.68), 2.1);
    const isThrust = def.trajectory.kind === 'thrust_linear';
    const lift = reducedMotion ? 0 : Math.sin(rawP * Math.PI) * def.movementProfile.approachLiftApex;

    const posture: BodyPosture = {
      lean: lerp(def.activationPose.lean, 0.48, rawP),
      crouch: lerp(def.activationPose.crouch, 3.8, rawP),
      twist: lerp(def.activationPose.twist, sub0 ? sub0.twist : 0.65, swingT),
      squash: -0.09 * Math.sin(rawP * Math.PI),
      headTilt: -0.04,
      shoulderShift: lerp(-1.5, 4.2, swingT),
      guardBrace: 0,
      coatLag: -0.85 * Math.sin(rawP * Math.PI),
    };
    const weapon: WeaponState = {
      offsetX: lerp(def.prepPose.weaponOffsetX, wp.readyWeapon.offsetX + 4, rawP),
      offsetY: lerp(def.prepPose.weaponOffsetY, wp.readyWeapon.offsetY - 1, rawP),
      angle: lerp(startAng, contactAng, swingT),
      thrustExt: isThrust ? def.trajectory.thrustReach * swingT : (sub0?.thrustExt ?? 0) * swingT,
      glow: stroke.kind === 'skill' ? 1 : 0,
      glowColor: def.vfxProfile.glowColor,
      trailAlpha: reducedMotion ? 0 : Math.sin(rawP * Math.PI) * (stroke.kind === 'skill' ? 0.95 : 0.55),
      arcProgress: swingT,
    };
    const feet: FootPlacement = {
      leadX: lerp(4, 11 * wp.stanceWidth, rawP),
      leadY: lift > 2 ? -3 : -0.5,
      rearX: lerp(-5, -10 * wp.stanceWidth, rawP),
      rearY: lift > 2 ? -2 : 0.5,
      stanceWidth: wp.stanceWidth * 1.35,
      planted: lift > 2 ? 'airborne' : rawP > 0.72 ? 'lead' : 'rear',
    };
    const vfx = emptyVfx();
    vfx.slashArc = rawP > 0.78;
    vfx.arcColor = def.vfxProfile.arcColor;
    vfx.glowBurst = stroke.kind === 'skill' ? 0.85 : 0;

    return {
      phase: rawP < 0.25 ? 'acceleration' : rawP < 0.72 ? 'approach' : 'strike',
      reach,
      lateralPx: Math.sin(rawP * Math.PI) * def.movementProfile.lateralCurvePx * 0.35,
      elevation: lift,
      posture,
      weapon,
      feet,
      prepProgress: stroke.kind === 'skill' ? 1 : 0,
      prepOutcome: stroke.prepHits.at(-1)?.outcome ?? null,
      activeSkillId: stroke.kind === 'skill' ? stroke.skillId : null,
      activeMotionId: def.motionId,
      vfx,
      impactMarker: null,
    };
  }

  // ---- CASE 5: Impacts, Hit-Stop, and Multi-Hit Chaining (NO idle reset between consecutive hits!)
  if (impacts.length > 0 && stroke.followThroughEndMs !== null && nowMs < stroke.followThroughEndMs) {
    // Find the active strike segment k where impacts[k].atMs <= nowMs < impacts[k+1].atMs (or followThroughEndMs)
    let k = 0;
    for (let i = 0; i < impacts.length; i++) {
      if (nowMs >= impacts[i]!.atMs) k = i;
    }
    const imp = impacts[k]!;
    const nextImp = impacts[k + 1] ?? null;
    const sub = def.subStrikes?.[k % (def.subStrikes?.length || 1)];
    const nextSub = nextImp ? def.subStrikes?.[(k + 1) % (def.subStrikes?.length || 1)] : null;
    const age = nowMs - imp.atMs;
    const hitStopDur = reducedMotion ? 0 : Math.min(imp.hitStopMs, nextImp ? (nextImp.atMs - imp.atMs) * 0.35 : imp.hitStopMs);
    const contactAng = sub ? sub.contactAngle : def.weaponOrientation.contactAngle;
    const exitAng = sub ? sub.exitAngle : def.weaponOrientation.exitAngle;
    const isThrust = def.trajectory.kind === 'thrust_linear';

    // Impact / Hit-Stop hold frame right at weapon contact
    if (age <= Math.max(24, hitStopDur)) {
      const holdP = clamp01(age / Math.max(24, hitStopDur));
      const vfx = emptyVfx();
      vfx.sparks = imp.missed ? 0 : 1 - holdP;
      vfx.flash = stroke.kind === 'skill' && !imp.missed && age < 60 ? 1 - age / 60 : 0;
      vfx.slashArc = true;
      vfx.arcColor = def.vfxProfile.arcColor;
      vfx.glowBurst = stroke.kind === 'skill' ? 1 - holdP * 0.4 : 0;
      return {
        phase: age < 22 ? 'impact' : 'hitStop',
        reach: 1,
        lateralPx: sub ? sub.arcSign * 5 : 0,
        elevation: 0,
        posture: {
          lean: sub ? sub.lean : 0.48,
          crouch: 4.5,
          twist: sub ? sub.twist : 0.72,
          squash: -0.04 + 0.08 * holdP,
          headTilt: -0.03,
          shoulderShift: 4.2,
          guardBrace: 0,
          coatLag: -0.35 * (1 - holdP),
        },
        weapon: {
          offsetX: wp.readyWeapon.offsetX + 4,
          offsetY: wp.readyWeapon.offsetY - 1,
          angle: lerp(contactAng, exitAng, holdP * 0.35),
          thrustExt: isThrust ? def.trajectory.thrustReach : (sub?.thrustExt ?? 0),
          glow: stroke.kind === 'skill' ? 1 : 0,
          glowColor: def.vfxProfile.glowColor,
          trailAlpha: reducedMotion ? 0 : 0.85 * (1 - holdP * 0.5),
          arcProgress: 1,
        },
        feet: {
          leadX: 11 * wp.stanceWidth,
          leadY: -0.5,
          rearX: -9.5 * wp.stanceWidth,
          rearY: 0.5,
          stanceWidth: wp.stanceWidth * 1.38,
          planted: 'both',
        },
        prepProgress: 0,
        prepOutcome: null,
        activeSkillId: stroke.kind === 'skill' ? stroke.skillId : null,
        activeMotionId: def.motionId,
        vfx,
        impactMarker: imp.missed
          ? null
          : { active: true, x: 0, y: 0, intensity: 1 - holdP * 0.4, kind: stroke.kind === 'skill' ? 'skill' : 'hit' },
      };
    }

    // Multi-hit chaining: transition directly from strike k's finishing pose into strike k+1!
    if (nextImp && nextSub) {
      const segStart = imp.atMs + Math.max(24, hitStopDur);
      const segSpan = Math.max(1, nextImp.atMs - segStart);
      const u = clamp01((nowMs - segStart) / segSpan);
      const comboTight = clamp(0.45 / mods.comboContinuity, 0.25, 0.55);
      const vfx = emptyVfx();
      vfx.arcColor = def.vfxProfile.arcColor;

      if (u < comboTight) {
        // Carry through exitAngle into next strike's entryAngle without ever returning to idle
        const p = smoothstep(u / comboTight);
        return {
          phase: 'transition',
          reach: lerp(1, 0.9, p),
          lateralPx: lerp(sub ? sub.arcSign * 5 : 0, nextSub.arcSign * -6, p),
          elevation: 0,
          posture: {
            lean: lerp(sub?.lean ?? 0.42, nextSub.lean * 0.65, p),
            crouch: 5.2,
            twist: lerp(sub?.twist ?? 0.65, -nextSub.twist * 0.55, p),
            squash: 0.04 * Math.sin(p * Math.PI),
            headTilt: 0,
            shoulderShift: lerp(4, 1.5, p),
            guardBrace: 0,
            coatLag: 0.2 * Math.sin(p * Math.PI),
          },
          weapon: {
            offsetX: wp.readyWeapon.offsetX + 3,
            offsetY: wp.readyWeapon.offsetY - 1,
            angle: lerp(lerp(contactAng, exitAng, 0.35), nextSub.entryAngle, p),
            thrustExt: lerp(sub?.thrustExt ?? 0, 0, p),
            glow: 0.92,
            glowColor: def.vfxProfile.glowColor,
            trailAlpha: 0.35,
            arcProgress: 0,
          },
          feet: {
            leadX: 10.2 * wp.stanceWidth,
            leadY: -0.5,
            rearX: -8.5 * wp.stanceWidth,
            rearY: 0.5,
            stanceWidth: wp.stanceWidth * 1.32,
            planted: 'lead',
          },
          prepProgress: 0,
          prepOutcome: null,
          activeSkillId: stroke.skillId,
          activeMotionId: def.motionId,
          vfx,
          impactMarker: null,
        };
      }
      // Execute strike k+1 straight from entryAngle -> contactAngle
      const p = easeInPow((u - comboTight) / Math.max(0.01, 1 - comboTight), 2.0);
      vfx.slashArc = p > 0.65;
      return {
        phase: 'strike',
        reach: lerp(0.9, 1.0, p),
        lateralPx: lerp(nextSub.arcSign * -6, nextSub.arcSign * 6, p),
        elevation: 0,
        posture: {
          lean: lerp(nextSub.lean * 0.65, nextSub.lean, p),
          crouch: lerp(5.2, 4.4, p),
          twist: lerp(-nextSub.twist * 0.55, nextSub.twist, p),
          squash: -0.05 * Math.sin(p * Math.PI),
          headTilt: -0.02,
          shoulderShift: lerp(1.5, 4.5, p),
          guardBrace: 0,
          coatLag: -0.55 * p,
        },
        weapon: {
          offsetX: wp.readyWeapon.offsetX + 4,
          offsetY: wp.readyWeapon.offsetY - 1,
          angle: lerp(nextSub.entryAngle, nextSub.contactAngle, p),
          thrustExt: nextSub.thrustExt * p,
          glow: 1,
          glowColor: def.vfxProfile.glowColor,
          trailAlpha: reducedMotion ? 0 : 0.88 * Math.sin(p * Math.PI),
          arcProgress: p,
        },
        feet: {
          leadX: 11 * wp.stanceWidth,
          leadY: -0.5,
          rearX: -9.5 * wp.stanceWidth,
          rearY: 0.5,
          stanceWidth: wp.stanceWidth * 1.38,
          planted: 'both',
        },
        prepProgress: 0,
        prepOutcome: null,
        activeSkillId: stroke.skillId,
        activeMotionId: def.motionId,
        vfx,
        impactMarker: null,
      };
    }

    // Final strike Follow-Through
    const ftStart = imp.atMs + Math.max(24, hitStopDur);
    const ftP = easeOutPow((nowMs - ftStart) / Math.max(1, stroke.followThroughEndMs - ftStart), 2.1);
    const vfx = emptyVfx();
    vfx.slashArc = ftP < 0.45;
    vfx.arcColor = def.vfxProfile.arcColor;
    return {
      phase: 'followThrough',
      reach: 1,
      lateralPx: sub ? sub.arcSign * 5 * (1 - ftP * 0.5) : 0,
      elevation: 0,
      posture: {
        lean: lerp(sub ? sub.lean : 0.48, def.recoveryPose.lean, ftP),
        crouch: lerp(4.5, def.recoveryPose.crouch, ftP),
        twist: lerp(sub ? sub.twist : 0.72, def.recoveryPose.twist, ftP),
        squash: lerp(0.04, 0, ftP),
        headTilt: 0.02 * ftP,
        shoulderShift: lerp(4.2, 2.2, ftP),
        guardBrace: 0,
        coatLag: lerp(-0.35, 0.25, ftP),
      },
      weapon: {
        offsetX: wp.readyWeapon.offsetX + lerp(4, 2.5, ftP),
        offsetY: wp.readyWeapon.offsetY - lerp(1, 0, ftP),
        angle: lerp(lerp(contactAng, exitAng, 0.35), def.recoveryPose.weaponAngle, ftP),
        thrustExt: isThrust ? def.trajectory.thrustReach * (1 - ftP * 0.55) : (sub?.thrustExt ?? 0) * (1 - ftP),
        glow: stroke.kind === 'skill' ? 1 - ftP * 0.7 : 0,
        glowColor: def.vfxProfile.glowColor,
        trailAlpha: reducedMotion ? 0 : 0.4 * (1 - ftP),
        arcProgress: 1,
      },
      feet: {
        leadX: 11 * wp.stanceWidth,
        leadY: -0.5,
        rearX: -9.5 * wp.stanceWidth,
        rearY: 0.5,
        stanceWidth: wp.stanceWidth * 1.38,
        planted: 'both',
      },
      prepProgress: 0,
      prepOutcome: null,
      activeSkillId: stroke.kind === 'skill' ? stroke.skillId : null,
      activeMotionId: def.motionId,
      vfx,
      impactMarker: null,
    };
  }

  // ---- CASE 6: Post-Motion Recovery (vulnerable stiffness before disengagement)
  if (stroke.followThroughEndMs !== null && stroke.retreatStartMs !== null && nowMs < stroke.retreatStartMs) {
    const p = smoothstep((nowMs - stroke.followThroughEndMs) / Math.max(1, stroke.retreatStartMs - stroke.followThroughEndMs));
    return {
      phase: 'recovery',
      reach: lerp(1, 0.96, p),
      lateralPx: 0,
      elevation: 0,
      posture: {
        lean: lerp(def.recoveryPose.lean, def.recoveryPose.lean * 0.82, p),
        crouch: def.recoveryPose.crouch + Math.sin(p * Math.PI) * 1.2,
        twist: lerp(def.recoveryPose.twist, def.recoveryPose.twist * 0.65, p),
        squash: 0.02,
        headTilt: 0.05,
        shoulderShift: lerp(2.2, 1.0, p),
        guardBrace: 0,
        coatLag: lerp(0.25, 0.05, p),
      },
      weapon: {
        offsetX: wp.readyWeapon.offsetX + 2.5 * (1 - p * 0.4),
        offsetY: wp.readyWeapon.offsetY + 1.5 * p,
        angle: lerp(def.recoveryPose.weaponAngle, lerp(def.recoveryPose.weaponAngle, wp.readyWeapon.angle, 0.35), p),
        thrustExt: 0,
        glow: stroke.kind === 'skill' ? 0.3 * (1 - p) : 0,
        glowColor: def.vfxProfile.glowColor,
        trailAlpha: 0,
        arcProgress: 0,
      },
      feet: {
        leadX: 10.5 * wp.stanceWidth,
        leadY: -0.5,
        rearX: -9 * wp.stanceWidth,
        rearY: 0.5,
        stanceWidth: wp.stanceWidth * 1.32,
        planted: 'both',
      },
      prepProgress: 0,
      prepOutcome: null,
      activeSkillId: stroke.kind === 'skill' ? stroke.skillId : null,
      activeMotionId: def.motionId,
      vfx: emptyVfx(),
      impactMarker: null,
    };
  }

  // ---- CASE 7: Asymmetric Curved Airborne Retreat -> Landing -> Transition to Stance
  if (stroke.retreatStartMs !== null && stroke.retreatEndMs !== null && nowMs < stroke.retreatEndMs) {
    const p = clamp01((nowMs - stroke.retreatStartMs) / Math.max(1, stroke.retreatEndMs - stroke.retreatStartMs));
    const backX = asymmetricRetreatX(p, mods.retreatAgility);
    const lift = reducedMotion ? 0 : asymmetricRetreatLift(p, def.movementProfile.retreatLiftApex, mods.retreatAgility);
    const squash = reducedMotion ? 0 : landingSquash(p, mods.retreatAgility);
    const airRatio = clamp(0.84 - (mods.retreatAgility - 1) * 0.05, 0.74, 0.88);
    const phase: MotionPhase = p < airRatio ? 'retreat' : p < 0.94 ? 'landing' : 'transition';

    const recStartAngle = lerp(def.recoveryPose.weaponAngle, wp.readyWeapon.angle, 0.35);
    const posture: BodyPosture = {
      lean: lerp(def.recoveryPose.lean * 0.82, wp.readyPosture.lean, p) - (lift / 35) * 0.32,
      crouch: lerp(def.recoveryPose.crouch, wp.readyPosture.crouch, p) + squash * 24,
      twist: lerp(def.recoveryPose.twist * 0.65, wp.readyPosture.twist, easeOutPow(p, 2)),
      squash,
      headTilt: lerp(0.05, wp.readyPosture.headTilt, p),
      shoulderShift: lerp(1.0, wp.readyPosture.shoulderShift, p),
      guardBrace: 0,
      coatLag: lift > 1 ? 0.65 : lerp(0.3, 0, clamp01((p - airRatio) / Math.max(0.01, 1 - airRatio))),
    };
    const weapon: WeaponState = {
      offsetX: lerp(wp.readyWeapon.offsetX + 1.5, wp.readyWeapon.offsetX, easeOutPow(p, 2)),
      offsetY: lerp(wp.readyWeapon.offsetY + 1.5, wp.readyWeapon.offsetY, easeOutPow(p, 2)),
      angle: lerp(recStartAngle, wp.readyWeapon.angle, smoothstep(p)),
      thrustExt: 0,
      glow: 0,
      glowColor: def.vfxProfile.glowColor,
      trailAlpha: 0,
      arcProgress: 0,
    };
    const feet: FootPlacement = {
      leadX: lerp(10.5 * wp.stanceWidth, 5.5 * wp.stanceWidth, backX) + (lift > 2 ? 2.5 : 0),
      leadY: lift > 2 ? -3.5 : -0.5,
      rearX: lerp(-9 * wp.stanceWidth, -5.5 * wp.stanceWidth, backX) - (lift > 2 ? 3 : 0),
      rearY: lift > 2 ? -1.5 : 0,
      stanceWidth: lerp(wp.stanceWidth * 1.32, wp.stanceWidth, backX),
      planted: lift > 1.5 ? 'airborne' : 'both',
    };

    return {
      phase,
      reach: 0.96 * (1 - backX),
      lateralPx: Math.sin(p * Math.PI) * -def.movementProfile.lateralCurvePx * 0.45,
      elevation: lift,
      posture,
      weapon,
      feet,
      prepProgress: 0,
      prepOutcome: null,
      activeSkillId: null,
      activeMotionId: def.motionId,
      vfx: emptyVfx(),
      impactMarker: null,
    };
  }

  return ready;
}

/** Compute formation slot ownership & overlapping Switch ground interpolation at `nowMs`. */
function evaluateFormation(
  compiled: CompiledChoreography,
  nowMs: number,
  layout: FieldLayoutLike,
  reducedMotion: boolean,
): {
  slots: number[];
  ground: Point[];
  lift: number[];
  switchRole: ({ kind: 'offensive' | 'defensive'; role: 'from' | 'to'; progress: number } | null)[];
  overlay: ChoreographyFrame['switchOverlay'];
} {
  const count = compiled.encounter.hunters.length;
  const owners = [...compiled.encounter.initialSlots];
  type SlotMove = {
    fromPt: Point;
    toPt: Point;
    startMs: number;
    endMs: number;
    outgoing: boolean;
    cover: boolean;
  };
  const moves = new Map<number, SlotMove>();
  const switchRole: ({ kind: 'offensive' | 'defensive'; role: 'from' | 'to'; progress: number } | null)[] = Array(count).fill(null);
  let overlay: ChoreographyFrame['switchOverlay'] = null;

  const evalActor = (i: number, t: number): { pt: Point; lift: number } => {
    const m = moves.get(i);
    if (!m) return { pt: layout.hunter(owners[i] ?? i), lift: 0 };
    const p = reducedMotion ? 1 : clamp01((t - m.startMs) / Math.max(1, m.endMs - m.startMs));
    if (p <= 0) return { pt: m.fromPt, lift: 0 };
    if (p >= 1) return { pt: m.toPt, lift: 0 };

    // Outgoing hunter: curved airborne retreat; Incoming hunter: short explosive forward approach
    const k = m.outgoing
      ? asymmetricRetreatX(p, compiled.modifiers.retreatAgility)
      : asymmetricApproach(p, compiled.modifiers.dashSharpness);
    const pt = lerpPoint(m.fromPt, m.toPt, k);

    // Opposite lateral separation perpendicular to ground diagonal so crossing silhouettes stay distinct!
    const dx = m.toPt.x - m.fromPt.x;
    const dy = m.toPt.y - m.fromPt.y;
    const dist = Math.hypot(dx, dy) || 1;
    const nx = -dy / dist;
    const ny = dx / dist;
    const sep = reducedMotion ? 0 : Math.sin(p * Math.PI) * (m.outgoing ? 14 : -14) * layout.scale;
    pt.x += nx * sep;
    pt.y += ny * sep;

    const lift = reducedMotion
      ? 0
      : m.outgoing
        ? asymmetricRetreatLift(p, m.cover ? 12 : 22, compiled.modifiers.retreatAgility)
        : Math.sin(p * Math.PI) * (m.cover ? 6 : 5);
    return { pt, lift };
  };

  for (const sw of compiled.switches) {
    if (nowMs < sw.declaredMs) break;
    const fromAt = evalActor(sw.from, sw.outgoingStartMs).pt;
    const toAt = evalActor(sw.to, sw.incomingStartMs).pt;
    const oldFromSlot = owners[sw.from]!;
    owners[sw.from] = owners[sw.to]!;
    owners[sw.to] = oldFromSlot;

    moves.set(sw.from, {
      fromPt: fromAt,
      toPt: layout.hunter(owners[sw.from]!),
      startMs: sw.outgoingStartMs,
      endMs: sw.outgoingEndMs,
      outgoing: true,
      cover: sw.cover,
    });
    moves.set(sw.to, {
      fromPt: toAt,
      toPt: layout.hunter(owners[sw.to]!),
      startMs: sw.incomingStartMs,
      endMs: sw.incomingArriveMs,
      outgoing: false,
      cover: sw.cover,
    });

    if (nowMs >= sw.declaredMs && nowMs <= Math.max(sw.outgoingEndMs, sw.incomingSettleMs)) {
      const pFrom = clamp01((nowMs - sw.outgoingStartMs) / Math.max(1, sw.outgoingEndMs - sw.outgoingStartMs));
      const pTo = clamp01((nowMs - sw.incomingStartMs) / Math.max(1, sw.incomingSettleMs - sw.incomingStartMs));
      switchRole[sw.from] = { kind: sw.cover ? 'defensive' : 'offensive', role: 'from', progress: pFrom };
      switchRole[sw.to] = { kind: sw.cover ? 'defensive' : 'offensive', role: 'to', progress: pTo };
      overlay = {
        kind: sw.cover ? 'defensive' : 'offensive',
        from: sw.from,
        to: sw.to,
        progress: clamp01((nowMs - sw.declaredMs) / Math.max(1, Math.max(sw.outgoingEndMs, sw.incomingArriveMs) - sw.declaredMs)),
      };
    }
  }

  const res = owners.map((_, i) => evalActor(i, nowMs));
  return {
    slots: owners,
    ground: res.map((r) => r.pt),
    lift: res.map((r) => r.lift),
    switchRole,
    overlay,
  };
}

function hpAt(frames: HpKeyframe[] | undefined, nowMs: number): number {
  if (!frames || frames.length === 0) return 1;
  let val = frames[0]!.frac;
  for (const f of frames) {
    if (f.atMs <= nowMs) val = f.frac;
    else break;
  }
  return val;
}

function contactToward(from: Point, to: Point, reach: number, clearancePx: number, scale: number): Point {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const d = Math.hypot(dx, dy);
  if (d <= 0.001) return { ...from };
  const travel = Math.max(0, d - clearancePx * scale);
  const k = (travel / d) * reach;
  return { x: from.x + dx * k, y: from.y + dy * k };
}

/**
 * Pure, deterministic, frame-rate-independent choreography sampler at any simulation timestamp.
 */
export function sampleChoreographyAt(
  compiled: CompiledChoreography,
  simTimeMs: number,
  layout: FieldLayoutLike,
  options: SampleOptions = {},
): ChoreographyFrame {
  const reducedMotion = Boolean(options.reducedMotion);
  const nowMs = clamp(simTimeMs, 0, compiled.durationMs);
  const { timeScale, hitStopActive, localFrozenActors } = evaluateTimeScaleAt(nowMs, compiled.beats, reducedMotion);

  const form = evaluateFormation(compiled, nowMs, layout, reducedMotion);
  const enemyBase = layout.enemy(0);
  const actors: ActorPoseState[] = [];

  // 1. Sample Enemy Actor(s)
  const mainEnemyAction = [...compiled.enemyActions]
    .filter((ea) => ea.foeIndex === 0)
    .reverse()
    .find((ea) => {
      const start = ea.windStartMs ?? ea.approachStartMs ?? ea.impactMs ?? 0;
      const end = ea.brokenAtMs !== null ? ea.brokenAtMs + 440 : (ea.retreatEndMs ?? (ea.windEndMs ?? start) + 300);
      return nowMs >= start && nowMs <= end;
    });

  // Enemy recoil from hunter hits or breaks
  let enemyRecoil = 0;
  let enemyHurt = 0;
  let enemyBreakActive = false;
  for (const list of compiled.strokesByHunter) {
    for (const st of list) {
      for (const imp of st.impacts) {
        if (!imp.missed && nowMs >= imp.atMs && nowMs < imp.atMs + 280) {
          const w = st.kind === 'skill' ? 1.15 : 0.65;
          enemyRecoil = Math.max(enemyRecoil, recoilImpulse(nowMs - imp.atMs, 280) * w);
          enemyHurt = Math.max(enemyHurt, 1 - clamp01((nowMs - imp.atMs) / 140));
        }
      }
    }
  }
  if (mainEnemyAction?.brokenAtMs !== null && mainEnemyAction?.brokenAtMs !== undefined && nowMs >= mainEnemyAction.brokenAtMs) {
    const age = nowMs - mainEnemyAction.brokenAtMs;
    if (age < 420) {
      enemyRecoil = Math.max(enemyRecoil, recoilImpulse(age, 420) * 1.45);
      enemyHurt = Math.max(enemyHurt, 1 - clamp01(age / 220));
      enemyBreakActive = true;
    }
  }

  // Evaluate main enemy position & phase
  const enemyFreezeMs = localFrozenActors.has(-1) ? snapToBeatStart(nowMs, compiled.beats, -1) : nowMs;
  let enemyPhase: MotionPhase = 'ready';
  let enemyReach = 0;
  let enemyLift = 0;
  let enemyLean = 0;
  let enemyCrouch = 0;
  let enemySquash = 0;
  let enemyTarget = 0;
  let telegraph: ChoreographyFrame['telegraph'] = null;

  if (mainEnemyAction) {
    enemyTarget = mainEnemyAction.targetActor;
    if (mainEnemyAction.brokenAtMs !== null && enemyFreezeMs >= mainEnemyAction.brokenAtMs) {
      enemyPhase = enemyFreezeMs < mainEnemyAction.brokenAtMs + 90 ? 'impact' : 'recovery';
      enemyLean = 0.28 * enemyRecoil;
      enemySquash = 0.14 * enemyRecoil;
    } else if (
      mainEnemyAction.windStartMs !== null
      && enemyFreezeMs >= mainEnemyAction.windStartMs
      && enemyFreezeMs < (mainEnemyAction.approachStartMs ?? mainEnemyAction.brokenAtMs ?? mainEnemyAction.windEndMs ?? mainEnemyAction.windStartMs)
    ) {
      const windEnd = mainEnemyAction.windEndMs ?? mainEnemyAction.approachStartMs ?? (mainEnemyAction.windStartMs + 500);
      const p = clamp01((enemyFreezeMs - mainEnemyAction.windStartMs) / Math.max(1, windEnd - mainEnemyAction.windStartMs));
      enemyPhase = 'weaponPrep';
      enemyReach = -0.09 * smoothstep(p);
      enemyCrouch = 4.5 * smoothstep(p);
      enemyLean = 0.16 * smoothstep(p);
      enemySquash = 0.08 * smoothstep(p);
      telegraph = {
        from: enemyBase,
        to: form.ground[enemyTarget] ?? layout.hunter(0),
        progress: p,
        broken: false,
        targetActor: enemyTarget,
        ability: mainEnemyAction.ability,
      };
    } else if (mainEnemyAction.approachStartMs !== null && mainEnemyAction.impactMs !== null && enemyFreezeMs < mainEnemyAction.impactMs) {
      const p = clamp01((enemyFreezeMs - mainEnemyAction.approachStartMs) / Math.max(1, mainEnemyAction.impactMs - mainEnemyAction.approachStartMs));
      enemyPhase = p < 0.68 ? 'approach' : 'strike';
      enemyReach = asymmetricApproach(p, 2.7);
      enemyLean = -0.26 * p;
      enemySquash = -0.08 * Math.sin(p * Math.PI);
    } else if (mainEnemyAction.impactMs !== null && mainEnemyAction.retreatEndMs !== null && enemyFreezeMs < mainEnemyAction.retreatEndMs) {
      const age = enemyFreezeMs - mainEnemyAction.impactMs;
      if (age < 75) {
        enemyPhase = age < 30 ? 'impact' : 'followThrough';
        enemyReach = 1;
        enemyLean = -0.24;
      } else {
        const p = clamp01((age - 75) / Math.max(1, mainEnemyAction.retreatEndMs - mainEnemyAction.impactMs - 75));
        enemyPhase = p < 0.85 ? 'retreat' : 'landing';
        enemyReach = 1 - asymmetricRetreatX(p, 1);
        enemyLift = reducedMotion ? 0 : asymmetricRetreatLift(p, 12, 1);
        enemySquash = reducedMotion ? 0 : landingSquash(p, 1);
      }
    }
  }

  const enemyTargetGround = form.ground[enemyTarget] ?? layout.hunter(0);
  const enemyGround = contactToward(enemyBase, enemyTargetGround, reducedMotion ? 0 : enemyReach, 40, layout.scale);
  if (!reducedMotion && enemyRecoil > 0) {
    enemyGround.x += enemyRecoil * 18 * layout.scale;
    enemyGround.y -= enemyRecoil * 8 * layout.scale;
  }
  const enemyDead = compiled.encounter.enemyDeadAtMs !== null && nowMs >= compiled.encounter.enemyDeadAtMs;

  actors.push({
    actorIndex: -1,
    role: 'enemy',
    name: compiled.encounter.enemy.name,
    weapon: null,
    sprite: compiled.enemySprite,
    phase: enemyPhase,
    slotIndex: 0,
    groundPos: enemyGround,
    rootPos: { x: enemyGround.x, y: enemyGround.y - enemyLift * layout.scale },
    elevation: enemyLift,
    facing: -1,
    posture: {
      lean: enemyLean + enemyRecoil * 0.24,
      crouch: enemyCrouch,
      twist: 0,
      squash: enemySquash + enemyRecoil * 0.12,
      headTilt: 0,
      shoulderShift: 0,
      guardBrace: 0,
      coatLag: 0,
    },
    weaponState: {
      offsetX: -12,
      offsetY: -20,
      angle: 0,
      thrustExt: 0,
      glow: 0,
      glowColor: '#ff7043',
      trailAlpha: 0,
      arcProgress: 0,
    },
    feet: { leadX: -12, leadY: 0, rearX: 12, rearY: 0, stanceWidth: 1, planted: enemyLift > 1 ? 'airborne' : 'both' },
    shadow: {
      x: enemyGround.x,
      y: enemyGround.y + 1,
      radiusX: Math.max(12, 26 - enemyLift * 0.3),
      radiusY: Math.max(3, 7 - enemyLift * 0.08),
      alpha: clamp(0.38 - enemyLift * 0.008, 0.14, 0.38),
    },
    activeSkillId: null,
    activeMotionId: null,
    prepProgress: telegraph?.progress ?? 0,
    prepOutcome: null,
    hurtIntensity: enemyHurt,
    hpFrac: hpAt(compiled.encounter.enemyHp, nowMs),
    down: enemyDead,
    impactMarker: enemyBreakActive
      ? { active: true, x: enemyGround.x, y: enemyGround.y - 24 * layout.scale, intensity: enemyHurt, kind: 'break' }
      : null,
    trajectoryPoints: [],
    vfx: {
      ...emptyVfx(),
      sparks: enemyBreakActive ? enemyHurt : 0,
      flash: enemyHurt > 0.4 ? enemyHurt : 0,
    },
  });

  // 2. Sample Each Hunter Actor
  for (let i = 0; i < compiled.encounter.hunters.length; i++) {
    const h = compiled.encounter.hunters[i]!;
    const weapon = compiled.hunterWeapons[i] ?? 'oneHandedSword';
    const wp = WEAPON_PROFILES[weapon];
    const actorSampleMs = localFrozenActors.has(i) ? snapToBeatStart(nowMs, compiled.beats, i) : nowMs;
    const strokes = compiled.strokesByHunter[i] ?? [];
    const activeStroke = strokes.find((st) => {
      const end = st.cutEndMs ?? st.retreatEndMs ?? (st.prepStartMs + 500);
      return actorSampleMs >= st.prepStartMs && actorSampleMs < end;
    });

    const downAt = compiled.encounter.hunterDownAtMs[i];
    const isDown = downAt !== null && downAt !== undefined && nowMs >= downAt;

    let raw: RawPose = activeStroke && !isDown
      ? evalHunterStroke(activeStroke, wp, compiled.modifiers, actorSampleMs, i, reducedMotion)
      : makeReadyPose(wp, compiled.modifiers, actorSampleMs, i);

    // Apply Defensive Switch emergency guard brace / Offensive Switch posture accents
    const swRole = form.switchRole[i];
    if (swRole && !isDown) {
      if (swRole.kind === 'defensive' && swRole.role === 'to') {
        // Emergency interposition guardian posture (never invents an attack!)
        const brace = easeOutPow(clamp01(swRole.progress * 3.2), 2.0) * (1 - clamp01((swRole.progress - 0.8) / 0.2));
        raw.posture = {
          ...raw.posture,
          lean: lerp(raw.posture.lean, 0.26, brace),
          crouch: Math.max(raw.posture.crouch, 6.2 * brace),
          guardBrace: Math.max(raw.posture.guardBrace, brace),
          coatLag: -0.45 * Math.sin(swRole.progress * Math.PI),
        };
        raw.weapon = {
          ...raw.weapon,
          offsetX: lerp(raw.weapon.offsetX, wp.readyWeapon.offsetX + 5, brace),
          offsetY: lerp(raw.weapon.offsetY, wp.readyWeapon.offsetY - 2, brace),
          angle: lerp(raw.weapon.angle, -0.32, brace),
        };
        raw.vfx.guardRing = brace > 0.2;
        raw.vfx.switchCall = 'defensive';
        if (swRole.progress >= 0.62) {
          raw.feet = { ...raw.feet, planted: 'both', stanceWidth: wp.stanceWidth * 1.3 };
        }
        if (raw.phase === 'ready') raw.phase = swRole.progress < 0.62 ? 'approach' : 'anticipation';
      } else if (swRole.kind === 'offensive') {
        raw.vfx.switchCall = 'offensive';
        if (swRole.role === 'from' && raw.phase === 'ready') {
          raw.phase = swRole.progress < 0.82 ? 'retreat' : 'landing';
          raw.posture.lean -= 0.22 * Math.sin(swRole.progress * Math.PI);
          raw.posture.coatLag = 0.7 * Math.sin(swRole.progress * Math.PI);
        } else if (swRole.role === 'to' && raw.phase === 'ready') {
          raw.phase = swRole.progress < 0.35 ? 'anticipation' : 'approach';
          raw.posture.lean += 0.25 * Math.sin(swRole.progress * Math.PI);
          raw.posture.crouch += 4.2 * Math.sin(swRole.progress * Math.PI);
        }
      }
    }

    // Apply non-preparation hit reactions (e.g. hit during Sword Skill recovery, defensive guard absorb, or idle hit)
    // Always overlays smoothly onto current evaluated pose -> zero idle snap!
    let hurtIntensity = 0;
    let knockOffset = 0;
    const nonPrepHits = compiled.encounter.actorHits.filter(
      (ah) => ah.actorIndex === i && ah.duringPrepActionSeq === null && nowMs >= ah.atMs && nowMs < ah.atMs + 320,
    );
    for (const ah of nonPrepHits) {
      const age = nowMs - ah.atMs;
      const dur = ah.heavy ? 310 : 230;
      const imp = recoilImpulse(age, dur) / compiled.modifiers.recoilResistance;
      if (imp <= 0) continue;
      const isGuard = ah.res === 'guard';
      const weight = isGuard ? 0.5 : ah.heavy ? 1.35 : 0.85;
      hurtIntensity = Math.max(hurtIntensity, clamp01(1 - age / 150) * (isGuard ? 0.45 : 1));
      knockOffset = Math.max(knockOffset, imp * 16 * weight);
      raw.posture = {
        ...raw.posture,
        lean: raw.posture.lean - 0.34 * imp * weight,
        crouch: raw.posture.crouch + 4.5 * imp * weight,
        squash: raw.posture.squash + 0.11 * imp * weight,
        headTilt: raw.posture.headTilt + 0.18 * imp * weight,
        guardBrace: isGuard ? 1 : raw.posture.guardBrace,
        coatLag: raw.posture.coatLag + 0.65 * imp * weight,
      };
      raw.weapon = {
        ...raw.weapon,
        angle: raw.weapon.angle + (isGuard ? -0.18 : 0.42) * imp * weight,
      };
      if (isGuard) raw.vfx.guardRing = true;
      raw.vfx.sparks = Math.max(raw.vfx.sparks, age < 110 ? 1 - age / 110 : 0);
      if (age < 105) {
        raw.impactMarker = {
          active: true,
          x: 0,
          y: 0,
          intensity: 1 - age / 105,
          kind: isGuard ? 'guard' : 'hit',
        };
      }
    }

    // Also reflect prep-hit flash intensity for visual readability
    if (activeStroke) {
      for (const ph of activeStroke.prepHits) {
        if (nowMs >= ph.atMs && nowMs < ph.atMs + 140) {
          hurtIntensity = Math.max(hurtIntensity, 1 - (nowMs - ph.atMs) / 140);
        }
      }
    }

    // Combine formation ground slot + attack reach toward enemy + lateral curve + knockback
    const baseGround = form.ground[i] ?? layout.hunter(form.slots[i] ?? i);
    const clearance = activeStroke ? activeStroke.motionDef.movementProfile.clearancePx : wp.clearancePx;
    const attackGround = contactToward(baseGround, enemyGround, reducedMotion || isDown ? 0 : raw.reach, clearance, layout.scale);

    // Add lateral separation perpendicular to attack axis
    const adx = enemyGround.x - baseGround.x;
    const ady = enemyGround.y - baseGround.y;
    const ad = Math.hypot(adx, ady) || 1;
    const anx = -ady / ad;
    const any = adx / ad;
    const groundPos: Point = {
      x: attackGround.x + (reducedMotion ? 0 : anx * raw.lateralPx * layout.scale - knockOffset * layout.scale),
      y: attackGround.y + (reducedMotion ? 0 : any * raw.lateralPx * layout.scale + knockOffset * 0.45 * layout.scale),
    };

    const elevation = reducedMotion || isDown ? 0 : Math.max(raw.elevation, form.lift[i] ?? 0);
    const rootPos: Point = { x: groundPos.x, y: groundPos.y - elevation * layout.scale };

    // Build trajectory points for inspection/trail rendering when attacking
    const trajectoryPoints: Point[] = [];
    if (raw.reach > 0.05 || raw.phase === 'strike' || raw.phase === 'impact' || raw.phase === 'followThrough') {
      for (let s = 0; s <= 6; s++) {
        const frac = s / 6;
        const p = contactToward(baseGround, enemyGround, frac, clearance, layout.scale);
        trajectoryPoints.push({ x: p.x, y: p.y - 24 * layout.scale });
      }
    }

    const impactMarker = raw.impactMarker
      ? {
          ...raw.impactMarker,
          x: raw.impactMarker.kind === 'skill' || (raw.impactMarker.kind === 'hit' && raw.reach > 0.5)
            ? enemyGround.x - 10 * layout.scale
            : groundPos.x + 6 * layout.scale,
          y: raw.impactMarker.kind === 'skill' || (raw.impactMarker.kind === 'hit' && raw.reach > 0.5)
            ? enemyGround.y - 24 * layout.scale
            : rootPos.y - 24 * layout.scale,
        }
      : null;

    actors.push({
      actorIndex: i,
      role: 'hunter',
      name: h.name,
      weapon,
      phase: isDown ? 'recovery' : raw.phase,
      slotIndex: form.slots[i] ?? i,
      groundPos,
      rootPos,
      elevation,
      facing: 1,
      posture: raw.posture,
      weaponState: raw.weapon,
      feet: raw.feet,
      shadow: {
        x: groundPos.x + 2 * layout.scale,
        y: groundPos.y + 1,
        radiusX: Math.max(9, 18 - elevation * 0.24),
        radiusY: Math.max(2.5, 5 - elevation * 0.07),
        alpha: clamp(0.36 - elevation * 0.008, 0.14, 0.36),
      },
      activeSkillId: raw.activeSkillId,
      activeMotionId: raw.activeMotionId,
      prepProgress: raw.prepProgress,
      prepOutcome: raw.prepOutcome,
      hurtIntensity,
      hpFrac: hpAt(compiled.encounter.hunterHp[i], nowMs),
      down: isDown,
      impactMarker,
      trajectoryPoints,
      vfx: raw.vfx,
    });
  }

  // Active banner / callout at timestamp
  const banner = [...compiled.encounter.banners]
    .reverse()
    .find((b) => nowMs >= b.atMs && nowMs - b.atMs < 950);
  const callout = [...compiled.encounter.callouts]
    .reverse()
    .find((c) => nowMs >= c.atMs && nowMs - c.atMs < 750);
  const activeEventCount = compiled.encounter.events.filter((e) => e.t <= nowMs).length;

  return {
    timeMs: nowMs,
    presentationTimeMs: options.presentationTimeMs ?? nowMs,
    timeScale,
    hitStopActive,
    actors,
    formationSlots: form.slots,
    activeEventCount,
    telegraph,
    banner: banner ? { text: banner.text, color: banner.color, ageMs: nowMs - banner.atMs } : null,
    callout: callout ? { text: callout.text, color: callout.color, ageMs: nowMs - callout.atMs } : null,
    switchOverlay: form.overlay,
  };
}

function snapToBeatStart(nowMs: number, beats: PresentationBeat[], actorIndex: number): number {
  for (const b of beats) {
    if (b.kind === 'hit_stop' && b.localActors?.includes(actorIndex) && nowMs >= b.startMs && nowMs < b.endMs) {
      return b.startMs;
    }
  }
  return nowMs;
}
