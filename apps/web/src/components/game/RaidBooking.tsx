import { useState } from 'react';
import { CalendarClock, FastForward, Swords } from 'lucide-react';
import { ko, type RaidBookingView, type RaidStrength, type RaidTimetable, type RaidView } from '@aincrad/shared';
import { appointment, clockTime, dayName, midnight, timeLeft } from '../../lib/format.ts';
import { Button } from '../ui/Button.tsx';
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx';
import { StatusLine } from '../ui/StatusLine.tsx';

const B = ko.raid.booking;
const MIN = 60_000;

/** When a raid sets out, and how long that is from now. */
export function DepartureLine({ at, now, notice }: { at: number; now: number; notice: number }) {
  return (
    <StatusLine tone={at - now <= notice * MIN ? 'caution' : 'info'}>
      <strong><time className="num" dateTime={new Date(at).toISOString()}>{B.at(appointment(at, now))}</time></strong>
      {' · '}<span className="num">{at > now ? B.left(timeLeft(at - now)) : B.soon}</span>
    </StatusLine>
  );
}

/** How many would go in now, and what that means before a fight made for a full raid (A61). */
export function StrengthLine({ s }: { s: RaidStrength }) {
  const S = ko.raid.strength;
  return (
    <StatusLine tone={s.thin ? 'caution' : 'info'}>
      <strong className="num">{S.now(s.people, s.full)}</strong>{s.thin && ` ${S.thin}`}{s.lostAlike > 0 && <> <span className="num">{S.lost(s.lostAlike)}</span></>}
    </StatusLine>
  );
}

/** Who has booked the boss room, in the order they go in. `label` where the list stands among other things. */
export function BookedRaids({ booked, now, mineId, label }: { booked: RaidBookingView[]; now: number; mineId?: string; label?: string }) {
  return (
    <ul className="mk-list">
      {booked.map((b) => (
        <li key={b.raidId} className="mk-row">
          <div className="mk-main">
            <strong>{b.raidName} {b.raidId === mineId && <span className="chip">{B.mine}</span>}</strong>
            <span className="faint">{ko.raid.raidLeader} {b.leaderName} · {ko.raid.partiesCount(b.parties, b.maxParties)}</span>
          </div>
          <div className="mk-side">
            <span className="rb-when">
              {b.fighting ? <Swords aria-hidden="true" strokeWidth={1.75} /> : <CalendarClock aria-hidden="true" strokeWidth={1.75} />}
              {!b.fighting && label && <span className="faint">{label}</span>}
              {b.fighting ? B.fighting : <time className="num" dateTime={b.startsAt}>{appointment(Date.parse(b.startsAt), now)}</time>}
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}

/**
 * The hour this raid sets out (A41). Its leader books one free slot; everybody else sees the same form read-only.
 * Slots, bookings and the departure itself are the server's: this only shows them and sends the choice.
 */
export function RaidBooking({ raid, table, now, busy, onBook, onCancel, onDevDepart }: {
  raid: RaidView; table: RaidTimetable; now: number; busy: string | null;
  onBook: (startsAt: string) => Promise<void>; onCancel: () => void; onDevDepart?: () => void;
}) {
  const [day, setDay] = useState<number | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [asking, setAsking] = useState(false);

  const mine = raid.startsAt ? Date.parse(raid.startsAt) : null;
  const slots: number[] = [];
  for (let t = Date.parse(table.from); t <= Date.parse(table.to); t += table.slotMinutes * MIN) slots.push(t);
  const taken = new Map(table.booked.filter((b) => b.raidId !== raid.id).map((b) => [Date.parse(b.startsAt), b.raidName]));
  const free = (t: number) => !taken.has(t);
  const days = [...new Set(slots.map(midnight))];
  // an hour can be lost while one is still choosing: fall back to the raid's own hour, then to the first one left
  const usual = midnight(mine ?? slots.find(free) ?? slots[0]!);
  const shown = day !== null && days.includes(day) ? day : days.includes(usual) ? usual : days[0]!;
  const hours = slots.filter((t) => midnight(t) === shown);
  const at = picked !== null && hours.includes(picked) && free(picked) ? picked
    : mine !== null && hours.includes(mine) ? mine : hours.find(free) ?? null;
  const why = !raid.isRaidLeader ? B.leaderOnly : at === null ? B.noSlot : at === mine ? B.same : null;

  return (
    <div className="rb">
      {mine === null ? <StatusLine tone="info">{raid.isRaidLeader ? B.none : B.noneOther}</StatusLine> : <DepartureLine at={mine} now={now} notice={table.noticeMinutes} />}
      <StrengthLine s={raid.strength} />
      <p className="muted">{B.rule(table.slotMinutes)}</p>
      <form className="rb-form" onSubmit={(e) => { e.preventDefault(); setAsking(true); }}>
        <div><label htmlFor="rb-day">{B.day}</label>
          <select id="rb-day" className="select" value={shown} disabled={!raid.isRaidLeader} onChange={(e) => { setDay(Number(e.target.value)); setPicked(null); }}>
            {days.map((d) => <option key={d} value={d}>{dayName(d, now)}</option>)}
          </select>
        </div>
        <div><label htmlFor="rb-time">{B.time}</label>
          <select id="rb-time" className="select num" value={at ?? ''} disabled={!raid.isRaidLeader || at === null} onChange={(e) => setPicked(Number(e.target.value))}>
            {at === null && <option value="">{B.noSlot}</option>}
            {hours.map((t) => <option key={t} value={t} disabled={!free(t)}>{free(t) ? clockTime(t) : B.takenBy(clockTime(t), taken.get(t)!)}</option>)}
          </select>
        </div>
        <div className="rb-actions">
          <Button type="submit" kind={mine === null ? 'primary' : 'secondary'} disabledReason={why}>{mine === null ? B.book : B.move}</Button>
          {mine !== null && raid.isRaidLeader && <Button kind="quiet" busy={busy === 'unbook'} onClick={onCancel}>{B.cancel}</Button>}
        </div>
      </form>
      <p className="faint">{B.auto} {B.recall(table.noticeMinutes)}</p>
      {onDevDepart && raid.isRaidLeader && (
        <div><Button kind="quiet" size="sm" busy={busy === 'depart'} icon={<FastForward aria-hidden="true" strokeWidth={1.75} />} onClick={onDevDepart}>{B.dev}</Button></div>
      )}
      <ConfirmDialog open={asking && at !== null} title={at === null ? '' : B.confirmTitle(appointment(at, now))} confirmLabel={B.confirm} cancelLabel={ko.common.cancel} busy={busy === 'book'}
        onConfirm={() => { if (at !== null) void onBook(new Date(at).toISOString()).then(() => { setAsking(false); setPicked(null); setDay(null); }); }} onCancel={() => setAsking(false)}>
        <StrengthLine s={raid.strength} />
        <p>{B.confirmBody}</p>
        <ul className="kn-recent">{raid.parties.map((p) => <li key={p.id}><span>{p.name}</span><span className="faint">{p.notReadyKo ?? ko.raid.ready} · {ko.party.membersCount(p.members, 6)}</span></li>)}</ul>
      </ConfirmDialog>
    </div>
  );
}
