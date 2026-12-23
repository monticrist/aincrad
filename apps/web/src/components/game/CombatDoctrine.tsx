import { useId, type CSSProperties, type ReactNode } from 'react';
import { CircleHelp } from 'lucide-react';
import {
  CHAIN_BASIC, CHAIN_WAIT, DEFENSE_STYLES, ENGAGE_RULES, ko, LOW_HP_SWORD_SKILL_USAGES, SWITCH_MODES, SWORD_SKILL_USAGES,
  SWORD_SKILL_WEIGHTS, type HuntingPolicy, type PositionId, type RoleId, type SwordMasteryView, type SwordSkillWeight, type WeaponType,
} from '@aincrad/shared';
import {
  BALANCE, BASIC_PATTERNS, basicMixLabel, PATTERN_NAMES, POSITIONS, positionFor, styleFor, stylesFor, swordSkillPattern, type SwordSkillDef,
} from '@aincrad/game-data/public';
import { breaksAt, restsBelow } from '@aincrad/game-engine/public';
import { effectLine, positionLines, styleLines } from '../../lib/kit.ts';
import { StatusLine } from '../ui/StatusLine.tsx';
import { SkillTimeline, type EnemyRhythm } from './SkillTimeline.tsx';

const d = ko.doctrine;
const t = ko.tactics;
const secs = (ms: number) => (ms / 1000).toFixed(2);
type WeaponKey = keyof typeof BASIC_PATTERNS;

/** One labelled row of mutually exclusive options (radio semantics, segmented look). */
export function ChoiceRow<V extends string>({ label, sub, options, value, onChange, labels, disabled }: {
  label: ReactNode; sub?: ReactNode; options: readonly V[]; value: V; onChange: (v: V) => void;
  labels: Record<V, string>; disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="tac-row" role="radiogroup" aria-labelledby={`${id}-l`} aria-disabled={disabled || undefined}>
      <div className="tac-label" id={`${id}-l`}>
        <span>{label}</span>
        {sub && <span className="tac-sub">{sub}</span>}
      </div>
      <div className="segmented tac-opts" style={{ '--n': options.length } as CSSProperties}>
        {options.map((o) => (
          <label key={o} className="segmented-opt" data-on={value === o ? '' : undefined}>
            <input type="radio" name={id} value={o} checked={value === o} disabled={disabled} onChange={() => onChange(o)} />
            {labels[o]}
          </label>
        ))}
      </div>
    </div>
  );
}

/** The one line a group shows by default: what the current choices do. */
export function Now({ children }: { children: ReactNode }) {
  return <p className="tac-now">{children}</p>;
}

/** The reasoning behind a group, folded away (read once, not every day). */
export function Why({ children, label = d.why }: { children: ReactNode; label?: string }) {
  return (
    <details className="tac-why">
      <summary><CircleHelp aria-hidden="true" strokeWidth={1.75} />{label}</summary>
      <div className="tac-why-body">{children}</div>
    </details>
  );
}

