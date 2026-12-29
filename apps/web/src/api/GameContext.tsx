import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router';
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
  const { pathname } = useLocation();
  const watch = pathname === '/' || pathname === '/hunting';
  const cursor = useRef<number | undefined>(undefined);
  const serial = useRef(0);
  /** how often the server could not be reached */
  const failures = useRef(0);

  const accept = useCallback((d: DashboardResponse) => {
    cursor.current = d.character?.activity?.stage?.cursor;
    setData(d);
    setConnection('ok');
    setLastUpdated(Date.now());
    if (d.character) skew.current = new Date(d.character.serverTime).getTime() - Date.now();
  }, []);

  const refreshMe = useCallback(async () => {
    const before = failures.current;
    try {
      setMe(await api.me());
      // an answer to a question asked before something failed does not say that the connection is back
      if (failures.current === before) setConnection('ok');
    } catch {
      failures.current++;
      setConnection('reconnecting');
    }
  }, []);

  const refresh = useCallback(async () => {
    try {
      const version = ++serial.current;
      const d = await api.dashboard(watch, cursor.current);
      if (version === serial.current) accept(d);
    } catch (e) {
      if (e instanceof ApiFailure && e.status === 401) {
        setData(null);
        await refreshMe();
        return;
      }
      failures.current++;
      setConnection('reconnecting');
    }
  }, [accept, refreshMe, watch]);

  const mutate = useCallback(async (fn: () => Promise<DashboardResponse>) => {
    try {
      const updated = await fn();
      serial.current++;
      accept(updated);
      return null;
    } catch (e) {
      if (e instanceof ApiFailure) {
        if (e.status === 0) {
          failures.current++;
          setConnection('reconnecting');
        }
        return e.code;
      }
      return 'generic';
    }
  }, [accept]);

  useEffect(() => { void refreshMe(); }, [refreshMe]);

  const loggedIn = Boolean(me?.account);
  const activity = data?.character?.activity;
  useEffect(() => {
    cursor.current = undefined;
    if (loggedIn) void refresh();
    return () => { serial.current++; };
  }, [loggedIn, refresh]);
  useEffect(() => {
    if (!loggedIn) return;
    // Poll at the next completed checkpoint. Retry at normal cadence if the tab is hidden.
    const poll = () => { if (document.visibilityState === 'visible') void refresh(); };
    const due = activity?.type === 'hunting'
      ? Date.parse(activity.checkpointAt) + (activity.stage?.boutMs ?? POLL_MS) - Date.now() - skew.current + 100
      : POLL_MS;
    const id = setTimeout(poll, Math.max(500, Math.min(POLL_MS, due)));
    const onVisible = () => {
      if (document.visibilityState === 'visible') { cursor.current = undefined; poll(); }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => { clearTimeout(id); document.removeEventListener('visibilitychange', onVisible); };
  }, [loggedIn, activity, lastUpdated, refresh]);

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
