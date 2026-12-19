import { expect, it } from 'vitest';
import { viewEvent } from '../src/services/battle.ts';

it('keeps the authoritative source of a public down event, including an unknown source', () => {
  const serialize = (by: string | null) => viewEvent(
    { t: 42, k: 'down', u: 'boss', by },
    new Set(['boss']),
    () => '', () => false, () => ({ nameKo: '', discovery: false }),
  );
  expect(serialize('attacker')).toEqual({ t: 42, k: 'down', u: 'boss', by: 'attacker' });
  expect(serialize(null)).toEqual({ t: 42, k: 'down', u: 'boss', by: null });
});
