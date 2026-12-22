import { readBouts, references, type StageBoutView, type StageEventView, type StageView, type WeaponType } from '@aincrad/shared';
import { getSwordSkill, SWORD_SKILLS } from '@aincrad/game-data/public';
import type { MonsterSprite, PrepHitOutcome } from './types.ts';

/**
 * Optional future fields Codex may add in Phase 02+ without breaking v1 compatibility.
 * When absent, the adapter derives exact behavior purely from authoritative v1 events.
 */
export type ChoreographyEventExt = StageEventView & {
  prepOutcome?: PrepHitOutcome;
  staggerMs?: number;
  baseStartupMs?: number;
};

export interface AdaptedHunter {
  actorIndex: number;
  name: string;
  weapon: WeaponType;
  role: string;
  maxHp: number;
  initialHp: number;
}

export interface AdaptedEnemy {
  name: string;
  sprite: MonsterSprite;
  pack: number;
  level: number;
}

export interface AdaptedPrepHit {
  seq: number;
  atMs: number;
  dmg: number;
  res: 'hit' | 'counter' | 'guard' | 'evade' | 'parry' | 'dodge';
  startup: boolean;
  outcome: PrepHitOutcome;
  staggerMs: number;
}

export interface AdaptedStrikeHit {
  seq: number;
  atMs: number;
  dmg: number;
  missed: boolean;
  isSwitchIn: boolean;
  fx?: string;
  punish?: number;
  linkSeq?: number;
}

export interface AdaptedSkillAction {
  actorIndex: number;
  actionSeq: number;
  skillId: string;
  skillName: string;
  startMs: number;
  resolvedStartupMs: number;
  committedEndMs: number;
  prepHits: AdaptedPrepHit[];
  cancelledAtMs: number | null;
  cutRecoveryMs: number;
  strikes: AdaptedStrikeHit[];
}

export interface AdaptedBasicStrike {
  actorIndex: number;
  seq: number;
  atMs: number;
  dmg: number;
  missed: boolean;
  earliestMs: number;
}

export interface AdaptedEnemyStrike {
  foeIndex: number;
  windSeq: number | null;
  windStartMs: number | null;
  windDurMs: number;
  ability: string | null;
  targetActor: number;
  impactSeq: number | null;
  impactMs: number | null;
  brokenAtMs: number | null;
  brokenBy: number | null;
  res: 'hit' | 'counter' | 'guard' | 'evade' | 'parry' | 'dodge' | null;
  dmg: number;
  startup: boolean;
}

export interface AdaptedSwitch {
  seq: number;
  from: number;
  to: number;
  declaredMs: number;
  cover: boolean;
  prepared: boolean;
  linkedImpactMs: number | null;
  linkedActionSeq: number | null;
  interceptImpactMs: number | null;
}

export interface AdaptedActorHit {
  actorIndex: number;
  seq: number;
  atMs: number;
  dmg: number;
  res: 'hit' | 'counter' | 'guard' | 'evade' | 'parry' | 'dodge';
  startup: boolean;
  heavy: boolean;
  duringPrepActionSeq: number | null;
}

export interface HpKeyframe {
  atMs: number;
  frac: number;
}

export interface AdaptedEncounter {
  encounterId: string;
  scene: import('@aincrad/shared').FieldScene;
  boutMs: number;
  durationMs: number;
  serializedBytes: number;
  hunters: AdaptedHunter[];
  enemy: AdaptedEnemy;
  initialSlots: number[];
  events: ChoreographyEventExt[];
  skillActions: AdaptedSkillAction[];
  basicStrikes: AdaptedBasicStrike[];
  enemyStrikes: AdaptedEnemyStrike[];
  switches: AdaptedSwitch[];
  actorHits: AdaptedActorHit[];
  hunterHp: HpKeyframe[][];
  enemyHp: HpKeyframe[];
  enemyDeadAtMs: number | null;
  hunterDownAtMs: (number | null)[];
  banners: { atMs: number; text: string; color: string }[];
  callouts: { atMs: number; text: string; color: string }[];
}

const DEFAULT_SLOT_ORDER = [0, 3, 1, 4, 2, 5, 6];

export function measureSerializedBytes(stage: StageView): number {
  const json = JSON.stringify(stage);
  return new TextEncoder().encode(json).length;
}

/**
 * Replaceable protocol adapter: normalizes authoritative StageView v0/v1 packets into
 * deterministic choreography records without inferring unrecorded outcomes.
 */
