import assert from 'node:assert/strict';
import test from 'node:test';
import {
  adaptStageView,
  compileChoreography,
  createPresentationClock,
  DEFAULT_MOTION_ATTRIBUTES,
  sampleChoreographyAt,
  stepPresentationClock,
  SWORD_SKILL_CATALOG,
  switchDashKinematics,
  WEAPON_PROFILES,
} from '../apps/web/src/choreography/index.ts';
import { buildScenarioFixture, CHOREOGRAPHY_SCENARIOS } from '../apps/web/src/lab/choreography/fixtures.ts';

function makeLayout(w = 640, h = 360) {
  const rx = Math.min(w * 0.485, h * 0.93);
  const ry = Math.min(h * 0.395, rx * 0.62);
  const x = w / 2;
  const y = h * 0.52;
  const point = (u, v) => ({ x: x + ((v + u) * rx) / 2, y: y + ((v - u) * ry) / 2 });
  const slots = [
    [-0.26, 0],
    [-0.23, -0.57],
    [-0.23, 0.57],
    [-0.72, -0.28],
    [-0.72, 0.28],
    [-0.71, -0.83],
    [-0.71, 0.83],
  ];
  return {
    x,
    y,
    rx,
    ry,
    scale: Math.min(1.32, rx / 231),
    point,
    hunter: (i) => {
      const [u, v] = slots[i] ?? slots[0];
      return point(u, v);
    },
    enemy: (i) => {
      const [u, v] = slots[i] ?? slots[0];
      return point(-u, v);
    },
  };
}

const layout = makeLayout();
const hunterOf = (frame, i = 0) => frame.actors.find((a) => a.role === 'hunter' && a.actorIndex === i);
const enemyOf = (frame) => frame.actors.find((a) => a.role === 'enemy');

test('deterministic timestamp sampling: forward, backward and random seeks match identically', () => {
  const stage = buildScenarioFixture('skill_success', { skillId: 'slant', skillNameKo: '슬랜트' });
  const compiled = compileChoreography(adaptStageView(stage));
  const a = sampleChoreographyAt(compiled, 1020, layout);
  sampleChoreographyAt(compiled, 2100, layout);
  sampleChoreographyAt(compiled, 50, layout);
  const b = sampleChoreographyAt(compiled, 1020, layout);
  assert.deepEqual(a, b);
});

test('Sword Skill preparation maintains distinct pose and glow without immediately dashing', () => {
  const stageSlant = buildScenarioFixture('skill_success', { skillId: 'slant', skillNameKo: '슬랜트' });
  const stageVert = buildScenarioFixture('skill_success', { skillId: 'vertical', skillNameKo: '버티컬' });
  const stageHoriz = buildScenarioFixture('skill_success', { skillId: 'horizontal', skillNameKo: '호리즌탈' });
  const cSlant = compileChoreography(adaptStageView(stageSlant));
  const cVert = compileChoreography(adaptStageView(stageVert));
  const cHoriz = compileChoreography(adaptStageView(stageHoriz));

  const home = layout.hunter(0);
  const early = hunterOf(sampleChoreographyAt(cSlant, 420, layout));
  const late = hunterOf(sampleChoreographyAt(cSlant, 820, layout));
  assert.equal(early.phase, 'weaponPrep');
  assert.equal(late.phase, 'weaponPrep');
  // Has not lunged forward during preparation
  assert.ok(early.groundPos.x <= home.x + 2);
  assert.ok(late.groundPos.x <= home.x + 2);
  // Weapon glow ramps up progressively
  assert.ok(late.weaponState.glow > early.weaponState.glow);

  // Distinct preparation poses per technique
  const pSlant = hunterOf(sampleChoreographyAt(cSlant, 700, layout));
  const pVert = hunterOf(sampleChoreographyAt(cVert, 700, layout));
  const pHoriz = hunterOf(sampleChoreographyAt(cHoriz, 700, layout));
  assert.ok(Math.abs(pSlant.weaponState.angle - pVert.weaponState.angle) > 0.4);
  assert.ok(Math.abs(pVert.weaponState.angle - pHoriz.weaponState.angle) > 0.8);
  assert.ok(Math.abs(pVert.posture.twist - pHoriz.posture.twist) > 0.4);
  // Immediate Cardinal System recognition glow & distinct Pre-Motion trigger stances
  assert.ok(early.weaponState.glow >= 0.55, `Expected bright early prep glow, got ${early.weaponState.glow}`);
  assert.ok(late.weaponState.glow >= 0.85, `Expected peak late prep glow, got ${late.weaponState.glow}`);
  assert.equal(pSlant.prepStance, 'high_diagonal');
  assert.equal(pVert.prepStance, 'overhead_twohand');
  assert.equal(pHoriz.prepStance, 'low_hip_coil');

  // Vorpal Strike locks into inline horizontal crimson thrust stance & blazing crimson weapon glow
  const stageVorpal = buildScenarioFixture('skill_success', { skillId: 'vorpalStrike', skillNameKo: '보팔 스트라이크' });
  const cVorpal = compileChoreography(adaptStageView(stageVorpal));
  const pVorpal = hunterOf(sampleChoreographyAt(cVorpal, 700, layout));
  assert.equal(pVorpal.prepStance, 'inline_thrust');
  assert.equal(pVorpal.trajectoryKind, 'thrust_linear');
  assert.equal(pVorpal.weaponState.glowColor, '#ff364d');
  assert.ok(pVorpal.weaponState.glow >= 0.72);
  // Fast System-Assist launch duration on Sword Skills
  assert.ok(SWORD_SKILL_CATALOG.vorpalStrike.phases.approachMs <= 115);
  assert.ok(SWORD_SKILL_CATALOG.slant.phases.approachMs <= 115);
});

