import { ATTRIBUTE_KEYS, STATUS_DEFINITIONS, type AttributeKey, type Attributes, type FeatureId, type StatusId } from '@aincrad/shared';
import { BALANCE } from '@aincrad/game-data';
import { characterFeatures } from './features.ts';
import { deriveSeed, Rng } from './rng.ts';

/**
 * Natural capability at entry into Aincrad (character creation milestone).
 *
 * The profile depends only on the server-held origin seed: never on the weapon, name, doctrine or anything a client
 * sends. Every profile has the same attribute total; the shape differs. Mastery-backed statuses (memory, analysis,
 * intuition, restraint, planning, resource management, leadership) are acquired by practice and start at zero for
 * everyone: talent never grants experience. Planned statuses have no value at all.
 *
 * Version 1 is frozen: changing its rules would change pending profiles already revealed to players.
 */
export const ORIGIN_VERSION = 1;
const ORIGIN_SALT = 0x0a1c4ad;

/** Attributes that carry natural capability. `positioning` is a legacy record merged into spatial awareness. */
export const ORIGIN_KEYS: readonly AttributeKey[] = ATTRIBUTE_KEYS.filter((k) => k !== 'positioning');

export interface OriginProfile {
  version: number;
  attributes: Attributes;
  features: FeatureId[];
}

/** Standard normal from two uniforms (Box–Muller); deterministic given the stream. */
function normal(rng: Rng): number {
  const u = 1 - rng.next(), v = rng.next();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/**
 * Sum-preserving allocation: every attribute starts at the minimum, the rest of the budget is shared in proportion to
 * log-normal weights (spread = σ), rounded by largest remainder and capped at the maximum.
 */
export function originAttributes(rng: Rng, cfg = BALANCE.creation.origin): Attributes {
  const base = BALANCE.creation.baseAttribute;
  const n = ORIGIN_KEYS.length;
  const budget = n * base + cfg.bonusPoints;
  const weights = ORIGIN_KEYS.map(() => Math.exp(cfg.spread * normal(rng)));
  const values = new Array<number>(n).fill(cfg.min);
  let left = budget - n * cfg.min;
  // Overflow above the maximum goes back to the others in proportion to their weights.
  let open = ORIGIN_KEYS.map((_, i) => i);
  while (left > 0 && open.length) {
    const total = open.reduce((s, i) => s + weights[i]!, 0);
    const share = open.map((i) => ({ i, x: Math.min(cfg.max - values[i]!, (left * weights[i]!) / total) }));
    let given = 0;
    for (const s of share) { const whole = Math.floor(s.x); values[s.i]! += whole; given += whole; }
    left -= given;
    // Largest remainders take the last points, never past the maximum.
    const order = share.filter((s) => values[s.i]! < cfg.max).sort((a, b) => (b.x % 1) - (a.x % 1) || a.i - b.i);
    for (const s of order) { if (left <= 0) break; if (s.x % 1 > 0) { values[s.i]! += 1; left -= 1; } }
    open = open.filter((i) => values[i]! < cfg.max);
    if (given === 0 && order.every((s) => s.x % 1 === 0)) break;
  }
  const attrs = Object.fromEntries(ATTRIBUTE_KEYS.map((k) => [k, base])) as Attributes;
  ORIGIN_KEYS.forEach((k, i) => { attrs[k] = values[i]!; });
  return attrs;
}

/** The pending profile for an origin seed. The seed becomes the character's own seed when it is created. */
export function originProfile(seed: number): OriginProfile {
  return {
    version: ORIGIN_VERSION,
    attributes: originAttributes(new Rng(deriveSeed(seed, ORIGIN_SALT))),
    // Personality is drawn independently of capability: a strong body may still prefer caution.
    features: characterFeatures(seed),
  };
}

/** Public statuses backed by an attribute, with that attribute's value. */
export function attributeStatuses(attrs: Attributes): { id: StatusId; key: AttributeKey; value: number }[] {
  return (Object.entries(STATUS_DEFINITIONS) as [StatusId, (typeof STATUS_DEFINITIONS)[StatusId]][])
    .flatMap(([id, def]) => def.source.kind === 'attribute' ? [{ id, key: def.source.key, value: attrs[def.source.key] }] : []);
}

/** Relative strengths and weaknesses: the highest and lowest attribute-backed statuses (ties by catalogue order). */
export function strengthsAndWeaknesses(attrs: Attributes, n = 3): { strengths: StatusId[]; weaknesses: StatusId[] } {
  const statuses = attributeStatuses(attrs).filter((s) => s.key !== 'positioning');
  const mean = statuses.reduce((s, x) => s + x.value, 0) / statuses.length;
  const ranked = statuses.map((s, i) => ({ ...s, i })).sort((a, b) => b.value - a.value || a.i - b.i);
  return {
    strengths: ranked.filter((s) => s.value > mean).slice(0, n).map((s) => s.id),
    weaknesses: ranked.filter((s) => s.value < mean).reverse().slice(0, n).map((s) => s.id),
  };
}
