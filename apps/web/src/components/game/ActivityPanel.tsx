import { useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { Pause, Play, Swords } from 'lucide-react';
import { ko, WEAPON_TYPES, type ActivityView, type CharacterView, type WeaponType } from '@aincrad/shared';
import { activeSkill, RECIPES, BALANCE, getSkill, getSwordSkill, weaponSkillFor } from '@aincrad/game-data/public';
import { useGame } from '../../api/GameContext.tsx';
import { api } from '../../api/client.ts';
import { duration, fmt } from '../../lib/format.ts';
import { useWide } from '../../lib/view.ts';
import { Button } from '../ui/Button.tsx';
import { RiskBadge } from '../ui/RiskBadge.tsx';
import { StatusLine } from '../ui/StatusLine.tsx';
import { HuntStatus, Recall, SkipTime, useOrder } from './HuntStatus.tsx';
import { equippedLook } from './hunterRig.ts';
import { HuntingStage } from './HuntingStage.tsx';
import { Folds } from '../ui/Folds.tsx';
import { Staying } from './Staying.tsx';
import { SwordSkillSelect } from './SwordSkillSelect.tsx';
import { Striking } from './Rock.tsx';
import { TrainingStage } from './TrainingStage.tsx';

const TRAIN = 'train';

/** What the character does right now, short enough for the overview: a hunt is watched and led on the hunting page. */
export function ActivityPanel({ c }: { c: CharacterView }) {
  const a = c.activity, trained = useRef(false);
  if (a) trained.current = a.type === 'training' && !a.strike && !a.work;
  if (!a) return <Idle c={c} training={trained.current} />;
  if (a.type === 'hunting') return <Hunt c={c} a={a} />;
  return a.strike ? <Striking c={c} a={a} s={a.strike} /> : a.work ? <Working a={a} work={a.work} /> : <Training c={c} a={a} />;
}

function Hunt({ c, a }: { c: CharacterView; a: ActivityView }) {
  const wide = useWide();
  return (
    <div className="activity" data-state="hunting">
      <HuntStatus c={c} a={a} glance={!wide} />
      {a.stage && <HuntingStage glance outfit={equippedLook(c)} key={a.startedAt} companions={a.companions} hp={c.hp} maxHp={c.maxHp} stage={a.stage} areaName={a.locationNameKo ?? ''} phase={a.phase ?? 'hunting'} trip={a.walk?.kind === 'trip'} />}
      <div className="activity-actions">
        <Recall a={a} glance={!wide} />
        <SkipTime minutes={[1, 60]} />
      </div>
    </div>
  );
}

/** At rest: the room one stays in and the way out of it. Training stands folded under it, open for whoever has just trained or was sent here to. */
function Idle({ c, training }: { c: CharacterView; training: boolean }) {
  const { busy, error, run } = useOrder();
  const trainable = c.skills.filter((s) => activeSkill(s) && getSkill(s.skillId)?.kind === 'weapon');
  const { state } = useLocation();
  const preset = trainable.find((s) => s.skillId === state?.training?.skillId &&
    s.swordMastery.some((move) => move.id === state.training.moveId));
  const equipped = c.inventory.find((i) => i.equippedSlot === 'weapon');
  const [chosenSkill, setChosenSkill] = useState(preset?.skillId ?? (equipped?.weapon && weaponSkillFor(equipped.weapon.type)));
  const skill = trainable.find((s) => s.skillId === chosenSkill) ?? trainable[0];
  const skillId = skill?.skillId ?? '';
  const weapon = getSkill(skillId)?.weapon;
  const [chosenMove, setChosenMove] = useState<string>(preset ? state.training.moveId : '');
  const move = skill?.swordMastery.find((s) => s.id === chosenMove);
  const [opponent, setOpponent] = useState<WeaponType | ''>('');
  const { trainingPatterns } = c.familiarity;
  const [open, setOpen] = useState(training || Boolean(preset));
  return (
    <div className="activity" data-state="idle">
      <Staying c={c} />
      <p className="activity-alt">
        <Link className="btn" data-kind="primary" data-size="md" to="/hunting"><Swords aria-hidden="true" strokeWidth={1.75} />{ko.activity.goHunting}</Link>
        <span className="muted">{ko.activity.goHuntingHint}</span>
      </p>
      <Folds open={open ? TRAIN : null} onOpen={(id) => setOpen(id !== null)} items={[{
        id: TRAIN, title: ko.activity.trainHere, now: [getSkill(skillId)?.nameKo, move?.nameKo ?? ko.mastery.basic].filter(Boolean).join(' · '), body: (
      <section className="activity-train" aria-label={ko.activity.trainHere}>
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
            icon={<Play aria-hidden="true" strokeWidth={1.75} />}
            onClick={() => run('start', () => api.startTraining(skillId, opponent || undefined, move?.id))}
            busy={busy === 'start'}
            disabledReason={trainable.length === 0 ? ko.activity.noSlottedSkill : null}
          >
            {ko.activity.start}
          </Button>
        </div>
        {error && <StatusLine tone="danger" role="alert">{error}</StatusLine>}
        {weapon && skill && <p className="muted num">
          {ko.mastery.skillProgress(ko.weapons[weapon], skill.proficiency, BALANCE.proficiency.max)}
          {move && ` · ${move.nameKo} ${ko.mastery.points(move.rating)} (${ko.mastery.count(fmt(move.uses))})`}
        </p>}
        <p className="faint activity-loc">
          {ko.activity.trainingAt(c.town.nameKo)} · {ko.activity.safeNote(c.town.safeZone)} {ko.familiarity.trainingHint(BALANCE.familiarity.trainingCap)}{' '}
          <Link to="/character#familiarity">{ko.familiarity.view}</Link>
        </p>
      </section>
        ) }]} />
    </div>
  );
}

function Working({ a, work }: { a: ActivityView; work: NonNullable<ActivityView['work']> }) {
  const { now } = useGame();
  const { busy, error, run } = useOrder();
  const recipe = RECIPES.find((r) => r.id === work.recipe);
  if (!recipe) return null;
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
      <Link className="btn" to="/skills#workshop">생활 공방</Link>
    </div>
    {error && <StatusLine tone="danger" role="alert">{error}</StatusLine>}
  </div>;
}

function Training({ c, a }: { c: CharacterView; a: ActivityView }) {
  const { now } = useGame();
  const { busy, error, run } = useOrder();
  const technique = a.swordSkillId ? getSwordSkill(a.swordSkillId) : undefined;
  const weapon = getSkill(a.skillId ?? '')?.weapon;
  const opponent = a.opponentWeapon ?? undefined;
  return (
    <div className="activity" data-state="training">
      {weapon && <TrainingStage weapon={weapon} technique={technique?.id} opponent={opponent} outfit={equippedLook(c)}
        label={ko.activity.trainingScene(technique?.nameKo ?? ko.mastery.basic, opponent && ko.weapons[opponent])} />}
      <div className="training-now">
        <div className="activity-head">
          <p className="activity-title">
            <span className="activity-pulse" aria-hidden="true" />
            {ko.activity.training} · {getSkill(a.skillId ?? '')?.nameKo} · {technique?.nameKo ?? ko.mastery.basic}
          </p>
          <RiskBadge level={a.risk} />
        </div>
        <p className="muted">{ko.activity.trainingAt(c.town.nameKo)} — {ko.activity.safeNote(c.town.safeZone)}</p>
        <div className="familiarity-summary">
          <span>{a.opponentWeapon
            ? ko.familiarity.sparring(`${ko.weapons[a.opponentWeapon]} · ${c.familiarity.trainingPatterns[a.opponentWeapon]}`)
            : ko.familiarity.solo}</span>
          <Link to="/character#familiarity">{ko.familiarity.view}</Link>
        </div>
        <dl className="activity-stats">
          <div><dt>{ko.activity.elapsed}</dt><dd className="num">{duration(now - new Date(a.startedAt).getTime())}</dd></div>
          <div><dt>훈련 횟수</dt><dd className="num">{fmt(a.totals.bouts)}</dd></div>
          <div><dt>경험치</dt><dd className="num">+{fmt(a.totals.xp)}</dd></div>
          <div><dt>{ko.mastery.weaponProficiency}</dt><dd className="num">+{a.totals.proficiency.toFixed(1)}</dd></div>
        </dl>
        {a.xpCapped && <StatusLine tone="info">{ko.activity.xpCapped}</StatusLine>}
      </div>
      <div className="activity-actions">
        <Button icon={<Pause aria-hidden="true" strokeWidth={1.75} />} onClick={() => run('stop', () => api.stopActivity())} busy={busy === 'stop'}>
          {ko.activity.stop}
        </Button>
        <SkipTime minutes={[60]} />
      </div>
      {error && <StatusLine tone="danger" role="alert">{error}</StatusLine>}
    </div>
  );
}
