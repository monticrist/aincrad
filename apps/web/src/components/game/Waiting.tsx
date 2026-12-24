import { Link } from 'react-router';
import { CalendarClock, FlaskConical, PackageCheck, ScrollText, Shield, Sparkles, Swords, type LucideIcon } from 'lucide-react';
import { ko, type CharacterView } from '@aincrad/shared';
import { activeSkill, weaponSkillFor } from '@aincrad/game-data/public';
import { useGame } from '../../api/GameContext.tsx';
import { appointment, timeLeft } from '../../lib/format.ts';
import { potionsLeft } from '../../lib/policy.ts';
import { Plate } from '../ui/Plate.tsx';

const W = ko.dashboard.waiting;
type Item = { icon: LucideIcon; text: string; to: string; go: string; pressing?: boolean };

/** Everything that waits for the player, a line each with the way to it; the most pressing first. */
export function Waiting({ c }: { c: CharacterView }) {
  const { data, now } = useGame();
  if (!data) return null;
  const out = data.departure && Date.parse(data.departure.startsAt);
  const stories = data.quests?.going.filter((m) => m.ready) ?? [];
  const errands = data.quests?.errands.filter((m) => m.ready) ?? [];
  const weapon = c.inventory.find((i) => i.equippedSlot === 'weapon');
  const skillId = weapon?.weapon && weaponSkillFor(weapon.weapon.type);
  const items: Item[] = [
    ...(data.battleId ? [{ icon: Swords, text: W.battle, to: `/battle/${data.battleId}`, go: W.go.battle, pressing: true }] : []),
    ...(!data.battleId && out ? [{ icon: CalendarClock, text: out > now ? W.raid(appointment(out, now), timeLeft(out - now)) : W.raidNow, to: '/raid', go: W.go.raid }] : []),
    ...(!weapon ? [{ icon: Shield, text: W.unarmed, to: '/equipment', go: W.go.gear, pressing: true }] : []),
    ...(weapon?.weapon?.durability === 0 ? [{ icon: Shield, text: W.broken, to: '/equipment', go: W.go.gear, pressing: true }] : []),
    ...(skillId && !c.skills.some((s) => s.skillId === skillId && activeSkill(s)) ? [{ icon: Sparkles, text: W.unslotted, to: '/skills', go: W.go.skills, pressing: true }] : []),
    ...(potionsLeft(c) === 0 ? [{ icon: FlaskConical, text: W.noPotions, to: '/inventory#shop', go: W.go.shop, pressing: true }] : []),
    ...(c.pendingChoices.length ? [{ icon: Sparkles, text: W.growth(c.pendingChoices.length), to: '/character#growth', go: W.go.growth }] : []),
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
    <Plate id="waiting" title={W.title} flush>
      {items.length ? (
        <ul className="waiting">
          {items.map((it) => (
            <li key={it.text} data-pressing={it.pressing ? '' : undefined}>
              <it.icon aria-hidden="true" strokeWidth={1.75} />
              <span>{it.text}</span>
              <Link className="btn" data-kind="secondary" data-size="sm" to={it.to}>{it.go}</Link>
            </li>
          ))}
        </ul>
      ) : <p className="waiting-none muted">{W.none} {c.activity ? W.noneOut : W.noneIdle}</p>}
    </Plate>
  );
}
