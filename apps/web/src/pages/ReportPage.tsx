import { useEffect, useState } from 'react';
import { ko, type ReportView } from '@aincrad/shared';
import { api, ApiFailure } from '../api/client.ts';
import { Button } from '../components/ui/Button.tsx';
import { Skeleton } from '../components/ui/EmptyState.tsx';
import { Plate } from '../components/ui/Plate.tsx';
import { StatusLine } from '../components/ui/StatusLine.tsx';

const R = ko.report;
const hours = (minutes: number) => (minutes < 60 ? R.minutes(minutes) : R.hours(Math.round(minutes / 6) / 10));

/** How many come, how far they get and where they stop: only for whoever runs the game (ADMIN_ACCOUNTS), and it names nobody. */
export function ReportPage() {
  const [view, setView] = useState<ReportView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = () => { setError(null); api.report().then(setView, (e) => setError(e instanceof ApiFailure ? e.code : 'generic')); };
  useEffect(load, []);
  if (!view) {
    return (
      <Plate id="report" title={R.title} headingLevel="h1">
        {error ? <StatusLine tone="danger" role="alert">{(ko.errors as Record<string, string>)[error] ?? ko.errors.generic} <Button size="sm" kind="quiet" onClick={load}>{ko.common.retry}</Button></StatusLine> : <Skeleton rows={6} />}
      </Plate>
    );
  }
  return (
    <div className="page-grid ops-report">
      <Plate id="report" title={R.title} headingLevel="h1" meta={<span className="num">{R.people(view.people)}</span>}>
        <p className="muted">{R.stepsLead}</p>
        <div className="br-table-wrap">
          <table className="br-table num">
            <thead><tr><th scope="col">{R.step}</th><th scope="col">{R.reached}</th><th scope="col">{R.share}</th><th scope="col">{R.stopped}</th></tr></thead>
            <tbody>
              {view.steps.map((s) => (
                <tr key={s.k}><th scope="row">{R.steps[s.k]}</th><td>{s.n}</td><td>{view.people ? `${Math.round((s.n / view.people) * 100)}%` : '–'}</td><td>{s.stopped || '–'}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </Plate>
      <Plate id="report-days" title={R.daysTitle}>
        <div className="br-table-wrap">
          <table className="br-table num">
            <thead><tr>{(['day', 'door', 'links', 'fresh', 'invited', 'players', 'back', 'screen'] as const).map((k) => <th key={k} scope="col">{R.cols[k]}</th>)}</tr></thead>
            <tbody>
              {view.days.map((d) => (
                <tr key={d.day}>
                  <th scope="row"><time dateTime={d.day}>{d.day.slice(5).replace('-', '.')}</time></th>
                  {[d.door, d.links, d.fresh, d.invited, d.players, d.back].map((n, i) => <td key={i}>{n || '–'}</td>)}<td>{d.minutes ? hours(d.minutes) : '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="faint">{R.note}</p>
      </Plate>
    </div>
  );
}
