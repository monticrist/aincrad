import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { DashboardResponse, MeResponse } from '@aincrad/shared';
import { api, ApiFailure } from './client.ts';

type Connection = 'ok' | 'reconnecting';

interface GameState {
  me: MeResponse | null;
  data: DashboardResponse | null;
  connection: Connection;
  lastUpdated: number | null;
  /** Server-relative now (ms), corrected for clock skew, ticking each second. */
  now: number;
  refresh: () => Promise<void>;
  refreshMe: () => Promise<void>;
  /** Run a mutation that returns a fresh dashboard; returns the error code on failure. */
  mutate: (fn: () => Promise<DashboardResponse>) => Promise<string | null>;
}

const Ctx = createContext<GameState | null>(null);
const POLL_MS = 15_000;

export function GameProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<MeResponse | null>(null);
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [connection, setConnection] = useState<Connection>('ok');
  const [lastUpdated, setLastUpdated] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const skew = useRef(0);

  const accept = useCallback((d: DashboardResponse) => {
    setData(d);
    setConnection('ok');
    setLastUpdated(Date.now());
    if (d.character) skew.current = new Date(d.character.serverTime).getTime() - Date.now();
  }, []);

  const refreshMe = useCallback(async () => {
    try {
      setMe(await api.me());
      setConnection('ok');
    } catch {
      setConnection('reconnecting');
    }
  }, []);

  const refresh = useCallback(async () => {
    try {
      accept(await api.dashboard());
    } catch (e) {
      if (e instanceof ApiFailure && e.status === 401) {
        setData(null);
        await refreshMe();
        return;
      }
      setConnection('reconnecting');
    }
  }, [accept, refreshMe]);

  const mutate = useCallback(async (fn: () => Promise<DashboardResponse>) => {
    try {
      accept(await fn());
      return null;
    } catch (e) {
      if (e instanceof ApiFailure) {
        if (e.status === 0) setConnection('reconnecting');
        return e.code;
      }
      return 'generic';
    }
  }, [accept]);

  useEffect(() => { void refreshMe(); }, [refreshMe]);

  const loggedIn = Boolean(me?.account);
  useEffect(() => {
    if (!loggedIn) return;
    void refresh();
    const id = setInterval(() => { if (document.visibilityState === 'visible') void refresh(); }, POLL_MS);
    const onVisible = () => { if (document.visibilityState === 'visible') void refresh(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', onVisible); };
  }, [loggedIn, refresh]);

  // Retry quickly while disconnected.
  useEffect(() => {
    if (connection !== 'reconnecting') return;
    const id = setInterval(() => { void (loggedIn ? refresh() : refreshMe()); }, 4000);
    return () => clearInterval(id);
  }, [connection, loggedIn, refresh, refreshMe]);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now() + skew.current), 1000);
    return () => clearInterval(id);
  }, []);

  const value = useMemo(
    () => ({ me, data, connection, lastUpdated, now, refresh, refreshMe, mutate }),
    [me, data, connection, lastUpdated, now, refresh, refreshMe, mutate],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useGame(): GameState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useGame outside GameProvider');
  return v;
}

export function errorText(code: string, messages: Record<string, string>, fallback: string) {
  return messages[code] ?? fallback;
}
