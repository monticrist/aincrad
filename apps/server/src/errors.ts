export type ErrorCode =
  | 'unauthorized' | 'forbidden' | 'not_found' | 'invalid_request' | 'invalid_name' | 'name_taken'
  | 'living_character_exists' | 'no_character' | 'choice_resolved' | 'choice_order' | 'skill_not_slotted'
  | 'skill_unknown' | 'no_free_slot' | 'slot_out_of_range' | 'activity_busy' | 'character_dead' | 'origin_mismatch';

const STATUS: Record<ErrorCode, number> = {
  unauthorized: 401, forbidden: 403, origin_mismatch: 403, not_found: 404, no_character: 404, skill_unknown: 404,
  invalid_request: 400, invalid_name: 400, slot_out_of_range: 400,
  name_taken: 409, living_character_exists: 409, choice_resolved: 409, choice_order: 409, skill_not_slotted: 409,
  no_free_slot: 409, activity_busy: 409, character_dead: 409,
};

export class GameError extends Error {
  readonly status: number;
  constructor(readonly code: ErrorCode, message?: string) {
    super(message ?? code);
    this.status = STATUS[code];
  }
}

/** Maps Postgres unique-violation constraint names to domain errors (race-safe fallbacks). */
export function mapDbError(err: unknown): GameError | null {
  const e = err as { code?: string; constraint?: string; cause?: { code?: string; constraint?: string } };
  const code = e?.code ?? e?.cause?.code;
  const constraint = e?.constraint ?? e?.cause?.constraint ?? '';
  const text = String((err as Error)?.message ?? '') + String((e?.cause as Error | undefined)?.message ?? '');
  if (code !== '23505' && !text.includes('duplicate key')) return null;
  if (constraint.includes('one_living') || text.includes('characters_one_living_per_account')) return new GameError('living_character_exists');
  if (constraint.includes('living_name') || text.includes('characters_living_name_ci')) return new GameError('name_taken');
  return null;
}
