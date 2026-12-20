import { expect, it } from 'vitest';
import { SWORD_SKILLS } from '@aincrad/game-data/public';
import { resolveSwordSkillMotion } from '../src/choreography/catalog.ts';
import { visualStrikes } from '../src/choreography/timeline.ts';
import type { AdaptedSkillAction } from '../src/choreography/adapter.ts';

it('resolves each technique by its own ID and conserves damage and impact time', () => {
  for (const key of ['nameKo', 'nameEn'] as const) {
    expect(new Set(SWORD_SKILLS.map(s => s[key])).size).toBe(SWORD_SKILLS.length);
  }
  for (const s of SWORD_SKILLS) {
    const def = resolveSwordSkillMotion(s.id, s.weaponSkillId);
    expect(def).toMatchObject({ weapon: s.weaponSkillId, skillId: s.id, nameKo: s.nameKo, nameEn: s.nameEn, supportedHits: s.hits });
    if (s.hits > 1) expect(def.subStrikes).toHaveLength(s.hits);
    const action: AdaptedSkillAction = {
      actorIndex: 0, actionSeq: 0, skillId: s.id, skillName: s.nameKo, startMs: 0,
      resolvedStartupMs: s.startupMs, committedEndMs: s.startupMs + s.postMotionDelayMs,
      prepHits: [], cancelledAtMs: null, cutRecoveryMs: 0,
      strikes: [{ seq: 1, atMs: s.startupMs, dmg: 119, missed: false, isSwitchIn: false }],
    };
    const hits = visualStrikes(action, s.hits);
    expect(hits).toHaveLength(s.hits);
    expect(hits.reduce((sum, h) => sum + h.dmg, 0)).toBe(119);
    expect(hits.at(-1)!.atMs).toBe(s.startupMs);
    expect(hits[0]!.atMs).toBeGreaterThan(0);
    expect(visualStrikes({ ...action, strikes: hits }, s.hits)).toHaveLength(s.hits);
    expect(visualStrikes({ ...action, cancelledAtMs: 80 }, s.hits)).toBe(action.strikes);
  }
});
