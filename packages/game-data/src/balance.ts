/**
 * Balance parameters. NOT final: every number here is a playtest placeholder and must be tuned.
 * Keep tunables here instead of scattering literals through the engine.
 */
export const BALANCE = {
  /**
   * Party and raid capacity, the single source for recruitment, validation, placement, rendering and reports
   * (C17, A34). `legacyPartyMembers` is the old party limit: parties persisted before the change keep every member
   * (they can no longer recruit, and must be within `partyMembers` to enter a raid).
   */
  capacity: { partyMembers: 6, raidParties: 8, raidMembers: 48, legacyPartyMembers: 7 },
  version: 'balance-0.3',

  weapon: {
    maxDurability: 100, clashWear: 1, clashDamage: 0.65,
    /** a worn-out weapon in hunts and battles begun before weapons broke, and in the hands of companions (A58) */
    wornDamage: 0.75,
    /** A58: durability at or under which a hunter goes home to have the weapon repaired, unless its policy names another line */
    repairAt: 20,
    /** taking another weapon out of the pack in the middle of a fight: nothing can be done or parried meanwhile */
    drawMs: 2000,
    /** spare weapons a fighter brings into a battle or raid (each is written into the battle's record) */
    sparesInBattle: 2,
    /** Whoever has no weapon left and not the Col for a starter one (its price) is given one in town, so that nobody is stuck. Once in so many hours. */
    lend: { belowCol: 120, everyHours: 24 },
    /** Without a weapon: fists and feet. None of what an item gives, whatever was in the hand before. */
    bareHands: { atk: 3, intervalMs: 1400, strengthScale: 0, reach: 1.1 },
    /**
     * Martial arts in a slot (A69): what bare hands do then, from no proficiency to all of it, and the blow of fist or foot that
     * follows one's own Sword Skill (a share of an ordinary one with the weapon in hand), no oftener than every so many ms. Measured
     * (FISTS=, BARE= scripts/ground-trials.mjs, floor 2): 11 to 14 % of one's own damage in company, 3 to 10 % alone, where most enemies
     * fall to the technique itself; bare hands fell a third to a half of what a sword does, and die no oftener.
     */
    martial: { atk: [8, 30], intervalMs: 1100, strengthScale: 0.03, reach: 1.1, power: [0.8, 1.2], everyMs: 3000 },
  },

  xp: {
    /** XP needed to go from level L to L+1 = round(base * L^exponent) */
    base: 100,
    exponent: 1.9,
    maxLevel: 100,
    // Keep the early campaign intact, then reserve the last four levels for the summit.
    midFloor: 50, midCap: 70,
    lateFloor: 75, lateCap: 96, lateReference: 84,
    finalReference: 90,
    /** Base kill XP needed per reference level approaches the cost of this level. */
    rewardBar: 5,
    firstFloorCap: 12,
    finalFloor: 100,
  },

  hp: {
    base: 200,
    perEndurance: 6,
    introPerLevel: 8,
    rampStart: 12,
    perAdvancedLevel: 160,
    enduranceShare: 0.01,
    ramp: 3,
  },

  creation: {
    baseAttribute: 8,
    /** ±jitter applied per attribute from the creation seed (sum-preserving) */
    jitter: 1,
    startingCol: 500,
    /**
     * Natural capability of new player characters (origin v1), independent of the starting weapon.
     * Total = 19 × base + bonusPoints (the same total the old weapon bias gave). min/max bound each attribute;
     * spread is the σ of the log-normal shares. Chosen by scripts/origin-distribution.mjs (docs/CHARACTER_ORIGINS.md).
     */
    origin: { bonusPoints: 6, min: 4, max: 14, spread: 0.45 },
    /**
     * Starting weapon recommendation (advisory). tempoWeight: score per % of attack tempo that differs between weapons;
     * preferenceWeight: score per standard deviation of the feature preference above the typical adventurer's for that
     * weapon. featureReasonMin: smallest preference × handling product cited as a reason. bands: [high, suitable, low].
     */
    recommend: { tempoWeight: 0.3, preferenceWeight: 1.3, bands: [2.5, 0.8, -0.8] as const, tempoReasonPct: 2, featureReasonMin: 0.5 },
  },

  growth: {
    /** Two chosen points per level complement one extra practice point. */
    initialPractice: 8,
    primaryPoints: 1,
    secondaryPoints: 1,
    secondaryCount: 1,
    /** relative value of one point per attribute (all equal for now) */
    attributeWeight: 1,
  },

  /**
   * Ways of fighting (A67). One of `offer` is chosen at level `first` and every `every` levels after it, `most` in all; until the next
   * it brings `perLevel` in both attributes it trains with every level, the level it is chosen at included. Shares are added to 1
   * (chances to the chance); what a way takes is always in force, what it gives only at its moment.
   */
  ways: {
    first: 2, every: 3, offer: 3, most: 9, perLevel: 1,
    /** every ordinary blow is followed by another with this power */
    again: { power: 0.22, skill: -0.1 },
    heavy: { dmg: 0.2, interval: 0.12, impact: 1.4 },
    /** against an enemy with at most this share of its HP */
    finish: { below: 0.5, dmg: 0.35, interval: -0.3, before: -0.04 },
    /** the first blow that lands on each enemy; it also holds an ordinary enemy up */
    lead: { dmg: 0.25, staggerMs: 400, taken: 0.08 },
    /** power of the blow struck back after guarding or parrying */
    riposte: { power: 1, evade: -0.05 },
    slip: { dmg: 0.6, guard: -0.08 },
    /** more evasion for each time this move of this kind of enemy was faced in the fight */
    reread: { perTime: 0.18, most: 0.36, interval: 0.03 },
    stand: { below: 0.6, taken: -0.25, interval: 0.06 },
    opening: { dmg: 0.4, otherwise: -0.04 },
    /** where others stand beside the enemy: the share of a blow that the next ones, `wings` at most, take as well, and what the first loses; they step up with at least `leaves` of their HP */
    sweep: { share: 0.5, wings: 2, dmg: -0.1, leaves: 0.1 },
    /** each blow landed since one was last hurt, `most` counted; it sets out slower */
    rush: { dmg: 0.17, interval: -0.08, most: 2, start: 0.04 },
    link: { power: 0.9, everyMs: 4000, post: 0.06 },
  },

  skillSlots: {
    /** [level, totalSlots] — adaptation A07, canonical values unverified */
    thresholds: [
      [1, 2], [6, 3], [12, 4], [20, 5], [30, 6], [40, 7], [50, 8], [60, 9], [70, 10], [80, 11], [90, 12],
    ] as ReadonlyArray<readonly [number, number]>,
  },

  /** People finding each other (A57). */
  party: {
    /** an unanswered letter is thrown away after this, and nobody sends more than so many at a time */
    letterHours: 72, asksPerCharacter: 5, invitesPerParty: 10,
    /** the list of those looking for a party forgets who was not seen for so long */
    seekingHours: 24,
    /** members see that somebody is away after the first, and may take over from a leader after the second */
    awayHours: 1, leadLapsesHours: 48,
    /** last seen is written down at most this often */
    seenEveryMinutes: 5,
  },

  /** Companions for hire (A53): their own lives, what they ask, and whom they follow. */
  npc: {
    /** share of its time that somebody of this way of life spends outside the walls, training included */
    ways: { front: 0.6, hunter: 0.35, escort: 0.2, homebody: 0.08 },
    /** out on the field it goes home by crystal at this HP %, once it could afford one */
    crystalAt: 15,
    /** a companion follows a leader at most this many levels below it */
    followMargin: 4,
    /** what it asks for a raid: by level and weapon proficiency, times what its character makes of that, in steps */
    fee: { perLevel: 6, perLevelSquared: 1.2, perProficiency: 0.1, step: 5, profitSeeker: 1.3, frugal: 1.1, helper: 0.85, selfless: 0.85 },
    /** % of the Col from every kill it keeps while it hunts along, times the same (A84); of a bounty, a chest or a reward it takes nothing */
    share: 10,
    /** how many levels wide the guess at a stranger's level is */
    guessWidth: 2,
  },

  practice: {
    halfGap: 5, tenthGap: 10,
    attributeLimit: 4.5, attributePerFloor: 1.5, pointsPerEncounter: 0.005,
    // Personal practice is independent of avatar XP and the floor's stat budget.
    personalLimit: 20, personalPace: 0.5, personalMinRate: 0.05,
    personalAttributes: [
      'reaction', 'accuracy', 'parrying', 'observation', 'detection', 'spatialAwareness',
      'judgment', 'anticipation', 'composure', 'adaptability', 'combination',
    ] as const,
    personalAbilities: [
      'memory', 'analysis', 'intuition', 'openingRecognition', 'riskAssessment', 'emergencyResponse', 'attackRestraint',
    ] as const,
    advancedMasteryStart: 300,
    monsterStatPerFloor: 1,
    masteryTargetStat: 82, masteryHalfGap: 7,
    advancedStatRate: 0.02,
    familiarityLimit: 10, familiarityPerFloor: 2,
    masteryDamage: 0.28, masteryScale: 140, advancedMasteryDamage: 0.10,
  },

  proficiency: {
    max: 1000,
    /** gain = base × challenge × (1 − p/max)^falloff × repetition */
    falloff: 1.5, minimumGainFactor: 0.015,
    /** repetition = 1 / (1 + repetitionPenalty × recentSameContext) */
    repetitionPenalty: 0.04,
    /** how many recent bouts are remembered per context */
    repetitionWindow: 30,
  },

  /** Personal combat understanding. Bonuses are additive chances at rating 20. */
  familiarity: {
    min: 1,
    max: 20,
    trainingCap: 5,
    /** scaled for the 15 s hunting tempo (≈4× more attacks per hour) */
    gainPerAttack: 0.01,
    regenPerHit: 0.06,
    maxRegenBonus: 0.5,
    maxTargetedRegen: 0.00414,
    maxFamilyEvade: 0.02,
    /** A full minute of dedicated practice per side, capped at the basics. */
    gainPerTrainingBout: 0.07,
    gainPerObservationPoint: 0.04,
    maxLearningRate: 2,
    diminishingReturns: 3,
    maxHitBonus: { use: 0, face: 0, pattern: 0.04 },
    maxEvadeBonus: { use: 0, face: 0.1, pattern: 0.08 },
    bonusPerAnticipationPoint: 0.025,
    maxAnticipationFactor: 1.2,
    maxStartupReduction: 0.24,
    maxRecoveryReduction: 0.3,
  },

  activity: {
    boutSeconds: 60,
    /** max bouts processed in one settlement pass (remaining time is settled next pass) */
    maxBoutsPerPass: 2000,
    /**
     * A hunt with more bouts due than this is long work (1 h): only so many of them are worked out at a time, the rest wait in
     * line. There is one thread for all of it, so two at once would only make the first wait as long as the second.
     */
    longPassBouts: 240,
    longPassesAtOnce: 1,
    /** activities are settled by the worker when this many seconds have accumulated */
    workerMinSeconds: 300,
    /** the worker leaves the rest of the activities for its next pass after this long, so that raids and auctions need not wait for all of them */
    workerStretchSeconds: 10,
  },

  training: {
    /** kept below hunting XP per hour so the field stays the main source of growth */
    xpPerBout: 2,
    /** training gives no XP once the character reaches this level (safe-zone exploit guard) */
    xpLevelCap: 4,
    proficiencyBase: 2.2,
    challenge: 0.35,
    /** training dummies cannot teach beyond basic proficiency */
    proficiencyCap: 150,
  },

  hunting: {
    /**
     * Idle tempo: one hunting bout is 15 s of real time (training stays at 60 s). Fights come often;
     * growth per fight is scaled down below so overall progression stays slow.
     */
    boutSeconds: 15,
    /** XP per kill = monster XP × this (stochastically rounded) */
    xpScale: 0.1,
    /** Col and drop chances per kill × this */
    lootScale: 0.35,
    /** proficiency gains in the field × this */
    profScale: 0.35,
    /** chance per returning bout of an ambush = area encounter chance × this */
    returnAmbushFactor: 0.1,
    /**
     * Walking (A44). A hunting ground within `nearBouts` of the town you stand in belongs to that town: the hunt starts at once.
     * Farther out you walk the difference first. A town with nobody's information on it can be found on the way.
     */
    travel: {
      nearBouts: 12,
      /** shortest walk between two towns */
      minLegBouts: 4,
      /** chance per walking bout to come upon an unknown town that lies nearer than where you are heading */
      discoverChance: 0.08,
      /** effective awareness from which the way home is one bout shorter */
      surefootedAwareness: 6,
    },
    /** how many recent bouts are kept for the visual playback */
    traceBouts: 8,
    /** a settlement covering at least this many bouts (5 min) writes a summary line to the progress feed */
    feedSummaryBouts: 20,
    /**
     * Coming back after having been away (A62): what one is shown is the bout of the absence that came nearest to a death.
     * `afterMinutes`: how long an absence is worth telling of; `unseenMinutes`: from when on nobody is looking, longer than
     * `party.seenEveryMinutes`. A companion's danger weighs less than one's own, and to have needed a crystal weighs more than
     * the HP says.
     */
    away: { afterMinutes: 15, unseenMinutes: 6, companionWeight: 0.75, crystalPeril: 0.2 },
    /**
     * Leaders of their kind (A63). Only a hunter told to look for them takes one on: `chance` per bout of looking for a
     * fight, `chanceAlone` for a lone hunter, who has fewer such bouts; with `fitHp` percent or more only, and with a potion
     * left for whoever drinks any, so nobody starts on one hurt or empty-handed. It stands `levels` over its kind, with
     * `hp` times the health and `hpPerHunter` more for each further one who faces it. `reward` times the experience and Col
     * of its kind goes to every hunter, and what its kind drops is found on it `drops` times as often. It takes long:
     * `maxFightMs` instead of the usual limit.
     */
    chief: { chance: 1 / 80, chanceAlone: 1 / 35, fitHp: 75, levels: 2, hp: 2, hpPerHunter: 0.7, atk: 1.25, reward: 22, drops: 12, maxFightMs: 180_000 },
    /**
     * Sealed chests (A68). `reach`: how likely, a bout, whoever has set out to open one gets to it, as fit as for a leader (`fitHp`).
     * The alarm calls in one for every hunter and by floor so many `extra`, and they are given as long as a leader's company.
     * Measured (scripts/chest-trials.mjs, level 5 on floor 1, 7 to 13 above): alone about one in three gets it open on floor 1
     * and two in five above, three get it in four tries out of five, six nearly always. With two more on floor 1 as well, two
     * thirds of the lone ones died there.
     */
    chest: { reach: 0.05, extra: [1, 2, 2, 2, 2] },
    /**
     * The three ways to go out (A63), each the lines that decide how much is risked. What they come to is measured with
     * ATTITUDE=… scripts/ground-trials.mjs. Lower lines to flee and to drink at were left out of the rough one: they cost
     * lives on every ground and brought nothing. `normal` is what a new character hunts by.
     */
    attitudes: {
      careful: { potionAt: 60, disengageAt: 55, retreatAt: 40, crystalAt: 25, restAt: 90, breakAt: 45, groupSearch: 'cautious', chiefs: false },
      normal: { potionAt: 50, disengageAt: 40, retreatAt: 25, crystalAt: 15, restAt: 80, breakAt: 60, groupSearch: 'normal', chiefs: false },
      rough: { potionAt: 50, disengageAt: 40, retreatAt: 25, crystalAt: 15, restAt: 80, breakAt: 75, groupSearch: 'normal', chiefs: true },
    },
    /** simulation tick inside a fight */
    tickMs: 250,
    /** a single fight is abandoned (monster resets) after this long */
    maxFightMs: 90_000,
    /** out-of-combat natural HP regeneration per bout (fraction of max HP) */
    regenPerBout: 0.06,
    potion: { healFraction: 0.45, durationMs: 9000, drinkMs: 1500 },
    crystal: { castMs: 2000, moraleFloor: 0.1, woundedAt: 0.5, regroupAt: 0.4 },
    baseAtk: 1.2,
    baseDef: 0.4,
    hitBase: 0.78,
    perPointAccuracy: 0.012,
    evadeBase: 0.06,
    perPointEvasion: 0.01,
    parryBase: 0.04,
    perPointParry: 0.01,
    guardBase: 0.12,
    perPointGuard: 0.012,
    guardReduction: 0.55,
    telegraphAvoidBase: 0.2,
    perPointReaction: 0.025,
    composurePenaltyMax: 0.15,
    fleeBase: 0.5,
    /** a failed flight still gains ground: added to the chance of the next one in the same encounter (A48) */
    fleeGain: 0.12,
    /** chance per tick to act on a crossed threshold, raised by judgment */
    reactBase: 0.45,
    perPointJudgment: 0.035,
    /** Sword Skill usage: every Nth attack regardless of openings (0 = only on openings / finishers) */
    swordSkillEvery: { none: 0, finisher: 0, opportunistic: 0, balanced: 4, aggressive: 2 },
    /** finisher: enemy HP fraction at or below which a Sword Skill is used to close the fight */
    finisherAt: 0.3,
    /** technique pick weights for the deterministic rotation */
    swordSkillWeight: { never: 0, sometimes: 1, often: 3 },
    /**
     * Defensive habit. Evading avoids a hit completely and reads telegraphed attacks better; guarding is steadier
     * but only reduces damage, slows the character's own swings, and reacts worse to telegraphed attacks.
     */
    defenseStyle: {
      evade: { evade: 0.08, parry: -0.02, guard: -0.1, telegraph: 0.12, interval: 1, damage: 1, marginMs: 0, taken: 1 },
      balanced: { evade: 0, parry: 0, guard: 0, telegraph: 0, interval: 1, damage: 1, marginMs: 0, taken: 1 },
      guard: { evade: -0.05, parry: 0.02, guard: 0.2, telegraph: -0.06, interval: 1.08, damage: 1, marginMs: 0, taken: 1 },
      /**
       * Pressing the attack: faster, harder swings and tighter Sword Skill windows, and it tries to break wind-ups it
       * has not confirmed as breakable. It defends and reads attacks worse and takes hits squarely (`taken`):
       * faster hunts, more damage taken.
       */
      aggressive: { evade: -0.04, parry: -0.03, guard: -0.12, telegraph: -0.08, interval: 0.82, damage: 1.12, marginMs: -150, taken: 1.2 },
    },
    /**
     * Monster attack timing (A29). A wind-up at least `readMinMs` long can be read and dodged; every second beyond
     * that adds `readPerSec` to the dodge chance. A Sword Skill must land `breakMarginMs` before the attack to break it.
     */
    readMinMs: 700,
    /**
     * A fight that ends early leaves time in the bout to find another monster (A30): another encounter roll at
     * encounter chance × min(1, time left / (bout × followUpHalf)), while at least `followUpMinMs` remain, up to
     * `followUpMax` more fights.
     * Long fights are not charged against later bouts.
     */
    /** timeline hold step: how long, and the evasion bonus while holding (A30) */
    wait: { ms: 500, evadeBonus: 0.08 },
    followUpMinMs: 4000,
    /** no follow-up fight below this HP fraction, or below the rest rule's line where that is higher */
    followUpMinHp: 0.7,
    followUpMax: 2,
    followUpHalf: 0.5,
    readPerSec: 0.25,
    breakMarginMs: 100,
    /** hunting together (A30): monster attention by role, reward share bonus, support aid */
    party: {
      roleWeight: { tank: 3, striker: 1, support: 0.8 },
      /** each kill's XP, Col and drop chance × (1 + bonus × (n − 1)) / n for n hunters */
      bonusPerMember: 0.3,
      /** a support companion throws a potion when the character falls below this HP fraction */
      aidBelow: 0.5,
      aidHeal: 0.25,
      aidCooldownMs: 4000,
      /** a companion knocked out of a fight rejoins the next one at this HP fraction */
      reviveFraction: 0.3,
      /** companions recover this fraction of max HP per bout */
      regenPerBout: 0.06,
      hitBase: 0.82,
    },
    /**
     * Hate (A30): a monster aims each attack at the hunter it hates most when the wind-up begins. Damage builds hate;
     * a connected Sword Skill builds a lot more. It fades over time, and a Switch drops the caller's share.
     */
    hate: {
      perDamage: 1,
      swordSkill: 18,
      breakBonus: 12,
      aid: 10,
      decayPerSec: 0.06,
      roleMult: { tank: 1.8, striker: 1, support: 0.8 },
    },
    /**
     * Monster learning (A31): the same hunter repeating the same Sword Skill back to back is read: each repeat lowers
     * that technique's hit chance by `perStack` (up to `maxStacks`). A different technique or a Switch resets it;
     * the read fades by one stage per `fadeMs` without that technique.
     */
    learn: { perStack: 0.06, maxStacks: 3, fadeMs: 4000 },
    /** Switch timing in ms. The overlap planner delays starts without resetting cooldowns. */
    switch: { hateDrop: 0.5, staggerMs: 750, windowMs: 800, relayGapMs: 500, relayIdleMs: 500, relayPower: 1.65, relayCutMs: 250 },
    hitStaggerMs: 250,
    startupHitMult: 1.5,
    // Fractions of maximum HP per second. Targeted recovery uses the separate trained rate.
    regen: { free: 0.016, relieved: 0.055, reliefMs: 4000, focusMs: 2500, rotateBelow: 0.82, gap: 0.12 },
    /**
     * The enemy's wind-up as an opening for a Sword Skill (hunts from 'hunt-2' on, A50), for whoever fights by openings only or
     * would rather wait. `leadMs`: how far into an expected wind-up the technique should land; `marginMs`: how long before the
     * blow; `holdMaxMs`: the longest wait for it. The guess at the next wind-up of an enemy whose pace is known is off by up to
     * `guessMs`, `guessPerPoint` less for each point of observation and combination above average, at least `guessMinMs`.
     */
    opening: { leadMs: 250, marginMs: 0, holdMaxMs: 1250, guessMs: 900, guessPerPoint: 30, guessMinMs: 600 },
    punish: { windup: 1.6, swordWindup: 2.4, accuracy: 0.2, technique: 2.35, interrupt: 2.8, combinedCap: 3.2 },
    /**
     * The manners of a creature's moves (A86, `MoveManner` in monsters.ts). `blowGapMs`: from one blow of a flurry or a grip to the
     * next; `braced`: what a guard that has met one blow of a flurry keeps off of each that follows; `covered`: what is left of a
     * blow against a covered front, or against quills that are up; `astray`: what is left of the chance to get out of the way of a
     * move that sweeps wide, or of one that comes later than it looks; `returned`: what comes back at the thrower, in ordinary
     * blows of whoever caught it.
     * When a Sword Skill is used (A89): `springMs`: from the moment one is bound by a technique until what lay in wait is upon them;
     * `grown`: what each time a move was done in a fight adds to its power, for the first `grownTimes` of them; `flightBelow`: the
     * share of its HP below which a creature that flees thinks of it; `keen`: what a keen eye takes off the chance to be hit by the
     * technique whoever fights it has used most.
     */
    manner: { blowGapMs: 500, braced: 0.85, covered: 0.5, astray: 0.5, returned: 1, springMs: 300, grown: 0.4, grownTimes: 4, flightBelow: 0.3, keen: 0.45 },
    /** a monster this many levels above the character counts as "strong" for the engage rule */
    strongLevelGap: 2,
    /** slipping past a monster before it engages is easier than fleeing mid-fight: flee chance × this, capped */
    avoidFactor: 1.4,
    avoidMax: 0.9,
    /** how often a group the character means to leave alone, and knows by sight, is seen from afar and walked around (A48) */
    wideBerth: 0.8,
    scouting: {
      surveyCellChance: 0.75, trackingBonus: 0.25, surveyEncounterFactor: 0.36,
      cellChance: 0.3, observationBonus: 0.45, slipBonus: 0.14,
      evadeBonus: 0.12, damageFactor: 0.65, retryMs: 2400,
    },
    field: {
      openingRatio: 0.8,
      levelSpread: 0.05,
      // Minimum opponents at an ordinary contact, indexed by the number of present hunters.
      // The maximum equals the party size. A rare ambush can raise small groups to three.
      minPack: [0, 1, 1, 1, 2, 2, 3, 4],
      // Multi-enemy engagements give larger parties time to bring the rear line into play.
      packHpPerHunterOverTwo: 0.05, packHpBonusCap: 0.25,
      // Additional enemies attack from the flanks until each becomes the main target.
      flankPower: 1, flankInterval: 1,
      /** breaking out of a ring: each enemy on the hunter besides the one in front cuts the chance by this (A48: it watches for
       * the gap). At the former 0.21 no party ever got away, and two hunters died ten times as often as one. */
      escapeFactor: 0.6,
      // Resting spends time. Natural recovery remains available for the whole expedition.
      effortPerHp: 0.002, forcedRest: 0.15,
    },
    /**
     * Resting between fights (A48). A rest has to be prepared first: `setup` bouts to find a place and settle in, with no
     * faster recovery yet. From then on HP comes back `regenMult` times as fast, until `until` % HP. So whoever rests at every
     * scratch spends the hunt on preparing; whoever waits long goes into fights hurt.
     *
     * A resting hunter is hard to find, not impossible: `found` is its share of the ground's encounter chance, by how
     * dangerous the ground is, `settling` times that while it is still preparing. Whoever is found has to settle in again.
     */
    rest: {
      setup: 2, until: 95, regenMult: 2.5,
      found: { safeZone: 0, low: 0.01, uncertain: 0.025, high: 0.05, immediate: 0.05 },
      settling: 2,
    },
    /**
     * Hunters with a clear head notice more enemies than they are closing in, and slip out before the ring closes (A48).
     * Stress above `clearBelow`, the usual line for a camp break, clouds that: pushing on past it is what gets a hunter
     * surrounded. Measured (scripts/endurance-trials.mjs): with potions in the pack, most deaths of one or two came from a ring.
     */
    notice: { base: 0.99, perDetection: 0.002, clearBelow: 60, perStress: 0.015, min: 0.2, max: 0.998 },
    /** scale on every technique's own `power` (A28) */
    swordSkillPower: 1,
    /** damage multiplier when hit during a Sword Skill's post-motion delay (startup uses startupHitMult) */
    counterHitMult: 1.9,
    /** a Sword Skill broken off during startup leaves the character staggered this long */
    cutStaggerMs: 500,
    /** after a Sword Skill's delay ends, this fraction of a normal attack interval passes before the next swing */
    swordSkillRecovery: 0.5,
    profPerHit: 0.9,
    profPerSwordSkill: 0.8,
    profPerEncounter: 0.6,
    profPerFlee: 1.0,
    observeBase: 0.25,
    perPointObservation: 0.03,
  },
  shop: { maxQuantity: 99 },
  /**
   * Equipment by floor (A42): a character is as strong as what they wear, every floor sells its own line, and it takes
   * a level to put it on. A floor's monsters are built against its own shop (upperFloors.ts), so last floor's gear
   * falls behind. The first floor's numbers are the ones hunting and its boss were balanced on.
   */
  gear: {
    /** attack per floor above the first, as a share of the first floor's iron weapon */
    weaponPerFloor: 0.4,
    /** defence of the first floor's leather coat, and what each floor above adds */
    firstArmor: 4, armorPerFloor: 5,
    /**
     * How much of that a floor's monsters answer with health and attack. Measured (scripts/gear-trials.mjs) so that
     * hunting in the floor's own gear goes as fast as it did when iron did for every floor.
     */
    monsterHp: 0.5, monsterAtk: 0.8,
    /** what a workshop makes from a floor's materials is ahead of its shop by this share of the step to the next floor */
    craftedLead: 0.5,
    /** level to wear the first floor's shop line; from the second floor on, this far above the floor's reference level */
    firstLevel: { weapon: 5, armor: 3 }, levelAboveReference: 6,
    /**
     * Col for a floor's shop weapon and armour. Measured alone, in last floor's gear: a weapon is about four and a half
     * (floor 2) to seven hours (floor 5) of hunting in the floor's best-paying field. The harder fields pay less.
     */
    price: {
      1: { weapon: 900, armor: 450 }, 2: { weapon: 2200, armor: 1050 }, 3: { weapon: 3300, armor: 1550 }, 4: { weapon: 5600, armor: 2650 }, 5: { weapon: 7300, armor: 3450 },
    } as Record<number, { weapon: number; armor: number }>,
    /**
     * Col an upper floor's monsters carry, least and most (before `hunting.lootScale`). Measured (scripts/gear-trials.mjs) so
     * that whoever has a floor's gear earns most on that floor, what is left behind included: with less, the same gear earned up to 2.5 times as much on the
     * first floor, in no danger. The prices above rise along with it, and with them what enhancing takes.
     */
    monsterCol: { 2: [10, 18], 3: [17, 31], 4: [26, 48], 5: [33, 61] } as Record<number, [number, number]>,
  },
  /**
   * Enhancing weapons (A51): what Col is for once the floor's gear is bought. Every weapon bears a set number of tries, a
   * miss spends one as well, and from `dropsFrom` on it takes a level with it. Arrays: by level, the first try first.
   */
  enhance: {
    /**
     * `reach`: how much of the way to the next weapon of its own kind a blade goes with every try taken: a starter blade to
     * the first iron one, a bought one to what the next floor's shop sells, a made one to what the next floor's smiths make.
     * Below 1, so that the next one always replaces it; near 1, so that a made blade at +4 or +5 is worth more than the next
     * floor's shop weapon, or nobody would pay for it (docs/ENHANCEMENT_REFERENCES.md).
     */
    line: { starter: { tries: 4, reach: 0.95 }, shop: { tries: 6, reach: 0.95 }, crafted: { tries: 8, reach: 0.95 } },
    /** at exactly the smithing a level needs */
    chance: [0.95, 0.9, 0.85, 0.78, 0.7, 0.62, 0.56, 0.5], maxChance: 0.95,
    /** smithing for each level, on top of what forging a weapon of that floor takes */
    needPerLevel: 30,
    /** what every point above that adds, and at most */
    perPoint: 0.001, skillMax: 0.15,
    /** twice the material */
    extra: 0.1,
    dropsFrom: 5,
    /** Col, as a share of the floor's shop weapon */
    cost: [0.08, 0.12, 0.18, 0.27, 0.4, 0.58, 0.8, 1.1],
    scrap: [1, 1, 2, 2, 3, 3, 4, 4], floorPieces: [0, 0, 1, 1, 1, 2, 2, 3],
    /** the floor's own piece; the first floor's is the scrap itself */
    floorMaterial: { 2: 'redSpottedBeetleMaterial', 3: 'elderTreantMaterial', 4: 'fallenElvenGuardMaterial', 5: 'ruinGolemMaterial' } as Record<number, string>,
    /** a try teaches as much as this many minutes at the forge */
    minutes: [5, 6, 7, 8, 10, 12, 14, 16],
    /** the smith in town: the first levels only, dearer, and never better than the bare chance */
    town: { upTo: 3, fee: 1.5 },
    /**
     * A costly cake (A70): the next tries of whoever eats of it are that much likelier. Measured (scripts/enhance-odds.mjs): kept for
     * the last tries of a made blade it is worth about 380 Col on the second floor and 1,250 on the fifth, eaten all the time half of
     * that. So on the second floor it pays when it is shared, or when the last tries are what it is for.
     */
    cake: { col: 400, tries: 3, luck: 0.08 },
  },
  /**
   * Phase 13: whether a party member steps in to protect an endangered partner. Initial values.
   * score = base + feature biases + situation − own wounds; protect when score ≥ 0.
   */
  /**
   * Phase 14: perception stages of a reactive response (docs/STATUS_CONTRIBUTIONS_PHASE_14.md).
   * notice: chance to notice an enemy Sword Skill preparation = base + perPoint × (rating − 8) + knowledge (or the
   * intuition ability for an unknown move) − shakenPenalty, rating = share × observation + rest × dynamic vision.
   * estimate: SD of the landing-time estimate = baseMs × knowledge factor × (1 − perPoint × (rating − 8)),
   * rating = share × anticipation + rest × distance sense. enabled=false restores the exact Phase 13 behaviour.
   */
  statusPipeline: {
    enabled: true,
    notice: { base: 0.72, perPoint: 0.04, observationShare: 0.6, shakenPenalty: 0.12, min: 0.3, max: 0.97,
      known: { observed: 0.08, inferred: 0.14, verified: 0.2 } as Record<'observed' | 'inferred' | 'verified', number> },
    estimate: { baseMs: 140, perPoint: 0.05, anticipationShare: 0.5, minFactor: 0.4, maxFactor: 1.6,
      knowledge: { unknown: 1, observed: 0.75, inferred: 0.5, verified: 0.3 } as Record<'unknown' | 'observed' | 'inferred' | 'verified', number> },
  },

  partyPsyche: {
    enabled: true,
    /** a member that declined is not asked again for this long */
    reconsiderMs: 1000,
    baseWillingness: 2,
    feature: {
      selfless: 2, protector: 2, helper: 1, loyal: 1.5,
      survivalist: -2, survivalistSelfInterest: 1,
      cautiousUncertain: -2, gamblerUncertain: 1, pragmatist: 1, loneWolf: -2,
    },
    /** a selfless member steps in front of a blow down to this multiple of its HP (others: 1) */
    selflessRiskMargin: 0.7,
    /** pragmatists cover when at least this much healthier (share of max HP) */
    pragmaticGap: 0.35,
    /** a partner under this share of max HP makes the intervention urgent */
    urgentBelow: 0.25,
    urgency: 1,
    /** a coordinating leader adds up to this much willingness */
    coordination: 1.5,
    shakenPenalty: 3,
    /** at 0 % HP the member is this much less willing */
    ownWoundWeight: 3,
    /** leadership rating at which coordination reaches 63 % */
    leadershipScale: 12,
    /** a full-strength coordinating leader halves the shaken time of party members */
    rallyReduction: 0.5,
  },
  /**
   * Phase 12: persistent stress, acute shock and composure. Initial values, not production-balanced.
   * Stress is 0..100 and separate from HP. A shock is judged only at a meaningful danger event, never per tick.
   */
  psyche: {
    enabled: true,
    max: 100,
    /**
     * Stress gained by events in the field. Since A48 the main cost is concentration (below); events only add to it, or
     * a long hunt would fill up on scares alone (measured: they were nine tenths of the stress of an hour).
     */
    gain: {
      /** per shock event, scaled by severity / 100 */
      shock: 1,
      /** HP first falls below `nearDeathHp` in an encounter */
      nearDeath: 2,
      nearDeathHp: 0.2,
      /** one's own Sword Skill cut off by a hit */
      cut: 0.1,
      /** a party member knocked out */
      allyDown: 3,
      failedEscape: 0.5,
      ambushed: 0.05,
      /** a field bout with no potions left and HP under half */
      lowSupplies: 0.1,
      /** every field bout of an expedition: walking, watching, waiting. The strain is in the fighting (A48). */
      perFieldBout: 0.01,
      /** at most this much stress from one encounter */
      encounterCap: 15,
    },
    /**
     * Concentration (A48): fighting is what wears a hunter down. A fight costs its length × how the opponent compares with
     * the character (its level, which the character can see) × the enemies beyond one a hunter, and on top of it something for
     * having been one at all (A87): no blade drawn in earnest is nothing, however weak the other is. Shared by everyone fighting.
     */
    concentration: {
      perFight: 0.2,
      perSecond: 0.14,
      /** an opponent this many levels stronger doubles the strain, this many weaker halves it */
      levelsToDouble: 2,
      min: 0.2, max: 2.5,
      /** each enemy beyond one a hunter */
      perExtraEnemy: 0.35,
    },
    /** What hunts that began under 'hunt-3' or before go by to their end: a fight as such cost nothing, its length a third, and a camp calmed a third as fast. */
    beforeHunt4: { perFight: 0, perSecond: 0.05, campRestBout: 0.25, hiddenRestBout: 0.15 },
    /**
     * A strained fighter is weaker in everything (A88): every attribute, its attack and its armour, by a share that grows exponentially with stress.
     * `most` at 100; `curve`: the higher, the longer it stays slight and the steeper it ends. In whole percent, as the player reads it.
     */
    weakness: { most: 0.6, curve: 5 },
    /** At this stress the character cannot go on and makes for a town by itself (A48). */
    limit: 90,
    /** Stress relieved. Full HP alone never relieves stress. */
    relief: {
      /** per hour safe in town (inn, training ground, idle) */
      townPerHour: 24,
      /** arriving in town after a withdrawal or escape: in step with the smaller scares above, or every short hunt would end calm */
      safeReturn: 1,
      /** a rest bout at a known camp spot (A48, A87: a camp break brings 60 down to 25 in 12 minutes, sooner with food and fishing) */
      campRestBout: 0.75,
      /** the same, hidden somewhere, no camp spot known */
      hiddenRestBout: 0.5,
      /** a bout of resting for HP only: wounds are looked after, the mind hardly comes to rest */
      woundRestBout: 0.03,
      /** a party member's aid (potion, cover) while in the field */
      aid: 1,
    },
    /** Acute shock severity (0..~100) at a danger event. */
    shock: {
      /** a single blow of at least this share of max HP is a danger event */
      triggerHit: 0.2,
      /** HP first falling below this share in an encounter is a danger event */
      triggerHp: 0.35,
      damageWeight: 110,
      lowHpWeight: 40,
      /** the blow came from a move the character had no knowledge of */
      unknownMove: 10,
      /** relief from knowing the move */
      known: { observed: 3, inferred: 6, verified: 10 },
      stressWeight: 0.35,
      allyDownWeight: 15,
      /** a usable crystal is an escape option */
      escapeOption: 5,
    },
    /** Tolerance = base + perComposure × (composure − base attribute). */
    tolerance: { base: 45, perComposure: 3 },
    /** severity within this band above tolerance shakes; beyond it panics */
    shakenBand: 25,
    shakenMs: 4000,
    panicMs: 6000,
    /** shaken: decisions use this many fewer judgment points (slower recognition and decision) */
    shakenJudgment: 4,
    /** shaken: the character hesitates this long before its next action */
    shakenHesitationMs: 500,
    /** rational withdrawal: HP at or below this multiple of the largest single blow taken in the encounter */
    rationalWithdrawHits: 1,
    /** autonomous NPCs stay in town while stress is above this */
    npcRestAbove: 55,
    /**
     * Camp breaks (A48): at its stress line, or hurt after a fight, a character withdraws to a camp spot (or hides somewhere)
     * and recovers there instead of going home. Meals and fish belong to the camp.
     */
    camp: {
      /** the stress line when the policy names none, and the lines a player can choose */
      defaultAt: 60, lines: [45, 60, 75],
      /** a break ends this far below the line, but never aims below the floor */
      relief: 35, floor: 10,
      /** companions ask for a break this far below their own limit, and are ready again this much calmer */
      companionMargin: 5, companionRelief: 20,
      /** at most this many bouts of one break (2 h); still over the line then, the character goes home */
      maxBouts: 480,
      /** chance per bout of a break to come across the ground's camp spot (and, for a fisher, its water) */
      scout: 0.05,
      /** a camp meal, shared: companions get this share of its relief */
      companionShare: 0.5,
      /**
       * Whoever rests in company takes turns keeping watch, and the others can let go: each companion on its feet makes
       * everyone's strain ease faster by this share. It is what lets a party stay where one alone wears out.
       */
      watch: 0.2,
      /** the shade of what was left standing on a ground (A76): strain eases so many times as fast there */
      shade: 1.25,
    },
  },
  /** knowledge fragments: confidence from observation counts (Milestone 3) */
  knowledge: {
    /** [inferred at, verified at] observations, by fact kind */
    thresholds: {
      sighted: [3, 10], habitat: [2, 6], attack: [5, 25], interval: [3, 12], defense: [3, 10], pursuit: [2, 6],
      ability: [2, 6], drop: [2, 8], cell: [2, 5], visited: [1, 1], affinity: [3, 10],
      break: [2, 5],
      /** how a boss changes: counted once a fight at most, so these are fights */
      phase: [3, 10],
      /** where a town lies: seen once is known for good */
      place: [1, 1],
      /** a quest one has heard of, what a step of it takes, how it can end */
      lead: [1, 1], step: [1, 1], ending: [1, 1],
      /** a favour somebody keeps asking for */
      heard: [1, 1],
      /** a place on the map one has stood at (A77) */
      sight: [1, 1],
      /** a companion one has gone out with: from then on it is no stranger */
      met: [1, 1],
    },
    /** opening judgment margin (ms) by how well the monster's recovery window is known */
    openingMarginMs: { unknown: 400, observed: 400, inferred: 250, verified: 120 },
    /** Species-specific field power before armor. Never copied into permanent attributes. */
    defenseRead: { unknown: 0, observed: 0, inferred: 0.10, verified: 0.25 },
    /** telegraphed-ability avoid bonus by ability knowledge */
    telegraphBonus: { unknown: 0, observed: 0.02, inferred: 0.06, verified: 0.12 },
    /** resting with a known camp spot (cell C, inferred+) cuts encounters while resting by this factor */
    campRestFactor: 0.5,
    /** chance per hunting bout (15 s) to map one random cell: ~24 cells sampled per hour */
    cellChance: 0.1,
  },
  /** quests (docs/QUESTS.md) */
  quest: {
    /** whoever is out to look rather than to fight finds what they are after this many times as fast */
    scoutSearch: 2,
    /** striking a rock with bare hands (A69): how long a blow takes somebody of middling build, and what strength and endurance make of it */
    strike: { blowSeconds: 10, perStrength: 0.02, perEndurance: 0.015, min: 0.75, max: 1.5 },
    /** chance per bout on the ground that the named monster one is after shows itself: once in about twelve minutes */
    quarryChance: 0.02,
    /** new stories one hears of when coming into a town */
    leadsPerArrival: 1,
    /** a story with a clock is marked as pressing when this many hours are left */
    hurryHours: 12,
  },
  /** food (A52): what the baker asks for a loaf, and what a shop pays for a cooked meal, by the stress it relieves */
  food: { bread: 12, sellPerRelief: 0.25 },
  /**
   * The kitchen garden (A52): seed and rent are paid when a bed is sown, and that is where the Col of it goes for good. A crop
   * sells for less than it cost to grow: it is worth its price only to whoever cooks or fishes with it.
   */
  garden: {
    /** beds by farming proficiency */
    beds: [[0, 2], [100, 3], [350, 4], [750, 5]],
    /** a bed of each crop: what sowing it costs, the hours it takes and how much it bears */
    crops: { rye: { col: 12, hours: 4, bears: 3 }, fieldPotato: { col: 24, hours: 6, bears: 3 }, calmLeaf: { col: 45, hours: 9, bears: 3 } },
  },
  /**
   * The world goes on by itself (A55, docs/WORLD.md). It takes a step every `stepHours`, at the same hours of the day in Korea;
   * what a step has settled is never changed again, so a hunt comes to the same whenever it is worked out.
   */
  world: {
    stepHours: 6, utcOffsetHours: 9,
    /** steps worked out after a long silence; what lies further back is as if nothing had been going on */
    catchUp: 28,
    /** how full a ground is of what lives there, 0 to 100 */
    pressure: {
      start: [12, 38], rises: [4, 24], hired: [3, 20],
      /** from here on a ground stirs, and swarms; a town minds the grounds nearest to it, all of them together, by the same measure */
      stir: 40, swarm: 70,
      /** where it swarms, the hired hands of the floor come out in force: how often in a step, and what they take off */
      muster: { chance: 0.4, takes: 45 },
      /** taken off by players: this much for the kills one lone hunter makes in a step, and never more in one step */
      perHunter: 22, hunterKills: 250, atMost: 60,
    },
    /** what a ground's state does to a hunt there: more is met, and the town pays for every kill (share of what a creature carries) */
    ground: { calm: { met: 1, bounty: 0 }, stir: { met: 1, bounty: 0.2 }, swarm: { met: 1.1, bounty: 0.5 } },
    /** supplies in a town cost this much of their usual price */
    prices: { easy: 0.9, uneasy: 1, dire: 1.15 },
    incident: {
      /** kills asked of everybody together for each step it lasts: for one hunter, and rising with how many are out by this power */
      kills: 170, perHunters: 0.7,
      /** the share of them that hired hands see to, whoever else comes: now and then all there is to do, or little is done with nobody to help */
      hired: [0.5, 1.15],
      /** how often one begins in a step that has room for it, less often where there are few of them; what follows from another begins at once */
      begins: { wide: 0.55, other: 0.3 },
      /** how full the ground is at the start, after a good end and after a bad one; and for how many steps it is felt */
      starts: 78, won: 10, lost: 92, felt: 2,
      /** how many go on at once: on a floor with so many grounds, and on any other */
      atOnce: { wide: 2, grounds: 10, other: 1 },
      /** troubles that do not come back until so many others have been, of all the floor has: some of them must be left to begin */
      remembered: 0.6,
      /** thanks for lending a hand: from so many kills on, Col for each (times what a creature of the ground carries), up to so many */
      thanks: { from: 15, share: 0.5, upTo: 160, potions: 2 },
    },
    /** a trader on every floor, in another town with every step; its shelf changes too */
    caravan: { dishes: 3, dishPerRelief: 4, weapons: 1.6 },
    /** steps told of on the news page */
    told: 5,
    /**
     * The great beasts of the field (A76). Once in a step of the world a hunter gets to meet one, and it is as rare a sight as a named
     * monster (`quest.quarryChance`). Measured (scripts/beast-trials.mjs, in the floor's gear): six drive it off in nine meetings out
     * of ten, three in one of two; one alone never did, and died in one of four. So fewer than `least` who can still fight keep
     * their distance. Thanks for each wound up to so many, by floor, and a crystal for whoever left one at all.
     * Another of its kind comes (A82) so many steps after one has fallen, by floor: five days, and a week.
     */
    beast: { least: 3, perWound: [200, 420], upTo: 4, crystals: 1, rest: [20, 28] },
    /**
     * The works of a town (A85): everybody gives Col to them, and what they do holds for everybody. They are where Col goes that
     * one has no other use for, so what is asked for grows with how many are about, and it is asked for again and again.
     */
    work: {
      /** Col for each person who is about, by the size of the work, on floor 1; times this on each floor, as hunting pays there */
      cost: { small: 900, middle: 2000, large: 3600 }, floors: [1, 2, 2.8, 3.6, 4.4],
      /** who is about: on that floor, of the work's level, and seen within so many days; more than so many are not counted */
      seenDays: 7, people: 60,
      /** keeping it up costs this much of building it, and it stands for so many steps each time: a week */
      upkeep: 0.7, lasts: 28,
      /** what the town puts together by itself in a step: a work nobody gives to is done all the same, some day */
      own: 0.01,
      /** one person gives at most so many times what falls to one, and at least so much at a time */
      most: 3, least: 10,
      /**
       * What it does. Nothing of it makes anybody stronger. `road`: a mended one takes this much of the walk; `guard`: a camp is
       * found this much as often; `watch`: taken off how full a ground is in every step; `trader`: how often the trader makes for
       * that town whatever else it had in mind; `raid`: the share of what hired hands ask that is paid for the leader.
       */
      does: { road: 0.6, guard: 0.5, watch: 6, trader: 0.5, raid: 0.3 },
    },
  },
  /** errands: small favours asked for again and again (A49); what each takes and gives is in ERRAND_LOTS below */
  errand: {
    /** people who speak to one about something in the pack, when coming into their town */
    heardPerArrival: 1,
    /**
     * What a lot is worth to whoever makes use of it, against what the shop pays for the same things: a little better than
     * selling, never a living of its own. Goods the shop sells count at its price, meals at what it pays for them.
     */
    worth: { least: 1.1, most: 1.4 },
  },
  /** player market (Milestone 3) */
  market: {
    auctionFeeRate: 0.05,
    infoFeeRate: 0.1,
    auctionHours: [1, 6, 24],
    minIncrementRate: 0.05,
    maxOpenAuctions: 5,
    maxOpenInfoListings: 10,
    minPrice: 1,
    maxPrice: 1_000_000,
  },
  /** Tactical party combat (M4). One tick = 100 ms of real time; a battle lasts at most 3 minutes. */
  combat: {
    tickMs: 100,
    maxTicks: 1800,
    field: { w: 40, h: 20 },
    /** monsters in party fights are sturdier than in solo hunting (group content) */
    monsterHpScale: 3.2,
    monsterAtkScale: 1.15,
    /** metres per second */
    speed: { player: 4.5, npc: 4.5, monster: 3.6 },
    reach: { oneHandedSword: 1.6, rapier: 1.7, dagger: 1.3, mace: 1.5, greatsword: 2.1, scythe: 2.4, battleAxe: 1.95, curvedSword: 1.65, katana: 1.8, spear: 2.6, monster: 1.8 },
    /** basic attack wind-up before the hit lands */
    basicPrepMs: 250,
    basicFollowMs: 200,
    /** directive change takes effect after this many ticks (people need time to hear and adjust) */
    transitionTicks: { formation: 40, offense: 20, defense: 20, targetPriority: 15, switch: 15, swordSkill: 15, mechanic: 25, recovery: 10, withdrawal: 20, timing: 15 },
    /** scale on every technique's own `power` (rules combat-0.2; combat-0.1 replays used 2 × the old hit formula) */
    swordSkillPower: 1,
    swordSkillCooldownFactor: 2,
    staggerMs: 1200,
    switchPower: 1.5,
    tauntEveryMs: 8000,
    tauntThreat: 60,
    heal: { everyMs: 4000, fraction: 0.25, range: 9, prepMs: 600 },
    potion: { prepMs: 900, fraction: 0.35 },
    /** dodge chance bonus by mechanic directive; preempt also needs the ability known */
    mechanic: { react: 0.15, preempt: 0.4, hold: -1 },
    formationSpacing: { line: 2.2, spread: 3.6, tight: 1.3 },
    defense: {
      standard: { evade: 0, parry: 0, guard: 0, read: 0, interval: 1 },
      guard: { evade: -0.05, parry: 0.02, guard: 0.18, read: -0.08, interval: 1.12 },
      evade: { evade: 0.08, parry: -0.02, guard: -0.12, read: 0.1, interval: 1 },
    },
    recoveryAt: { standard: 0.5, early: 0.65, late: 0.3 },
    withdrawEarly: 0.15,
    togetherAt: 0.25,
    /** finisher threshold of target HP */
    finisherAt: 0.3,
    xpScale: 0.6,
    lootScale: 0.5,
    /**
     * R1.6b combat flow (combat-1.1), shared by every spatial battle: authoritative Sword Skill movement, impact
     * timing against allies, stepping out and back in. Provisional hypotheses.
     */
    flow: {
      enabled: true,
      /** a Sword Skill may start from as far as its authored reach; the body closes to contact during startup */
      contact: 0.8,
      /** metres stepped back during post-motion, by weapon (light weapons disengage further) */
      recoil: { oneHandedSword: 0.6, rapier: 0.9, dagger: 1.0, mace: 0.35, greatsword: 0.42, scythe: 0.74, battleAxe: 0.33, curvedSword: 0.86, katana: 0.66, spear: 0.7 } as Record<string, number>,
      recoilBasic: 0.15,
      /** chain: wanted gap after the previous visible impact = hunting's Switch relay gap, tighter with timing sense */
      chainGapPerTiming: -20, chainGapMin: 250,
      /** the longest a member will hold a ready technique to fit a chain */
      chainMaxWaitMs: 900,
      /** sync: impacts within this window count as together */
      syncWindowMs: 200,
      /** reading an ally's impact time: error spread (ms) shrinking with timing sense and cooperation */
      estimateErrMs: 260, estimateErrPerPoint: -18, estimateErrMin: 40,
      /** whether a member pays attention to allies' preparation at a given decision */
      attention: 0.55, attentionPerPoint: 0.06, attentionMax: 0.97,
      /** stepping out after a technique when places are short and the next technique is not ready soon */
      yieldNextReadyMs: 1200, yieldStandoff: 1.6, yieldMaxOutMs: 2600,
    },
    /**
     * R1.6b Phase A physical occupancy (combat-1.2). Bodies take room across parties and sides; reach is authored
     * against a body of `refBody` and grows with larger bodies; a weapon needs lateral room on the engagement ring to
     * swing; a strike line must clear other bodies by the weapon's clearance (a spear thrust passes a shoulder, a
     * sword swing does not). Game design values, provisional; body sizes are not canon claims.
     */
    /**
     * R1.6b Phase B impact and poise (combat-1.3). Impact units: a basic one-handed sword blow from an average body
     * on an idle enemy = 1. Game design values, provisional.
     */
    /**
     * R1.6b Phase C cooperative defensive clash (combat-1.4): members meet one visible wind-up with Sword Skills that
     * converge on its contact. Weight of a blow (× its power) by enemy class; contribution = weapon (boss.parry.weapon)
     * × strength/balance/distance (heavyParryRating) × technique impact × timing quality. Provisional game design.
     */
    guardClash: {
      enabled: true,
      weight: { ordinary: 2.6, elite: 4, large: 5.5, boss: 8 } as Record<string, number>,
      /** a full deflection leaves this much of the blow, shared by contribution; a partial one mitigates at most partialCap */
      residual: 0.15, partialCap: 0.75,
      synergyPerPartner: 0.1, synergyPerCooperation: 0.03, synergyMax: 0.3,
      /** reading when a visible wind-up lands (ms, ±): timing sense (combination) and observation */
      readErrMs: 160, readErrPerPoint: -12, readErrMin: 40,
      /** joining someone else's defence: noticing it (attention), then willingness (cooperation, judgment) */
      joinBase: 0.5, joinPerCooperation: 0.05, joinPerJudgment: 0.04,
      /** timing a technique to the next swing from its visible rhythm: wider reading error; holding for the moment (composure) */
      predictErrMult: 1.6, holdPerComposure: 0.03, holdMaxMs: 600, reserveMaxMs: 2500,
      /** answering a call: more willing, and the caller's reading replaces most of one's own error */
      callBonus: 0.2, callErrMult: 0.35,
      expectedQuality: 0.85, deflectRecoverMs: 600, brokenHoldMs: 300,
    },
    impact: {
      enabled: true,
      weapon: { oneHandedSword: 1, rapier: 0.7, dagger: 0.6, mace: 1.45, greatsword: 1.42, scythe: 1.14, battleAxe: 1.55, curvedSword: 0.9, katana: 1.06, spear: 1.1, bareHands: 0.4 } as Record<string, number>,
      /** authored technique impact (relative to a basic blow); the rest derive from power, hits and effect shape */
      skill: { maceQuake: 3.2, maceShatter: 3.4, sonicLeap: 2.9, spearCharge: 2.8, vorpalStrike: 3.6 } as Record<string, number>,
      shape: { stagger: 1.35, crush: 1.5, opener: 1.15 },
      perStrength: 0.04, perBalance: 0.02, perExecution: 0.015, bodyMin: 0.7, bodyMax: 1.4,
      /** how much of a blow the enemy absorbs by what it is doing */
      phase: { breakableWindup: 1.5, unbreakable: 0.35, committed: 0.2, recover: 1.2 },
      /** impacts within this window of each other count for less each (pile-ups do not add up) */
      crowdWindowMs: 400, crowdFalloff: 0.7,
      profiles: {
        ordinary: { max: 2.4, regenPerSec: 0.6, staggerMs: 700, refractoryMs: 1600 },
        elite: { max: 4.5, regenPerSec: 1, staggerMs: 600, refractoryMs: 2600 },
        large: { max: 7, regenPerSec: 1.5, staggerMs: 500, refractoryMs: 4000 },
        boss: { max: 20, regenPerSec: 1.5, staggerMs: 400, refractoryMs: 20000 },
      } as Record<string, { max: number; regenPerSec: number; staggerMs: number; refractoryMs: number }>,
      enemyClass: { ruinKoboldSentinel: 'elite' } as Record<string, string>,
      monster: { forestWolf: { max: 2 }, frenzyBoar: { max: 3 } } as Record<string, Partial<{ max: number; regenPerSec: number; staggerMs: number; refractoryMs: number }>>,
    },
    occupancy: {
      enabled: true,
      allyBody: 0.3,
      refBody: 0.45,
      monsterBody: { frenzyBoar: 0.55, littleNepenthes: 0.5, forestWolf: 0.45, ruinKoboldTrooper: 0.4, ruinKoboldSentinel: 0.45, koboldLord: 1.1,
        cragGoat: 0.55, mireSlime: 0.6, dustElemental: 0.55, largeNepenthes: 0.8, toughElemental: 0.75, koboldSlinger: 0.4 } as Record<string, number>,
      monsterBodyDefault: 0.45,
      /** lateral room (m) a weapon needs on the ring; `tight`/`spread` formations scale it */
      swing: { oneHandedSword: 1.1, rapier: 0.8, dagger: 0.7, mace: 1.0, greatsword: 1.48, scythe: 1.75, battleAxe: 1.32, curvedSword: 1.18, katana: 1.12, spear: 0.75, monster: 1.2 } as Record<string, number>,
      formationRoom: { tight: 0.85, line: 1, spread: 1.25 } as Record<string, number>,
      /** fraction of an intervening body's radius a strike line must clear (spear: past a shoulder) */
      clearance: { oneHandedSword: 1, rapier: 0.85, dagger: 1, mace: 1, greatsword: 1, scythe: 1, battleAxe: 1, curvedSword: 1, katana: 0.95, spear: 0.3, monster: 1 } as Record<string, number>,
      /** a weapon this long may strike from a second ring behind the front (reach in m) */
      secondRingReach: 2.2,
      /** headings tried when the straight step is blocked (radians, the preferred side first) */
      detours: [0.45, 0.9, 1.35],
      /** ticks blocked before choosing another place; spatial awareness shortens it */
      rethinkTicks: 5, rethinkPerPoint: -0.4, rethinkMin: 2, rethinkMax: 9,
      /** most a body is moved per tick to settle a residual overlap (never the primary mechanism) */
      settle: 0.06,
      /** contact tolerance for a strike that has already started (m beyond reach) */
      connectTolerance: 0.25,
      /** a claimed place is honoured this many ticks while its owner walks to it */
      claimTicks: 12,
      /** how far out a fighter waits for a place (m beyond its ring) */
      waitStandoff: 1.4,
      /** distance sense: how far off the ideal ring a fighter stands (fraction per point below base) */
      ringErrPerPoint: 0.03,
      /** willingness to give a place to an ally with a better attack (cooperation, composure as restraint) */
      giveWay: 0.35, giveWayPerPoint: 0.06,
    },
    /**
     * Illfang Stage 3 spatial behaviour (combat-1.6): the combat front around a boss. Distances are preferred
     * behavioural distances (bands), not formation rings: each fighter scores candidate places by the boss's facing,
     * its own flank preference, crowding, walls, the way there and danger it has perceived, and keeps a chosen place
     * (movement intent) until a reason to reconsider appears. Provisional game design values.
     */
    /**
     * combat-1.8 Sword Skill assault (packages/game-engine/src/assault.ts): a technique is selected, prepared (its
     * visible pre-motion), may be held prepared (armed) for a limited time, then committed (lunge and execution to the
     * impact). Each technique needs its own space (game-data skillSpace.ts); a fighter commits only when its own body
     * path and weapon corridor are compatible with the actions others have visibly committed to or prepared first.
     * Characters read openings and allies' preparation from what they can see, with their own reaction and judgment.
     * Provisional design values (to be checked in the raid lab), not balance constants.
     */
    assault: {
      /** noticing an ally visibly preparing a defensive clash (chance per wind-up: cooperation and observation) */
      notice: { base: 0.55, perPoint: 0.06, max: 0.95, rangeM: 12 },
      /** reaction to a visible opening (posture broken): ms, lowered by reaction, never below `reactionMin` */
      reactionMs: 380, reactionPerPoint: -30, reactionMin: 120,
      /**
       * how long a fighter believes a posture break lasts, as a share of the rule it has learned (judgment and
       * anticipation improve the reading); never the actual remaining time of this window
       */
      windowBelief: { base: 0.8, perPoint: 0.03, min: 0.55, max: 1 },
      /** trust in a defender's clash, enough to prepare a technique for its opening (cooperation, judgment), × its HP */
      anticipate: { base: 0.5, perPoint: 0.05, min: 0.15, max: 0.9 },
      /** walking while holding a prepared technique, as a share of walking speed */
      armedMoveMult: 0.55,
      /** combat-1.9: a technique is prepared and held standing still; its only movement is the dash it commits to. It is begun
       * within dashExtraM (m) of its striking place: the execution dash covers that gap on top of the technique's own lunge
       * (field and raid alike: preparation planted, execution a dash) */
      dashExtraM: 1.5,
      /**
       * an uncommitted technique given up (cancelled) cannot be prepared again for `cancelLockMs`; one held until it
       * lapsed for `lapseLockMs`; one broken by a blow for `cutLockMs` (never shorter than an existing cooldown)
       */
      cancelLockMs: 900, lapseLockMs: 1600, cutLockMs: 1400,
      /** a technique prepared for an opening that has closed is held at most this long before it is given up */
      idleHoldMs: 600,
      /**
       * choosing a technique: expected damage (power × window multiplier) against blows expected while exposed
       * (per second in the boss's front arc), the cooldown spent outside an opening, metres to walk, seconds to wait for
       * room. Risk weight: lower with composure (risk tolerance), never below `riskMin`.
       */
      utility: { incomingPerSec: 0.9, offArcIncoming: 0.25, cooldownPerSec: 0.06, movePerM: 0.18, waitPerSec: 0.4, riskBase: 1, riskPerPoint: -0.07, riskMin: 0.4 },
      /** a fighter who cooperates less weighs the room others prepared for less (never below this share) */
      courtesyMin: 0.35,
      /** novice handling margin added to a technique's corridor (share at proficiency 0), gone at `masteryAt` */
      noviceMargin: 0.35, masteryAt: 400,
      /** blades meeting the target's own body do not interfere (the last metres before its surface are shared) */
      sharedTipM: 0.25,
    },
    front: {
      /** attack places sit at this fraction of the centre reach (distance sense lowers it, as before) */
      attackRing: 0.85,
      /** ready band: just outside the boss's own reach (m beyond it), and how far individual preference spreads it */
      readyMargin: 0.45, readySpread: 0.7,
      /** observation band: beyond the widest seen wide swing (seenMargin) or the ready band, plus individual spread */
      observeMin: 1.6, observeSpread: 1.6,
      /** a ready (not observing) fighter expects a technique within this time; tanks always stay ready */
      readyWithinMs: 2600,
      /** after its attack a fighter stays on its place only if its next technique is this close */
      pressMs: 700,
      /** an attack place is held this long beyond the walk to it before the reservation lapses */
      attackHoldMs: 1500,
      /** candidate places: angular step (rad) and count each side of the current bearing */
      sampleStep: 0.2618, samples: 12,
      /** cost weights: metres walked, each body on the straight way, boss front (non-holders avoid, holders seek), own
       *  flank, crowding, walls */
      wTravel: 0.35, wPath: 0.6, wFront: 2.2, wHolderFront: 0.9, wPersonal: 0.7, wCrowd: 0.8, crowdRadius: 1.6, wWall: 0.8, wallRadius: 1.6,
      /** a fighter's preferred flank: degrees from the boss's facing (plus an individual 0–35°) */
      flankDeg: 95, flankSpreadDeg: 35,
      /** re-evaluating a place (boss changed what it does): switch only when a place is better by this cost */
      hysteresis: 0.8,
      /** the boss turned this far (rad) since the place was chosen: re-evaluate it */
      facingReplan: 1.05,
      /** a body standing on the place this many ticks in a row makes it invalid (a passer-by does not) */
      invalidTicks: 3,
      /** walking: start once the place is this far (m), stop within arrive (m); an attack place is reached within
       *  attackArrive, or anywhere in reach on its own arc */
      driftStart: 1.0, arrive: 0.35, attackArrive: 0.35,
      /** target hysteresis: a new target must score better by this much; an add stays in the pool this far beyond reach */
      targetMargin: 0.6, keepMargin: 1.2,
      /** being asked to make way again within this time is ignored (no ping-pong) */
      makeWayCooldownMs: 1500,
    },
    /**
     * Illfang Stage 4 (combat-1.7): directional attacks, weapon momentum and counterattack windows. A swung weapon
     * strikes what it meets in order of real contact; each contact spends momentum by what it met. A defender who meets
     * it with a Sword Skill at the moment of contact can deflect it; a full deflection puts the boss off balance and
     * Sword Skills landing in that window deal double. Attention decides whom the boss turns to.
     */
    /**
     * combat-1.9 damage calibration (Illfang heavy attacks against a level-3 defender's first full-momentum contact):
     * full clash ≈30 % HP, partial 40–50 %, ordinary guard ≈60 %, failed clash and unprotected ≈90 %, exposed lethal.
     * Damage multipliers before armour (initial hypotheses, measured in docs/combat/DAMAGE_CALIBRATION.md); the
     * heavy attacks' own first-contact power is authored data (`trajectory.calibratedPower`).
     */
    calibration: {
      /** floor boss raids of the live game run under combat-1.9 (else combat-1.5) */
      enabled: true,
      /**
       * combat-1.9 raid pacing (measured in docs/combat/DAMAGE_CALIBRATION.md §10): a raid against a floor boss should be
       * decided in about ten minutes. The boss's raid health is lower, and the break after a full clash (the SAO Switch
       * moment) is worth more: Sword Skills landing inside it deal × this, for this long. The blows the boss deals and
       * the clash/guard calibration are unchanged.
       */
      /**
       * a member below its safety line (combat-1.9) falls back instead of fighting on: it steps `step` cells at a time
       * out of `clearance` beyond every enemy's reach (biased towards the entrance), and returns once its health stands
       * `resume` above its line
       */
      /**
       * the risk a technique outside the break carries grows with the share of its health a counter would take
       * (calibration.ts counterStakes): × 1 + weight · min(max, share − from)
       */
      counterStakes: { weight: 2, from: 0.5, max: 1.5 },
      /**
       * a raid does not move as one body (cohesion.ts). Attribute terms are per point over the base attribute; `spread`
       * terms are the seeded random part (uniform 0…spread ms, or ±spread/2 for pace).
       * - command: a leader's command ability = weighted judgment, composure and cooperation; its call delay
       * - notice: a fighter's own deadband (m) and reaction (ms) to the boss having moved, by spatial awareness and
       *   observation
       * - follow: the chance a follower acts on its leader's call (cooperation, the leader's command, morale) and its delay;
       *   a follower whose picture is within `alreadyM` needs no telling
       * - pace: × walking speed for a repositioning move (morale, agility, spread)
       * - morale: per party, settles at base + composure + command; falls with its own downs, the raid's downs and new boss
       *   phases, rises with breaks; `slows` stretches every delay at low morale (× 1 + slows · (0.5 − morale))
       * - order: a relayed party order is taken up through the leader (relay) and then by the member (its cooperation)
       */
      cohesion: {
        command: { judgment: 0.5, composure: 0.3, cooperation: 0.2, baseMs: 900, perPointMs: 80, minMs: 300, maxMs: 1800, spreadMs: 500 },
        notice: { driftM: 1.4, perPointM: 0.1, minM: 0.6, maxM: 2.5, baseMs: 1100, perPointMs: 70, minMs: 350, maxMs: 2200, spreadMs: 700 },
        follow: { base: 0.75, perPoint: 0.04, perCommand: 0.03, morale: 0.4, min: 0.25, max: 0.97, baseMs: 450, perPointMs: 40, minMs: 150, maxMs: 1200, spreadMs: 500, alreadyM: 0.5 },
        pace: { base: 0.85, morale: 0.2, perPoint: 0.02, spread: 0.16, min: 0.6 },
        morale: { base: 0.6, perComposure: 0.03, perCommand: 0.02, min: 0.3, max: 0.85, partyDown: 0.12, raidDown: 0.02, phase: 0.04, opened: 0.03, raidOpened: 0.005, settlePerSec: 0.01, slows: 0.8 },
        /**
         * a teammate falls: each member holds with base + composure + judgment + morale + its leader's command (per point)
         * − `rattled` if still shaken; failing, it panics with panicBase − composure (+ rattled), else it is shaken. Shaken
         * or panicked for a random time in the range (ms); its morale is lowered by shakenMorale / panickedMorale meanwhile
         */
        nerve: { base: 0.6, perComposure: 0.06, perJudgment: 0.02, morale: 0.4, perCommand: 0.03, rattled: 0.2, min: 0.1, max: 0.95,
          panicBase: 0.25, panicPerComposure: 0.04, panicMax: 0.7, shakenMs: [8000, 15000], panicMs: [4000, 8000], shakenMorale: 0.25, panickedMorale: 0.5 },
        order: { relayMs: 700, relayPerPointMs: 60, baseMs: 500, perPointMs: 40, minMs: 150, maxMs: 2000, spreadMs: 900 },
      },
      /**
       * a boss's blow that lands throws its victim back and rocks it (ms). The throw grows steeply with the share of max
       * HP the blow took: knockM + knockMax × (loss / fullAt)^pow, capped at knockMax (a typical blow, 17%: ≈ 2.6 m; a
       * heavy one, 26%: ≈ 4.5 m; 40%: ≈ 9.5 m). A technique driven into this very blow keeps its footing (× metKnock).
       */
      hitReact: { knockM: 0.35, fullAt: 0.45, pow: 1.6, knockMax: 11, stunMs: 250, stunPerLoss: 900, stunMax: 700, metKnock: 0.35 },
      /**
       * a thrown fighter flies (airMs + airPerM × metres; under groundM it is only pushed), then lands rocked. A wall it
       * slams into short of its throw (by wallSlackM) rocks it wallStunMs longer. Thrown interruptM or more, it loses a
       * technique it has not yet committed and is held whatever it was doing. Thrown beyond fallFromM it crashes down:
       * fallPerM of its max HP per metre beyond (× wallMult against a wall): 11 m ≈ 13.5 %, a wall slam half again.
       */
      fling: { airMs: 260, airPerM: 60, groundM: 0.4, wallSlackM: 0.5, wallStunMs: 450, interruptM: 1.2, fallFromM: 2, fallPerM: 0.015, wallMult: 1.5 },
      /**
       * where fighters wait at a raid boss: an attacker's ready band starts at `attackerReach` × the boss's reach (a
       * defender's stays near); the observation band is `waiting` × the usual. A far ring that runs into walls tries all
       * round, then the nearer rings (× observe)
       */
      distance: { attackerReach: 2.4, waiting: 4, fallbackRings: [1, 0.8, 0.65, 0.5, 0.4] },
      fallback: { clearance: 2.5, step: 2, entranceBias: 0.6, resume: 0.35 },
      /**
       * combat-1.9 rout (rout.ts). `loss` below is (1 − HP fraction)², so a fighter's reactions steepen as it nears
       * death rather than growing evenly.
       * - spread: each fighter's waiting distance is the band's radius × a factor drawn from N(1, sigma) (redrawn at each
       *   reposition, clamped), × (1 + hpFar × loss): wounded fighters stand further off, some nearer, some further.
       * - flee: a fighter that falls back below its safety line runs clear by clearance × (1 + flee × loss).
       * - desert: an NPC checks every checkMs whether it ignores its orders and runs (withdraws): chance
       *   hpWeight × loss + morale × (0.5 − morale), − the leader's hold (perCommand × its command: judgment, composure,
       *   cooperation over the base, i.e. its charisma on the field), clamped [0, max]; only once HP is under `below`.
       * - relief: a party at the boss rates its strain every checkMs (share of its members down or deserted, mean loss,
       *   lost morale, by weights). At requestAt its leader asks the raid commander to be relieved; the commander answers
       *   after decideMs (its command shortens it): another party, fresher by `margin`, takes over the boss, the
       *   relieved one regroups at the rally zone; else the request is refused. A refused party past breakAt may defy the
       *   commander and leave (chance defyBase + defyPerStrain × (strain − breakAt) − defyPerCommand × the commander's
       *   command): a party rout, which costs every other party `collapseMorale`.
       */
      rout: {
        spread: { sigma: 0.22, min: 0.65, max: 1.9 },
        hpFar: 1.2,
        flee: 2,
        desert: { checkMs: 1000, below: 0.85, hpWeight: 0.015, morale: 0.002, perCommand: 0.012, max: 0.4 },
        relief: {
          checkMs: 2000, wDown: 0.5, wLoss: 0.35, wMorale: 0.3, requestAt: 0.35, breakAt: 0.8, cooldownMs: 15000,
          // postQuorum: a strained party trades places with a party at a post only while this share of it still fights
          // (fewer would lose the post: the post holder stays, and only a party in reserve can relieve it)
          decideMs: 2400, decidePerPointMs: 150, decideMinMs: 800, margin: 0.12, quorum: 0.5, postQuorum: 0.66,
          defyBase: 0.15, defyPerStrain: 1.5, defyPerCommand: 0.03, defyMax: 0.85, collapseMorale: 0.08,
        },
      },
      /**
       * combat-1.9 boss leaps (bossLeap.ts): a raid boss closes in bounds of hopM (random in range, never past its
       * reach) in airMs, then lands and pauses landMs; a bound the wall pull leaves shorter than minHopM is walked instead. Its landing point is pulled off the walls within wallM (by
       * wallWeight × depth), and a boss pressed within wallM × cornered of a wall between its patterns bounds back
       * towards the room. A standing defender within lineM of its path in front stops the bound short (the line
       * holds); with no line, allies within crashRadius of the landing are knocked back crashKnockM and rocked
       * crashStunMs, and their parties lose crashMorale.
       */
      leap: {
        // ≈ 5.5 m every 0.46 s: about 12 m/s, 2.7× a fighter's run (speed.npc 4.5): no one outruns it
        hopM: [4, 7] as [number, number], minHopM: 1.2, airMs: 300, landMs: 160, wallM: 4, wallWeight: 0.8, cornered: 0.5, escapeEveryMs: 4000,
        lineM: 1.3, crashRadius: 2.4, crashKnockM: 1.5, crashStunMs: 550, crashMorale: 0.05,
        // Unbraced landing, excluding anyone already trampled on this bound.
        shockAttack: 0.36, shockEdge: 0.16,
        /**
         * it hunts the wounded who run: a fighter running (withdrawing within rangeM, or falling back) draws + prey ×
         * (1 + loss) and pays only distKeep of the usual distance cost (attention.perMetre), so a runner outranks the
         * fighter in front of it (≈ 46) and, once chosen, keeps it (commitBonus); one still fighting below `below` HP draws
         * + wounded × loss (loss = (1 − HP)²). Running is no escape: only a braced fighter in its path stops it (lineOn)
         */
        // a hunt ends with a catch (its blow or its trample on the prey) or after giveUpMs without one; then it does not
        // hunt for restMs (back to the fighters in front of it)
        chase: { rangeM: 12, prey: 45, below: 0.5, wounded: 20, distKeep: 0.25, giveUpMs: 4000, restMs: 12000, engagedM: 4 },
        /**
         * defenders cut a hunt off: a free defender within reachM of the boss's way to its prey (ahead of it) braces
         * against it for ms (a parry stance aimed at it): its bound is stopped at the line, and the hunt fails (a rest)
         */
        brace: { reachM: 1.6, ms: 1500 },
        /**
         * it bounds straight through fighters: only one meeting it with a technique or a parry aimed at it stops it
         * (braced). Any other on its path (within its body + corridorM) is trampled: boss attack × atkMult (× landMult
         * where it comes down), and thrown like any blow (hitReact). Running prey it lands on, leading it by its run.
         */
        trample: { atkMult: 0.5, landMult: 1.3, corridorM: 0.25 },
      },
      /** going for the Last Attack (A38): from this share of the boss's health; within this many of its own best blows it holds */
      lastAttack: { below: 0.04, holdBlows: 4 },
      pacing: { bossHp: 2.5, swordSkillDamageMultiplier: 3.25, vulnerabilityMs: 2800, maxTicks: 7200, patternIntervalMult: 2.1 },
      clash: {
        /** full: × residual, then half the armour; partial: × partialMax (barely) … partialMin (nearly full), then armour */
        fullResidual: 0.333, partialMax: 0.58, partialMin: 0.48,
        /** a failed clash (or one that never met the blade) mitigates nothing */
        failed: 1,
      },
      /** an ordinary guard against a heavy swing: reduction × weapon parry × heavy-parry rating (× tank bonus), capped */
      guard: { reduction: 0.269, max: 0.45 },
      /**
       * a defender's own expectation of the next heavy blow (fraction of its max HP): a prior until it has met one,
       * then a running mean of what it actually lost (weight per blow); it seeks a replacement when what would be left
       * is under `margin` (composure ± `marginPerPoint`) and someone can take over, and leaves at once under `mustLeave`
       */
      endurance: {
        prior: 0.45, weight: 0.35, spread: 0.15, margin: 0.12, marginPerPoint: -0.01, marginMin: 0.05, mustLeave: 0.03, backAt: 0.8,
        /**
         * Switch discipline: a defender also hands over (when a ready, recovered defender can take its place) once a
         * heavy swing it fails to meet would leave it under its margin. `failPrior` is that swing undefended, as the
         * raid's knowledge of the boss reads it (× the knowledge factor of the exposure block); what it has actually
         * taken undefended replaces it. A relief counts as recovered at `reliefAt`.
         */
        failPrior: 0.9, reliefAt: 0.8,
        /** what a fighter fears a failed cooperative parry of a signature blow costs before it has taken one */
        parryFear: 0.6,
      },
      /** raid regeneration (fraction of max HP per second; the relieved bonus is removed) and finite potions */
      regen: { free: 0.008, relieved: 0.008 },
      potion: { healFraction: 0.45, durationMs: 30000 },
      /**
       * a continuing swing keeps at least this share of its first-contact momentum, however many it has struck: only a
       * decisive clash (interruption) stops it; attenuation is not a victim count
       */
      momentumFloor: 0.5,
      /**
       * Correlated exposure (where fighters choose to stand): a place inside the reach of a wide attack it knows costs
       * `wGroup` per other ally inside the same reach (`wSelf` for its own place in a rotational one; the frontal one
       * is the front cost) × how likely the attack goes there × how well it reads space and its allies. An ally ready
       * to clash the swing in front lowers the frontal likelihood (a chance of protection, not immunity).
       */
      exposure: {
        wGroup: 0.35, wSelf: 0.6, margin: 0.4,
        likelihood: { frontal: 1, circle: 0.7 }, clashCover: 0.3,
        sense: { base: 0.7, perPoint: 0.04, min: 0.25, max: 1.4 },
        knowledge: { observed: 0.7, inferred: 0.85, verified: 1 } as Record<string, number>,
        /** a boss that turned to someone: half the frontal likelihood goes where that one stands */
        turnShare: 0.5,
      },
      /** the boss's wide swings are drawn to crowds: weight × (caught / minimum) ^ exponent (combat-1.7: 1) */
      crowdExponent: 1.5,
    },
    sweep: {
      /** damage by momentum spent (index = contacts' weight so far; fractions interpolate): 1st full, 3rd ≈ ⅔, 5th ½ */
      momentum: [1, 0.83, 0.67, 0.58, 0.5, 0.43, 0.35] as readonly number[],
      /** momentum each kind of contact spends (in contacts): a strong clash takes more out of the swing */
      spend: { hit: 1, guard: 1, clashFailed: 1, clashPartial: 1.5, clashFull: 3 },
      /** an ordinary guard against a heavy swing: reduction × weapon parry × heavy-parry rating (× tank bonus), capped */
      guard: { reduction: 0.55, max: 0.72 },
      /** Sword Skill clash: ratio = contribution / (need × momentum left). full ≥ 1, partial ≥ partialAt; damage left */
      clash: {
        partialAt: 0.5, fullResidual: 0.1, failedDamage: 0.75,
        /** a partial clash mitigates between these, by how close it came */
        partialMin: 0.4, partialMax: 0.7,
        /** a full clash this decisive stops the rest of the swing (otherwise the swing goes on, its momentum spent) */
        interruptAt: 1.6, coopFalloff: 0.5,
        /** defenders whose contacts come within this time of each other meet the swing together */
        coopMs: 120,
        /** recovery after meeting it: clean (full), shaken (partial), broken (failed) */
        cleanMs: 250, shakenMs: 450, brokenMs: 800,
      },
      /** counter-induced vulnerability: only Sword Skills that land inside it, never stacked, never chained */
      vulnerability: { swordSkillDamageMultiplier: 2, durationMs: 2200, refractoryMs: 6000 },
      /** turning: the boss turns this fast (deg/s) and starts a directional attack only within this angle of its aim */
      turnDegPerSec: 200, commitWithinDeg: 25,
      /** reading the three-stage warning of a directional attack (versus a bare area): notice bonus, estimate spread × */
      perception: { noticeBonus: 0.15, noticeMax: 0.97, spreadMult: 0.6 },
      /**
       * rotation from resources (front.ts sweepRole): a defender leaves the front when hurt and a fresher defender is
       * at hand (or its techniques are all spent), or when badly hurt whatever; a striker steps out when hurt with its
       * techniques spent; both return once recovered (hysteresis), after a minimum rest
       */
      rotation: {
        defenderOutAt: 0.55, defenderMustRestAt: 0.3, defenderBackAt: 0.8, fresherBy: 0.2, handoverM: 9, spentSkillMs: 4000,
        strikerOutAt: 0.45, strikerBackAt: 0.75, readyWithinMs: 1500, minRestMs: 3000,
      },
      /**
       * Attention (who the boss fights): gained per second facing it in the front within reach (guarding ×, tanks ×),
       * per point of damage dealt, per clash; lost over `decayMs` (faster when out of the fight); the current target
       * keeps a bonus; distance costs per metre. Taunts add `taunt` once (bounded by `cap`).
       */
      attention: {
        frontPerSec: 10, guardMult: 1.6, tankMult: 1.4, frontDeg: 70, damage: 0.04, clashFull: 30, clashPartial: 12, taunt: 18,
        decayMs: 9000, awayDecayMs: 1500, awayBeyondM: 1, commitBonus: 10, perMetre: 6, cap: 80,
      },
    },
    /** minimum HP fraction to join a battle */
    minHpToStart: 0.3,
    /**
     * R1.6 boss rules (combat-1.0). Generic rules only: each boss's own attack geometry, timing, damage and parry
     * requirements are server-only monster data (encounters.ts BOSS_PATTERNS). Provisional balance hypotheses.
     */
    boss: {
      /** feature gate: new battles against a boss with authored patterns run combat-1.0; old battles keep their version */
      enabled: true,
      /** ordinary monsters keep the combat-0.9 Sword Skill stagger; this governs bosses only */
      ordinaryMonsterStagger: true,
      /** Sword Skills wear down a boss's poise; a full gauge gives one short flinch, then a long refractory period */
      poise: { threshold: 100, perSkillPower: 4, regenPerSec: 10, flinchMs: 400, cooldownMs: 25000 },
      /** the only meaningful boss stagger: a Sword Skill landing inside a counter window after a full cooperative parry */
      majorStaggerMs: 2600,
      /** after a major stagger the boss cannot be staggered again for this long (no chaining) */
      staggerImmunityMs: 6000,
      /** a Sword Skill landing this soon after a window closed is recorded as a late counter */
      lateCounterGraceMs: 1500,
      parry: {
        /** how well each weapon can meet a heavy two-handed blow (shields are not modelled) */
        weapon: { oneHandedSword: 1, mace: 0.95, greatsword: 0.9, scythe: 0.55, battleAxe: 0.72, curvedSword: 0.65, katana: 0.85, spear: 0.75, rapier: 0.45, dagger: 0.3 } as Record<string, number>,
        /** below this a weapon cannot take part */
        minWeapon: 0.4,
        /** timing window (ms, ±) from timing sense (combination) and reflex (reaction) */
        windowMs: 150, windowPerTiming: 9, windowPerReflex: 4, windowMin: 70, windowMax: 280,
        /** contribution: weighted strength / balance (guarding) / distance sense (parrying), per point over base */
        rating: { strength: 0.5, balance: 0.3, distance: 0.2 }, perPoint: 0.06, ratingMin: 0.5, ratingMax: 1.8,
        tankBonus: 0.15,
        /** a perfectly timed parry counts fully; one at the edge of the window counts this much */
        edgeQuality: 0.5,
        /** cooperation between successful participants */
        synergyPerPartner: 0.06, synergyPerCooperation: 0.01, synergyMax: 0.3,
        /** beyond weapon reach a participant may still meet the blade within this margin (body + swing) */
        reachMargin: 0.6,
        /** a participant must face the attacker within this half-angle */
        facingDeg: 60,
        /** allies within this distance hear a call for a joint parry */
        callRadius: 8,
        /** a participant may step at most this far to reach a legal position */
        stepIn: 1.2,
        /** mistimed participants are caught off balance */
        mistimedDamage: 1.3, brokenHoldMs: 700,
        /** stance recovery after a successful parry */
        stanceRecoverMs: 250,
        /** expected timing quality used when judging one's own chances (self-knowledge, not the hidden result) */
        expectedQuality: 0.75,
      },
      /** allies within this distance of a deflected boss may try to counter */
      counterRadius: 4,
      /** melee spacing around a boss: arc metres per fighter, from spatial awareness */
      /** waiting fighters stand `standoff` beyond the boss's reach, or `seenMargin` beyond the widest swing they have seen */
      spacing: { base: 0.75, perPoint: 0.05, min: 0.55, max: 1.15, press: 0.55, spaced: 1.1, standoff: 1.8, seenMargin: 0.9,
    // keeping the fight off the walls (spatial awareness): distance from an edge at which a fighter notices, and how
    // far toward the open side it shifts its place
    wall: { notice: 7, noticePerPoint: 0.8, noticeMin: 2, noticeMax: 11, shift: 0.45, shiftPerPoint: 0.08, shiftMax: 0.85 } },
    },
  },
  /**
   * Climbing is what everyone in the castle does together (A39, docs/CLIMB.md): a floor opens, the players prepare, and
   * one raid breaks through. Nothing here is scored: all a floor ever settles is who brought its boss down.
   */
  climb: {
    /** what a member's part in a raid is made of (battle report); each is its share of the whole raid's, 1 = an even share */
    contribution: { offense: 0.5, defense: 0.25, support: 0.1, teamwork: 0.15 },
    /** raids listed on the climb page, latest first */
    attemptsShown: 8,
  },

  /**
   * The evening after a hunt with companions (A73): how long a hunt must have been to be spoken of, how many say something of it,
   * and from where on a thing is worth a word (`close`, `unhurt`: the lowest HP in per cent; `hours` out; the rest: how many).
   */
  /** `recall`: at least so many evenings back they remember what has been spoken of already */
  evening: { leastMinutes: 60, lines: 3, recall: 8, speakOf: { close: 30, unhurt: 75, hours: 8, crowd: 5, switches: 20, potions: 10, learned: 8 } },

  /** M5: raids, floor bosses, frontier (A23–A26) */
  raid: {
    /** healing potions the raid path counts as supplied (what one member can expect to drink in a boss fight) */
    pathPotions: 3,
    /** a raid smaller than this share of a full one is told so before it sets out, and first of all when it has lost (A61): three parties have never won */
    thinBelow: 0.5,
    /** directive categories owned by the raid leader; the others belong to each party leader */
    raidCategories: ['formation', 'mechanic', 'withdrawal'] as const,
    /** boss fights may run longer than field fights */
    bossMaxTicks: 3000,
    /**
     * The boss room is booked, one raid a slot (A41): nobody ever fights the same boss at the same time. A slot is
     * longer than the longest boss fight plus the grace, so one raid is always out before the next one goes in.
     */
    booking: {
      slotMinutes: 30,
      /** the shortest notice a raid gets; hunting members walk home in it (the longest way back takes 5 minutes) */
      noticeMinutes: 10,
      /** how far ahead a slot can be booked */
      horizonDays: 7,
      /** a raid the server could not send out within this long after its hour stays home */
      graceMinutes: 5,
    },
    /** The night before (A71): it begins so many hours before the raid sets out, with so many lines of one's own to choose from; a weapon is spoken of from so many levels on */
    eve: { hours: 12, own: 3, bladeFrom: 3 },
    /**
     * The people of a town who go along to the boss's door (A64): `size` of them, and what the neighbours among them can do.
     * The town's adventurers are as good as their own lives have made them.
     */
    companies: { size: 6, level: 6, proficiency: 130 },
    /**
     * Boss HP for each party beyond the first. A floor boss has what a full raid gives it, whoever comes (A64): measured on the first
     * floor, a week into the companions' lives, three parties or fewer always lose, four need all of the twelve minutes, five or more
     * win and bury a few. Training fights and the lab still go by the parties that are there.
     */
    bossHpPerExtraParty: 0.6,
    presetsPerAccount: 10,
    /** Raid Operation R1 (combat-0.9). Tuning hypotheses, not approved balance. */
    operation: {
      /** feature gate: new raid battles run the operation rules (combat-0.9); old battles keep their own version */
      enabled: true,
      /** ticks before a live order reaches the party: relayed by the raid commander, or given by its own leader */
      orderTicks: { raid: 20, party: 10 },
      /** metres added to the formation width when deciding that a member has arrived */
      arrivalMargin: 1.5,
      /** a relative destination is re-aimed only after its reference moved this far (no per-tick zigzag) */
      relativeHysteresis: 1.5,
      /** a holding party engages enemies only this far beyond its post (plus reach) */
      holdLeash: 3,
      /** a party with no mission left stands and fights only this close to where it stopped */
      standLeash: 2,
      /** contact distance (beyond reach) at which a mobilizing fight mission counts as executing */
      contactMargin: 0.5,
    },
  },
  frontier: {
    /** XP and proficiency multiplier on floors whose boss has been defeated (late-comers catch up) */
    clearedFloorXpMult: 1.5,
  },
} as const;

