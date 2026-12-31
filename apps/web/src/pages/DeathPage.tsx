import { useState } from 'react';
import { ko, type DeathView } from '@aincrad/shared';
import { useGame } from '../api/GameContext.tsx';
import { api } from '../api/client.ts';
import { Button } from '../components/ui/Button.tsx';
import { Plate } from '../components/ui/Plate.tsx';
import { StatusLine } from '../components/ui/StatusLine.tsx';
import { LastFight } from '../components/game/AwayScene.tsx';
import { DeathSummary } from '../components/game/DeathSummary.tsx';
import { LogoutButton } from '../components/game/LogoutButton.tsx';

/** Shown once after a permanent death, before a new character can be created. */
export function DeathPage({ death }: { death: DeathView }) {
  const { mutate } = useGame();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="create">
      <Plate title={ko.death.title} headingLevel="h1" tone="danger" meta={<LogoutButton />}>
        {death.scene ? <div className="death-told"><LastFight of={death.characterId} /><DeathSummary d={death} /></div> : <DeathSummary d={death} />}
        <div className="death-actions">
          <Button
            kind="primary" busy={busy}
            onClick={async () => {
              setBusy(true);
              const err = await mutate(api.acknowledgeDeath);
              setBusy(false);
              if (err) setError((ko.errors as Record<string, string>)[err] ?? ko.errors.generic);
            }}
          >
            {ko.death.acknowledge}
          </Button>
        </div>
        {error && <StatusLine tone="danger" role="alert">{error}</StatusLine>}
      </Plate>
    </div>
  );
}
