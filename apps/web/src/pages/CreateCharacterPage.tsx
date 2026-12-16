import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  CHARACTER_NAME_RE, FEATURES, STATUS_DEFINITIONS, ko, type OriginView, type WeaponFitView, type WeaponType,
} from '@aincrad/shared';
import { WEAPON_SKILLS, getSkill } from '@aincrad/game-data/public';
import { useGame } from '../api/GameContext.tsx';
import { api, ApiFailure } from '../api/client.ts';
import { Button } from '../components/ui/Button.tsx';
import { Plate } from '../components/ui/Plate.tsx';
import { StatusLine } from '../components/ui/StatusLine.tsx';
import { Skeleton } from '../components/ui/EmptyState.tsx';
import { WeaponGlyph } from '../components/game/WeaponGlyph.tsx';
import { AttributeTable } from '../components/game/AttributeTable.tsx';

const C = ko.create;
const seconds = (ms: number) => (ms / 1000).toFixed(2).replace(/0$/, '');

/** Server-provided reasons rendered as Korean sentences; the client adds no judgement of its own. */
function reasonText(r: WeaponFitView['reasons'][number]): string {
  if (r.kind === 'tempo') return C.tempo(r.pct ?? 0);
  const phrase = C.trait[r.trait!][r.sign === 1 ? 0 : 1];
  return C.featureReason(FEATURES[r.feature!].name, phrase, r.sign === 1);
}

function WeaponOption({ fit, checked, onPick }: { fit: WeaponFitView; checked: boolean; onPick: (w: WeaponType) => void }) {
  const w = fit.weapon;
  const skillName = getSkill(WEAPON_SKILLS[w].id)?.swordSkills.find((s) => s.id === fit.early.skillId)?.nameKo ?? '';
  return (
    <label className="weapon-opt" data-on={checked ? '' : undefined}>
      <input type="radio" name="weapon" value={w} checked={checked} onChange={() => onPick(w)} />
      <WeaponGlyph weapon={w} />
      <span className="weapon-text">
        <span className="weapon-head">
          <strong>{ko.weapons[w]}</strong>
          <span className="fit-band" data-band={fit.band}>{C.bands[fit.band]}</span>
        </span>
        <span className="faint">{ko.mastery.startingSkill(WEAPON_SKILLS[w].nameKo, skillName)}</span>
        <span className="muted">{ko.weaponBlurb[w]}</span>
        <span className="faint">{C.early(seconds(fit.early.intervalMs), seconds(fit.early.skillMs), fit.early.atk)}</span>
        <span className="fit-axes faint">
          {C.mechanical} {C.bands[fit.mechanical.band]} · {C.behavioural} {C.bands[fit.behavioural.band]}
        </span>
        {fit.reasons.length > 0
          ? <ul className="fit-reasons">{fit.reasons.map((r, i) => <li key={i}>{reasonText(r)}</li>)}</ul>
          : <span className="muted">{C.noReason}</span>}
      </span>
    </label>
  );
}

export function CreateCharacterPage() {
  const { mutate } = useGame();
  const [origin, setOrigin] = useState<OriginView | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [name, setName] = useState('');
  const [weapon, setWeapon] = useState<WeaponType | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valid = CHARACTER_NAME_RE.test(name.trim());

  const load = useCallback(async () => {
    setLoadFailed(false);
    try {
      const o = await api.origin();
      setOrigin(o);
      setWeapon((w) => w ?? o.recommendations[0]!.weapon);
    } catch (e) {
      setLoadFailed(!(e instanceof ApiFailure && e.code === 'living_character_exists'));
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!valid || !weapon) return;
    setBusy(true);
    setError(null);
    const err = await mutate(() => api.createCharacter(name.trim(), weapon));
    setBusy(false);
    if (err) setError((ko.errors as Record<string, string>)[err] ?? ko.errors.generic);
  };

  return (
    <div className="create">
      <Plate title={C.title} headingLevel="h1">
        <form className="create-form" onSubmit={submit} noValidate>
          <StatusLine tone="danger">{C.lead}</StatusLine>
          {loadFailed && (
            <div className="create-section">
              <StatusLine tone="danger" role="alert">{C.loadError}</StatusLine>
              <div><Button type="button" onClick={() => void load()}>{C.retry}</Button></div>
            </div>
          )}
          {!origin && !loadFailed && <Skeleton rows={6} />}
          {origin && (
            <>
              <section className="create-section" aria-labelledby="origin-title">
                <h2 id="origin-title" className="create-h">{C.originTitle}</h2>
                <p className="muted">{C.originLead}</p>
                <div className="origin-sw">
                  <div>
                    <h3 className="create-h3">{C.strengths}</h3>
                    <p>{origin.strengths.map((s) => STATUS_DEFINITIONS[s].name).join(' · ')}</p>
                  </div>
                  <div>
                    <h3 className="create-h3">{C.weaknesses}</h3>
                    <p>{origin.weaknesses.map((s) => STATUS_DEFINITIONS[s].name).join(' · ')}</p>
                  </div>
                </div>
                <AttributeTable attributes={origin.attributes} />
                <p className="faint">{C.experienceNote}</p>
                <StatusLine tone="info">{C.notDestiny}</StatusLine>
              </section>
              <section className="create-section" aria-labelledby="features-title">
                <h2 id="features-title" className="create-h">{C.featuresTitle}</h2>
                <p className="muted">{C.featuresLead}</p>
                <dl className="origin-features">
                  {origin.features.map((f) => (
                    <div key={f}>
                      <dt>{FEATURES[f].name}</dt>
                      <dd className="muted">{FEATURES[f].description}</dd>
                    </div>
                  ))}
                </dl>
              </section>
              <fieldset className="weapon-pick">
                <legend>{C.weapon}</legend>
                <p className="muted weapon-lead">{C.recommendLead}</p>
                {origin.recommendations.map((fit) => (
                  <WeaponOption key={fit.weapon} fit={fit} checked={weapon === fit.weapon} onPick={setWeapon} />
                ))}
              </fieldset>
              <div className="field">
                <label htmlFor="char-name">{C.name}</label>
                <input
                  id="char-name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={16}
                  aria-invalid={name.length > 0 && !valid} aria-describedby="char-name-hint" autoComplete="off"
                />
                <span id="char-name-hint" className="field-hint">{C.nameHint}</span>
              </div>
              <p className="faint">{C.retainedNote}</p>
              {error && <StatusLine tone="danger" role="alert">{error}</StatusLine>}
              <div>
                <Button type="submit" kind="primary" busy={busy} disabled={!valid || !weapon} disabledReason={!valid ? C.nameFirst : undefined}>
                  {C.submit}
                </Button>
              </div>
            </>
          )}
        </form>
      </Plate>
    </div>
  );
}
