import { useEffect, useId, useState } from 'react';
import { ArrowRight, Lock } from 'lucide-react';
import { ko, type DirectiveCategoryId, type DirectiveCategoryView, type PresetApplyResult, type PresetsResponse } from '@aincrad/shared';
import { api, ApiFailure } from '../../api/client.ts';
import { Button } from '../ui/Button.tsx';
import { StatusLine } from '../ui/StatusLine.tsx';

const T = ko.preset;
const errText = (code: string) => (ko.errors as Record<string, string>)[code] ?? ko.errors.generic;

/**
 * Named directive sets. Selecting one shows exactly which categories would change (current → preset) and which are
 * not the viewer's to change, before anything is applied. Applying never resets categories the preset leaves equal.
 */
export function DirectivePresets({ directives, lockReasons, applyBlocked, onApply, canSave }: {
  directives: DirectiveCategoryView[];
  lockReasons?: Partial<Record<DirectiveCategoryId, string>>;
  /** why applying is impossible right now, or null */
  applyBlocked: string | null;
  onApply: (presetId: string) => Promise<PresetApplyResult>;
  canSave: boolean;
}) {
  const id = useId();
  const [data, setData] = useState<PresetsResponse | null>(null);
  const [sel, setSel] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger' | 'caution'; text: string } | null>(null);

  useEffect(() => { api.presets().then(setData, () => setData({ presets: [], max: 10 })); }, []);
  const preset = data?.presets.find((p) => p.id === sel) ?? data?.presets[0];
  const diff = preset ? directives.flatMap((d) => {
    const from = d.pending?.directiveId ?? d.active;
    const to = preset.tactics[d.category];
    if (from === to) return [];
    const opt = d.options.find((o) => o.id === to);
    const why = lockReasons?.[d.category] ?? (opt?.locked ? ko.errors.directive_locked : null);
    return [{ category: d.category, label: d.labelKo, from: d.options.find((o) => o.id === from)?.nameKo ?? from, to: opt?.nameKo ?? to, why }];
  }) : [];
  const applicable = diff.filter((x) => !x.why).length;

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    setMsg(null);
    try { await fn(); } catch (e) { setMsg({ tone: 'danger', text: errText(e instanceof ApiFailure ? e.code : 'generic') }); } finally { setBusy(null); }
  };

  if (!data) return null;
  return (
    <div className="preset">
      <p className="muted tac-lead">{T.lead}</p>
      {msg && <StatusLine tone={msg.tone} role={msg.tone === 'danger' ? 'alert' : 'status'}>{msg.text}</StatusLine>}
      {data.presets.length === 0 ? <p className="faint">{T.none}</p> : (
        <>
          <label className="preset-pick">
            <span className="tac-label">{T.choose}</span>
            <select className="input" value={preset?.id ?? ''} onChange={(e) => setSel(e.target.value)} aria-describedby={`${id}-diff`}>
              {data.presets.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <div id={`${id}-diff`} className="preset-diff">
            <span className="tac-label">{T.diff}</span>
            {diff.length === 0 ? <p className="faint">{T.noDiff}</p> : (
              <ul>
                {diff.map((x) => (
                  <li key={x.category} data-blocked={x.why ? '' : undefined}>
                    <span className="preset-cat">{x.label}</span>
                    <span>{x.from}</span>
                    <ArrowRight aria-hidden="true" strokeWidth={1.75} /><span className="sr-only">에서</span>
                    <strong>{x.to}</strong>
                    {x.why && <span className="preset-why"><Lock aria-hidden="true" strokeWidth={1.75} />{x.why}</span>}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="preset-actions">
            <Button size="sm" busy={busy === 'apply'}
              disabledReason={applyBlocked ?? (diff.length === 0 ? T.noDiff : applicable === 0 ? T.noRight : null)}
              onClick={() => void run('apply', async () => {
                const r = await onApply(preset!.id);
                const skipped = r.skipped.map((s) => T.skipped(ko.party.category[s.category], s.reasonKo)).join(' · ');
                setMsg({ tone: r.skipped.length ? 'caution' : 'success', text: `${T.appliedN(r.applied.length)}${skipped ? ` ${skipped}` : ''}` });
              })}>{T.apply}</Button>
            <Button size="sm" kind="quiet" busy={busy === 'del'}
              onClick={() => void run('del', async () => { setData(await api.deletePreset(preset!.id)); setSel(''); setMsg({ tone: 'success', text: T.deleted }); })}>
              {T.delete}
            </Button>
          </div>
        </>
      )}
      {canSave && (
        <form className="preset-save" onSubmit={(e) => {
          e.preventDefault();
          void run('save', async () => { setData(await api.createPreset(name.trim())); setName(''); setMsg({ tone: 'success', text: T.saved }); });
        }}>
          <label><span className="sr-only">{T.name}</span><input className="input" placeholder={T.name} value={name} maxLength={20} onChange={(e) => setName(e.target.value)} /></label>
          <Button size="sm" kind="quiet" type="submit" busy={busy === 'save'}
            disabledReason={!name.trim() ? T.name : data.presets.length >= data.max ? T.limit(data.max) : null}>{T.save}</Button>
        </form>
      )}
    </div>
  );
}