export type Balance = typeof BALANCE;

/**
 * What each errand takes and gives, a lot at a time (A49, docs/QUESTS.md). Not in BALANCE: that object goes to the browser,
 * and nobody is to learn of an errand there. Measured with scripts/story-trials.mjs (ERRANDS=…): a lot takes a lone hunter
 * of level 5 one to three hours where its material is most common. The ore shards are for a party.
 */
export const ERRAND_LOTS = {
  'f1-thread': { wants: { wormSilk: 10 }, gives: { col: 90 } },
  'f1-clappers': { wants: { beetleShell: 8 }, gives: { col: 90, items: { emberSkewer: 3 } } },
  'f1-plaster': { wants: { nepenthesSap: 8 }, gives: { col: 100, items: { healingPotion: 1 } } },
  'f1-soles': { wants: { wolfFang: 8 }, gives: { col: 160 } },
  'f1-blankets': { wants: { waspSting: 15 }, gives: { col: 170 } },
  'f1-shears': { wants: { dustCrystal: 4 }, gives: { col: 92, items: { cream: 4 } } },
  'f1-nametags': { wants: { goatHorn: 6 }, gives: { col: 135 } },
  'f1-dike': { wants: { trapCord: 4 }, gives: { col: 90, items: { mistChowder: 2 } } },
  'f1-quills': { wants: { crowFeather: 8 }, gives: { col: 150 } },
  'f1-lampshades': { wants: { newtSlough: 6 }, gives: { col: 135 } },
  'f1-floats': { wants: { heronPlume: 6 }, gives: { col: 104, items: { saltTrout: 3 } } },
  'f1-bellows': { wants: { batWing: 6 }, gives: { col: 142 } },
  'f1-picks': { wants: { moleClaw: 5 }, gives: { col: 60, items: { healingPotion: 2 } } },
  // what the creatures of A86 leave: one a town, but for the first, where the roads of all three first grounds come together
  'f1-brooms': { wants: { broomTuft: 10 }, gives: { col: 125 } },
  'f1-weights': { wants: { roundStone: 10 }, gives: { col: 85, items: { healingPotion: 1 } } },
  'f1-wellrope': { wants: { snakeSkin: 6 }, gives: { col: 120 } },
  'f1-sickles': { wants: { mantisScythe: 8 }, gives: { col: 110, items: { blackBread: 3 } } },
  'f1-tents': { wants: { porcupineQuill: 6 }, gives: { col: 158 } },
  'f1-lids': { wants: { turtleLid: 8 }, gives: { col: 105, items: { highlandStew: 5 } } },
  'f1-telltales': { wants: { hareFur: 12 }, gives: { col: 120 } },
  'f1-kites': { wants: { kiteFeather: 8 }, gives: { col: 140 } },
  // the second floor (A54): its materials bring 8 Col each
  'f2-wedges': { wants: { corkVineMaterial: 12 }, gives: { col: 125 } },
  'f2-brushes': { wants: { ledgeJackalMaterial: 12 }, gives: { col: 20, items: { healingPotion: 2 } } },
  'f2-reins': { wants: { hornDroverMaterial: 10 }, gives: { col: 105 } },
  'f2-buttons': { wants: { lesserTaurusStrikerMaterial: 8 }, gives: { col: 60, items: { cream: 5 } } },
  'f2-hoops': { wants: { taurusRingHurlerMaterial: 10 }, gives: { col: 55, items: { blackBread: 4 } } },
  'f2-litters': { wants: { taurusIronGuardMaterial: 10 }, gives: { col: 105 } },
  'f2-turning': { wants: { rindMoldMaterial: 10 }, gives: { col: 80, items: { hollowCheese: 3 } } },
  'f2-insoles': { wants: { backStepperMaterial: 10 }, gives: { col: 105 } },
  'f2-vanes': { wants: { bronzeQuillMaterial: 10 }, gives: { col: 105 } },
  'f2-curtains': { wants: { cattleGadflyMaterial: 12 }, gives: { col: 122 } },
  'f2-hammocks': { wants: { netFighterMaterial: 10 }, gives: { col: 60, items: { healingPotion: 1 } } },
  // what the creatures of floor 2 that are met on one ground only leave (A89)
  'f2-lost': { wants: { keenMagpieMaterial: 8 }, gives: { col: 84 } },
  'f2-hoods': { wants: { creviceLynxMaterial: 10 }, gives: { col: 62, items: { healingPotion: 1 } } },
  'f2-horns': { wants: { springAntelopeMaterial: 10 }, gives: { col: 105 } },
  'f2-bottles': { wants: { bellowFrogMaterial: 10 }, gives: { col: 84, items: { cream: 5 } } },
  'f2-drum': { wants: { slyRaccoonDogMaterial: 8 }, gives: { col: 84 } },
  'f2-smoke': { wants: { dungRollerMaterial: 10 }, gives: { col: 80, items: { highlandStew: 3 } } },
  'f2-cups': { wants: { stoneKickerMaterial: 10 }, gives: { col: 105 } },
  // the third floor (A59): its materials bring 10 Col each
  'f3-treads': { wants: { barkBulwarkMaterial: 10 }, gives: { col: 130 } },
  'f3-needles': { wants: { raftSpiderMaterial: 10 }, gives: { col: 25, items: { healingPotion: 2 } } },
  'f3-horns': { wants: { bighornGoatMaterial: 10 }, gives: { col: 130 } },
  'f3-tinder': { wants: { mistRootGuardMaterial: 10 }, gives: { col: 65, items: { blackBread: 5 } } },
  'f3-hooks': { wants: { kopisSpiderMaterial: 10 }, gives: { col: 130 } },
  'f3-masks': { wants: { fogBellowMaterial: 10 }, gives: { col: 100, items: { cream: 6 } } },
  // the fourth and fifth (A60): 12 and 14 Col each
  'f4-vests': { wants: { weirBloomMaterial: 10 }, gives: { col: 155 } },
  'f4-hulls': { wants: { lockShellMaterial: 10 }, gives: { col: 45, items: { healingPotion: 2 } } },
  'f4-fins': { wants: { currentOtterMaterial: 10 }, gives: { col: 155 } },
  'f4-paddles': { wants: { fordSkipperMaterial: 10 }, gives: { col: 85, items: { blackBread: 5 } } },
  'f4-tubes': { wants: { reedLurkerMaterial: 10 }, gives: { col: 155 } },
  'f4-mirrors': { wants: { ichthyoidCultivatorMaterial: 10 }, gives: { col: 130, items: { cream: 6 } } },
  'f5-canes': { wants: { nicheStingerMaterial: 10 }, gives: { col: 180 } },
  'f5-glasses': { wants: { dustSprayerMaterial: 10 }, gives: { col: 75, items: { healingPotion: 2 } } },
  'f5-querns': { wants: { stepChargerMaterial: 10 }, gives: { col: 120, items: { blackBread: 5 } } },
  'f5-ears': { wants: { echoStoneMaterial: 10 }, gives: { col: 180 } },
  'f5-warmers': { wants: { hallPillarGuardMaterial: 10 }, gives: { col: 180 } },
  'f5-glyphs': { wants: { glyphBulwarkMaterial: 10 }, gives: { col: 155, items: { cream: 6 } } },
  'f1-chalk': { wants: { oreShard: 18 }, gives: { items: { teleportCrystal: 1 } } },
} as const;

