import { useState } from 'react';
import { Link } from 'react-router';
import { CalendarClock, Flame, FlaskConical, HandHeart, Lock, PackageCheck, ScrollText, Shield, Soup, Sparkles, Swords, Users, type LucideIcon } from 'lucide-react';
import { ko, type CharacterView } from '@aincrad/shared';
import { activeSkill, weaponSkillFor } from '@aincrad/game-data/public';
import { useGame } from '../../api/GameContext.tsx';
import { api } from '../../api/client.ts';
import { appointment, timeLeft } from '../../lib/format.ts';
import { repairLine } from '@aincrad/game-engine/public';
import { potionsLeft } from '../../lib/policy.ts';
import { useWide } from '../../lib/view.ts';
import { Button } from '../ui/Button.tsx';
import { Plate } from '../ui/Plate.tsx';
import { StatusLine } from '../ui/StatusLine.tsx';

const W = ko.dashboard.waiting, T = ko.world.thanks;
type Item = { icon: LucideIcon; text: string; to: string; go: string; pressing?: boolean };

/** Everything that waits for the player, a line each with the way to it; the most pressing first. */
export function Waiting({ c }: { c: CharacterView }) {
  const { data, now, mutate } = useGame(), wide = useWide();
  const [taking, setTaking] = useState<string | null>(null);
  const [said, setSaid] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  if (!data) return null;
  const take = async (id: string) => {
    setTaking(id);
    let got = '';
    const err = await mutate(() => api.takeThanks(id).then((r) => { got = r.rewardKo; return r.dashboard; }));
    setTaking(null);
    setSaid(err ? { tone: 'danger', text: (ko.errors as Record<string, string>)[err] ?? ko.errors.generic } : { tone: 'success', text: T.got(got) });
  };
  const thanks = data.around?.thanks ?? [];
  const out = data.departure && Date.parse(data.departure.startsAt);
  const stories = data.quests?.going.filter((m) => m.ready) ?? [];
  const errands = data.quests?.errands.filter((m) => m.ready) ?? [];
  const weapon = c.inventory.find((i) => i.equippedSlot === 'weapon');
  const skillId = weapon?.weapon && weaponSkillFor(weapon.weapon.type);
  const items: Item[] = [
    ...(data.battleId ? [{ icon: Swords, text: W.battle, to: `/battle/${data.battleId}`, go: W.go.battle, pressing: true }] : []),
    ...(!data.battleId && out ? [data.departure!.quiet && out > now ? { icon: Flame, text: W.eve(timeLeft(out - now)), to: '/raid#raid-eve', go: W.go.eve }
      : { icon: CalendarClock, text: out > now ? W.raid(appointment(out, now), timeLeft(out - now)) : W.raidNow, to: '/raid', go: W.go.raid }] : []),
    ...(!weapon ? [{ icon: Shield, text: W.unarmed, to: '/equipment', go: W.go.gear, pressing: true }] : []),
    ...(weapon?.weapon && c.activity?.type !== 'hunting' && weapon.weapon.durability <= repairLine(c.huntingPolicy ?? {}) ? [{ icon: Shield, text: W.broken(weapon.weapon.durability), to: '/equipment', go: W.go.gear, pressing: true }] : []),
    ...(skillId && !c.skills.some((s) => s.skillId === skillId && activeSkill(s)) ? [{ icon: Sparkles, text: W.unslotted, to: '/skills', go: W.go.skills, pressing: true }] : []),
    ...(potionsLeft(c) === 0 ? [{ icon: FlaskConical, text: W.noPotions, to: '/inventory#shop', go: W.go.shop, pressing: true }] : []),
    ...(c.pendingChoices.length ? [{ icon: Sparkles, text: W.growth(c.pendingChoices.length), to: '/character#growth', go: W.go.growth }] : []),
    ...(data.evening?.at === 'table' ? [{ icon: Soup, text: W.evening(data.evening.townKo, data.evening.people.length), to: '/evening', go: W.go.evening }] : []),
    ...(data.meeting ? [{ icon: Users, text: W.meeting, to: '/meeting', go: W.go.meeting }] : []),
    ...(data.chest ? [{ icon: Lock, text: W.chest(data.chest.nameKo), to: `/world#map-${data.chest.areaId}`, go: W.go.chest }] : []),
    ...(stories.length ? [{
      icon: ScrollText, text: stories.length > 1 ? W.stories(stories.length) : W.story(stories[0]!.nameKo),
      to: stories.length > 1 ? '/quests' : `/quests#quest-${stories[0]!.questId}`, go: W.go.story,
    }] : []),
    ...(errands.length ? [{
      icon: PackageCheck, text: errands.length > 1 ? W.errands(errands.length) : W.errand(errands[0]!.nameKo),
      to: errands.length > 1 ? '/quests#quests-errands' : `/quests#errand-${errands[0]!.id}`, go: W.go.errand,
    }] : []),
  ];
  return (
    <Plate id="waiting" title={W.title} flush bare={!wide && !said && !items.length && !thanks.length}>
      {said && <div className="waiting-said"><StatusLine tone={said.tone} role="status">{said.text}</StatusLine></div>}
      {items.length || thanks.length ? (
        <ul className="waiting">
          {items.map((it) => (
            <li key={it.text} data-pressing={it.pressing ? '' : undefined}>
              <it.icon aria-hidden="true" strokeWidth={1.75} />
              <span>{it.text}</span>
              <Link className="btn" data-kind="secondary" data-size="sm" to={it.to}>{it.go}</Link>
            </li>
          ))}
          {thanks.map((t) => (
            <li key={t.id}>
              <HandHeart aria-hidden="true" strokeWidth={1.75} />
              <span>{t.wounds ? (t.ready ? T.beastReady(t.nameKo) : T.beastWaits(t.nameKo, t.townKo!)) : t.ready ? T.ready(t.nameKo) : T.waits(t.nameKo, t.townKo)} <span className="muted num">{t.payKo}</span></span>
              {t.ready ? <Button size="sm" busy={taking === t.id} onClick={() => void take(t.id)}>{T.take}</Button>
                : t.townKo && !c.activity && <Link className="btn" data-kind="secondary" data-size="sm" to="/hunting">{W.go.town}</Link>}
            </li>
          ))}
        </ul>
      ) : <p className="waiting-none muted">{W.none} {c.activity ? W.noneOut : W.noneIdle}</p>}
    </Plate>
  );
}