export function adaptStageView(stage: StageView, boutIndex = 0): AdaptedEncounter {
  const bouts = readBouts(stage);
  const bout: StageBoutView = bouts[boutIndex] ?? bouts[0] ?? {
    encounterId: 'empty',
    at: new Date(0).toISOString(),
    phase: 'hunting',
    dur: 0,
    h0: 100,
    maxHp: 100,
    ev: [],
  };
  const events = (bout.ev as ChoreographyEventExt[]) ?? [];
  const serializedBytes = measureSerializedBytes(stage);

  const party = bout.party ?? [];
  const hunters: AdaptedHunter[] = [
    {
      actorIndex: 0,
      name: '나',
      weapon: stage.weapon ?? 'oneHandedSword',
      role: 'striker',
      maxHp: Math.max(1, bout.maxHp),
      initialHp: bout.h0,
    },
    ...party.map((p, idx) => ({
      actorIndex: idx + 1,
      name: p.name,
      weapon: p.weapon ?? p.timeline?.weapon ?? 'oneHandedSword',
      role: p.role,
      maxHp: Math.max(1, p.maxHp),
      initialHp: p.hp,
    })),
  ];

  const encEv = events.find((e): e is Extract<StageEventView, { k: 'enc' }> => e.k === 'enc');
  const enemy: AdaptedEnemy = {
    name: encEv?.name ?? '프렌지 보어',
    sprite: encEv?.sprite ?? 'beast',
    pack: encEv?.pack ?? 1,
    level: encEv?.level ?? 1,
  };

  const initialSlots = bout.slots && bout.slots.length >= hunters.length
    ? bout.slots.slice(0, hunters.length)
    : hunters.map((_, i) => DEFAULT_SLOT_ORDER[i] ?? i);

  const skillActions: AdaptedSkillAction[] = [];
  const skillByActionSeq = new Map<number, AdaptedSkillAction>();
  const activeSkillByActor = new Map<number, AdaptedSkillAction>();
  const basicStrikes: AdaptedBasicStrike[] = [];
  const enemyStrikes: AdaptedEnemyStrike[] = [];
  const openWindByFoe = new Map<number, AdaptedEnemyStrike>();
  const switches: AdaptedSwitch[] = [];
  const actorHits: AdaptedActorHit[] = [];
  const hunterHp: HpKeyframe[][] = hunters.map((h) => [{ atMs: 0, frac: h.initialHp / h.maxHp }]);
  const enemyHp: HpKeyframe[] = [{ atMs: 0, frac: 1 }];
  let enemyDeadAtMs: number | null = null;
  const hunterDownAtMs: (number | null)[] = hunters.map(() => null);
  const banners: { atMs: number; text: string; color: string }[] = [];
  const callouts: { atMs: number; text: string; color: string }[] = [];
  let lastEncMs = 0;

  // Pass 1: Collect structured actions, strikes, wind-ups, cuts, breaks, switches, HP keyframes.
  events.forEach((e, seq) => {
    const t = e.t;
    const refs = references(e);

    if (e.k === 'enc') {
      lastEncMs = t;
      if (!e.continuing) {
        enemyHp.push({ atMs: t, frac: 1 });
        callouts.push({ atMs: t, text: e.amb ? '기습 조우' : '교전 개시', color: e.amb ? '#ff9f43' : '#f2f0e6' });
      }
      return;
    }

    if (e.k === 'act') {
      const actor = e.i ?? 0;
      if (e.a === 'skill') {
        const skillId = e.skillId ?? inferSkillIdFromName(e.skill) ?? 'slant';
        const skillDef = getSwordSkill(skillId);
        const startupMs = e.s ?? skillDef?.startupMs ?? 520;
        const actionSeq = e.action ?? seq;
        const rec: AdaptedSkillAction = {
          actorIndex: actor,
          actionSeq,
          skillId,
          skillName: e.skill ?? skillDef?.nameKo ?? skillId,
          startMs: t,
          resolvedStartupMs: startupMs,
          committedEndMs: t + e.d,
          prepHits: [],
          cancelledAtMs: null,
          cutRecoveryMs: 500,
          strikes: [],
        };
        skillActions.push(rec);
        skillByActionSeq.set(actionSeq, rec);
        activeSkillByActor.set(actor, rec);
        banners.push({ atMs: t, text: rec.skillName, color: '#d8a657' });
      } else {
        activeSkillByActor.delete(actor);
      }
      return;
    }

    if (e.k === 'cut') {
      const actor = e.i ?? 0;
      const targetAction = (e.action !== undefined ? skillByActionSeq.get(e.action) : undefined)
        ?? activeSkillByActor.get(actor);
      if (targetAction) {
        targetAction.cancelledAtMs = t;
        targetAction.cutRecoveryMs = Math.max(360, targetAction.committedEndMs - t);
      }
      activeSkillByActor.delete(actor);
      callouts.push({ atMs: t, text: '준비 중단', color: '#ff9f43' });
      return;
    }

    if (e.k === 'hit' || e.k === 'ally' || e.k === 'miss') {
      const actor = e.k === 'ally' ? e.i : 0;
      const isSkill = Boolean(e.skill);
      const dmg = e.k === 'miss' ? 0 : e.dmg;
      const linkedSkill = (e.action !== undefined ? skillByActionSeq.get(e.action) : undefined)
        ?? (isSkill ? activeSkillByActor.get(actor) : undefined);

      if (linkedSkill && linkedSkill.cancelledAtMs === null && isSkill) {
        linkedSkill.strikes.push({
          seq,
          atMs: t,
          dmg,
          missed: e.k === 'miss' || dmg <= 0,
          isSwitchIn: e.k === 'hit' ? Boolean(e.sw) : e.link !== undefined,
          fx: e.k !== 'miss' ? e.fx : undefined,
          punish: e.k !== 'miss' ? e.punish : undefined,
          linkSeq: e.link,
        });
      } else {
        basicStrikes.push({
          actorIndex: actor,
          seq,
          atMs: t,
          dmg,
          missed: e.k === 'miss' || dmg <= 0,
          earliestMs: lastEncMs,
        });
      }

      if (e.k === 'hit' || e.k === 'ally') {
        enemyHp.push({ atMs: t, frac: Math.max(0, Math.min(1, e.m)) });
      }
      return;
    }

    if (e.k === 'wind') {
      const strike: AdaptedEnemyStrike = {
        foeIndex: 0,
        windSeq: seq,
        windStartMs: t,
        windDurMs: e.w,
        ability: e.ability,
        targetActor: e.tgt ?? 0,
        impactSeq: null,
        impactMs: null,
        brokenAtMs: null,
        brokenBy: null,
        res: null,
        dmg: 0,
        startup: false,
      };
      enemyStrikes.push(strike);
      openWindByFoe.set(0, strike);
      return;
    }

    if (e.k === 'break') {
      const open = openWindByFoe.get(0);
      if (open) {
        open.brokenAtMs = t;
        open.brokenBy = e.by ?? 0;
        openWindByFoe.delete(0);
      }
      callouts.push({ atMs: t, text: '공격 저지 (BREAK)', color: '#d8a657' });
      return;
    }

    if (e.k === 'mon' || e.k === 'flank') {
      const foeIndex = e.k === 'flank' ? e.side : 0;
      const targetActor = e.tgt ?? 0;
      const res = e.k === 'mon' ? e.res : (e.dmg > 0 ? 'hit' : 'evade');
      const startup = e.k === 'mon' && Boolean(e.startup);

      if (e.k === 'mon') {
        const open = openWindByFoe.get(0);
        if (open) {
          open.impactSeq = seq;
          open.impactMs = t;
          open.targetActor = targetActor;
          open.res = res;
          open.dmg = e.dmg;
          open.startup = startup;
          openWindByFoe.delete(0);
        } else {
          enemyStrikes.push({
            foeIndex: 0,
            windSeq: null,
            windStartMs: null,
            windDurMs: 0,
            ability: e.ability,
            targetActor,
            impactSeq: seq,
            impactMs: t,
            brokenAtMs: null,
            brokenBy: null,
            res,
            dmg: e.dmg,
            startup,
          });
        }
      } else {
        enemyStrikes.push({
          foeIndex,
          windSeq: null,
          windStartMs: null,
          windDurMs: 0,
          ability: null,
          targetActor,
          impactSeq: seq,
          impactMs: t,
          brokenAtMs: null,
          brokenBy: null,
          res,
          dmg: e.dmg,
          startup: false,
        });
      }

      // Record HP updates
      if (targetActor === 0) {
        hunterHp[0]?.push({ atMs: t, frac: Math.max(0, e.h / hunters[0]!.maxHp) });
      } else if (e.ah !== undefined && hunters[targetActor]) {
        hunterHp[targetActor]?.push({ atMs: t, frac: Math.max(0, e.ah / hunters[targetActor]!.maxHp) });
      }

      if (e.dmg > 0) {
        const maxHp = hunters[targetActor]?.maxHp ?? 100;
        const prepAction = findPreparingSkillAt(skillActions, targetActor, t);
        actorHits.push({
          actorIndex: targetActor,
          seq,
          atMs: t,
          dmg: e.dmg,
          res,
          startup,
          heavy: e.dmg >= maxHp * 0.15 || res === 'counter',
          duringPrepActionSeq: prepAction?.actionSeq ?? null,
        });
      }
      return;
    }

    if (e.k === 'switch') {
      const sw: AdaptedSwitch = {
        seq,
        from: e.from,
        to: e.to,
        declaredMs: t,
        cover: Boolean(e.cover),
        prepared: Boolean(e.prepared),
        linkedImpactMs: null,
        linkedActionSeq: null,
        interceptImpactMs: null,
      };
      switches.push(sw);
      callouts.push({
        atMs: t,
        text: e.cover ? '방어 스위치 (COVER)' : '스위치 (SWITCH)',
        color: e.cover ? '#f0a54a' : '#6be585',
      });
      return;
    }

    if (e.k === 'regen' || e.k === 'strain') {
      const actor = e.i ?? 0;
      if (hunters[actor]) {
        hunterHp[actor]?.push({ atMs: t, frac: Math.max(0, Math.min(1, e.h / hunters[actor]!.maxHp)) });
      }
      return;
    }

    if (e.k === 'kill') {
      enemyHp.push({ atMs: t, frac: 0 });
      enemyDeadAtMs = t;
      callouts.push({ atMs: t, text: '격파', color: '#d8a657' });
      return;
    }

    if (e.k === 'dead') {
      hunterHp[0]?.push({ atMs: t, frac: 0 });
      hunterDownAtMs[0] = t;
      callouts.push({ atMs: t, text: '전투 불능', color: '#ff5252' });
      return;
    }

    if (e.k === 'down') {
      const actor = refs.actor;
      if (hunters[actor]) {
        hunterHp[actor]?.push({ atMs: t, frac: 0 });
        hunterDownAtMs[actor] = t;
      }
    }
  });

  // Pass 2: Classify hits received during Sword Skill preparation strictly from authoritative outcomes.
  for (const action of skillActions) {
    const firstStrikeMs = action.strikes[0]?.atMs ?? null;
    const prepEndMs = action.cancelledAtMs ?? firstStrikeMs ?? (action.startMs + action.resolvedStartupMs);
    const matchingHits = actorHits.filter(
      (h) => h.actorIndex === action.actorIndex && h.atMs >= action.startMs && h.atMs <= prepEndMs,
    );
    const skillDef = getSwordSkill(action.skillId);
    const baseStartupMs = (events[action.actionSeq]?.baseStartupMs) ?? skillDef?.startupMs ?? action.resolvedStartupMs;

    for (const h of matchingHits) {
      const rawEv = events[h.seq];
      let outcome: PrepHitOutcome;
      let staggerMs = rawEv?.staggerMs ?? 0;

      if (action.cancelledAtMs !== null && action.cancelledAtMs >= h.atMs) {
        outcome = 'cancel';
        staggerMs = action.cutRecoveryMs;
      } else if (rawEv?.prepOutcome) {
        outcome = rawEv.prepOutcome;
        if (outcome === 'delay' && staggerMs <= 0) staggerMs = 260;
      } else if (h.res === 'guard') {
        // Guarded hit never calls flinch in hunting.ts -> preparation continues unbroken.
        outcome = 'continue';
        staggerMs = 0;
      } else if (
        firstStrikeMs !== null
        && (firstStrikeMs - action.startMs > baseStartupMs + 60 || (h.startup && h.res === 'counter'))
      ) {
        // Authoritative activation occurred after stagger delay (hunting.ts flinch(i, false) -> +hitStaggerMs).
        outcome = 'delay';
        const room = Math.max(180, firstStrikeMs - h.atMs - 110);
        staggerMs = Math.min(360, Math.max(200, room));
      } else {
        outcome = 'continue';
        staggerMs = 0;
      }

      action.prepHits.push({
        seq: h.seq,
        atMs: h.atMs,
        dmg: h.dmg,
        res: h.res,
        startup: h.startup,
        outcome,
        staggerMs,
      });
    }
  }

  // Pass 3: Pair Switch declarations with authoritative follow-up impacts or defensive intercepts.
  for (const sw of switches) {
    if (sw.cover) {
      const intercept = enemyStrikes.find(
        (es) => es.impactMs !== null && es.targetActor === sw.to && es.impactMs >= sw.declaredMs && es.impactMs <= sw.declaredMs + 1400,
      );
      sw.interceptImpactMs = intercept?.impactMs ?? null;
    } else {
      // Explicit link first, then near-term incoming authoritative strike.
      const linkedSkill = skillActions.find(
        (sa) => sa.actorIndex === sw.to && sa.strikes.some((st) => st.linkSeq === sw.seq),
      );
      if (linkedSkill) {
        const st = linkedSkill.strikes.find((x) => x.linkSeq === sw.seq) ?? linkedSkill.strikes[0]!;
        sw.linkedImpactMs = st.atMs;
        sw.linkedActionSeq = linkedSkill.actionSeq;
      } else {
        const nearSkill = skillActions.find(
          (sa) => sa.actorIndex === sw.to && sa.strikes.length > 0 && sa.strikes[0]!.atMs >= sw.declaredMs && sa.strikes[0]!.atMs <= sw.declaredMs + 1200,
        );
        if (nearSkill) {
          sw.linkedImpactMs = nearSkill.strikes[0]!.atMs;
          sw.linkedActionSeq = nearSkill.actionSeq;
        } else {
          const nearBasic = basicStrikes.find(
            (bs) => bs.actorIndex === sw.to && bs.atMs >= sw.declaredMs && bs.atMs <= sw.declaredMs + 900,
          );
          if (nearBasic) sw.linkedImpactMs = nearBasic.atMs;
        }
      }
    }
  }

  const maxEventMs = events.reduce((m, e) => Math.max(m, e.t), 0);
  const maxActionEnd = skillActions.reduce((m, a) => {
    const lastStrike = a.strikes.at(-1)?.atMs ?? a.cancelledAtMs ?? a.committedEndMs;
    return Math.max(m, lastStrike + 650, a.committedEndMs + 250);
  }, 0);
  const durationMs = Math.max(1600, maxEventMs + 850, maxActionEnd);

  return {
    encounterId: bout.encounterId ?? bout.at,
    scene: stage.scene,
    boutMs: stage.boutMs,
    durationMs,
    serializedBytes,
    hunters,
    enemy,
    initialSlots,
    events,
    skillActions,
    basicStrikes,
    enemyStrikes,
    switches,
    actorHits,
    hunterHp,
    enemyHp,
    enemyDeadAtMs,
    hunterDownAtMs,
    banners,
    callouts,
  };
}

