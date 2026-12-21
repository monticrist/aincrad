import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { it, expect, vi } from 'vitest';
import type { CharacterView } from '@aincrad/shared';
import { Workshop } from '../src/components/game/Workshop.tsx';

vi.mock('../src/api/GameContext.tsx', () => ({ useGame: () => ({ mutate: vi.fn() }) }));

it('renders entry costs, limited slots, food and current work from server data', () => {
  const c = { col: 500, stress: 8, inventory: [{ itemId: 'emberSkewer', quantity: 2 }], skills: [] } as unknown as CharacterView;
  const render = () => renderToStaticMarkup(createElement(Workshop, { c, freeSlot: null }));
  const initial = render();
  expect(initial).toContain('입문 비용 30 Col');
  expect(initial).toContain('먹기 · −8');
  expect(initial).toContain('공용 슬롯 1칸');
  c.skills = [{ skillId: 'fishing', proficiency: 25, slot: null }] as CharacterView['skills'];
  expect(render()).toContain('다른 스킬을 해제');
  c.skills[0]!.slot = 1;
  c.activity = { work: { recipe: 'bank', count: 4 }, totals: { bouts: 2 } } as CharacterView['activity'];
  expect(render()).toContain('갈대밭 찌낚시 진행 중 · 2 / 4회');
});