test('Outcome A (prep_hit_continue): continuous transition from exact prep pose, glow flickers, activates at authoritative time', () => {
  const stage = buildScenarioFixture('prep_hit_continue', { skillId: 'slant', skillNameKo: '슬랜트' });
  const compiled = compileChoreography(adaptStageView(stage));

  const before = hunterOf(sampleChoreographyAt(compiled, 759, layout));
  const atHit = hunterOf(sampleChoreographyAt(compiled, 760, layout));
  const peakRecoil = hunterOf(sampleChoreographyAt(compiled, 782, layout));
  const restored = hunterOf(sampleChoreographyAt(compiled, 980, layout));
  const atImpact = hunterOf(sampleChoreographyAt(compiled, 1120, layout));

  // Continuous at hit boundary (no teleport, no snap to idle)
  assert.ok(Math.hypot(atHit.groundPos.x - before.groundPos.x, atHit.groundPos.y - before.groundPos.y) < 1.5);
  assert.ok(Math.abs(atHit.weaponState.angle - before.weaponState.angle) < 0.08);
  assert.equal(peakRecoil.prepOutcome, 'continue');
  // Glow responds to impact then restores
  assert.ok(peakRecoil.weaponState.glow < before.weaponState.glow);
  assert.ok(restored.weaponState.glow > peakRecoil.weaponState.glow);
  // Activates and hits at authoritative timestamp 1120
  assert.equal(atImpact.phase, 'impact');
});

test('Outcome B (prep_hit_delay): disrupts from exact prep pose into stagger, restores, activates only after delay', () => {
  const stage = buildScenarioFixture('prep_hit_delay', { skillId: 'vertical', skillNameKo: '버티컬' });
  const compiled = compileChoreography(adaptStageView(stage));

  const before = hunterOf(sampleChoreographyAt(compiled, 779, layout));
  const atHit = hunterOf(sampleChoreographyAt(compiled, 780, layout));
  const staggered = hunterOf(sampleChoreographyAt(compiled, 880, layout));
  const reanchoring = hunterOf(sampleChoreographyAt(compiled, 1020, layout));
  const atOldTime = hunterOf(sampleChoreographyAt(compiled, 1120, layout));
  const atDelayedImpact = hunterOf(sampleChoreographyAt(compiled, 1420, layout));

  assert.ok(Math.hypot(atHit.groundPos.x - before.groundPos.x, atHit.groundPos.y - before.groundPos.y) < 1.5);
  assert.ok(Math.abs(atHit.weaponState.angle - before.weaponState.angle) < 0.08);
  assert.equal(staggered.prepOutcome, 'delay');
  assert.ok(staggered.weaponState.glow < before.weaponState.glow * 0.5);
  assert.equal(reanchoring.phase, 'transition');
  // Not yet hitting at un-delayed time (1120); still preparing for delayed activation at 1420
  assert.equal(atOldTime.phase, 'weaponPrep');
  assert.equal(atDelayedImpact.phase, 'impact');
});

