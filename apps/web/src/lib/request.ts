import { useRef } from 'react';

/** Not `crypto.randomUUID`: that exists only on https and localhost, not on a computer reached over the local network. */
const newId = () => [...crypto.getRandomValues(new Uint32Array(4))].map((n) => n.toString(36)).join('-');
/** What does not say whether the server did it: no answer, or one that is not the game's. */
const UNANSWERED = ['network', 'generic'];

/**
 * A name for each press of a button that must not count twice. Pressed again after an answer got lost, the same thing goes by
 * the same name, and the server does it once. `seen` changes with everything heard from the server: whoever has been shown how
 * things stand since then, and presses again, wants it again.
 */
export function useRequest(seen: unknown) {
  const kept = useRef<{ what: string; id: string; seen: unknown } | null>(null);
  return {
    name: (what: string) => {
      if (kept.current?.what !== what || kept.current.seen !== seen) kept.current = { what, id: newId(), seen };
      return kept.current.id;
    },
    /** `error`: what `mutate` came back with */
    done: (error: string | null) => { if (!error || !UNANSWERED.includes(error)) kept.current = null; },
  };
}
