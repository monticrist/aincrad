import type { ReactNode } from 'react';
import { ko, type CharacterView, type HuntingPolicy, type RoleId, type SwordMasteryView, type WeaponType } from '@aincrad/shared';
import { BALANCE, type SwordSkillDef } from '@aincrad/game-data/public';
import { Folds, type Fold } from '../ui/Folds.tsx';
import { Plate } from '../ui/Plate.tsx';
import { AloneAgainstGroups, AttitudeChoice } from './Attitude.tsx';
import { CombatRules, doctrineLines, KitRules, PartyRules, SwordRules, type DoctrinePart } from './CombatDoctrine.tsx';
import { HuntingSafetyPolicy } from './HuntingSafetyPolicy.tsx';
import { RestPolicy } from './Rest.tsx';
import type { EnemyRhythm } from './SkillTimeline.tsx';

/** Where a link to one of the settings leads: `/hunting#doctrine-rest`. */
export const settingId = (part: DoctrinePart) => `doctrine-${part}`;

/**
 * Everything the player decides about how a hunt is fought, a line for each: what it stands at is always in sight, its
 * controls open one at a time. `active` is what a running hunt goes by; a line that was changed but not applied says so.
 */
export function HuntSettings({ c, policy, active, onChange, open, onOpen, potions, crystals, moves, all, proficiency, basicMs, enemies, weapon, role, party, hunters }: {
  c: CharacterView; policy: HuntingPolicy; active: HuntingPolicy | null; onChange: (p: HuntingPolicy) => void;
  open: string | null; onOpen: (id: string | null) => void;
  potions: number; crystals: number;
  moves: SwordMasteryView[]; all: readonly SwordSkillDef[]; proficiency: number | null; basicMs?: number; enemies: EnemyRhythm[];
  weapon: WeaponType | null; role: RoleId | null;
  /** how many go out together, the character among them */
  hunters: number;
  /** the party timeline and the leader's orders */
  party: ReactNode;
}) {
  const D = ko.doctrine;
  const kit = { moves, potions, weapon, role };
  const now = doctrineLines({ policy, ...kit });
  const runs = active && doctrineLines({ policy: active, ...kit });
  const edit = { policy, onChange };
  const line = (part: DoctrinePart, title: string, body: ReactNode): Fold => ({
    id: settingId(part), title, body,
    now: <>{now[part]}{runs && runs[part] !== now[part] && <span className="fold-pending">{D.notYet}</span>}</>,
  });
  const items = [
    line('safety', D.summary.safety, <HuntingSafetyPolicy {...edit} hp={c.hp} maxHp={c.maxHp} potions={potions} crystals={crystals} showBar={!active} />),
    line('rest', ko.hunting.rest.title, <div className="policy">
      <RestPolicy c={c} {...edit} potions={potions} />
      <p className="faint">{ko.hunting.recoveryNote(BALANCE.hunting.field.forcedRest * 100)}</p>
    </div>),
    ...(weapon ? [
      line('combat', D.combat, <><CombatRules {...edit} /><AloneAgainstGroups policy={policy} hunters={hunters} /></>),
      line('swords', D.swords, <SwordRules {...edit} moves={moves} all={all} proficiency={proficiency} basicMs={basicMs} enemies={enemies} role={role} />),
      line('kit', `${ko.kit.style} · ${ko.kit.position}`, <KitRules {...edit} weapon={weapon} role={role} />),
      line('party', D.party, <PartyRules {...edit} party={party} />),
    ] : []),
  ];
  return (
    <Plate title={active ? D.summary.title : D.title} id="combat-doctrine" flush>
      {/* in town it stands over the button that sets out */}
      {active && <div className="hunt-pad"><AttitudeChoice {...edit} hunters={hunters} potions={potions} /></div>}
      <Folds items={items} open={open} onOpen={onOpen} />
    </Plate>
  );
}
