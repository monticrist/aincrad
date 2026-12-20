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
  switchDashKinematics,
  switchRetreatX,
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
  /** If this stroke is the linked incoming strike of an Offensive Switch, its pre-Switch rear slot. */
  switchInFromSlot?: number | null;
  /** If an outgoing Switch takes over disengagement from this stroke, stop this stroke's own retreat here. */
  switchOutCutoffMs?: number | null;
}

export interface CompiledSwitch {
  seq: number;
  from: number;
  to: number;
  fromSlotBefore: number;
  fromSlotAfter: number;
  toSlotBefore: number;
  toSlotAfter: number;
  declaredMs: number;
  cover: boolean;
  prepared: boolean;
  /** When outgoing actor starts unified Switch retreat */
  outgoingStartMs: number;
  outgoingEndMs: number;
  /** When incoming actor starts unified Switch advance/intercept (정지 -> 급가속 -> 유지 -> 정지) */
  incomingStartMs: number;
  incomingArriveMs: number;
  incomingSettleMs: number;
  linkedImpactMs: number | null;
  linkedIncomingActionSeq: number | null;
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

    // The server may aggregate damage. Spread visual contacts before the recorded
    // resolution, preserving the actual final hit, total damage and switch timing.
    const strikes = visualStrikes(sa, motionDef.supportedHits);
    const impacts = strikes.map((st, idx) => ({
      atMs: st.atMs,
      dmg: st.dmg,
      missed: st.missed,
      isSwitchIn: st.isSwitchIn,
      hitStopMs: st.missed
        ? 0
        : Math.round(motionDef.phases.hitStopMs * (idx === strikes.length - 1 ? 1 : 0.65) * modifiers.impactPower),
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
  // Track exact slot ownership sequentially so every Switch carries explicit before/after slots
  // and unifies movement into ONE world-space path (zero double-displacement / zero teleport).
  const slotOwners = [...encounter.initialSlots];
  const switches: CompiledSwitch[] = encounter.switches.map((sw: AdaptedSwitch) => {
    const syncScale = clamp(1 / modifiers.switchSync, 0.78, 1.22);
    const fromSlotBefore = slotOwners[sw.from] ?? sw.from;
    const toSlotBefore = slotOwners[sw.to] ?? sw.to;
    slotOwners[sw.from] = toSlotBefore;
    slotOwners[sw.to] = fromSlotBefore;
    const fromSlotAfter = toSlotBefore;
    const toSlotAfter = fromSlotBefore;

    if (sw.cover) {
      const outStart = sw.declaredMs + 25;
      const outDur = Math.round(410 * syncScale);
      const inStart = sw.declaredMs;
      const inArrive = sw.interceptImpactMs !== null
        ? Math.max(inStart + 150, Math.min(sw.interceptImpactMs - 24, inStart + Math.round(235 * syncScale)))
        : inStart + Math.round(260 * syncScale);
      const inSettle = Math.max(inArrive + 150, (sw.interceptImpactMs ?? inArrive + 30) + 180);

      // If the protected ally (`sw.from`) has a Sword Skill firing after stepping back to a rear slot,
      // grant proportional approach runway for the longer rear-to-enemy distance so it never spikes.
      if (fromSlotAfter >= 3) {
        for (const st of strokesByHunter[sw.from] ?? []) {
          if (st.impacts.length > 0 && st.impacts[0]!.atMs > outStart + outDur && st.approachStartMs !== null) {
            const firstImpact = st.impacts[0]!.atMs;
            const rearApproachMs = Math.max(185, Math.round(st.motionDef.phases.approachMs * 1.85));
            const desiredStart = Math.max(outStart + outDur + 5, st.prepStartMs + 110, firstImpact - rearApproachMs);
            if (desiredStart < st.approachStartMs) {
              st.approachStartMs = desiredStart;
              st.activationMs = Math.max(st.prepStartMs + 70, st.approachStartMs - st.motionDef.phases.accelerationMs);
              if (st.retreatStartMs !== null && st.retreatEndMs !== null) {
                const newSpan = firstImpact - st.approachStartMs;
                st.retreatEndMs = Math.max(st.retreatEndMs, st.retreatStartMs + Math.round(newSpan * 2.4));
              }
            }
          }
        }
      }

      // Subtle presentation beat for callout legibility without stalling into a snap
      beats.push({
        startMs: sw.declaredMs,
        endMs: sw.declaredMs + 95,
        timeScale: 0.78,
        localActors: null,
        kind: 'switch_defensive',
      });
      return {
        seq: sw.seq,
        from: sw.from,
        to: sw.to,
        fromSlotBefore,
        fromSlotAfter,
        toSlotBefore,
        toSlotAfter,
        declaredMs: sw.declaredMs,
        cover: true,
        prepared: sw.prepared,
        outgoingStartMs: outStart,
        outgoingEndMs: outStart + outDur,
        incomingStartMs: inStart,
        incomingArriveMs: inArrive,
        incomingSettleMs: inSettle,
        linkedImpactMs: null,
        linkedIncomingActionSeq: null,
        interceptImpactMs: sw.interceptImpactMs,
      };
    }

    // Offensive Switch (SAO canon):
    // 1. Outgoing hunter hands off smoothly from its exact position at `outStart` (usually enemy contact
    //    right after creating the knockback break) into ONE curved airborne backstep to `fromSlotAfter`.
    // 2. Incoming hunter launches from `toSlotBefore` along ONE 4-stage dash (정지 -> 급가속 -> 유지 -> 정지)
    //    crossing past the outgoing hunter on the opposite lateral lane straight into `linkedImpactMs`.
    const outDur = Math.round(480 * syncScale);
    const outStart = sw.declaredMs + 15;
    const inStart = sw.declaredMs + 10;

    // Hand off outgoing hunter's preceding stroke cleanly at `outStart` WITHOUT rewriting/rewinding its retreatStartMs.
    const fromStrokes = strokesByHunter[sw.from] ?? [];
    const prevFrom = [...fromStrokes].reverse().find(
      (st) => st.prepStartMs < outStart && (st.retreatEndMs ?? 0) > outStart,
    );
    if (prevFrom) {
      prevFrom.switchOutCutoffMs = outStart;
    }

    // Link incoming hunter's Sword Skill stroke (if present) so its approach IS the unified Switch-in dash.
    const toStrokes = strokesByHunter[sw.to] ?? [];
    const nextToStroke = sw.linkedImpactMs !== null
      ? toStrokes.find(
          (st) => st.impacts.length > 0 && Math.abs(st.impacts[0]!.atMs - sw.linkedImpactMs!) <= 25 && st.impacts[0]!.atMs > sw.declaredMs,
        )
      : undefined;

    let inArrive: number;
    let inSettle: number;
    let linkedIncomingActionSeq: number | null = null;

    if (nextToStroke && nextToStroke.impacts.length > 0) {
      const firstImpact = nextToStroke.impacts[0]!.atMs;
      const unifiedStart = Math.min(firstImpact - 140, inStart);
      nextToStroke.approachStartMs = Math.max(nextToStroke.prepStartMs + 50, unifiedStart);
      nextToStroke.activationMs = Math.max(nextToStroke.prepStartMs + 30, nextToStroke.approachStartMs - 25);
      nextToStroke.switchInFromSlot = toSlotBefore;
      inArrive = firstImpact;
      inSettle = firstImpact + 180;
      linkedIncomingActionSeq = nextToStroke.actionSeq;
    } else {
      inArrive = inStart + Math.round(320 * syncScale);
      inSettle = inArrive + 150;
    }

    beats.push({
      startMs: sw.declaredMs,
      endMs: sw.declaredMs + 95,
      timeScale: 0.78,
      localActors: null,
      kind: 'switch_offensive',
    });
    return {
      seq: sw.seq,
      from: sw.from,
      to: sw.to,
      fromSlotBefore,
      fromSlotAfter,
      toSlotBefore,
      toSlotAfter,
      declaredMs: sw.declaredMs,
      cover: false,
      prepared: sw.prepared,
      outgoingStartMs: outStart,
      outgoingEndMs: outStart + outDur,
      incomingStartMs: nextToStroke?.approachStartMs ?? inStart,
      incomingArriveMs: inArrive,
      incomingSettleMs: inSettle,
      linkedImpactMs: sw.linkedImpactMs,
      linkedIncomingActionSeq,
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
  // Snap decisively into the skill's Pre-Motion trigger stance (first ~18% of startup)
  // and HOLD locked with coiled tension while the Cardinal System lights up the weapon!
  const enter = easeOutPow(clamp01(p * 5.4), 2.5);
  const commit = smoothstep(p);
  const exag = mods.mastery.prepExaggeration * (1.12 - mods.prepPrecision * 0.16);

  const pp = def.prepPose.posture;
  const targetPosture: BodyPosture = {
    lean: (pp.lean ?? wp.readyPosture.lean) * exag * (0.94 + 0.08 * commit),
    crouch: (pp.crouch ?? wp.readyPosture.crouch) * (0.92 + 0.14 * commit) * (0.9 + 0.12 * exag),
    twist: (pp.twist ?? -0.5) * exag * (0.95 + 0.08 * commit),
    squash: 0.05 * commit,
    headTilt: pp.headTilt ?? 0,
    shoulderShift: (pp.shoulderShift ?? 0) * exag,
    guardBrace: 0,
    coatLag: -0.22 * commit,
  };

  // Immediate Cardinal System recognition glow once the Pre-Motion stance locks,
  // rising monotonically to full saturation right before System Assist launches
  const baseRamp = 0.56 + 0.39 * easeOutPow(clamp01(p), 1.35);
  const pulse = 0.03 * Math.sin(nowMs / 46);
  const recognitionGlow = clamp01((baseRamp + pulse) * easeOutPow(clamp01(p * 6.0), 1.6));

  const targetWeapon: WeaponState = {
    offsetX: def.prepPose.weaponOffsetX,
    offsetY: def.prepPose.weaponOffsetY - commit * 1.2,
    angle: def.prepPose.weaponAngle * (0.94 + 0.06 * exag) - 0.05 * commit,
    thrustExt: def.trajectory.kind === 'thrust_linear' ? -5 * commit : 0,
    glow: recognitionGlow,
    glowColor: def.prepPose.glowColor,
    trailAlpha: 0,
    arcProgress: 0,
  };

  const w = def.prepPose.stanceWidth * (0.94 + 0.08 * exag);
  const targetFeet: FootPlacement = {
    leadX: 7.4 * w,
    leadY: -0.5,
    rearX: -7.8 * w,
    rearY: 0.5,
    stanceWidth: w,
    planted: 'both',
  };

  const posture = lerpPosture(ready.posture, targetPosture, enter);
  const weapon = lerpWeapon(ready.weapon, targetWeapon, enter);
  // Keep weapon light emission bright as soon as stance approaches lock
  weapon.glow = recognitionGlow;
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
      phase: stroke.switchInFromSlot != null || p < 0.55 ? 'activation' : 'acceleration',
      reach: stroke.switchInFromSlot != null ? -0.06 : lerp(-0.06, 0.08, p),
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
    const isSwitchInDash = stroke.switchInFromSlot !== null && stroke.switchInFromSlot !== undefined;
    const sub0 = def.subStrikes?.[0];
    const startAng = sub0 ? sub0.entryAngle : def.weaponOrientation.entryAngle;
    const contactAng = sub0 ? sub0.contactAngle : def.weaponOrientation.contactAngle;
    const isThrust = def.trajectory.kind === 'thrust_linear';

    // Switch-in Offensive Dash: explicit 4-beat kinematics (정지 -> 급가속 -> 유지 -> 정지)
    if (isSwitchInDash) {
      const dash = switchDashKinematics(rawP, { holdRatio: 0.14, accelRatio: 0.15, brakeRatio: 0.16 });
      // Blade snaps through contact during the final brake-plant stage so arrival & strike lock together!
      const swingT = dash.stage === 'brake'
        ? easeOutPow(clamp01((rawP - 0.80) / 0.20), 1.8)
        : dash.stage === 'cruise'
          ? clamp01((rawP - 0.68) / 0.16) * 0.22
          : 0;
      const lift = reducedMotion
        ? 0
        : Math.sin(dash.pos * Math.PI) * Math.max(3.5, def.movementProfile.approachLiftApex);

      // Distinct posture, stride & foot plant per 4-beat stage
      const stride = Math.sin(rawP * Math.PI * 5);
      let phase: MotionPhase;
      let lean: number;
      let crouch: number;
      let squash: number;
      let coatLag: number;
      let feet: FootPlacement;

      if (dash.stage === 'hold') {
        phase = 'activation';
        lean = lerp(def.activationPose.lean, 0.18, rawP / 0.14);
        crouch = def.activationPose.crouch + 3.2;
        squash = 0.08;
        coatLag = -0.18;
        feet = {
          leadX: 6.5 * wp.stanceWidth,
          leadY: -0.5,
          rearX: -8.5 * wp.stanceWidth,
          rearY: 0.5,
          stanceWidth: wp.stanceWidth * 1.18,
          planted: 'both',
        };
      } else if (dash.stage === 'accel') {
        phase = 'acceleration';
        lean = lerp(0.18, 0.56, dash.speedNorm);
        crouch = lerp(def.activationPose.crouch + 3.2, 5.2, dash.speedNorm);
        squash = -0.09 * dash.speedNorm;
        coatLag = -0.95 * dash.speedNorm;
        feet = {
          leadX: lerp(6.5, 11.5, dash.speedNorm) * wp.stanceWidth,
          leadY: -1.5,
          rearX: lerp(-8.5, -12, dash.speedNorm) * wp.stanceWidth,
          rearY: 0.5,
          stanceWidth: wp.stanceWidth * 1.38,
          planted: 'rear',
        };
      } else if (dash.stage === 'cruise') {
        phase = 'approach';
        lean = 0.5;
        crouch = 4.6;
        squash = -0.06;
        coatLag = -0.92;
        feet = {
          leadX: (7.5 + stride * 4.5) * wp.stanceWidth,
          leadY: stride > 0 ? -2.2 : -0.4,
          rearX: (-7.5 - stride * 4.5) * wp.stanceWidth,
          rearY: stride < 0 ? -2.0 : 0.4,
          stanceWidth: wp.stanceWidth * 1.36,
          planted: lift > 2.5 ? 'airborne' : stride >= 0 ? 'rear' : 'lead',
        };
      } else {
        // Sharp braking foot-plant right into Sword Skill strike impact!
        const brakeP = clamp01((rawP - 0.84) / 0.16);
        phase = 'strike';
        lean = lerp(0.5, 0.46, brakeP);
        crouch = lerp(4.6, 5.4, brakeP);
        squash = lerp(-0.04, 0.07, brakeP);
        coatLag = lerp(-0.85, -0.3, brakeP);
        feet = {
          leadX: 11.5 * wp.stanceWidth,
          leadY: -0.5,
          rearX: -9.8 * wp.stanceWidth,
          rearY: 0.5,
          stanceWidth: wp.stanceWidth * 1.42,
          planted: 'both',
        };
      }

      const posture: BodyPosture = {
        lean,
        crouch,
        twist: lerp(def.activationPose.twist, sub0 ? sub0.twist : 0.68, swingT),
        squash,
        headTilt: -0.04,
        shoulderShift: lerp(-1.2, 4.4, swingT),
        guardBrace: 0,
        coatLag,
      };
      const weapon: WeaponState = {
        offsetX: lerp(def.prepPose.weaponOffsetX, wp.readyWeapon.offsetX + 4, dash.pos),
        offsetY: lerp(def.prepPose.weaponOffsetY, wp.readyWeapon.offsetY - 1, dash.pos),
        angle: lerp(startAng, contactAng, swingT),
        thrustExt: isThrust ? def.trajectory.thrustReach * swingT : (sub0?.thrustExt ?? 0) * swingT,
        glow: stroke.kind === 'skill' ? 1 : 0,
        glowColor: def.vfxProfile.glowColor,
        trailAlpha: reducedMotion ? 0 : dash.stage === 'hold' ? 0.2 : Math.max(0.45, dash.speedNorm * 0.95),
        arcProgress: swingT,
      };
      const vfx = emptyVfx();
      vfx.slashArc = dash.stage === 'brake';
      vfx.arcColor = def.vfxProfile.arcColor;
      vfx.glowBurst = stroke.kind === 'skill' ? 0.9 : 0;
      vfx.switchCall = 'offensive';

      return {
        phase,
        reach: dash.pos,
        lateralPx: 0,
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

    const dash = switchDashKinematics(rawP, { holdRatio: 0.06, accelRatio: 0.16, brakeRatio: 0.16 });
    const reach = dash.pos;
    // Weapon swings decisively in the final 45% of approach so blade apex lands right at t === firstAt.
    const swingT = easeInPow(clamp01((rawP - 0.34) / 0.66), 2.0);
    const lift = reducedMotion ? 0 : Math.sin(dash.pos * Math.PI) * def.movementProfile.approachLiftApex;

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

/** Compute formation slot ownership, active Switch roles, and Switch overlay at `nowMs`. */
function evaluateFormation(
  compiled: CompiledChoreography,
  nowMs: number,
  excludeSwitchSeq = Infinity,
): {
  /** Tactical slot ownership (swaps immediately upon Switch declaration). */
  slots: number[];
  /** Physical home slot for non-Switch movement (prevents double-displacement). */
  physicalSlots: number[];
  activeOutgoing: (CompiledSwitch | null)[];
  activeUnlinkedIncoming: (CompiledSwitch | null)[];
  switchRole: ({ kind: 'offensive' | 'defensive'; role: 'from' | 'to'; progress: number; sw: CompiledSwitch } | null)[];
  overlay: ChoreographyFrame['switchOverlay'];
} {
  const count = compiled.encounter.hunters.length;
  const slots = [...compiled.encounter.initialSlots];
  const physicalSlots = [...compiled.encounter.initialSlots];
  const activeOutgoing: (CompiledSwitch | null)[] = Array(count).fill(null);
  const activeUnlinkedIncoming: (CompiledSwitch | null)[] = Array(count).fill(null);
  const switchRole: ({ kind: 'offensive' | 'defensive'; role: 'from' | 'to'; progress: number; sw: CompiledSwitch } | null)[] = Array(count).fill(null);
  let overlay: ChoreographyFrame['switchOverlay'] = null;

  for (const sw of compiled.switches) {
    if (sw.seq >= excludeSwitchSeq) break;
    if (nowMs < sw.declaredMs) break;

    slots[sw.from] = sw.fromSlotAfter;
    slots[sw.to] = sw.toSlotAfter;

    if (nowMs >= sw.outgoingEndMs) {
      physicalSlots[sw.from] = sw.fromSlotAfter;
    } else if (nowMs >= sw.outgoingStartMs) {
      activeOutgoing[sw.from] = sw;
    }

    if (sw.linkedIncomingActionSeq !== null) {
      // Linked Offensive Switch-in stroke interpolates directly from `toSlotBefore` -> `enemyContact`
      // up to `incomingArriveMs` (firstImpact), then retreats back to `toSlotAfter`.
      if (nowMs >= sw.incomingArriveMs) {
        physicalSlots[sw.to] = sw.toSlotAfter;
      }
    } else if (nowMs >= sw.incomingArriveMs) {
      physicalSlots[sw.to] = sw.toSlotAfter;
    } else if (nowMs >= sw.incomingStartMs) {
      activeUnlinkedIncoming[sw.to] = sw;
    }

    if (nowMs >= sw.declaredMs && nowMs <= Math.max(sw.outgoingEndMs, sw.incomingSettleMs)) {
      const pFrom = clamp01((nowMs - sw.outgoingStartMs) / Math.max(1, sw.outgoingEndMs - sw.outgoingStartMs));
      const pTo = clamp01((nowMs - sw.incomingStartMs) / Math.max(1, sw.incomingArriveMs - sw.incomingStartMs));
      switchRole[sw.from] = { kind: sw.cover ? 'defensive' : 'offensive', role: 'from', progress: pFrom, sw };
      switchRole[sw.to] = { kind: sw.cover ? 'defensive' : 'offensive', role: 'to', progress: pTo, sw };
      overlay = {
        kind: sw.cover ? 'defensive' : 'offensive',
        from: sw.from,
        to: sw.to,
        progress: clamp01((nowMs - sw.declaredMs) / Math.max(1, Math.max(sw.outgoingEndMs, sw.incomingArriveMs) - sw.declaredMs)),
      };
    }
  }

  return {
    slots,
    physicalSlots,
    activeOutgoing,
    activeUnlinkedIncoming,
    switchRole,
    overlay,
  };
}

function findActiveStroke(compiled: CompiledChoreography, actorIndex: number, atMs: number, ignoreSwitchCutoff = false): CompiledStroke | undefined {
  const strokes = compiled.strokesByHunter[actorIndex] ?? [];
  return strokes.find((st) => {
    const baseEnd = st.cutEndMs ?? st.retreatEndMs ?? (st.prepStartMs + 500);
    const end = ignoreSwitchCutoff || st.switchOutCutoffMs == null ? baseEnd : Math.min(baseEnd, st.switchOutCutoffMs);
    return atMs >= st.prepStartMs && atMs < end;
  });
}

function applyLateralArc(fromPt: Point, toPt: Point, tNorm: number, amplitudePx: number, scale: number): Point {
  const pt = lerpPoint(fromPt, toPt, tNorm);
  if (amplitudePx === 0) return pt;
  const dx = toPt.x - fromPt.x;
  const dy = toPt.y - fromPt.y;
  const dist = Math.hypot(dx, dy) || 1;
  const nx = -dy / dist;
  const ny = dx / dist;
  const sep = Math.sin(clamp01(tNorm) * Math.PI) * amplitudePx * scale;
  return { x: pt.x + nx * sep, y: pt.y + ny * sep };
}

/** Pure enemy ground position helper (used for exact pre-Switch anchor snapshots). */
function evalEnemyGroundAt(
  compiled: CompiledChoreography,
  nowMs: number,
  layout: FieldLayoutLike,
  reducedMotion: boolean,
): Point {
  const enemyBase = layout.enemy(0);
  const mainEnemyAction = [...compiled.enemyActions]
    .filter((ea) => ea.foeIndex === 0)
    .reverse()
    .find((ea) => {
      const start = ea.windStartMs ?? ea.approachStartMs ?? ea.impactMs ?? 0;
      const end = ea.brokenAtMs !== null ? ea.brokenAtMs + 440 : (ea.retreatEndMs ?? (ea.windEndMs ?? start) + 300);
      return nowMs >= start && nowMs <= end;
    });

  let enemyRecoil = 0;
  for (const list of compiled.strokesByHunter) {
    for (const st of list) {
      for (const imp of st.impacts) {
        if (!imp.missed && nowMs >= imp.atMs && nowMs < imp.atMs + 280) {
          enemyRecoil = Math.max(enemyRecoil, recoilImpulse(nowMs - imp.atMs, 280) * (st.kind === 'skill' ? 1.15 : 0.65));
        }
      }
    }
  }
  if (mainEnemyAction?.brokenAtMs !== null && mainEnemyAction?.brokenAtMs !== undefined && nowMs >= mainEnemyAction.brokenAtMs) {
    const age = nowMs - mainEnemyAction.brokenAtMs;
    if (age < 420) enemyRecoil = Math.max(enemyRecoil, recoilImpulse(age, 420) * 1.45);
  }

  let enemyReach = 0;
  let enemyTarget = 0;
  if (mainEnemyAction) {
    enemyTarget = mainEnemyAction.targetActor;
    if (mainEnemyAction.brokenAtMs !== null && nowMs >= mainEnemyAction.brokenAtMs) {
      enemyReach = 0;
    } else if (
      mainEnemyAction.windStartMs !== null
      && nowMs >= mainEnemyAction.windStartMs
      && nowMs < (mainEnemyAction.approachStartMs ?? mainEnemyAction.brokenAtMs ?? mainEnemyAction.windEndMs ?? mainEnemyAction.windStartMs)
    ) {
      const windEnd = mainEnemyAction.windEndMs ?? mainEnemyAction.approachStartMs ?? (mainEnemyAction.windStartMs + 500);
      const p = clamp01((nowMs - mainEnemyAction.windStartMs) / Math.max(1, windEnd - mainEnemyAction.windStartMs));
      enemyReach = -0.09 * smoothstep(p);
    } else if (mainEnemyAction.approachStartMs !== null && mainEnemyAction.impactMs !== null && nowMs < mainEnemyAction.impactMs) {
      const p = clamp01((nowMs - mainEnemyAction.approachStartMs) / Math.max(1, mainEnemyAction.impactMs - mainEnemyAction.approachStartMs));
      enemyReach = asymmetricApproach(p, 2.7);
    } else if (mainEnemyAction.impactMs !== null && mainEnemyAction.retreatEndMs !== null && nowMs < mainEnemyAction.retreatEndMs) {
      const age = nowMs - mainEnemyAction.impactMs;
      if (age < 75) enemyReach = 1;
      else {
        const p = clamp01((age - 75) / Math.max(1, mainEnemyAction.retreatEndMs - mainEnemyAction.impactMs - 75));
        enemyReach = 1 - asymmetricRetreatX(p, 1);
      }
    }
  }

  const form = evaluateFormation(compiled, nowMs);
  const targetSlot = form.physicalSlots[enemyTarget] ?? enemyTarget;
  return contactToward(enemyBase, layout.hunter(targetSlot), reducedMotion ? 0 : enemyReach, 40, layout.scale);
}

/**
 * Resolve a hunter's exact world ground position right before a Switch with `excludeSwitchSeq` starts,
 * so Switch trajectories ALWAYS begin from the hunter's exact pixel with zero snap/teleport.
 */
function resolvePreSwitchGroundPos(
  compiled: CompiledChoreography,
  actorIndex: number,
  atMs: number,
  layout: FieldLayoutLike,
  reducedMotion: boolean,
  excludeSwitchSeq: number,
): Point {
  const form = evaluateFormation(compiled, atMs, excludeSwitchSeq);
  const weapon = compiled.hunterWeapons[actorIndex] ?? 'oneHandedSword';
  const wp = WEAPON_PROFILES[weapon];
  const enemyGround = evalEnemyGroundAt(compiled, atMs, layout, reducedMotion);
  const stroke = findActiveStroke(compiled, actorIndex, atMs, true);
  const baseSlot = form.physicalSlots[actorIndex] ?? actorIndex;
  const baseGround = layout.hunter(baseSlot);
  if (!stroke || reducedMotion) return baseGround;

  const raw = evalHunterStroke(stroke, wp, compiled.modifiers, atMs, actorIndex, reducedMotion);
  const clearance = stroke.motionDef.movementProfile.clearancePx;
  const attackGround = contactToward(baseGround, enemyGround, raw.reach, clearance, layout.scale);
  const adx = enemyGround.x - baseGround.x;
  const ady = enemyGround.y - baseGround.y;
  const ad = Math.hypot(adx, ady) || 1;
  const anx = -ady / ad;
  const any = adx / ad;
  return {
    x: attackGround.x + anx * raw.lateralPx * layout.scale,
    y: attackGround.y + any * raw.lateralPx * layout.scale,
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

  const form = evaluateFormation(compiled, nowMs);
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
        to: layout.hunter(form.physicalSlots[enemyTarget] ?? enemyTarget),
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

  const enemyTargetGround = layout.hunter(form.physicalSlots[enemyTarget] ?? enemyTarget);
  const enemyAnchor = contactToward(enemyBase, enemyTargetGround, reducedMotion ? 0 : enemyReach, 40, layout.scale);
  const enemyGround: Point = {
    x: enemyAnchor.x + (!reducedMotion && enemyRecoil > 0 ? enemyRecoil * 18 * layout.scale : 0),
    y: enemyAnchor.y - (!reducedMotion && enemyRecoil > 0 ? enemyRecoil * 8 * layout.scale : 0),
  };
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
    const activeStroke = findActiveStroke(compiled, i, actorSampleMs);

    const downAt = compiled.encounter.hunterDownAtMs[i];
    const isDown = downAt !== null && downAt !== undefined && nowMs >= downAt;

    let raw: RawPose = activeStroke && !isDown
      ? evalHunterStroke(activeStroke, wp, compiled.modifiers, actorSampleMs, i, reducedMotion)
      : makeReadyPose(wp, compiled.modifiers, actorSampleMs, i);

    const swRole = form.switchRole[i];
    const swOut = form.activeOutgoing[i];
    const swUnlinkedIn = form.activeUnlinkedIncoming[i];

    // Check if hunter is executing one of the 3 unified single-path Switch maneuvers
    const isLinkedSwitchInDash = Boolean(
      !isDown
      && activeStroke
      && activeStroke.switchInFromSlot !== null
      && activeStroke.switchInFromSlot !== undefined
      && activeStroke.approachStartMs !== null
      && activeStroke.impacts.length > 0
      && actorSampleMs >= activeStroke.approachStartMs
      && actorSampleMs < activeStroke.impacts[0]!.atMs,
    );

    // Apply Defensive Switch post-arrival guard hold (between incomingArriveMs and incomingSettleMs)
    if (swRole && !isDown && swRole.kind === 'defensive' && swRole.role === 'to' && !swUnlinkedIn) {
      const holdFade = 1 - clamp01((nowMs - (swRole.sw.interceptImpactMs ?? swRole.sw.incomingArriveMs) - 60) / 140);
      const brace = clamp01(holdFade);
      if (brace > 0.01) {
        raw.posture = {
          ...raw.posture,
          lean: lerp(raw.posture.lean, 0.24, brace),
          crouch: Math.max(raw.posture.crouch, 6.0 * brace),
          guardBrace: Math.max(raw.posture.guardBrace, brace),
        };
        raw.weapon = {
          ...raw.weapon,
          offsetX: lerp(raw.weapon.offsetX, wp.readyWeapon.offsetX + 5, brace),
          offsetY: lerp(raw.weapon.offsetY, wp.readyWeapon.offsetY - 2, brace),
          angle: lerp(raw.weapon.angle, -0.34, brace),
        };
        raw.feet = { ...raw.feet, planted: 'both', stanceWidth: wp.stanceWidth * 1.32 };
        raw.vfx.guardRing = brace > 0.2;
        raw.vfx.switchCall = 'defensive';
        if (raw.phase === 'ready') raw.phase = 'anticipation';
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

    // ---- Resolve Single Unified World-Space Ground Position & Elevation (Zero Double-Displacement!) ----
    const clearance = activeStroke ? activeStroke.motionDef.movementProfile.clearancePx : wp.clearancePx;
    let groundPos: Point;
    let elevation = 0;
    const trajectoryPoints: Point[] = [];

    if (isLinkedSwitchInDash && activeStroke && activeStroke.approachStartMs !== null) {
      // CASE S1: Offensive Switch-in Sword Skill dash (정지 -> 급가속 -> 유지 -> 정지)
      // Single unified world trajectory from exact pre-dash position -> enemyContact on opposite lateral lane.
      const linkedSw = compiled.switches.find((s) => s.linkedIncomingActionSeq === activeStroke.actionSeq);
      const startPt = resolvePreSwitchGroundPos(
        compiled,
        i,
        activeStroke.approachStartMs - 0.001,
        layout,
        reducedMotion,
        linkedSw?.seq ?? Infinity,
      );
      const toSlotAfter = linkedSw?.toSlotAfter ?? form.slots[i] ?? i;
      const targetPt = contactToward(layout.hunter(toSlotAfter), enemyAnchor, 1, clearance, layout.scale);
      const dashPos = reducedMotion ? 1 : raw.reach;
      // Same positive normal sign as outgoing retreat: since travel vectors are opposite,
      // outgoing curves to the upper-left lane and incoming curves to the lower-right foreground lane!
      groundPos = applyLateralArc(startPt, targetPt, dashPos, reducedMotion ? 0 : 22, layout.scale);
      groundPos.x -= knockOffset * layout.scale;
      groundPos.y += knockOffset * 0.45 * layout.scale;
      elevation = reducedMotion ? 0 : raw.elevation;

      for (let s = 0; s <= 8; s++) {
        const p = applyLateralArc(startPt, targetPt, s / 8, 22, layout.scale);
        trajectoryPoints.push({ x: p.x, y: p.y - 24 * layout.scale });
      }
    } else if (swOut && !isDown) {
      // CASE S2: Outgoing Switch disengagement — ONE smooth path from exact pixel at outgoingStartMs -> fromSlotAfter
      const p = reducedMotion ? 1 : clamp01((nowMs - swOut.outgoingStartMs) / Math.max(1, swOut.outgoingEndMs - swOut.outgoingStartMs));
      const startPt = resolvePreSwitchGroundPos(compiled, i, swOut.outgoingStartMs - 0.001, layout, reducedMotion, swOut.seq);
      const isCoverPrep = Boolean(
        swOut.cover
        && activeStroke
        && activeStroke.kind === 'skill'
        && actorSampleMs < (activeStroke.approachStartMs ?? Infinity),
      );
      const slotAfterPt = layout.hunter(swOut.fromSlotAfter);
      const endPt = isCoverPrep
        ? contactToward(slotAfterPt, enemyAnchor, reducedMotion ? 0 : raw.reach, clearance, layout.scale)
        : slotAfterPt;

      if (isCoverPrep) {
        // Defensive Switch protecting preparing ally: grounded tactical step-back keeping Sword Skill prep intact!
        const k = smoothstep(p);
        groundPos = applyLateralArc(startPt, endPt, k, reducedMotion ? 0 : 11, layout.scale);
        elevation = 0;
        raw.vfx.switchCall = 'defensive';
      } else {
        // Offensive Switch / wounded retreat: knockback push-off curved airborne backstep + inertia-bracing landing
        const k = switchRetreatX(p, compiled.modifiers.retreatAgility);
        groundPos = applyLateralArc(startPt, endPt, k, reducedMotion ? 0 : 22, layout.scale);
        elevation = reducedMotion ? 0 : asymmetricRetreatLift(p, swOut.cover ? 7 : 18, compiled.modifiers.retreatAgility);
        const squash = reducedMotion ? 0 : landingSquash(p, compiled.modifiers.retreatAgility);
        const airRatio = clamp(0.82 - (compiled.modifiers.retreatAgility - 1) * 0.05, 0.74, 0.86);
        raw.phase = p < airRatio ? 'retreat' : p < 0.94 ? 'landing' : 'transition';
        raw.posture = {
          ...raw.posture,
          lean: lerp(0.18, wp.readyPosture.lean, p) - (elevation / 32) * 0.3,
          crouch: lerp(5.0, wp.readyPosture.crouch, p) + squash * 24,
          squash,
          coatLag: elevation > 1.5 ? 0.72 : lerp(0.32, 0, clamp01((p - airRatio) / Math.max(0.01, 1 - airRatio))),
        };
        raw.feet = {
          leadX: lerp(9.5 * wp.stanceWidth, 5.5 * wp.stanceWidth, k) + (elevation > 2 ? 2.5 : 0),
          leadY: elevation > 2 ? -3.2 : -0.5,
          rearX: lerp(-8.5 * wp.stanceWidth, -5.5 * wp.stanceWidth, k) - (elevation > 2 ? 2.8 : 0),
          rearY: elevation > 2 ? -1.4 : 0,
          stanceWidth: lerp(wp.stanceWidth * 1.28, wp.stanceWidth, k),
          planted: elevation > 1.5 ? 'airborne' : 'both',
        };
        raw.vfx.switchCall = swOut.cover ? 'defensive' : 'offensive';
      }
      groundPos.x -= knockOffset * layout.scale;
      groundPos.y += knockOffset * 0.45 * layout.scale;

      for (let s = 0; s <= 6; s++) {
        const pt = applyLateralArc(startPt, endPt, s / 6, isCoverPrep ? 12 : 22, layout.scale);
        trajectoryPoints.push({ x: pt.x, y: pt.y - 20 * layout.scale });
      }
    } else if (swUnlinkedIn && !isDown) {
      // CASE S3: Defensive Switch intercept OR unlinked Offensive Switch-in (정지 -> 급가속 -> 유지 -> 정지)
      const p = reducedMotion ? 1 : clamp01((nowMs - swUnlinkedIn.incomingStartMs) / Math.max(1, swUnlinkedIn.incomingArriveMs - swUnlinkedIn.incomingStartMs));
      const startPt = resolvePreSwitchGroundPos(compiled, i, swUnlinkedIn.incomingStartMs - 0.001, layout, reducedMotion, swUnlinkedIn.seq);
      const endPt = layout.hunter(swUnlinkedIn.toSlotAfter);
      const dash = switchDashKinematics(p, {
        holdRatio: swUnlinkedIn.cover ? 0.10 : 0.14,
        accelRatio: 0.16,
        brakeRatio: swUnlinkedIn.cover ? 0.22 : 0.16,
      });
      groundPos = applyLateralArc(startPt, endPt, reducedMotion ? 1 : dash.pos, reducedMotion ? 0 : 18, layout.scale);
      groundPos.x -= knockOffset * layout.scale;
      groundPos.y += knockOffset * 0.45 * layout.scale;
      elevation = reducedMotion ? 0 : Math.sin(dash.pos * Math.PI) * (swUnlinkedIn.cover ? 2.5 : 4);

      const stride = Math.sin(p * Math.PI * 5);
      if (dash.stage === 'hold') {
        raw.phase = 'anticipation';
        raw.posture = { ...raw.posture, lean: 0.14, crouch: 6.5, squash: 0.08, coatLag: -0.15 };
        raw.feet = { ...raw.feet, planted: 'both', stanceWidth: wp.stanceWidth * 1.15 };
      } else if (dash.stage === 'accel') {
        raw.phase = 'acceleration';
        raw.posture = { ...raw.posture, lean: lerp(0.14, 0.52, dash.speedNorm), crouch: 5.5, squash: -0.08 * dash.speedNorm, coatLag: -0.88 * dash.speedNorm };
        raw.feet = { ...raw.feet, leadX: 10.5 * wp.stanceWidth, rearX: -11 * wp.stanceWidth, planted: 'rear', stanceWidth: wp.stanceWidth * 1.35 };
      } else if (dash.stage === 'cruise') {
        raw.phase = 'approach';
        raw.posture = { ...raw.posture, lean: 0.46, crouch: 5.0, squash: -0.05, coatLag: -0.85 };
        raw.feet = {
          leadX: (7 + stride * 4.2) * wp.stanceWidth,
          leadY: stride > 0 ? -1.8 : -0.4,
          rearX: (-7 - stride * 4.2) * wp.stanceWidth,
          rearY: stride < 0 ? -1.6 : 0.4,
          stanceWidth: wp.stanceWidth * 1.32,
          planted: stride >= 0 ? 'rear' : 'lead',
        };
      } else {
        // Sharp two-foot defensive brake & guard brace (never invents an unauthorized counter-attack!)
        const brakeP = clamp01((p - (swUnlinkedIn.cover ? 0.78 : 0.84)) / (swUnlinkedIn.cover ? 0.22 : 0.16));
        raw.phase = 'anticipation';
        raw.posture = {
          ...raw.posture,
          lean: lerp(0.46, swUnlinkedIn.cover ? 0.24 : wp.readyPosture.lean, brakeP),
          crouch: lerp(5.0, swUnlinkedIn.cover ? 6.4 : 4.2, brakeP),
          squash: 0.09 * Math.sin(brakeP * Math.PI),
          guardBrace: swUnlinkedIn.cover ? Math.max(raw.posture.guardBrace, brakeP) : 0,
          coatLag: lerp(-0.75, 0.1, brakeP),
        };
        raw.feet = {
          leadX: 10.5 * wp.stanceWidth,
          leadY: -0.5,
          rearX: -9.0 * wp.stanceWidth,
          rearY: 0.5,
          stanceWidth: wp.stanceWidth * 1.35,
          planted: 'both',
        };
      }

      if (swUnlinkedIn.cover) {
        const brace = dash.stage === 'brake' ? 1 : dash.stage === 'cruise' ? 0.65 : 0.35;
        raw.posture.guardBrace = Math.max(raw.posture.guardBrace, brace);
        raw.weapon = {
          ...raw.weapon,
          offsetX: lerp(raw.weapon.offsetX, wp.readyWeapon.offsetX + 5, brace),
          offsetY: lerp(raw.weapon.offsetY, wp.readyWeapon.offsetY - 2, brace),
          angle: lerp(raw.weapon.angle, -0.34, brace),
        };
        raw.vfx.guardRing = dash.stage === 'cruise' || dash.stage === 'brake';
        raw.vfx.switchCall = 'defensive';
      } else {
        raw.vfx.switchCall = 'offensive';
      }

      for (let s = 0; s <= 6; s++) {
        const pt = applyLateralArc(startPt, endPt, s / 6, 18, layout.scale);
        trajectoryPoints.push({ x: pt.x, y: pt.y - 20 * layout.scale });
      }
    } else {
      // CASE Normal: Stationary physical home slot + attack reach toward enemy + lateral curve + knockback
      const baseGround = layout.hunter(form.physicalSlots[i] ?? i);
      const attackGround = contactToward(baseGround, enemyAnchor, reducedMotion || isDown ? 0 : raw.reach, clearance, layout.scale);
      const adx = enemyAnchor.x - baseGround.x;
      const ady = enemyAnchor.y - baseGround.y;
      const ad = Math.hypot(adx, ady) || 1;
      const anx = -ady / ad;
      const any = adx / ad;
      groundPos = {
        x: attackGround.x + (reducedMotion ? 0 : anx * raw.lateralPx * layout.scale - knockOffset * layout.scale),
        y: attackGround.y + (reducedMotion ? 0 : any * raw.lateralPx * layout.scale + knockOffset * 0.45 * layout.scale),
      };
      elevation = reducedMotion || isDown ? 0 : raw.elevation;

      if (raw.reach > 0.05 || raw.phase === 'strike' || raw.phase === 'impact' || raw.phase === 'followThrough') {
        for (let s = 0; s <= 6; s++) {
          const frac = s / 6;
          const p = contactToward(baseGround, enemyAnchor, frac, clearance, layout.scale);
          trajectoryPoints.push({ x: p.x, y: p.y - 24 * layout.scale });
        }
      }
    }

    const rootPos: Point = { x: groundPos.x, y: groundPos.y - elevation * layout.scale };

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
      prepStance:
        activeStroke?.kind === 'skill'
        && (raw.phase === 'anticipation' || raw.phase === 'weaponPrep' || raw.phase === 'activation' || raw.prepProgress > 0.05)
          ? activeStroke.motionDef.prepPose.stanceKind
          : null,
      trajectoryKind: activeStroke ? activeStroke.motionDef.trajectory.kind : null,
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

export function visualStrikes(sa: AdaptedSkillAction, count: number) {
  const hit = sa.strikes[0];
  if (!hit || count < 2 || sa.strikes.length !== 1 || sa.cancelledAtMs !== null || hit.missed || hit.isSwitchIn) return sa.strikes;
  const available = hit.atMs - sa.startMs - 180;
  const interval = Math.min(96, Math.floor(available / (count - 1)));
  if (interval < 30 || sa.prepHits.length) return sa.strikes;
  return Array.from({ length: count }, (_, i) => ({
    ...hit, atMs: hit.atMs - (count - i - 1) * interval,
    dmg: Math.floor(hit.dmg * (i + 1) / count) - Math.floor(hit.dmg * i / count),
  }));
}
