import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Dices } from 'lucide-react';
import { CHARACTER_NAME_RE, FEATURES, ko, type AttributeKey, type OriginView, type WeaponFitView, type WeaponType } from '@aincrad/shared';
import { useGame } from '../api/GameContext.tsx';
import { api, ApiFailure } from '../api/client.ts';
import { Button } from '../components/ui/Button.tsx';
import { Plate } from '../components/ui/Plate.tsx';
import { StatusLine } from '../components/ui/StatusLine.tsx';
import { Skeleton } from '../components/ui/EmptyState.tsx';
import { ViewPanel, ViewTabs } from '../components/ui/ViewTabs.tsx';
import { defaultOutfit } from '../components/game/hunterRig.ts';
import { LogoutButton } from '../components/game/LogoutButton.tsx';
import { TrainingStage } from '../components/game/TrainingStage.tsx';
import { WeaponGlyph } from '../components/game/WeaponGlyph.tsx';
import { AttributeTable, StatusMark } from '../components/game/AttributeTable.tsx';
import { StatusHelp, StatusSummary, WeaponGuide } from '../components/game/WeaponGuide.tsx';
import { invite } from '../lib/invite.ts';

const C = ko.create;
const VIEWS = ['self', 'stats', 'weapon'] as const;
type View = (typeof VIEWS)[number];
/** whoever comes in wears what everybody is given */
const OUTFIT = defaultOutfit(0);
const codeOf = (e: unknown) => (e instanceof ApiFailure ? e.code : 'generic');
const messageOf = (code: string) => (ko.errors as Record<string, string>)[code] ?? ko.errors.generic;

function WeaponOption({ fit, checked, onPick }: { fit: WeaponFitView; checked: boolean; onPick: (w: WeaponType) => void }) {
  const w = fit.weapon;
  return (
    <label className="weapon-opt" data-on={checked ? '' : undefined}>
      <input type="radio" name="weapon" value={w} checked={checked} onChange={() => onPick(w)} onClick={() => onPick(w)} />
      <WeaponGlyph weapon={w} size={32} />
      <strong>{ko.weapons[w]}</strong>
      <span className="fit-band" data-band={fit.band}>{C.bands[fit.band]}</span>
    </label>
  );
}

/**
 * Whoever goes in, seen before anything is read of them: they strike at the post with the weapon that is picked, in its first Sword
 * Skill. What they are like, every status and how the weapon fights are one view each beneath it; the weapons and the name stand beside.
 */