/**
 * Who carries more Col than its floor's share (`gear.monsterCol`): what stands on the harder grounds of floors 2 to 5 (A54,
 * A59, A60), or nobody would go there. Not in BALANCE, which goes to the browser: these are names of creatures.
 */
export const MONSTER_DEARER: Readonly<Record<string, number>> = { hornDrover: 1.5, lesserTaurusStriker: 1.7, taurusRingHurler: 1.5, taurusIronGuard: 1.7,
  backStepper: 1.25, rindMold: 1.25, bronzeQuill: 1.45, skyOx: 1.45, netFighter: 1.6, hornMask: 1.7, arenaBull: 1.6,
  // some of these leave nothing at all (A89)
  springAntelope: 1.1, slyRaccoonDog: 1.15, keenMagpie: 1.25, stoneKicker: 1.3,
  fogBellow: 1.1, kopisSpider: 1.1, mistRootGuard: 1.4, barkBulwark: 1.5, raftSpider: 1.35,
  scuttleCrab: 1.25, fallenElvenGuard: 1.25, currentOtter: 1.05, fordSkipper: 1.05, reedLurker: 1.1, weirBloom: 1.2, ichthyoidCultivator: 1.4, lockShell: 1.5, ruinGolem: 1.2, nicheStinger: 1.1, dustSprayer: 1.2, hallPillarGuard: 1.4, glyphBulwark: 1.5 };

/** A search order changes which groups hunters approach. Surprise attacks are rolled separately. */
export function fieldPackRange(hunters: number, search: 'cautious' | 'normal' | 'packs' = 'normal') {
  if (search === 'cautious') return { min: 1, max: Math.ceil(hunters / 3) };
  if (search === 'packs') return { min: Math.max(2, hunters - 1), max: Math.min(7, Math.max(3, hunters + 1)) };
  return { min: BALANCE.hunting.field.minPack[hunters] ?? 1, max: hunters };
}
