import { useState } from 'react';
import { LogOut } from 'lucide-react';
import { ko } from '@aincrad/shared';
import { api } from '../../api/client.ts';
import { useGame } from '../../api/GameContext.tsx';
import { Button } from '../ui/Button.tsx';

/** The way out where there is no menu: whoever came in by the wrong door has to be able to leave before they make or lose anything. */
export function LogoutButton() {
  const { refreshMe } = useGame();
  const [busy, setBusy] = useState(false);
  const leave = async () => {
    setBusy(true);
    await api.logout().catch(() => undefined);
    await refreshMe();
    setBusy(false);
  };
  return <Button kind="quiet" size="sm" busy={busy} icon={<LogOut aria-hidden="true" strokeWidth={1.75} />} onClick={() => void leave()}>{ko.nav.logout}</Button>;
}
