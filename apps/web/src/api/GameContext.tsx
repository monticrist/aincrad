import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import type { DashboardResponse, KnowledgeResponse, MeResponse, RecentKnowledgeView } from '@aincrad/shared';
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
  /** A page has shown what is known, all of it or these kinds of things. */
  showed: (d: KnowledgeResponse, kinds?: readonly KnowledgeKind[]) => void;
}

export type KnowledgeKind = RecentKnowledgeView['kind'];
/** Where one looks up what one knows. Going from one of its views to another is still the same look. */
const LOOKING = '/world';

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

  /** what is new, and until when each kind of it has been shown */
  const look = useRef<{ fresh: KnowledgeKind[]; shown: Partial<Record<KnowledgeKind, string>> }>({ fresh: [], shown: {} });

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

  const showed = useCallback((d: KnowledgeResponse, kinds?: readonly KnowledgeKind[]) => {
    look.current.fresh = [...new Set(d.recent.map((r) => r.kind))];
    for (const kind of kinds ?? look.current.fresh) look.current.shown[kind] = d.summary.asOf;
  }, []);
  // 새로 발견 stands until everything new has been shown and the player turns to something else: never before it was seen
  useEffect(() => {
    if (pathname === LOOKING) return;
    const { fresh, shown } = look.current, until = fresh.map((kind) => shown[kind]).sort()[0];
    if (!until || !fresh.every((kind) => shown[kind])) return;
    look.current = { fresh: [], shown: {} };
    void api.knowledgeSeen(until).then(refresh, () => undefined);
  }, [pathname, refresh]);

  useEffect(() => { void refreshMe(); }, [refreshMe]);

  const loggedIn = Boolean(me?.account);
  const activity = data?.character?.activity;
  useEffect(() => {
    cursor.current = undefined;
    // whoever signs in next is not shown how things stand with somebody else, nor that they have no character
    if (!loggedIn) { look.current = { fresh: [], shown: {} }; setData(null); }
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
    () => ({ me, data, connection, lastUpdated, now, refresh, refreshMe, mutate, showed }),
    [me, data, connection, lastUpdated, now, refresh, refreshMe, mutate, showed],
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