test('Outcome C (prep_hit_cancel): collapses from exact prep pose, glow dissipates, never activates cancelled attack', () => {
  const stage = buildScenarioFixture('prep_hit_cancel', { skillId: 'horizontal', skillNameKo: '호리즌탈' });
  const compiled = compileChoreography(adaptStageView(stage));

  const before = hunterOf(sampleChoreographyAt(compiled, 859, layout));
  const atCut = hunterOf(sampleChoreographyAt(compiled, 860, layout));
  const collapsed = hunterOf(sampleChoreographyAt(compiled, 1080, layout));

  assert.ok(Math.hypot(atCut.groundPos.x - before.groundPos.x, atCut.groundPos.y - before.groundPos.y) < 1.5);
  assert.ok(Math.abs(atCut.weaponState.angle - before.weaponState.angle) < 0.08);
  assert.equal(collapsed.prepOutcome, 'cancel');
  assert.equal(collapsed.weaponState.glow, 0);
  assert.equal(collapsed.phase, 'recovery');

  // Scan entire timeline: cancelled Sword Skill MUST NEVER approach, strike, or impact!
  const home = layout.hunter(0);
  for (let t = 0; t <= compiled.durationMs; t += 20) {
    const h = hunterOf(sampleChoreographyAt(compiled, t, layout));
    assert.notEqual(h.phase, 'activation');
    assert.notEqual(h.phase, 'approach');
    assert.notEqual(h.phase, 'strike');
    assert.ok(h.groundPos.x <= home.x + 2, `cancelled hunter lunged forward at t=${t}`);
  }
});

test('asymmetric movement: retreat takes >= 2.2x approach duration with independent airborne elevation', () => {
  const stage = buildScenarioFixture('basic_melee');
  const compiled = compileChoreography(adaptStageView(stage));
  const s = compiled.strokesByHunter[0][0];
  const approachDur = s.impacts[0].atMs - s.approachStartMs;
  const retreatDur = s.retreatEndMs - s.retreatStartMs;
  assert.ok(retreatDur >= approachDur * 2.2, `expected retreat (${retreatDur}) >= 2.2x approach (${approachDur})`);

  const midApproach = hunterOf(sampleChoreographyAt(compiled, (s.approachStartMs + s.impacts[0].atMs) / 2, layout));
  const midRetreat = hunterOf(sampleChoreographyAt(compiled, s.retreatStartMs + retreatDur * 0.38, layout));
  assert.equal(midApproach.elevation, 0);
  assert.ok(midRetreat.elevation > 10, `expected airborne backstep elevation > 10, got ${midRetreat.elevation}`);
  // Shadow remains grounded (does not move up with elevation)
  assert.ok(Math.abs(midRetreat.shadow.y - (midRetreat.groundPos.y + 1)) < 0.5);
});

test('multi-hit Sword Skill chains strikes continuously without returning to idle or home slot', () => {
  const stage = buildScenarioFixture('multi_hit_skill', { skillId: 'horizontalSquare', skillNameKo: '호리즌탈 스퀘어' });
  const compiled = compileChoreography(adaptStageView(stage));
  const home = layout.hunter(0);
  const foe = layout.enemy(0);
  const span = Math.hypot(foe.x - home.x, foe.y - home.y);

  // Sample continuously between strike 1 (1040) and strike 4 (1760)
  const contactRef = hunterOf(sampleChoreographyAt(compiled, 1040, layout));
  const contactDist = Math.hypot(contactRef.groundPos.x - home.x, contactRef.groundPos.y - home.y);
  for (let t = 1040; t <= 1760; t += 30) {
    const h = hunterOf(sampleChoreographyAt(compiled, t, layout));
    assert.notEqual(h.phase, 'ready', `returned to idle at t=${t}`);
    const distFromHome = Math.hypot(h.groundPos.x - home.x, h.groundPos.y - home.y);
    assert.ok(distFromHome > contactDist * 0.85, `retreated to home between multi-hits at t=${t}`);
  }
});

test('Offensive Switch overlaps outgoing curved retreat and incoming explosive approach and persists slots', () => {
  const stage = buildScenarioFixture('offensive_switch');
  const compiled = compileChoreography(adaptStageView(stage));
  const sw = compiled.switches[0];

  // Overlapping motion windows
  assert.ok(sw.incomingStartMs < sw.outgoingEndMs);
  assert.ok(sw.outgoingStartMs < sw.incomingArriveMs);

  const before = sampleChoreographyAt(compiled, sw.declaredMs - 50, layout);
  assert.deepEqual(before.formationSlots, [0, 3]);

  // Mid-crossing: outgoing hunter has airborne lift; both actors are moving
  const mid = sampleChoreographyAt(compiled, sw.declaredMs + 160, layout);
  const h0Mid = hunterOf(mid, 0);
  const h1Mid = hunterOf(mid, 1);
  assert.ok(h0Mid.elevation > 8, `outgoing hunter should be airborne during switch retreat, got ${h0Mid.elevation}`);
  assert.ok(Math.hypot(h0Mid.groundPos.x - h1Mid.groundPos.x, h0Mid.groundPos.y - h1Mid.groundPos.y) > 8);

  // Formation persists after completion
  const after = sampleChoreographyAt(compiled, compiled.durationMs - 10, layout);
  assert.deepEqual(after.formationSlots, [3, 0]);
});

