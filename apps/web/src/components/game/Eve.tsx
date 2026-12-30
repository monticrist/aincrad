import { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { ko, type CharacterView, type RaidEveView } from '@aincrad/shared';
import { Button } from '../ui/Button.tsx';
import { MoreButton, useFew } from '../ui/MoreList.tsx';
import { Plate } from '../ui/Plate.tsx';
import { useWide } from '../../lib/view.ts';
import { EveStage } from './EveStage.tsx';
import { equippedLook } from './hunterRig.ts';

const E = ko.raid.eve;

/** Something somebody said, with who it was. What is done without a word stands as it is, not in quotation marks. `on`: the same one goes on speaking. */
export function Said({ by, me, note, on, children }: { by: string; me?: boolean; note?: string; on?: boolean; children: string }) {
  return (
    <li className="eve-said" data-me={me ? '' : undefined} data-on={on ? '' : undefined}>
      <b>{by}</b>{note && <span className="faint">{note}</span>}{children.startsWith('(') ? <span className="muted">{children}</span> : <q>{children}</q>}
    </li>
  );
}

/** What they had said, in the report of the fight: in one column its first few, until one asks for the rest. */
export function SaidList({ items }: { items: { id: string; by: string; lost: boolean; text: string }[] }) {
  const of = useFew(items.length, 6);
  return <>
    <ul className="br-said">{(of.cut ? items.slice(0, of.few) : items).map((s) => <Said key={s.id} by={s.by} note={s.lost ? E.lost : undefined}>{s.text}</Said>)}</ul>
    <MoreButton of={of}>{ko.common.more(items.length - of.few)}</MoreButton>
  </>;
}

/**
 * The night before a raid sets out (A71). One sits by one's own fire, can walk along to those of the other parties and hear what is
 * said there, and leaves a line of one's own. None of it changes the fight, and it says so nowhere: there is nothing to weigh up.
 * In one column the lines to choose from unfold under one's own name, so that the others are heard first.
 */
export function Eve({ eve, c, busy, onSay }: { eve: RaidEveView; c: CharacterView; busy: boolean; onSay: (line: string | null) => void }) {
  const wide = useWide();
  const [at, setAt] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const place = useRef<HTMLDivElement>(null);
  const own = Math.max(0, eve.fires.findIndex((f) => f.isMine));
  const here = eve.fires.findIndex((f) => f.id === at), i = here < 0 ? own : here, fire = eve.fires[i]!, n = eve.fires.length;
  const walk = (by: number) => { setAt(eve.fires[(i + by + n) % n]!.id); setChoosing(false); };
  const people = eve.fires.reduce((sum, f) => sum + f.people.length, 0);
  const others = fire.people.filter((p) => !p.isMe), said = others.filter((p) => p.saidKo);
  const quiet = others.filter((p) => !p.saidKo && p.nameKo !== fire.word?.who).map((p) => p.nameKo);
  const mine = eve.lines.find((l) => l.id === eve.mine)?.textKo ?? fire.people.find((p) => p.isMe)?.saidKo;
  const say = (id: string) => {
    setAt(null);
    setChoosing(false);
    onSay(eve.mine === id ? null : id);
    // where the lines stood they are folded away: stay with one's own name
    if (choosing) requestAnimationFrame(() => {
      place.current?.scrollIntoView({ block: 'center' });
      place.current?.querySelector('button')?.focus({ preventScroll: true });
    });
  };
  const lines = (
    <div className="eve-lines" id="raid-words">
      {eve.lines.map((l) => (
        <button key={l.id} type="button" className="chip-btn" aria-pressed={eve.mine === l.id} disabled={busy} onClick={() => say(l.id)}>{l.textKo}</button>
      ))}
    </div>
  );
  return (
    <Plate id="raid-eve" title={E.title} headingLevel="h1" meta={<span className="num">{E.count(n, people)}</span>} flush>
      <div className="eve">
        <div className="eve-scene">
          <EveStage outfit={equippedLook(c)} people={fire.people.map((p) => ({ name: p.nameKo, me: p.isMe }))} others={eve.fires.filter((f) => f !== fire).map((f) => f.people.length)}
            label={E.scene(fire.name, fire.people.length, n - 1)} />
          <div className="eve-walk">
            {n > 1 && <Button kind="quiet" size="sm" aria-label={E.before} icon={<ChevronLeft aria-hidden="true" strokeWidth={1.75} />} onClick={() => walk(-1)} />}
            <h2>{fire.name} {fire.isMine ? <span className="chip">{E.own}</span> : <span className="num faint">{E.which(i + 1, n)}</span>}</h2>
            {n > 1 && <Button kind="quiet" size="sm" aria-label={E.after} icon={<ChevronRight aria-hidden="true" strokeWidth={1.75} />} onClick={() => walk(1)} />}
          </div>
        </div>
        <section className="eve-talk" aria-label={fire.name} aria-live="polite">
          {fire.isMine && (
            <div className="eve-own" ref={place}>
              {mine ? <ul><Said by={c.name} me>{mine}</Said></ul> : wide && <p className="eve-said" data-me=""><b>{c.name}</b><span className="faint">{E.unsaid}</span></p>}
              {!wide && <Button kind={mine || choosing ? 'quiet' : 'primary'} size={mine ? 'sm' : 'md'} aria-expanded={choosing} onClick={() => setChoosing(!choosing)}>{choosing ? ko.common.close : mine ? E.change : E.say}</Button>}
              {!wide && choosing && <>{lines}<p className="faint">{E.note}</p></>}
            </div>
          )}
          <ul>
            {fire.word && <Said by={fire.word.who}>{fire.word.textKo}</Said>}
            {said.map((p) => <Said key={p.nameKo} by={p.nameKo}>{p.saidKo!}</Said>)}
            {quiet.length > 0 && <li className="faint">{(fire.company ? E.along : E.quiet)(quiet)}</li>}
          </ul>
          {fire.isMine && eve.missing.length > 0 && (
            <>
              <h3>{E.missing}</h3>
              <ul>{eve.missing.map((m) => (m.saidKo ? <Said key={m.name} by={m.name}>{m.saidKo}</Said> : <li key={m.name} className="eve-said"><b>{m.name}</b><span className="faint">{E.wordless}</span></li>))}</ul>
            </>
          )}
        </section>
        {wide && (
          <section className="eve-say" aria-labelledby="raid-words-title">
            <h2 id="raid-words-title">{E.say}</h2>
            {lines}
            <p className="faint">{E.note}</p>
          </section>
        )}
      </div>
    </Plate>
  );
}
