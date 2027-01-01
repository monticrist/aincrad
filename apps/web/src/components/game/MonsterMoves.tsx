import { Eye, ShieldOff, Swords, Zap, ZapOff } from 'lucide-react';
import { BALANCE } from '@aincrad/game-data/public';
import { isToMeet, ko, type MonsterMoveView, type SwordMasteryView } from '@aincrad/shared';

const M = ko.hunting.moves;
const STATE = { observed: ko.knowledge.state.observed, inferred: ko.knowledge.state.inferred, verified: ko.knowledge.state.verified } as const;

/** Wind-up (caution when long enough to read) then recovery, on the same 2.6 s scale as the technique bars. */
function MoveBar({ m }: { m: MonsterMoveView }) {
  const scale = 2600;
  const fallback = { short: 300, mid: 550, long: 1000 }[m.band];
  const w = (ms: number) => `${Math.min(100, (ms / scale) * 100)}%`;
  return (
    <span className="tech-bar move-bar" aria-hidden="true" data-guess={m.windupMs === null ? '' : undefined}>
      <span data-k="windup" data-long={m.band === 'long' ? '' : undefined} style={{ width: w(m.windupMs ?? fallback) }} />
      {m.recoverMs !== null && <span data-k="post" style={{ width: w(m.recoverMs) }} />}
    </span>
  );
}

/** What to do about one move, from what is known only. */
function advice(m: MonsterMoveView, techniques: SwordMasteryView[]): string[] {
  const out: string[] = [];
  // How it comes stands first: it is what one prepares for (A86).
  if (m.manner) out.push(M.manner[m.manner].advice);
  if (m.breakable === 'yes') {
    if (m.windupMs === null) out.push(M.advice.breakShort);
    else {
      const fit = techniques.filter((x) => x.startupMs + BALANCE.hunting.breakMarginMs < m.windupMs!).map((x) => x.nameKo);
      out.push(fit.length ? M.advice.breakWith(fit.join('」·「')) : M.advice.breakTooSlow);
    }
  } else if (m.breakable === 'no' && m.patternKo) out.push(M.advice.noBreak);
  else if (m.breakable === 'testing') out.push(M.advice.testing);
  // Seen once, a long wind-up tells nothing yet of what it is long for; and there is no stepping aside for those that are to be met.
  if (m.band === 'long' && m.patternKo && m.state !== 'observed' && !isToMeet(m.manner)) out.push(M.advice.readable);
  if (m.recoverMs !== null && m.recoverMs >= 1000) out.push(M.advice.opening);
  if (m.unblockable) out.push(M.advice.unblockable);
  if (out.length === 0) out.push(M.advice.unknown);
  return out;
}

const time = (ms: number | null, m: MonsterMoveView) => (ms === null ? null : M.secs(ms, m.state === 'verified'));

/**
 * Per-move timing table of a sighted monster (A29): attack kind, wind-up, recovery and whether a Sword Skill can break
 * it, with advice derived from the account's knowledge and this character's techniques.
 */
export function MonsterMoves({ moves, techniques }: { moves: MonsterMoveView[]; techniques: SwordMasteryView[] }) {
  if (moves.length === 0) return null;
  return (
    <div className="moves">
      <h4 className="moves-title">{M.title}</h4>
      <ul className="moves-list">
        {moves.map((m) => {
          const windup = time(m.windupMs, m) ?? M.band[m.band];
          const recover = time(m.recoverMs, m) ?? '—';
          return (
            <li key={m.key} className="move" data-state={m.state}>
              <div className="move-head">
                <strong>{m.nameKo}</strong>
                {m.patternKo ? <span className="tech-pattern">{m.patternKo}</span> : <span className="faint">{M.noAttack}</span>}
                <span className="move-state"><Eye aria-hidden="true" strokeWidth={1.75} />{STATE[m.state]}</span>
              </div>
              <div className="move-timing">
                <MoveBar m={m} />
                <span className="sr-only">{M.barAria(m.nameKo, windup, recover)}</span>
                <span className="num" aria-hidden="true">{M.cols.windup} {windup} · {M.cols.recover} {recover}</span>
                <span className="move-break" data-v={m.breakable ?? 'unknown'}>
                  {m.breakable === 'yes' ? <Zap aria-hidden="true" strokeWidth={1.75} /> : <ZapOff aria-hidden="true" strokeWidth={1.75} />}
                  {M.cols.break}: {m.breakable === 'yes' ? M.breakYes : m.breakable === 'no' ? M.breakNo : m.breakable === 'testing' ? M.breakTesting : M.breakUnknown}
                </span>
                {m.unblockable && <span className="move-break" data-v="no"><ShieldOff aria-hidden="true" strokeWidth={1.75} />{M.unblockable}</span>}
                {m.manner && <span className="move-break" data-v="manner"><Swords aria-hidden="true" strokeWidth={1.75} />{M.manner[m.manner].name}</span>}
              </div>
              <ul className="move-advice">{advice(m, techniques).map((a) => <li key={a}>{a}</li>)}</ul>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
