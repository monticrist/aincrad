import { ko } from '@aincrad/shared';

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
