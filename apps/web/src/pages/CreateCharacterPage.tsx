import { useState, type FormEvent } from 'react';
import { CHARACTER_NAME_RE, WEAPON_TYPES, ko, type AttributeKey, type WeaponType } from '@aincrad/shared';
import { WEAPON_BIAS, WEAPON_SKILLS, getSkill } from '@aincrad/game-data/public';
import { useGame } from '../api/GameContext.tsx';
import { api } from '../api/client.ts';
import { Button } from '../components/ui/Button.tsx';
import { Plate } from '../components/ui/Plate.tsx';
import { StatusLine } from '../components/ui/StatusLine.tsx';
import { WeaponGlyph } from '../components/game/WeaponGlyph.tsx';

export function CreateCharacterPage() {
  const { mutate } = useGame();
  const [name, setName] = useState('');
  const [weapon, setWeapon] = useState<WeaponType>('oneHandedSword');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valid = CHARACTER_NAME_RE.test(name.trim());

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    setBusy(true);
    setError(null);
    const err = await mutate(() => api.createCharacter(name.trim(), weapon));
    setBusy(false);
    if (err) setError((ko.errors as Record<string, string>)[err] ?? ko.errors.generic);
  };

  return (
    <div className="create">
      <Plate title={ko.create.title} headingLevel="h1">
        <form className="create-form" onSubmit={submit} noValidate>
          <StatusLine tone="danger">{ko.create.lead}</StatusLine>
          <div className="field">
            <label htmlFor="char-name">{ko.create.name}</label>
            <input
              id="char-name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={16}
              aria-invalid={name.length > 0 && !valid} aria-describedby="char-name-hint" autoComplete="off"
            />
            <span id="char-name-hint" className="field-hint">{ko.create.nameHint}</span>
          </div>
          <fieldset className="weapon-pick">
            <legend>{ko.create.weapon}</legend>
            {WEAPON_TYPES.map((w) => (
              <label key={w} className="weapon-opt" data-on={weapon === w ? '' : undefined}>
                <input type="radio" name="weapon" value={w} checked={weapon === w} onChange={() => setWeapon(w)} />
                <WeaponGlyph weapon={w} />
                <span className="weapon-text">
                  <strong>{ko.weapons[w]}</strong>
                  <span className="faint">{ko.mastery.startingSkill(WEAPON_SKILLS[w].nameKo, getSkill(WEAPON_SKILLS[w].id)?.swordSkills[0]?.nameKo ?? '')}</span>
                  <span className="muted">{ko.weaponBlurb[w]}</span>
                  <span className="weapon-bias faint">
                    {(Object.entries(WEAPON_BIAS[w]) as [AttributeKey, number][]).map(([k, v]) => `${ko.attributes[k]} +${v}`).join(' · ')}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>
          <p className="faint">{ko.create.retainedNote}</p>
          {error && <StatusLine tone="danger" role="alert">{error}</StatusLine>}
          <div>
            <Button type="submit" kind="primary" busy={busy} disabled={!valid}>{ko.create.submit}</Button>
          </div>
        </form>
      </Plate>
    </div>
  );
}
