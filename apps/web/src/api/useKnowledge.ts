import { useCallback, useEffect, useState } from 'react';
import type { KnowledgeResponse } from '@aincrad/shared';
import { api, ApiFailure } from './client.ts';
import { useGame, type KnowledgeKind } from './GameContext.tsx';

/**
 * Loads the account's knowledge, and again whenever there is more of it. `kinds`: what of it the open view shows, by default all
 * of it. The 새로 발견 markers stay until all that is new has been shown and the player leaves the page (GameContext): going from
 * one view to another finds them still there.
 */
export function useKnowledge(kinds?: readonly KnowledgeKind[]) {
  const { showed, data: now } = useGame();
  const fragments = now?.knowledge.fragments;
  // a chest can turn up on a cell one has long known (A68)
  const chest = now?.character?.recentEvents.find((e) => e.type.startsWith('chest_'))?.id;
  const [data, setData] = useState<KnowledgeResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [asked, ask] = useState(0);
  useEffect(() => {
    let live = true;
    setError(null);
    api.knowledge().then((d) => {
      if (!live) return;
      setData(d);
    }, (e) => { if (live) setError(e instanceof ApiFailure ? e.code : 'generic'); });
    return () => { live = false; };
  }, [asked, fragments, chest]);
  useEffect(() => { if (data) showed(data, kinds); }, [data, kinds, showed]);
  return { data, error, reload: useCallback(() => ask((n) => n + 1), []) };
}
