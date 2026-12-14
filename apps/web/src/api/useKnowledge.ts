import { useCallback, useEffect, useRef, useState } from 'react';
import type { KnowledgeResponse } from '@aincrad/shared';
import { api, ApiFailure } from './client.ts';
import { useGame } from './GameContext.tsx';

/**
 * Loads the account's knowledge. "새로 발견" markers stay visible while the page is open and are cleared
 * on the server when the player leaves it, so they are seen at least once.
 */
export function useKnowledge() {
  const { refresh } = useGame();
  const [data, setData] = useState<KnowledgeResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const hadNew = useRef(false);
  const load = useCallback(() => {
    setError(null);
    api.knowledge().then((d) => {
      setData(d);
      if (d.summary.newCount > 0) hadNew.current = true;
    }, (e) => setError(e instanceof ApiFailure ? e.code : 'generic'));
  }, []);
  useEffect(() => {
    load();
    return () => {
      if (hadNew.current) void api.knowledgeSeen().then(() => refresh(), () => undefined);
    };
  }, [load, refresh]);
  return { data, error, reload: load };
}
