/** Attribute model shared by engine, server and UI. Original game design (see docs/CANON_REFERENCES.md A01). */
export const ATTRIBUTE_GROUPS = {
  physical: ['strength', 'agility', 'endurance', 'reaction'],
  technical: ['accuracy', 'parrying', 'guarding', 'evasion', 'skillExecution', 'combination'],
  mental: ['judgment', 'anticipation', 'composure', 'cooperation', 'adaptability', 'positioning'],
  exploration: ['observation', 'detection', 'concealment', 'spatialAwareness'],
} as const;

export type AttributeGroup = keyof typeof ATTRIBUTE_GROUPS;
export type AttributeKey = (typeof ATTRIBUTE_GROUPS)[AttributeGroup][number];
export type Attributes = Record<AttributeKey, number>;

export const ATTRIBUTE_KEYS: readonly AttributeKey[] = Object.values(ATTRIBUTE_GROUPS).flat();

export function isAttributeKey(k: string): k is AttributeKey {
  return (ATTRIBUTE_KEYS as readonly string[]).includes(k);
}

export function groupOf(k: AttributeKey): AttributeGroup {
  for (const [g, keys] of Object.entries(ATTRIBUTE_GROUPS)) {
    if ((keys as readonly string[]).includes(k)) return g as AttributeGroup;
  }
  throw new Error(`unknown attribute ${k}`);
}