export function CreateCharacterPage() {
  const { mutate, refresh } = useGame();
  const [origin, setOrigin] = useState<OriginView | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [name, setName] = useState('');
  const [view, setView] = useState<View>('self');
  /** the weapon the player chose; until then the first recommendation stands in */
  const [picked, setPicked] = useState<WeaponType | null>(null);
  const [busy, setBusy] = useState<'reroll' | 'create' | null>(null);
  const [news, setNews] = useState<{ tone: 'info' | 'danger'; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const valid = CHARACTER_NAME_RE.test(name.trim());
  const weapon = picked ?? origin?.recommendations[0]!.weapon ?? null;
  const fit = origin?.recommendations.find((r) => r.weapon === weapon);
  const marks = useMemo(() => Object.fromEntries(fit?.guide.statuses.map((s) => [s.key, s.core]) ?? []) as Partial<Record<AttributeKey, boolean>>, [fit]);

  const load = useCallback(async () => {
    setLoadFailed(false);
    try {
      setOrigin(await api.origin());
    } catch (e) {
      // a character was made in another window: the game itself knows what to show
      if (codeOf(e) === 'living_character_exists') void refresh();
      else setLoadFailed(true);
    }
  }, [refresh]);
  useEffect(() => { void load(); }, [load]);

  const reroll = async () => {
    if (busy) return; // the button stays enabled, or a keyboard would lose it at every press
    setBusy('reroll');
    setError(null);
    try {
      const next = await api.rerollOrigin();
      const now = next.recommendations[0]!.weapon;
      setOrigin(next);
      setNews({ tone: 'info', text: [C.rerolled, picked ? C.weaponStays(ko.weapons[picked]) : now !== weapon && C.weaponFollows(ko.weapons[now])].filter(Boolean).join(' ') });
    } catch (e) {
      const code = codeOf(e);
      if (code === 'living_character_exists') void refresh();
      setNews({ tone: 'danger', text: messageOf(code) });
    }
    setBusy(null);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!valid || !weapon || !origin || busy) return;
    setBusy('create');
    setError(null);
    const err = await mutate(() => api.createCharacter(name.trim(), weapon, origin.draw, invite()));
    // Drawn anew elsewhere: show what is pending now, and let the player decide again.
    if (err === 'origin_changed') { setPicked(weapon); setNews(null); await load(); }
    setBusy(null);
    if (err) setError(messageOf(err));
  };

  return (
    <div className="create">
      <Plate title={C.title} headingLevel="h1" meta={<LogoutButton />}>
        <form className="create-form" onSubmit={submit} noValidate>
          {loadFailed && (
            <div className="create-section">
              <StatusLine tone="danger" role="alert">{C.loadError}</StatusLine>
              <div><Button onClick={() => void load()}>{C.retry}</Button></div>
            </div>
          )}
          {!origin && !loadFailed && <Skeleton rows={6} />}
          {origin && fit && weapon && (
            <>
              <section className="create-section create-origin" aria-labelledby="origin-title" aria-busy={busy === 'reroll'}>
                <TrainingStage weapon={weapon} technique={fit.early.skillId} outfit={OUTFIT} share={0.3} label={C.scene(ko.weapons[weapon])} />
                <header className="create-head">
                  <div>
                    <h2 id="origin-title" className="create-h">{C.originTitle}</h2>
                    {/* what a draw changed takes the place of the invitation: nothing moves, nothing stands empty */}
                    <p className="create-news" role="status" data-tone={news?.tone}>{news?.text ?? C.originLead}</p>
                  </div>
                  <Button icon={<Dices aria-hidden="true" strokeWidth={1.75} />} disabled={busy === 'create'} onClick={() => void reroll()}>{C.reroll}</Button>
                </header>
                <ViewTabs label={C.originTitle} value={view} onChange={setView} tabs={VIEWS.map((id) => ({ id, label: id === 'weapon' ? C.fight(ko.weapons[weapon]) : C.views[id] }))} />
                <ViewPanel view={view}>
                  {view === 'self' && (
                    <dl className="origin-features" aria-label={C.featuresTitle}>
                      <div><dt>{C.strengths}</dt><dd><StatusSummary ids={origin.strengths} attributes={origin.attributes} /></dd></div>
                      <div><dt>{C.weaknesses}</dt><dd><StatusSummary ids={origin.weaknesses} attributes={origin.attributes} /></dd></div>
                      {origin.features.map((f) => (
                        <div key={f}>
                          <dt>{FEATURES[f].name}</dt>
                          <dd className="muted">{FEATURES[f].description}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                  {view === 'stats' && <>
                    <p className="attr-legend">
                      <span className="muted">{C.marksFor(ko.weapons[weapon])}</span>
                      <span><StatusMark core /> {C.coreMeans}</span>
                      <span><StatusMark core={false} /> {C.helpsMeans}</span>
                    </p>
                    <AttributeTable
                      attributes={origin.attributes} marks={marks}
                      explain={(k) => <StatusHelp attribute={k} attributes={origin.attributes} fits={origin.recommendations} chosen={fit} />}
                    />
                    <p className="faint">{C.notDestiny}</p>
                  </>}
                  {view === 'weapon' && <WeaponGuide fit={fit} attributes={origin.attributes} features={origin.features} />}
                </ViewPanel>
              </section>
              <div className="create-section create-weapon">
                <fieldset className="weapon-pick">
                  <legend>{C.weapon}</legend>
                  <p className="muted weapon-lead">{C.recommendLead}</p>
                  {origin.recommendations.map((f) => (
                    <WeaponOption key={f.weapon} fit={f} checked={weapon === f.weapon} onPick={setPicked} />
                  ))}
                </fieldset>
              </div>
              <div className="create-foot">
                {/* said where one decides on it, and never out of sight */}
                <StatusLine tone="danger">{C.death}</StatusLine>
                <div className="field">
                  <label htmlFor="char-name">{C.name}</label>
                  <input
                    id="char-name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={16}
                    aria-invalid={name.length > 0 && !valid} aria-describedby="char-name-hint" autoComplete="off"
                  />
                  <span id="char-name-hint" className="field-hint">{/\s/.test(name.trim()) ? C.nameSpace : C.nameHint}</span>
                </div>
                <Button type="submit" kind="primary" busy={busy === 'create'} disabled={!valid || busy !== null} disabledReason={!valid ? C.nameFirst : undefined}>
                  {C.submit}
                </Button>
                {error && <StatusLine tone="danger" role="alert">{error}</StatusLine>}
              </div>
            </>
          )}
        </form>
      </Plate>
    </div>
  );
}
