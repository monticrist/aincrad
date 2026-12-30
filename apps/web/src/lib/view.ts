import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { useLocation, useNavigate } from 'react-router';

/**
 * Which of a page's views is open. It stands in the address (`?view=`), so a link, a reload and the back button all find it.
 * A link to something inside a view (`#id`) opens that view: `homeOf` says in which one an id lives. `ready` is false while
 * what the link points to is still being fetched.
 */
export function useView<V extends string>(views: readonly V[], homeOf?: (id: string) => V | undefined, ready = true): [V, (view: V) => void] {
  const { search, hash, key } = useLocation();
  const navigate = useNavigate();
  const asked = new URLSearchParams(search).get('view');
  const target = hash.slice(1);
  const view = (target ? homeOf?.(target) : undefined) ?? views.find((v) => v === asked) ?? views[0]!;
  useEffect(() => {
    if (ready && target) document.getElementById(target)?.scrollIntoView({ block: 'start' });
  }, [ready, target, view, key]);
  const first = views[0];
  const open = useCallback((v: V) => { void navigate({ search: v === first ? '' : `?view=${v}`, hash: '' }, { replace: true }); }, [navigate, first]);
  return [view, open];
}

/**
 * Which entry of a list is open (components/ui/Split.tsx): the one a link points to (`#id`), until another is chosen.
 * `ready` is false while the list is still being fetched.
 */
export function usePick(ready = true): [string | null | undefined, (id: string | null) => void] {
  const { hash, key } = useLocation();
  const target = hash.slice(1);
  const [pick, setPick] = useState<string | null>();
  useEffect(() => { if (target) setPick(undefined); }, [target, key]);
  useEffect(() => {
    if (ready && target) document.getElementById(target)?.scrollIntoView({ block: 'start' });
  }, [ready, target, key]);
  return [pick === undefined ? target || undefined : pick, setPick];
}

/**
 * Goes from one entry of a page to another (`#id`), perhaps in another view. The one it was left from goes into the address
 * first, so that the back button finds it open again.
 */
export function useFollow(): (from: string, to: string) => void {
  const navigate = useNavigate();
  return useCallback((from, to) => {
    void navigate({ search: '', hash: from }, { replace: true });
    void navigate({ search: '', hash: to });
  }, [navigate]);
}

/** From this width on two columns stand side by side; below it a page is one column. Mirrored in styles/layout.css. */
const WIDE = '(min-width: 1024px)';
const subscribe = (tell: () => void) => {
  const query = window.matchMedia(WIDE);
  query.addEventListener('change', tell);
  return () => query.removeEventListener('change', tell);
};
/** Whether details have a column of their own, or belong under the row they explain. */
export const useWide = () => useSyncExternalStore(subscribe, () => window.matchMedia(WIDE).matches);

/** A `ref` that keeps the styles told how high an element is just now, for what has to stay clear of it. */
export const tellHeightAs = (name: `--${string}`) => (el: HTMLElement | null) => {
  if (!el) return;
  const root = document.documentElement;
  const seen = new ResizeObserver(() => root.style.setProperty(name, `${el.offsetHeight}px`));
  seen.observe(el);
  return () => { seen.disconnect(); root.style.removeProperty(name); };
};