test('Defensive Switch protects preparing ally without fabricating a counter-attack', () => {
  const stage = buildScenarioFixture('defensive_switch_protect');
  const compiled = compileChoreography(adaptStageView(stage));

  // Guardian (actor 1) must have ZERO strokes fabricated
  assert.equal(compiled.strokesByHunter[1].length, 0);

  // During intercept (t=1100), guardian has guardBrace > 0 and frontline slot 0 while ally 0 stays grounded in weaponPrep!
  const mid = sampleChoreographyAt(compiled, 1100, layout);
  const protectedAlly = hunterOf(mid, 0);
  const guardian = hunterOf(mid, 1);
  assert.equal(protectedAlly.phase, 'weaponPrep');
  assert.equal(protectedAlly.elevation, 0, 'preparing ally must stay grounded during defensive switch pullback');
  assert.ok(protectedAlly.weaponState.glow > 0.3);
  assert.ok(guardian.posture.guardBrace > 0.3);
  assert.deepEqual(mid.formationSlots, [3, 0]);
});

test('Switch forward dash follows 4-stage kinematics (Hold -> Snap Accel -> Constant Cruise -> Sharp Brake)', () => {
  const hold = switchDashKinematics(0.08);
  assert.equal(hold.stage, 'hold');
  assert.equal(hold.pos, 0);
  assert.equal(hold.speedNorm, 0);

  const accEarly = switchDashKinematics(0.18);
  const accLate = switchDashKinematics(0.26);
  assert.equal(accEarly.stage, 'accel');
  assert.equal(accLate.stage, 'accel');
  assert.ok(accLate.speedNorm > accEarly.speedNorm);

  const cruise1 = switchDashKinematics(0.40);
  const cruise2 = switchDashKinematics(0.70);
  assert.equal(cruise1.stage, 'cruise');
  assert.equal(cruise2.stage, 'cruise');
  assert.equal(cruise1.speedNorm, 1);
  assert.equal(cruise2.speedNorm, 1);
  // Constant cruise velocity => equal dt produces equal dPos
  const d1 = switchDashKinematics(0.50).pos - switchDashKinematics(0.40).pos;
  const d2 = switchDashKinematics(0.70).pos - switchDashKinematics(0.60).pos;
  assert.ok(Math.abs(d1 - d2) < 1e-6, `cruise speed must be constant: ${d1} vs ${d2}`);

  const brakeMid = switchDashKinematics(0.92);
  const brakeEnd = switchDashKinematics(1.0);
  assert.equal(brakeMid.stage, 'brake');
  assert.ok(brakeMid.speedNorm < 1 && brakeMid.speedNorm > 0);
  assert.equal(brakeEnd.pos, 1);
  assert.equal(brakeEnd.speedNorm, 0);
});

test('Switch scenarios (Offensive, Defensive, Coop Chain) have zero teleport jumps at 60fps', () => {
  for (const id of ['offensive_switch', 'defensive_switch_protect', 'coop_chain']) {
    const stage = buildScenarioFixture(id);
    const compiled = compileChoreography(adaptStageView(stage));
    let prev = sampleChoreographyAt(compiled, 0, layout);
    let maxStepPx = 0;
    let maxStepAt = 0;
    let maxStepActor = -1;
    for (let t = 16; t <= compiled.durationMs; t += 16) {
      const cur = sampleChoreographyAt(compiled, t, layout);
      for (const hCur of cur.actors.filter((a) => a.role === 'hunter')) {
        const hPrev = prev.actors.find((a) => a.role === 'hunter' && a.actorIndex === hCur.actorIndex);
        const step = Math.hypot(hCur.groundPos.x - hPrev.groundPos.x, hCur.groundPos.y - hPrev.groundPos.y);
        if (step > maxStepPx) {
          maxStepPx = step;
          maxStepAt = t;
          maxStepActor = hCur.actorIndex;
        }
      }
      prev = cur;
    }
    assert.ok(
      maxStepPx <= 18,
      `teleport jump detected in ${id}: hunter ${maxStepActor} moved ${maxStepPx.toFixed(1)}px in 16ms at t=${maxStepAt}ms`,
    );
  }
});

