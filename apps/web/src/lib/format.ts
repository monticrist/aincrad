import { ko, type ActivityView } from '@aincrad/shared';
import { BALANCE } from '@aincrad/game-data/public';

export function relativeTime(iso: string, nowMs: number): string {
  const s = Math.max(0, Math.round((nowMs - new Date(iso).getTime()) / 1000));
  if (s < 5) return ko.time.justNow;
  if (s < 60) return ko.time.secondsAgo(s);
  const m = Math.floor(s / 60);
  if (m < 60) return ko.time.minutesAgo(m);
  const h = Math.floor(m / 60);
  if (h < 48) return ko.time.hoursAgo(h);
  return ko.time.daysAgo(Math.floor(h / 24));
}

export function duration(ms: number): string {
  const totalMin = Math.max(0, Math.floor(ms / 60000));
  return ko.time.duration(Math.floor(totalMin / 60), totalMin % 60);
}

export const fmt = (n: number) => n.toLocaleString('ko-KR');

/** Walking time in lists: whole minutes, never zero. */
export const walkMinutes = (bouts: number) => Math.max(1, Math.round((bouts * BALANCE.hunting.boutSeconds) / 60));
/** What a character out in the field is doing, and where: 사냥 중 · 호른카 숲, 휴식 중 · 호른카 숲, 마을로 귀환 중 · 톨바나 */
export const fieldLabel = (a: ActivityView) => `${a.walk ? ko.hunting.walk.heading[a.walk.kind]
  : a.camp ? ko.hunting.rest.heading[a.camp.settling ? 'settling' : a.camp.reason]
  : a.policy?.engage === 'scout' ? ko.hunting.scoutingIn : ko.hunting.huntingIn} · ${a.walk?.toKo ?? a.locationNameKo ?? ''}`;

/* ---- appointments, always on the viewer's own clock */
const CLOCK = new Intl.DateTimeFormat('ko-KR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const DATE = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', weekday: 'short' });

export const midnight = (at: number) => new Date(at).setHours(0, 0, 0, 0);
/** 21:30 */
export const clockTime = (at: number) => CLOCK.format(new Date(at));
/** 오늘, 내일, 12월 24일 (목) */
export function dayName(at: number, now: number): string {
  const days = Math.round((midnight(at) - midnight(now)) / 86_400_000);
  return days === 0 ? ko.time.today : days === 1 ? ko.time.tomorrow : DATE.format(new Date(at));
}
/** 오늘 21:30 */
export const appointment = (at: number, now: number) => `${dayName(at, now)} ${clockTime(at)}`;
/** Counts seconds only in the last hour: 2일 3시간, 3시간 12분, 12분 30초 */
export function timeLeft(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000)), m = Math.floor(s / 60), h = Math.floor(m / 60);
  return h >= 24 ? ko.time.daysLeft(Math.floor(h / 24), h % 24) : h > 0 ? ko.time.duration(h, m % 60) : ko.time.minutesLeft(m, s % 60);
}