/** Radio cards: a choice whose options each carry several concrete lines (styles, positions). */
function KitCards({ label, lead, items, value, onChange, disabled }: {
  label: string; lead: string; value: string; onChange: (id: string) => void; disabled?: boolean;
  items: { id: string; title: string; tag: string; fit: string; lines: string[] }[];
}) {
  const name = useId();
  return (
    <fieldset className="tac-kit" disabled={disabled}>
      <legend className="tac-label">{label}</legend>
      <p className="faint">{lead}</p>
      <div className="kit-grid">
        {items.map((it) => (
          <label key={it.id} className="kit-card" data-on={value === it.id ? '' : undefined}>
            <input type="radio" name={name} value={it.id} checked={value === it.id} onChange={() => onChange(it.id)} />
            <span className="kit-head"><strong>{it.title}</strong><span className="kit-fit chip" data-fit={it.fit}>{it.tag}</span></span>
            <ul className="kit-lines">{it.lines.map((l) => <li key={l}>{l}</li>)}</ul>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="tac-group">
      <p className="tac-group-title">{title}</p>
      {children}
    </div>
  );
}

/** The per-technique weights the policy implies (legacy policies pick one technique). */
export function effectiveWeights(policy: HuntingPolicy, unlocked: readonly { id: string }[]): Record<string, SwordSkillWeight> {
  if (policy.swordSkillWeights) {
    return Object.fromEntries(unlocked.map((s) => [s.id, policy.swordSkillWeights![s.id] ?? 'sometimes']));
  }
  const chosen = unlocked.find((s) => s.id === policy.swordSkillId)?.id ?? unlocked.at(-1)?.id;
  return Object.fromEntries(unlocked.map((s) => [s.id, s.id === chosen ? 'often' : 'never']));
}

/** A judgment instead of numbers: how long the technique commits the user, and what it is good at. */
export function techniqueVerdict(startupMs: number, postMs: number, def: Pick<SwordSkillDef, 'hits' | 'power'> | undefined): string {
  const lock = startupMs + postMs;
  const speed = lock <= 1100 ? t.speed.fast : lock <= 1800 ? t.speed.mid : t.speed.slow;
  const hits = def?.hits ?? 1;
  const trait = hits >= 4 ? t.trait.multi : (def?.power ?? 0) >= 3.5 && hits <= 2 ? t.trait.heavy : lock <= 1100 ? t.trait.safe : null;
  return trait ? `${speed} · ${trait}` : speed;
}

/** Attack type, a proportional startup | post-motion bar and the verdict. Exact numbers are read by screen readers only. */
function TechniqueLine({ pattern, startupMs, postMs, def }: { pattern: string; startupMs: number; postMs: number; def?: SwordSkillDef }) {
  const fx = def?.effect ? `${ko.kit.fx[def.effect.kind]}: ${effectLine(def.effect)}` : null;
  const scale = Math.max(3600, startupMs + postMs);
  const w = (ms: number) => `${Math.min(100, (ms / scale) * 100)}%`;
  return (
    <span className="tech">
      <span className="tech-pattern">{pattern}</span>
      <span className="tech-bar" aria-hidden="true">
        <span data-k="startup" style={{ width: w(startupMs) }} />
        <span data-k="post" style={{ width: w(postMs) }} />
      </span>
      <span className="tech-verdict">{techniqueVerdict(startupMs, postMs, def)}</span>
      <span className="faint num">선딜 {secs(startupMs)}초 · 후딜 {secs(postMs)}초</span>
      {fx && <span className="tech-fx">{fx}</span>}
      <span className="sr-only">{t.timingAria(pattern, secs(startupMs), secs(postMs), (def?.power ?? 1).toFixed(1))}</span>
    </span>
  );
}

/** "슬랜트 → 기본 공격 → 버티컬" */
function chainText(chain: readonly string[] | undefined, moves: readonly { id: string; nameKo: string }[]): string | null {
  if (!chain?.length) return null;
  return chain.map((step) => (step === CHAIN_BASIC ? d.basicStep : step === CHAIN_WAIT ? d.timeline.wait
    : moves.find((m) => m.id === step)?.nameKo ?? step)).join(' → ');
}

/** Compact read-only summary of the running doctrine, a line for each part of it. */
export function DoctrineSummary({ policy, moves, potions, weapon = null, role = null }: {
  policy: HuntingPolicy; moves: readonly { id: string; nameKo: string }[]; potions: number; weapon?: WeaponType | null; role?: RoleId | null;
}) {
  const kit = weapon ? ` · ${styleFor(weapon, policy.style, role).nameKo} · ${positionFor(policy.position, role ?? undefined).nameKo}` : '';
  const S = d.summary;
  const weights = effectiveWeights(policy, moves);
  const often = moves.filter((m) => weights[m.id] === 'often');
  const used = often.length > 0 ? often : moves.filter((m) => weights[m.id] !== 'never');
  const chain = chainText(policy.chain, moves);
  const swords = chain && policy.swordSkills !== 'none' ? `${t.usageOpts[policy.swordSkills]} · ${chain}`
    : policy.swordSkills === 'none' || used.length === 0
    ? t.usageOpts[policy.swordSkills === 'none' ? 'none' : policy.swordSkills]
    : !policy.swordSkillWeights&&!policy.swordSkillId ? `${t.usageOpts[policy.swordSkills]} · 특성 자동`
    : `${t.usageOpts[policy.swordSkills]} · ${often.length > 0 ? S.skillsOften(used.map((m) => m.nameKo).join('·')) : used.map((m) => m.nameKo).join('·')}`;
  return (
    <dl className="facts doctrine-summary">
      <div><dt>{S.combat}</dt><dd>{policy.engage === 'scout' ? d.focus[policy.scoutFocus ?? 'mixed'] : d.engageOpts[policy.engage ?? 'all'] + ' · ' + d.searchModes[policy.groupSearch ?? 'normal']} · {(policy.engage==='scout'?d.defenseOpts.evade:policy.defenseStyle?d.defenseOpts[policy.defenseStyle]:'특성 자동')}</dd></div>
      <div><dt>{S.swords}</dt><dd>{policy.engage === 'scout' ? ko.hunting.rules.noSkills : swords}</dd></div>
      <div><dt>{S.party}</dt><dd>{S.partyLine(d.switchOpts[policy.switch ?? 'mutual'])}{kit} · {d.tempo[policy.tempo ?? 'efficient']}{policy.interrupt===undefined?' · 대응 특성 자동':policy.interrupt ? ' · ' + d.interrupt : ''}</dd></div>
      <div><dt>{S.rest}</dt><dd className="num">{S.restLine(restsBelow(policy, potions), breaksAt(policy), policy.recoverIn === 'town')}</dd></div>
      <div><dt>{S.safety}</dt><dd className="num">{S.safetyLine(policy.potionAt, policy.recoverIn === 'town' ? policy.disengageAt : null, policy.retreatAt, policy.crystalAt)}</dd></div>
    </dl>
  );
}

/**
 * Hunting doctrine in labelled option rows: engagement, defence, Sword Skill leaning and the techniques the
 * character owns. Each group shows one line of consequence; the reasoning is folded away. It only edits the policy;
 * the server applies it (from the moment it is applied, mid-hunt too).
 */
export function CombatDoctrine({ policy, onChange, moves, all, proficiency, footer, basicMs = 1600, enemies = [], weapon = null, role = null, party }: {
  policy: HuntingPolicy;
  onChange: (p: HuntingPolicy) => void;
  /** unlocked techniques with this character's effective timing */
  moves: SwordMasteryView[];
  /** every technique of the equipped weapon type (public data), for the "not yet unlocked" line */
  all: readonly SwordSkillDef[];
  proficiency: number | null;
  footer?: ReactNode;
  /** the equipped weapon's base swing interval (timeline width of a basic attack) */
  basicMs?: number;
  /** monsters of the chosen area whose attack rhythm is measured, drawn under the timeline */
  enemies?: EnemyRhythm[];
  /** equipped weapon type (its three styles) and party role (defaults when nothing is chosen) */
  weapon?: WeaponType | null;
  role?: RoleId | null;
  /** the party timeline, shown in the party group */
  party?: ReactNode;
}) {
  const weights = effectiveWeights(policy, moves);
  const totalWeight = moves.reduce((n, m) => n + BALANCE.hunting.swordSkillWeight[weights[m.id]!], 0);
  const setWeight = (id: string, w: SwordSkillWeight) =>
    onChange({ ...policy, swordSkillId: undefined, swordSkillWeights: { ...weights, [id]: w } });
  const usage = policy.swordSkills;
  const off = usage === 'none';
  const engage = policy.engage ?? 'all';
  const defense = policy.defenseStyle ?? 'balanced';
  const lowHp = policy.lowHpSwordSkills ?? 'opportunistic';
  const chain = policy.chain?.length ? policy.chain : null;
  const switchMode = policy.switch ?? 'mutual';
  const upcoming = all.filter((s) => !moves.some((m) => m.id === s.id));
  // weapon skill ids equal weapon type ids (see WEAPON_SKILLS)
  const weaponType = (all[0]?.weaponSkillId ?? null) as WeaponKey | null;

  return (
    <div className="tac">
      <Group title={d.combat}>
        <ChoiceRow label={d.engage} options={ENGAGE_RULES} labels={d.engageOpts} value={engage} onChange={(v) => onChange({ ...policy, engage: v })} />
        {engage === 'scout' ? <>
          <ChoiceRow label={d.scoutFocus} options={['mixed', 'area', 'monster'] as const} labels={d.focus}
            value={policy.scoutFocus ?? 'mixed'} onChange={(v) => onChange({ ...policy, scoutFocus: v })} />
          <p className="tac-now">{policy.scoutFocus && policy.scoutFocus !== 'mixed' ? d.focusHint[policy.scoutFocus] : d.engageHint.scout}</p>
        </> :
          <ChoiceRow label={d.defense} options={['auto', ...DEFENSE_STYLES] as const} labels={{auto:'특성 자동',...d.defenseOpts}} value={policy.defenseStyle??'auto'} onChange={(v) => onChange({ ...policy, defenseStyle: v==='auto'?undefined:v })} />}
        {engage !== 'scout' && <>
          <ChoiceRow label={d.groupSearch} options={['cautious', 'normal', 'packs'] as const} labels={d.searchModes}
            value={policy.groupSearch ?? 'normal'} onChange={groupSearch => onChange({ ...policy, groupSearch })} />
          <Now>{d.searchHint[policy.groupSearch ?? 'normal']}</Now>
        </>}
        <Now>{engage === 'scout' ? d.engageShort.scout : `${d.engageShort[engage]} · ${d.defenseShort[defense]}`}</Now>
        <Why>
          <ul className="tac-explain-list">
            {engage !== 'scout' && <li>{d.engageHint[engage]}</li>}
            <li>{d.defenseHint[engage === 'scout' ? 'evade' : defense]}</li>
          </ul>
        </Why>
      </Group>

      <Group title={d.swords}>
        {engage === 'scout' && <p className="tac-now">{ko.hunting.rules.combatOnly}</p>}
        <ChoiceRow label={t.usage} options={SWORD_SKILL_USAGES} labels={t.usageOpts} value={usage} onChange={(v) => onChange({ ...policy, swordSkills: v })} />
        <ChoiceRow
          label={t.lowHp} options={LOW_HP_SWORD_SKILL_USAGES} labels={t.lowHpOpts} value={lowHp}
          disabled={off} onChange={(v) => onChange({ ...policy, lowHpSwordSkills: v })}
        />
        <Now>{t.usageShort[usage]}{!off && ` · ${t.lowHpShort[lowHp]}`}</Now>
        <Why>
          <p>{t.lead}</p>
          <ul className="tac-explain-list">
            <li>{t.usageHint[usage]}</li>
            {!off && <li>{t.lowHpHint(policy.disengageAt)}</li>}
          </ul>
        </Why>
      </Group>

      <Group title={d.owned}>
        {proficiency !== null && moves.length > 0 && (
          <ChoiceRow
            label={d.order} options={['auto','mix', 'chain'] as const} labels={{auto:'특성 자동',...d.orderOpts}} value={chain ? 'chain' : policy.swordSkillWeights||policy.swordSkillId?'mix':'auto'} disabled={off}
            onChange={(v) => onChange(v==='auto'?{...policy,chain:undefined,swordSkillId:undefined,swordSkillWeights:undefined}
              :v==='mix'?{...policy,chain:undefined,swordSkillId:undefined,swordSkillWeights:weights}
              :{...policy,chain:defaultChain(moves)})}
          />
        )}
        {proficiency === null ? (
          <StatusLine tone="caution">{t.noWeaponSkill}</StatusLine>
        ) : chain ? (
          <>
            <SkillTimeline
              chain={chain} moves={moves} all={all} basicMs={basicMs} switchMode={switchMode} enemies={enemies} disabled={off}
              openMs={positionFor(policy.position, role ?? undefined).openMs}
              onChange={(c) => onChange({ ...policy, chain: c })}
            />
            <Now>{d.chainNow(chainText(chain, moves) ?? '')}</Now>
          </>
        ) : !policy.swordSkillWeights&&!policy.swordSkillId ? (
          <p className="tac-now">해금된 기술 중 현재 상황과 캐릭터 특성을 고려하여 선택합니다. 수동 비율은 직접 설정 모드에서 지정할 수 있습니다.</p>
        ) : (
          moves.map((m) => {
            const def = all.find((x) => x.id === m.id);
            const w = weights[m.id]!;
            const share = totalWeight > 0 && !off ? Math.round((BALANCE.hunting.swordSkillWeight[w] / totalWeight) * 100) : 0;
            return (
              <ChoiceRow
                key={m.id} options={SWORD_SKILL_WEIGHTS} labels={t.weightOpts} value={w} disabled={off}
                onChange={(v) => setWeight(m.id, v)}
                label={<>{m.nameKo} <span className="tac-share num">{share > 0 ? `${share}%` : ''}</span></>}
                sub={<TechniqueLine
                  pattern={weaponType ? PATTERN_NAMES[swordSkillPattern(weaponType, m.id)] : ''}
                  startupMs={m.startupMs} postMs={m.postMotionDelayMs} def={def}
                />}
              />
            );
          })
        )}
        {!off && !chain && moves.length > 0 && totalWeight === 0 && <StatusLine tone="caution">{t.allNever}</StatusLine>}
        {proficiency !== null && upcoming.length > 0 && (
          <p className="tac-upcoming">
            <span className="tac-upcoming-label">{d.upcoming}</span>
            {upcoming.map((s) => d.upcomingItem(s.nameKo, s.unlockAt)).join(' · ')}
          </p>
        )}
        {weaponType && <p className="tac-now num">{t.basicLine(basicMixLabel(weaponType))}</p>}
        <Why>
          {chain && d.chainWhy.map((line) => <p key={line}>{line}</p>)}
          <p>{t.barLegend}</p>
          <p>{t.timingHint}</p>
          <p>{t.exactOn}</p>
        </Why>
      </Group>
      {weapon && (
        <Group title={`${ko.kit.style} · ${ko.kit.position}`}>
          <KitCards
            label={ko.kit.style} lead={ko.kit.styleLead} value={styleFor(weapon, policy.style, role).id}
            onChange={(id) => onChange({ ...policy, style: id })}
            items={stylesFor(weapon).map((s) => ({ id: s.id, title: s.nameKo, fit: s.fit, tag: ko.kit.fit[s.fit], lines: styleLines(s) }))}
          />
          <KitCards
            label={ko.kit.position} lead={ko.kit.positionLead} value={positionFor(policy.position, role ?? undefined).id}
            onChange={(id) => onChange({ ...policy, position: id as PositionId })}
            items={[...POSITIONS].sort((a, b) => a.order - b.order).map((p) => ({
              id: p.id, title: p.nameKo, fit: p.solo ? 'both' : 'team', tag: p.solo ? ko.kit.soloOk : ko.kit.partyOnly, lines: positionLines(p),
            }))}
          />
        </Group>
      )}
      <Group title={d.party}>
        <ChoiceRow label={d.switchLabel} options={SWITCH_MODES} labels={d.switchOpts} value={switchMode} onChange={(v) => onChange({ ...policy, switch: v })} />
        <Now>{d.switchShort[switchMode]}</Now>
        <p className="tac-now">{d.regenHint}</p>
        <ChoiceRow label={d.tempoLabel} options={['disciplined', 'efficient'] as const} labels={d.tempo}
          value={policy.tempo ?? 'efficient'} onChange={(tempo) => onChange({ ...policy, tempo })} />
        <Now>{d.tempoHint[policy.tempo ?? 'efficient']}</Now>
        <ChoiceRow label={d.interrupt} sub={d.interruptHint} options={['auto','on','off'] as const}
          labels={{auto:'특성 자동',on:'사용',off:'사용 안 함'}} value={policy.interrupt===undefined?'auto':policy.interrupt?'on':'off'}
          onChange={v=>onChange({...policy,interrupt:v==='auto'?undefined:v==='on'})} />
        {party}
        <Why>
          <ul className="tac-explain-list">{d.switchWhy.map((line) => <li key={line}>{line}</li>)}</ul>
          <p>{d.noParty}</p>
        </Why>
      </Group>
      {footer}
    </div>
  );
}

/** A starting build: first technique, a basic attack, then a second technique (or another basic attack). */
function defaultChain(moves: readonly { id: string }[]): string[] {
  const [a, b] = moves;
  return a ? [a.id, CHAIN_BASIC, b?.id ?? CHAIN_BASIC] : [CHAIN_BASIC];
}
