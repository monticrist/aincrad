import { useCallback, useEffect, useState } from 'react';
import { Archive, Coffee, Flag, Flame, Flower2, Gift, MapPin, Mountain, Newspaper, ScrollText, Signature, Trophy, Triangle, Waypoints, type LucideIcon } from 'lucide-react';
import { ko, type CharacterView, type RoomThing, type RoomView } from '@aincrad/shared';
import { api } from '../../api/client.ts';
import { Button } from '../ui/Button.tsx';
import { Skeleton } from '../ui/EmptyState.tsx';
import { RiskBadge } from '../ui/RiskBadge.tsx';
import { equippedLook } from './hunterRig.ts';
import { RoomStage } from './RoomStage.tsx';

const R = ko.room;
const ICONS: Record<RoomThing['kind'], LucideIcon> = {
  notes: ScrollText, plan: Waypoints, map: MapPin, chest: Archive, stone: Mountain, horn: Trophy, banner: Flag, candle: Flame, poster: Newspaper, cup: Coffee,
  ribbon: Gift, plate: Signature, bough: Flower2, tip: Triangle,
};

/** Where the character is while nothing else goes on (A74): the room, and what each thing in it is there for. */
export function Staying({ c }: { c: CharacterView }) {
  const [room, setRoom] = useState<RoomView | null>(null), [failed, setFailed] = useState(false), [picked, setPicked] = useState<RoomThing['kind'] | null>(null);
  const load = useCallback(() => api.room().then((r) => { setRoom(r); setFailed(false); }, () => setFailed(true)), []);
  // another town, or something new has happened to this one
  const stands = `${c.id} ${c.town.id} ${c.recentEvents[0]?.id ?? 0}`;
  useEffect(() => { void load(); }, [load, stands]);
  const thing = room?.things.find((t) => t.kind === picked), weapon = c.inventory.find((i) => i.equippedSlot === 'weapon')?.weapon?.type ?? null;
  return (
    <>
      {room ? <RoomStage room={room} outfit={equippedLook(c)} weapon={weapon} picked={thing?.kind ?? null} onPick={setPicked} label={R.scene(room.townKo, room.nameKo, room.things.map((t) => t.nameKo))} />
        : failed ? null : <Skeleton rows={4} />}
      <div className="activity-head">
        <p className="activity-title">{room ? R.stays(room.nameKo) : ko.activity.none}</p>
        <RiskBadge level={c.town.safeZone ? 'safeZone' : 'low'} />
      </div>
      {failed && !room && <p className="muted room-line">{R.loadError} <Button size="sm" onClick={() => void load()}>{R.retry}</Button></p>}
      {room && (
        <div className="room">
          <p className="room-line" role="status">{thing ? thing.textKo : room.things.length ? room.lineKo : `${room.lineKo} ${R.empty}`}</p>
          {room.things.length > 0 && (
            <ul className="room-things" aria-label={R.thingsTitle}>
              {room.things.map((t) => {
                const Icon = ICONS[t.kind], on = t.kind === thing?.kind;
                return (
                  <li key={t.kind}>
                    <button type="button" className="chip-btn" aria-pressed={on} onClick={() => setPicked(on ? null : t.kind)}>
                      <Icon aria-hidden="true" strokeWidth={1.75} />{t.nameKo}{t.n > 1 && <span className="num">{t.n}</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </>
  );
}
