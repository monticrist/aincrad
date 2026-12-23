import { and, asc, eq, sql } from 'drizzle-orm';
import { BALANCE, DEFAULT_DIRECTIVES, DIRECTIVE_CATEGORIES, getDirective, getEncounter } from '@aincrad/game-data';
import type { Tactics } from '@aincrad/game-engine';
import { ko, type DirectiveCategoryId, type PresetApplyResult, type PresetsResponse } from '@aincrad/shared';
import type { Db } from '../db/client.ts';
import { parties, tacticPresets } from '../db/schema.ts';
import { GameError } from '../errors.ts';
import { lockLivingCharacter } from './characters.ts';
import { commanderKnowledge, directiveUnlocked, membershipOf } from './party.ts';
import { isRaidCategory } from './raid.ts';
import { battleView, issueCommand } from './battle.ts';

const R = BALANCE.raid;

export async function presetsResponse(db: Db, accountId: string): Promise<PresetsResponse> {
  const rows = await db.select().from(tacticPresets).where(eq(tacticPresets.accountId, accountId)).orderBy(asc(tacticPresets.createdAt));
  return { presets: rows.map((r) => ({ id: r.id, name: r.name, tactics: { ...DEFAULT_DIRECTIVES, ...r.tactics } })), max: R.presetsPerAccount };
}

/** Saves the caller's current party directives (or the defaults without a party) under a name. */
export async function createPreset(db: Db, accountId: string, name: string) {
  await db.transaction(async (tx) => {
    const ch = await lockLivingCharacter(tx, accountId);
    const [n] = await tx.select({ n: sql<number>`count(*)::int` }).from(tacticPresets).where(eq(tacticPresets.accountId, accountId));
    if ((n?.n ?? 0) >= R.presetsPerAccount) throw new GameError('preset_limit');
    const m = await membershipOf(tx, ch.id);
    const tactics: Tactics = { ...DEFAULT_DIRECTIVES, ...(m?.party.tactics ?? {}) };
    await tx.insert(tacticPresets).values({ accountId, name, tactics })
      .onConflictDoUpdate({ target: [tacticPresets.accountId, tacticPresets.name], set: { tactics } });
  });
}

export async function deletePreset(db: Db, accountId: string, id: string) {
  await db.delete(tacticPresets).where(and(eq(tacticPresets.id, id), eq(tacticPresets.accountId, accountId)));
}

async function presetOf(db: Db, accountId: string, id: string) {
  const [p] = await db.select().from(tacticPresets).where(and(eq(tacticPresets.id, id), eq(tacticPresets.accountId, accountId)));
  if (!p) throw new GameError('not_found');
  return { ...DEFAULT_DIRECTIVES, ...p.tactics } as Tactics;
}

/** Applies a preset to the caller's forming party: categories it may not change are skipped with the reason. */
export async function applyPresetToParty(db: Db, accountId: string, presetId: string, encounterId: string | undefined): Promise<PresetApplyResult> {
  const preset = await presetOf(db, accountId, presetId);
  return db.transaction(async (tx) => {
    const ch = await lockLivingCharacter(tx, accountId);
    const m = await membershipOf(tx, ch.id);
    if (!m) throw new GameError('not_in_party');
    const [p] = await tx.select().from(parties).where(eq(parties.id, m.party.id)).for('no key update');
    if (!p || p.leaderCharacterId !== ch.id) throw new GameError('not_leader');
    if (p.status !== 'forming') throw new GameError('battle_running');
    const enc = encounterId ? getEncounter(encounterId) : undefined;
    const known = enc ? await commanderKnowledge(tx, accountId, enc) : {};
    const next = { ...p.tactics };
    const out: PresetApplyResult = { applied: [], skipped: [] };
    for (const c of DIRECTIVE_CATEGORIES) {
      if (preset[c] === p.tactics[c]) continue;
      const def = getDirective(c, preset[c]);
      if (!def) continue;
      if (p.raidId && isRaidCategory(c)) out.skipped.push({ category: c, reasonKo: ko.raid.raidLeaderOnly });
      else if (def.requires && (!enc || !directiveUnlocked(def, enc, known))) out.skipped.push({ category: c, reasonKo: ko.errors.directive_locked });
      else {
        next[c] = preset[c];
        out.applied.push(c);
      }
    }
    await tx.update(parties).set({ tactics: next }).where(eq(parties.id, p.id));
    return out;
  });
}

/** Mid-battle: every changed category the caller commands becomes a command (each with its own transition). */
export async function applyPresetInBattle(db: Db, accountId: string, battleId: string, presetId: string, now: Date): Promise<PresetApplyResult> {
  const preset = await presetOf(db, accountId, presetId);
  const v = await battleView(db, accountId, battleId, 1_000_000, now);
  const out: PresetApplyResult = { applied: [], skipped: [] };
  for (const d of v.directives) {
    const c = d.category as DirectiveCategoryId;
    const target = preset[c];
    if ((d.pending?.directiveId ?? d.active) === target) continue;
    const reason = v.lockReasons[c] ?? (d.options.find((o) => o.id === target)?.locked ? ko.errors.directive_locked : null);
    if (reason) {
      out.skipped.push({ category: c, reasonKo: reason });
      continue;
    }
    await issueCommand(db, accountId, battleId, c, target, now);
    out.applied.push(c);
  }
  return out;
}

