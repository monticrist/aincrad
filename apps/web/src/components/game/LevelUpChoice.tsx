import { ko, type AttributeKey, type Attributes, type PendingChoiceView } from '@aincrad/shared';
import { Button } from '../ui/Button.tsx';

/** Pick exactly one of three persisted growth packages (Slay-the-Spire-style reward pick). */
export function LevelUpChoice({ choice, attributes, onChoose, busyIndex, blockedReason }: {
  choice: PendingChoiceView;
  attributes: Attributes;
  onChoose: (index: number) => void;
  busyIndex: number | null;
  blockedReason?: string | null;
}) {
  return (
    <div className="levelup">
      <p className="levelup-for title-face">{ko.levelUp.forLevel(choice.level)}</p>
      <ol className="levelup-options">
        {choice.options.map((opt, i) => (
          <li key={i} className="levelup-option">
            <h3>{ko.archetypes[opt.archetype]}</h3>
            <ul className="levelup-deltas">
              {(Object.entries(opt.deltas) as [AttributeKey, number][])
                .sort((a, b) => b[1] - a[1])
                .map(([k, v]) => (
                  <li key={k}>
                    <span>{ko.attributes[k]}</span>
                    <span className="num">
                      <span className="faint">{attributes[k]} → </span>
                      <strong>{attributes[k] + v}</strong>
                      <span className="levelup-plus"> +{v}</span>
                    </span>
                  </li>
                ))}
            </ul>
            <Button
              kind="primary"
              size="sm"
              onClick={() => onChoose(i)}
              busy={busyIndex === i}
              disabled={busyIndex !== null}
              disabledReason={blockedReason ?? null}
            >
              {ko.levelUp.choose}
            </Button>
          </li>
        ))}
      </ol>
    </div>
  );
}
