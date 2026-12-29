import { useCallback, useEffect, useState } from 'react';
import type { KnowledgeResponse } from '@aincrad/shared';
import { api, ApiFailure } from './client.ts';
import { useGame, type KnowledgeKind } from './GameContext.tsx';

/**
 * Loads the account's knowledge. `kinds`: what of it this page shows, by default all of it. The 새로 발견 markers stay until
 * all that is new has been shown and the player leaves the knowledge pages (GameContext): a link from one of them to another
 * finds them still there.
 */
export function useKnowledge(kinds?: readonly KnowledgeKind[]) {
  const { showed } = useGame();
  const [data, setData] = useState<KnowledgeResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [asked, ask] = useState(0);
  useEffect(() => {
    let live = true;
    setError(null);
    api.knowledge().then((d) => {
      if (!live) return;
      setData(d);
      showed(d, kinds);
    }, (e) => { if (live) setError(e instanceof ApiFailure ? e.code : 'generic'); });
    return () => { live = false; };
  }, [asked, kinds, showed]);
  return { data, error, reload: useCallback(() => ask((n) => n + 1), []) };
}
