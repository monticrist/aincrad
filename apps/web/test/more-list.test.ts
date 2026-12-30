import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, expect, it, vi } from 'vitest';
import { MoreList } from '../src/components/ui/MoreList.tsx';

const window = vi.hoisted(() => ({ wide: false }));
vi.mock('../src/lib/view.ts', () => ({ useWide: () => window.wide }));
beforeEach(() => { window.wide = false; });

const people = (n: number) => Array.from({ length: n }, (_, i) => i);
/** the rows that stand there, and what the button under them says */
function seen(items: number[], few?: number, own: number[] = []) {
  const html = renderToStaticMarkup(createElement(MoreList<number>, { items, few, unit: '명', keep: (i) => own.includes(i), children: (i) => createElement('li', { key: i }, i) }));
  return { rows: [...html.matchAll(/<li>(\d+)<\/li>/g)].map((m) => Number(m[1])), more: /(\d+명 더 보기)/.exec(html)?.[1] ?? null };
}

it('shows the first few in one column, and all of them beside other columns', () => {
  expect(seen(people(30))).toEqual({ rows: [0, 1, 2], more: '27명 더 보기' });
  expect(seen(people(30), 5)).toEqual({ rows: [0, 1, 2, 3, 4], more: '25명 더 보기' });
  window.wide = true;
  expect(seen(people(30))).toEqual({ rows: people(30), more: null });
});

it('needs no button for one row more, or for none', () => {
  expect(seen(people(4))).toEqual({ rows: people(4), more: null });
  expect(seen(people(5))).toEqual({ rows: [0, 1, 2], more: '2명 더 보기' });
  expect(seen([])).toEqual({ rows: [], more: null });
});

it('never holds back what is to be kept, and counts only what it holds back', () => {
  expect(seen(people(30), 3, [20])).toEqual({ rows: [0, 1, 2, 20], more: '26명 더 보기' });
  expect(seen(people(8), 5, [6, 7])).toEqual({ rows: people(8), more: null });
  expect(seen(people(8), 3, [3, 4, 5, 6, 7])).toEqual({ rows: people(8), more: null });
});
