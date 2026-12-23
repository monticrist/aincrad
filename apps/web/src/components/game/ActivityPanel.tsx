import { useState } from 'react';
import { Link, useLocation } from 'react-router';
import { Pause, Play, FastForward, Swords, Undo2 } from 'lucide-react';
import { ko, WEAPON_TYPES, type ActivityView, type CharacterView, type TownDistance, type WeaponType } from '@aincrad/shared';
import { activeSkill, RECIPES, BALANCE, getSkill, getSwordSkill, weaponSkillFor } from '@aincrad/game-data/public';
import { breaksAt } from '@aincrad/game-engine/public';
import { useGame } from '../../api/GameContext.tsx';
import { api } from '../../api/client.ts';
import { duration, fieldLabel, fmt, timeLeft, walkMinutes } from '../../lib/format.ts';
import { hpMarks, potionsLeft } from '../../lib/policy.ts';
import { Button } from '../ui/Button.tsx';
import { RiskBadge } from '../ui/RiskBadge.tsx';
import { StatusLine } from '../ui/StatusLine.tsx';
import { HealthBar } from './HealthBar.tsx';
import { HuntReport } from './HuntReport.tsx';
import { equippedLook } from './hunterRig.ts';
import { HuntingStage } from './HuntingStage.tsx';
import { CampStatus } from './Rest.tsx';
import { StressMeter } from './StressMeter.tsx';
import { SwordSkillSelect } from './SwordSkillSelect.tsx';

/**
 * The way home. Without a choice it is the nearest known town, as when low HP turns the hunter round; any other town with a
 * road from here can be named, and a walk that is under way can be sent elsewhere (A44).
 */
function Recall({ a, busy, onGo }: { a: ActivityView; busy: boolean; onGo: (town?: string) => void }) {
  const K = ko.hunting.towns;
  const [pick, setPick] = useState('');
  const heading = a.walk && a.walk.kind !== 'out' ? a.walk.town : null;
  const towns = a.recall.filter((t) => t.id !== heading);
  const town = towns.find((t) => t.id === pick);
  const line = (t: TownDistance) => ko.hunting.walk.town(t.nameKo, walkMinutes(t.bouts));
  return (
    <div className="recall">
      {towns.length > (heading ? 0 : 1) && (
        <label className="recall-to">{heading ? K.other : K.backTo}
          <select className="select" value={town?.id ?? ''} disabled={busy} onChange={(e) => setPick(e.target.value)}>
            <option value="">{heading ? K.keep : K.nearest(line(towns[0]!))}</option>
            {towns.map((t) => <option key={t.id} value={t.id}>{line(t)}</option>)}
          </select>
        </label>
      )}
      <Button
        icon={<Undo2 aria-hidden="true" strokeWidth={1.75} />} busy={busy}
        disabledReason={!heading || town ? null : towns.length ? K.changeWhy : ko.hunting.walk.heading.home}
        onClick={() => { onGo(town?.id); setPick(''); }}
      >
        {heading && towns.length ? K.change : ko.hunting.recall}
      </Button>
    </div>
  );
}