function findPreparingSkillAt(actions: AdaptedSkillAction[], actorIndex: number, atMs: number): AdaptedSkillAction | null {
  for (let i = actions.length - 1; i >= 0; i--) {
    const a = actions[i]!;
    if (a.actorIndex !== actorIndex) continue;
    const end = a.cancelledAtMs ?? a.strikes[0]?.atMs ?? (a.startMs + a.resolvedStartupMs);
    if (atMs >= a.startMs && atMs <= end) return a;
  }
  return null;
}

// Pre-rename traces sometimes carry only a display name. Prefer the stable event ID.
const skillIdsByName = new Map<string, string>([
  ['쌍섬', 'rapierTwinThrust'], ['Twin Thrust', 'rapierTwinThrust'],
  ['상승 찌르기', 'rapierRisingPierce'], ['Rising Pierce', 'rapierRisingPierce'],
  ['급소 찌르기', 'daggerVitalThrust'], ['Vital Thrust', 'daggerVitalThrust'],
  ['쌍아 연격', 'daggerTwinFang'], ['Twin Fang', 'daggerTwinFang'],
  ['그림자 베기', 'daggerShadowCut'], ['Shadow Cut', 'daggerShadowCut'],
  ['내려치기', 'maceDownswing'], ['Downswing', 'maceDownswing'],
  ['파쇄 일격', 'maceShatter'], ['Shatter', 'maceShatter'],
  ['지축 강타', 'maceQuake'], ['Quake', 'maceQuake'],
  ['일직선 찌르기', 'spearLineThrust'], ['Line Thrust', 'spearLineThrust'],
  ['회전 쓸기', 'spearSweep'], ['Sweep', 'spearSweep'],
  ['돌진창', 'spearCharge'], ['Charge', 'spearCharge'],
  ['칼등 받기', 'swordBind'], ['Spine Catch', 'swordBind'],
  ['바람 가르기', 'swordCrosswind'], ['Crosswind', 'swordCrosswind'],
  ['봉화 올리기', 'swordBeacon'], ['Beacon Rise', 'swordBeacon'],
  ['낙조 육연참', 'swordHorizon'], ['Duskfall Six', 'swordHorizon'],
  ['흘림 찌르기', 'rapierFeint'], ['Slip Point', 'rapierFeint'],
  ['실 꿰기', 'rapierThread'], ['Thread the Eye', 'rapierThread'],
  ['손목 긋기', 'rapierRake'], ['Wrist Rake', 'rapierRake'],
  ['잔광 교차', 'rapierRelay'], ['Afterglow Relay', 'rapierRelay'],
  ['은빛 쇄도', 'rapierArrow'], ['Silver Rush', 'rapierArrow'],
  ['장미 궤적', 'rapierRosette'], ['Rosette', 'rapierRosette'],
  ['나선 관통', 'rapierBore'], ['Helix Bore', 'rapierBore'],
  ['소나기 십연격', 'rapierRain'], ['Needle Rain', 'rapierRain'],
  ['비껴 베기', 'daggerSlip'], ['Slip Cut', 'daggerSlip'],
  ['갈고리 찌르기', 'daggerLatch'], ['Hook Point', 'daggerLatch'],
  ['살쾡이 도약', 'daggerPounce'], ['Lynx Pounce', 'daggerPounce'],
  ['엇갈린 발끝', 'daggerHandoff'], ['Passing Step', 'daggerHandoff'],
  ['이음새 파고들기', 'daggerSeam'], ['Seam Splitter', 'daggerSeam'],
  ['가시 삼연격', 'daggerBriar'], ['Briar Knot', 'daggerBriar'],
  ['안개 회전베기', 'daggerVeil'], ['Mist Wheel', 'daggerVeil'],
  ['침묵의 자루치기', 'daggerKnell'], ['Silent Knell', 'daggerKnell'],
  ['월식 칠연격', 'daggerEclipse'], ['Eclipse Seven', 'daggerEclipse'],
  ['방패 두드리기', 'maceKnock'], ['Shield Knock', 'maceKnock'],
  ['버팀 내려치기', 'maceBrace'], ['Braced Hammer', 'maceBrace'],
  ['바퀴 휘두르기', 'maceWheel'], ['Wheel Swing', 'maceWheel'],
  ['쐐기 두들기기', 'maceRivet'], ['Rivet Driver', 'maceRivet'],
  ['성문 돌파', 'maceRam'], ['Gate Ram', 'maceRam'],
  ['종탑 반동', 'maceBell'], ['Bell Rebound', 'maceBell'],
  ['단층 분쇄', 'maceFault'], ['Fault Splitter', 'maceFault'],
  ['닻 휘돌리기', 'maceAnchor'], ['Anchor Turn', 'maceAnchor'],
  ['산사태 삼연타', 'maceAvalanche'], ['Avalanche', 'maceAvalanche'],
  ['창미 올려치기', 'spearButt'], ['Haft Lift', 'spearButt'],
  ['갈래 찌르기', 'spearFork'], ['Forked Point', 'spearFork'],
  ['방진 버티기', 'spearWall'], ['Pike Wall', 'spearWall'],
  ['갈고리 걷기', 'spearHook'], ['Hook Sweep', 'spearHook'],
  ['교대 찌르기', 'spearRelay'], ['Passing Lance', 'spearRelay'],
  ['장대 뛰어찍기', 'spearVault'], ['Vaulting Drop', 'spearVault'],
  ['소용돌이 삼연격', 'spearVortex'], ['Vortex Three', 'spearVortex'],
  ['유성 돌파', 'spearComet'], ['Comet Rush', 'spearComet'],
  ['격류 오연창', 'spearTorrent'], ['Torrent Five', 'spearTorrent'],
]);
for (const skill of SWORD_SKILLS) {
  skillIdsByName.set(skill.nameKo, skill.id);
  skillIdsByName.set(skill.nameEn, skill.id);
}

function inferSkillIdFromName(name?: string): string | null {
  if (!name) return null;
  return skillIdsByName.get(name) ?? null;
}
