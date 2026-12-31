export type ErrorCode =
  | 'unauthorized' | 'forbidden' | 'not_found' | 'invalid_request' | 'invalid_name' | 'name_taken'
  | 'living_character_exists' | 'no_character' | 'choice_resolved' | 'choice_order' | 'skill_not_slotted'
  | 'skill_unknown' | 'no_free_slot' | 'slot_out_of_range' | 'activity_busy' | 'character_dead' | 'origin_mismatch' | 'origin_changed'
  | 'weapon_not_needed' | 'weapon_given_today' | 'insufficient_col' | 'insufficient_items' | 'not_for_sale' | 'not_in_town' | 'item_equipped' | 'not_equippable'
  | 'signup_closed' | 'signup_limit' | 'login_failed' | 'login_paused' | 'login_taken' | 'login_name_invalid' | 'password_length' | 'password_weak'
  | 'access_code_invalid' | 'no_weapon' | 'weapon_worn' | 'area_unknown' | 'invalid_policy' | 'risk_not_acknowledged' | 'no_death' | 'sword_skill_unavailable' | 'not_hunting'
  | 'town_unwilling' | 'monster_not_sighted' | 'condition_unavailable' | 'leadership_required'
  | 'not_leader' | 'party_full' | 'not_in_party' | 'already_in_party' | 'directive_locked' | 'battle_running' | 'battle_over' | 'party_not_ready' | 'in_battle'
  | 'market_limit' | 'auction_closed' | 'own_listing' | 'bid_too_low' | 'auction_has_bids' | 'nothing_to_sell' | 'nothing_new' | 'already_purchased'
  | 'not_raid_leader' | 'raid_full' | 'party_over_capacity' | 'raid_over_capacity' | 'in_raid' | 'not_in_raid' | 'raid_required' | 'quest_required' | 'boss_defeated'
  | 'opening_over' | 'evening_over' | 'quest_unmet' | 'quest_done' | 'quest_branch' | 'quest_away' | 'beast_fallen' | 'work_over' | 'work_enough' | 'work_voice' | 'preset_limit' | 'hunt_together'
  | 'slot_taken' | 'slot_invalid' | 'raid_departing' | 'level_too_low' | 'floor_locked' | 'other_floor' | 'no_boss_yet' | 'town_unknown'
  | 'enhance_spent' | 'enhance_beyond_town' | 'enhance_stale' | 'smithing_low' | 'garden_stale' | 'garden_unripe' | 'price_changed'
  | 'plan_invalid' | 'order_invalid' | 'order_conflict' | 'no_operation' | 'party_unavailable'
  | 'companion_unwilling' | 'party_level' | 'party_asks' | 'party_closed' | 'already_asked' | 'already_invited' | 'already_in_party_other' | 'player_unknown' | 'letter_limit';

const STATUS: Record<ErrorCode, number> = {
  unauthorized: 401, forbidden: 403, origin_mismatch: 403, not_found: 404, no_character: 404, skill_unknown: 404,
  invalid_request: 400, invalid_name: 400, slot_out_of_range: 400, sword_skill_unavailable: 400, monster_not_sighted: 400, condition_unavailable: 400, leadership_required: 400,
  name_taken: 409, living_character_exists: 409, origin_changed: 409, choice_resolved: 409, choice_order: 409, skill_not_slotted: 409,
  no_free_slot: 409, activity_busy: 409, character_dead: 409, not_hunting: 409, not_leader: 403, party_full: 409, not_in_party: 409, already_in_party: 409, directive_locked: 409,
  not_raid_leader: 403, raid_full: 409, party_over_capacity: 409, raid_over_capacity: 409, in_raid: 409, not_in_raid: 409, raid_required: 409, quest_required: 409, boss_defeated: 409,
  opening_over: 409, evening_over: 409, quest_unmet: 409, quest_done: 409, quest_branch: 400, quest_away: 409, beast_fallen: 409, work_over: 409, work_enough: 409, work_voice: 409, preset_limit: 409, hunt_together: 409,
  slot_taken: 409, slot_invalid: 400, raid_departing: 409, level_too_low: 409, floor_locked: 409, other_floor: 409, no_boss_yet: 409, town_unknown: 404,
  enhance_spent: 409, enhance_beyond_town: 409, enhance_stale: 409, smithing_low: 409, garden_stale: 409, garden_unripe: 409, price_changed: 409,
  plan_invalid: 400, order_invalid: 400, order_conflict: 409,
  companion_unwilling: 409, party_level: 409, party_asks: 409, party_closed: 409, already_asked: 409, already_invited: 409, already_in_party_other: 409, player_unknown: 404, letter_limit: 409,
  no_operation: 409, party_unavailable: 409, town_unwilling: 409,
  battle_running: 409, battle_over: 409, party_not_ready: 409, in_battle: 409, market_limit: 409, auction_closed: 409, own_listing: 409, bid_too_low: 409,
  auction_has_bids: 409, nothing_to_sell: 409, nothing_new: 409, already_purchased: 409,
  weapon_not_needed: 409, weapon_given_today: 409, insufficient_col: 409, insufficient_items: 409, not_for_sale: 404, not_in_town: 409, item_equipped: 409, not_equippable: 400,
  signup_closed: 403, signup_limit: 429, login_failed: 403, login_paused: 429, login_taken: 409, login_name_invalid: 400, password_length: 400, password_weak: 400,
  access_code_invalid: 403, no_weapon: 409, weapon_worn: 409, area_unknown: 404, invalid_policy: 400, risk_not_acknowledged: 409, no_death: 404,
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
  if (constraint.includes('raids_slot') || text.includes('raids_slot_uq')) return new GameError('slot_taken');
  // two letters between the same two at once, or two parties giving one character a place
  if (constraint.includes('party_letters_pair') || text.includes('party_letters_pair_uq')) return new GameError('already_asked');
  if (constraint.includes('party_members_character') || text.includes('party_members_character_uq')) return new GameError('already_in_party');
  return null;
}