export function ActivityPanel({ c }: { c: CharacterView }) {
  const { mutate, now, me } = useGame();
  const trainable = c.skills.filter((s) => activeSkill(s) && getSkill(s.skillId)?.kind === 'weapon');
  const { state } = useLocation();
  const preset = trainable.find((s) => s.skillId === state?.training?.skillId &&
    s.swordMastery.some((move) => move.id === state.training.moveId));
  const equipped = c.inventory.find((i) => i.equippedSlot === 'weapon');
  const [chosenSkill, setChosenSkill] = useState(c.activity?.skillId ?? preset?.skillId ?? (equipped?.weapon && weaponSkillFor(equipped.weapon.type)));
  const skill = trainable.find((s) => s.skillId === chosenSkill) ?? trainable[0];
  const skillId = skill?.skillId ?? '';
  const weapon = getSkill(skillId)?.weapon;
  const [chosenMove, setChosenMove] = useState<string>(c.activity?.swordSkillId ?? (preset ? state.training.moveId : ''));
  const move = skill?.swordMastery.find((s) => s.id === chosenMove);
  const [opponent, setOpponent] = useState<WeaponType | ''>(c.activity?.opponentWeapon ?? '');
  const { trainingPatterns } = c.familiarity;
  const [busy, setBusy] = useState<'start' | 'stop' | 'dev' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const a = c.activity;

  const run = async (kind: 'start' | 'stop' | 'dev', fn: () => Promise<Awaited<ReturnType<typeof api.dashboard>>>) => {
    setBusy(kind);
    setError(null);
    const err = await mutate(fn);
    setBusy(null);
    if (err) setError((ko.errors as Record<string, string>)[err] ?? ko.errors.generic);
  };

  if (!a) {
    return (
      <div className="activity" data-state="idle">
        <div className="activity-head">
          <p className="activity-title">{ko.activity.none}</p>
          <RiskBadge level={c.town.safeZone ? 'safeZone' : 'low'} />
        </div>
        <p className="muted">{ko.activity.idleHint}</p>
        <div className="activity-start">
          <div className="field">
            <label htmlFor="train-skill">{ko.activity.practiceSkill}</label>
            <select id="train-skill" className="select" value={skillId} onChange={(e) => {
              setChosenSkill(e.target.value);
              setChosenMove('');
            }} disabled={trainable.length === 0}>
              {trainable.map((s) => (
                <option key={s.skillId} value={s.skillId}>{getSkill(s.skillId)?.nameKo}</option>
              ))}
            </select>
          </div>
          <SwordSkillSelect mode="train" skills={skill?.swordMastery ?? []} value={move?.id ?? ''}
            onChange={setChosenMove} basicPattern={weapon && trainingPatterns[weapon]} />
          <div className="field">
            <label htmlFor="train-opponent">{ko.familiarity.opponent}</label>
            <select id="train-opponent" name="opponentWeapon" className="select" value={opponent}
              onChange={(e) => setOpponent(e.target.value as WeaponType | '')}>
              <option value="">{ko.familiarity.solo}</option>
              {WEAPON_TYPES.map((id) => (
                <option key={id} value={id}>{ko.weapons[id]} · {trainingPatterns[id]}</option>
              ))}
            </select>
          </div>
          <Button
            kind="primary"
            icon={<Play aria-hidden="true" strokeWidth={1.75} />}
            onClick={() => run('start', () => api.startTraining(skillId, opponent || undefined, move?.id))}
            busy={busy === 'start'}
            disabledReason={trainable.length === 0 ? ko.activity.noSlottedSkill : null}
          >
            {ko.activity.start}
          </Button>
        </div>
        {weapon && skill && <p className="muted num">
          {ko.mastery.skillProgress(ko.weapons[weapon], skill.proficiency, BALANCE.proficiency.max)}
          {move && ` · ${move.nameKo} ${ko.mastery.points(move.rating)} (${ko.mastery.count(fmt(move.uses))})`}
        </p>}
        <div className="familiarity-summary">
          <span>{ko.familiarity.trainingHint(BALANCE.familiarity.trainingCap)}</span>
          <Link to="/character#familiarity">{ko.familiarity.view}</Link>
        </div>
        <p className="faint activity-loc">{ko.activity.trainingAt(c.town.nameKo)} · {ko.activity.safeNote(c.town.safeZone)}</p>
        <p className="activity-alt"><Swords aria-hidden="true" strokeWidth={1.75} /><Link to="/hunting">{ko.hunting.title} — 사냥터와 안전 정책 정하기</Link></p>
        {error && <StatusLine tone="danger" role="alert">{error}</StatusLine>}
      </div>
    );
  }

  const devButton = me?.devLoginAvailable && (
    <Button kind="quiet" size="sm" icon={<FastForward aria-hidden="true" strokeWidth={1.75} />} onClick={() => run('dev', () => api.devAdvance(60))} busy={busy === 'dev'}>
      개발용: 60분 경과
    </Button>
  );

  if (a.type === 'hunting') {
    const turned = a.phase === 'returning';
    const pct = c.maxHp > 0 ? (c.hp / c.maxHp) * 100 : 0;
    const p = a.policy, potions = potionsLeft(c);
    return (
      <div className="activity" data-state="hunting">
        <div className="activity-head">
          <p className="activity-title">
            <span className="activity-pulse" data-tone={a.risk} aria-hidden="true" />
            {fieldLabel(a)}
          </p>
          <RiskBadge level={a.risk} />
        </div>
        {a.walk && <p className="muted num">
          {ko.hunting.walk.left(timeLeft(a.walk.bouts * BALANCE.hunting.boutSeconds * 1000 - (now - Date.parse(a.checkpointAt))))} · {ko.hunting.walk.then[a.walk.kind]}
        </p>}
        {a.stage && <HuntingStage outfit={equippedLook(c)} key={a.startedAt} companions={a.companions} hp={c.hp} maxHp={c.maxHp} stage={a.stage} areaName={a.locationNameKo ?? ''} phase={a.phase ?? 'hunting'} trip={a.walk?.kind === 'trip'} />}
        {a.camp && <CampStatus camp={a.camp} policy={p} hp={pct / 100} companions={a.companions} />}
        <HealthBar hp={c.hp} maxHp={c.maxHp} thresholds={p ? hpMarks(p, potions) : undefined} />
        {c.stress !== undefined && <StressMeter value={c.stress} breakAt={p && breaksAt(p)} />}
        {p && pct <= p.retreatAt && <StatusLine tone="danger" role="alert">{ko.hunting.belowRetreat}</StatusLine>}
        {p && pct > p.retreatAt && pct <= p.disengageAt && !turned && !a.camp
          && <StatusLine tone="caution">{ko.hunting.belowDisengage[a.walk ? 'town' : p.recoverIn ?? 'field']}</StatusLine>}
        <HuntReport a={a} potions={potions} />
        <div className="activity-actions">
          <Recall a={a} busy={busy === 'stop'} onGo={(town) => run('stop', () => api.stopActivity(town))} />
          {me?.devLoginAvailable && <Button kind="quiet" size="sm" onClick={() => run('dev', () => api.devAdvance(1))} busy={busy === 'dev'}>개발용: 1분 경과</Button>}
          {devButton}
        </div>
        {error && <StatusLine tone="danger" role="alert">{error}</StatusLine>}
      </div>
    );
  }

  const elapsed = now - new Date(a.startedAt).getTime();
  const work = a.work;
  const recipe = RECIPES.find(r => r.id === work?.recipe);
  if (work && recipe) {
    const remaining = (work.count - a.totals.bouts) * recipe.minutes * 60000 - (now - Date.parse(a.checkpointAt));
    return <div className="activity" data-state="running">
      <div className="activity-head">
        <p className="activity-title">{a.locationNameKo} · {recipe.name}</p>
        <RiskBadge level={a.risk} />
      </div>
      <p>{a.totals.bouts} / {work.count}회 · 숙련 +{a.totals.proficiency.toFixed(1)} · {remaining > 0 ? duration(Math.ceil(remaining / 60000) * 60000) + ' 남음' : '정산 중'}</p>
      <p className="muted">중지하면 완성한 만큼만 받습니다.</p>
      <div className="activity-actions">
        <Button onClick={() => run('stop', () => api.stopActivity())} busy={busy === 'stop'}>작업 중지</Button>
        <Link className="btn" to="/skills">생활 공방</Link>
      </div>
      {error && <StatusLine tone="danger" role="alert">{error}</StatusLine>}
    </div>;
  }
  const trainingSkill = getSkill(a.skillId ?? '');
  const technique = a.swordSkillId ? getSwordSkill(a.swordSkillId) : undefined;
  return (
    <div className="activity" data-state="running">
      <div className="activity-head">
        <p className="activity-title">
          <span className="activity-pulse" aria-hidden="true" />
          {ko.activity.training} · {trainingSkill?.nameKo} · {technique?.nameKo ?? ko.mastery.basic}
        </p>
        <RiskBadge level={a.risk} />
      </div>
      <p className="muted">{ko.activity.trainingAt(c.town.nameKo)} — {ko.activity.safeNote(c.town.safeZone)}</p>
      <div className="familiarity-summary">
        <span>{a.opponentWeapon
          ? ko.familiarity.sparring(`${ko.weapons[a.opponentWeapon]} · ${trainingPatterns[a.opponentWeapon]}`)
          : ko.familiarity.solo}</span>
        <Link to="/character#familiarity">{ko.familiarity.view}</Link>
      </div>
      <dl className="activity-stats">
        <div><dt>{ko.activity.elapsed}</dt><dd className="num">{duration(elapsed)}</dd></div>
        <div><dt>훈련 횟수</dt><dd className="num">{fmt(a.totals.bouts)}</dd></div>
        <div><dt>경험치</dt><dd className="num">+{fmt(a.totals.xp)}</dd></div>
        <div><dt>{ko.mastery.weaponProficiency}</dt><dd className="num">+{a.totals.proficiency.toFixed(1)}</dd></div>
      </dl>
      {a.xpCapped && <StatusLine tone="info">{ko.activity.xpCapped}</StatusLine>}
      <div className="activity-actions">
        <Button icon={<Pause aria-hidden="true" strokeWidth={1.75} />} onClick={() => run('stop', () => api.stopActivity())} busy={busy === 'stop'}>
          {ko.activity.stop}
        </Button>
        {devButton}
      </div>
      {error && <StatusLine tone="danger" role="alert">{error}</StatusLine>}
    </div>
  );
}
