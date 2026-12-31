import { ko, type DeathView } from '@aincrad/shared';
import { Link } from 'react-router';
import { getSkill } from '@aincrad/game-data/public';
import { duration, fmt } from '../../lib/format.ts';
import { LifeStory } from './LifeStory.tsx';

const R = ko.death.raid;

/** Death record: what died with the character (잃은 것) vs what the account keeps (남은 것), and before both what it did in its time. */
export function DeathSummary({ d }: { d: DeathView }) {
  return (
    <div className="death">
      <div className="death-head">
        <p className="death-name title-face">{ko.death.epitaph(d.characterName, d.level)}</p>
        <dl className="facts">
          <div><dt>{ko.death.cause}</dt><dd>{ko.death.causeLine(d.cause.monsterName, d.cause.abilityName, d.cause.damage, Math.ceil(d.cause.hpBefore))}</dd></div>
          {d.areaName && <div><dt>{ko.death.where}</dt><dd>{d.areaName}</dd></div>}
          {d.raid && <div><dt>{R.label}</dt><dd>{d.raid.won ? R.won(d.raid.floor) : R.lost(d.raid.floor, d.raid.bossLeft)} <Link to={`/battle/${d.raid.battleId}`}>{R.report}</Link></dd></div>}
          <div><dt>{ko.death.lived}</dt><dd className="num">{duration(d.livedMs)}</dd></div>
        </dl>
        {d.saidKo && <figure className="death-said"><figcaption>{ko.death.said}</figcaption><blockquote className="title-face">{d.saidKo.startsWith('(') ? d.saidKo : <q>{d.saidKo}</q>}</blockquote></figure>}
      </div>
      <LifeStory of={d.life} name={d.characterName} />
      <div className="death-split">
        <section className="death-col" data-kind="lost" aria-labelledby="death-lost">
          <h2 id="death-lost">{ko.death.lost}</h2>
          <p className="faint">{ko.death.lostNote}</p>
          <ul>
            <li>{ko.death.level(d.lost.level)} · {ko.death.attrTotal(d.lost.attributeTotal)}</li>
            <li>{ko.familiarity.lost}</li>
            <li>{ko.death.col(d.lost.col)}</li>
            {d.lost.skills.length > 0 && (
              <li>{ko.death.skills}: {d.lost.skills.map((s) => `${getSkill(s.skillId)?.nameKo ?? s.skillId} ${s.proficiency.toFixed(1)}`).join(' · ')}</li>
            )}
            {d.lost.items.length > 0 && (
              <li>{ko.death.items}: {d.lost.items.map((i) => (i.quantity > 1 ? `${i.nameKo} ×${fmt(i.quantity)}` : i.nameKo)).join(' · ')}</li>
            )}
          </ul>
        </section>
        <section className="death-col" data-kind="retained" aria-labelledby="death-kept">
          <h2 id="death-kept">{ko.death.retained}</h2>
          <p className="faint">{ko.death.retainedNote}</p>
          <ul>
            <li>{ko.death.fragments(d.retained.fragments)}</li>
            <li>{ko.death.tactics(d.retained.tactics)}</li>
          </ul>
        </section>
      </div>
      {d.finalLog.length > 0 && (
        <details className="death-log">
          <summary>{ko.death.finalLog}</summary>
          <ol>{d.finalLog.slice(-12).map((line, i) => <li key={i}>{line}</li>)}</ol>
        </details>
      )}
    </div>
  );
}
