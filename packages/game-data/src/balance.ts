/**
 * Balance parameters. NOT final: every number here is a playtest placeholder and must be tuned.
 * Keep tunables here instead of scattering literals through the engine.
 */
export const BALANCE = {
  version: 'balance-0.1',

  xp: {
    /** XP needed to go from level L to L+1 = round(base * L^exponent) */
    base: 100,
    exponent: 1.9,
    maxLevel: 250,
  },

  hp: {
    base: 100,
    perLevel: 20,
    perEndurance: 4,
  },

  creation: {
    baseAttribute: 8,
    /** ±jitter applied per attribute from the creation seed (sum-preserving) */
    jitter: 1,
    startingCol: 500,
  },

  growth: {
    /** each package distributes this many raw points: primary +2, two secondaries +1 */
    primaryPoints: 2,
    secondaryPoints: 1,
    secondaryCount: 2,
    /** relative value of one point per attribute (all equal for now) */
    attributeWeight: 1,
  },

  skillSlots: {
    /** [level, totalSlots] — adaptation A07, canonical values unverified */
    thresholds: [
      [1, 2], [6, 3], [12, 4], [20, 5], [30, 6], [40, 7], [50, 8], [60, 9], [70, 10], [80, 11], [90, 12],
    ] as ReadonlyArray<readonly [number, number]>,
  },

  proficiency: {
    max: 1000,
    /** gain = base × challenge × (1 − p/max)^falloff × repetition */
    falloff: 1.5,
    /** repetition = 1 / (1 + repetitionPenalty × recentSameContext) */
    repetitionPenalty: 0.04,
    /** how many recent bouts are remembered per context */
    repetitionWindow: 30,
  },

  activity: {
    boutSeconds: 60,
    /** max bouts processed in one settlement pass (remaining time is settled next pass) */
    maxBoutsPerPass: 2000,
    /** activities are settled by the worker when this many seconds have accumulated */
    workerMinSeconds: 300,
  },

  training: {
    xpPerBout: 6,
    /** training gives no XP once the character reaches this level (safe-zone exploit guard) */
    xpLevelCap: 4,
    proficiencyBase: 2.2,
    challenge: 0.35,
    /** training dummies cannot teach beyond basic proficiency */
    proficiencyCap: 150,
  },
} as const;

export type Balance = typeof BALANCE;
