import { useId } from 'react';
import { ko, type SwordMasteryView } from '@aincrad/shared';

const t = ko.mastery;

export function SwordSkillSelect({ mode, skills, value, onChange, basicPattern }: {
  mode: 'train' | 'hunt';
  skills: SwordMasteryView[];
  value: string;
  onChange: (id: string) => void;
  basicPattern?: string;
}) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{t[mode]}</label>
      <select className="select" id={id} value={value} onChange={(e) => onChange(e.target.value)} disabled={skills.length === 0}>
        <option value="">{mode === 'hunt' ? t.auto : [t.basic, basicPattern].filter(Boolean).join(' · ')}</option>
        {skills.map((s) => (
          <option key={s.id} value={s.id}>{s.nameKo} · {s.patternKo} · {t.points(s.rating)}</option>
        ))}
      </select>
    </div>
  );
}