test('Monster Break collapses telegraph and triggers enemy stagger', () => {
  const stage = buildScenarioFixture('monster_break');
  const compiled = compileChoreography(adaptStageView(stage));
  const duringWind = sampleChoreographyAt(compiled, 700, layout);
  assert.ok(duringWind.telegraph !== null);
  const atBreak = sampleChoreographyAt(compiled, 1060, layout);
  assert.equal(atBreak.telegraph, null);
  assert.equal(enemyOf(atBreak).phase, 'impact');
  const afterBreak = sampleChoreographyAt(compiled, 1180, layout);
  assert.equal(afterBreak.telegraph, null);
  assert.equal(enemyOf(afterBreak).phase, 'recovery');
});

test('Weapon categories differ geometrically beyond speed', () => {
  const weapons = Object.keys(WEAPON_PROFILES);
  const crouches = new Set(weapons.map((w) => WEAPON_PROFILES[w].readyPosture.crouch));
  const angles = new Set(weapons.map((w) => WEAPON_PROFILES[w].readyWeapon.angle));
  const clearances = new Set(weapons.map((w) => WEAPON_PROFILES[w].clearancePx));
  assert.ok(crouches.size >= 4);
  assert.ok(angles.size >= 4);
  assert.ok(clearances.size >= 4);
});

test('Attributes and Mastery modify posture/compactness without changing authoritative impact timestamps', () => {
  const stage = buildScenarioFixture('novice_vs_expert');
  const enc = adaptStageView(stage);
  const novice = compileChoreography(enc, {
    mastery: 'novice',
    attributes: { ...DEFAULT_MOTION_ATTRIBUTES, strength: 4, agility: 4, skillExecution: 4 },
  });
  const master = compileChoreography(enc, {
    mastery: 'master',
    attributes: { ...DEFAULT_MOTION_ATTRIBUTES, strength: 18, agility: 18, skillExecution: 18 },
  });

  // Authoritative impact timestamp is strictly identical
  assert.equal(novice.strokesByHunter[0][0].impacts[0].atMs, master.strokesByHunter[0][0].impacts[0].atMs);

  // Preparation posture compactness differs measurably
  const nPrep = hunterOf(sampleChoreographyAt(novice, 640, layout));
  const mPrep = hunterOf(sampleChoreographyAt(master, 640, layout));
  assert.ok(Math.abs(nPrep.posture.lean) > Math.abs(mPrep.posture.lean));
  assert.ok(nPrep.posture.crouch > mPrep.posture.crouch);
});

test('Presentation clock dilates selectively, respects reducedMotion, and bounds backlog debt', () => {
  const stage = buildScenarioFixture('offensive_switch');
  const compiled = compileChoreography(adaptStageView(stage));
  let clk = createPresentationClock(950);
  // Step through offensive switch slow-motion window
  clk = stepPresentationClock(clk, 16, 1, compiled.durationMs, compiled.beats, false, false);
  assert.ok(clk.currentTimeScale < 1);

  // Reduced motion eliminates slow-motion
  const red = stepPresentationClock(createPresentationClock(950), 16, 1, compiled.durationMs, compiled.beats, true, false);
  assert.equal(red.currentTimeScale, 1);

  // Bounded debt over sustained stepping
  let sustained = createPresentationClock(0);
  for (let i = 0; i < 400; i++) {
    sustained = stepPresentationClock(sustained, 16, 1, compiled.durationMs, compiled.beats, false, true);
    assert.ok(sustained.dilationDebtMs <= 340);
  }
});

test('All 12 demonstration scenarios compile cleanly with finite values and measured UTF-8 byte sizes', () => {
  assert.equal(CHOREOGRAPHY_SCENARIOS.length, 12);
  for (const id of CHOREOGRAPHY_SCENARIOS) {
    const stage = buildScenarioFixture(id);
    const enc = adaptStageView(stage);
    assert.ok(enc.serializedBytes > 100);
    const compiled = compileChoreography(enc);
    for (let t = 0; t <= compiled.durationMs; t += 120) {
      const frame = sampleChoreographyAt(compiled, t, layout);
      for (const a of frame.actors) {
        assert.ok(Number.isFinite(a.groundPos.x) && Number.isFinite(a.groundPos.y), `${id} NaN pos at ${t}`);
        assert.ok(Number.isFinite(a.weaponState.angle), `${id} NaN angle at ${t}`);
      }
    }
  }
  assert.ok(Object.keys(SWORD_SKILL_CATALOG).length >= 12);
});
