/**
 * "The user's set of plans just changed": a plan was created, renamed or
 * deleted. Announced from the API layer's plan mutations, the one place every
 * such change already passes through (the same seam as `markTouchedToday`), so
 * a page never has to remember to tell the shell. The shell's plan list
 * listens and refetches; it outlives every page and would otherwise go stale.
 *
 * In-memory and same-tab only. Another tab, or another user adding you to a
 * plan, still shows on the next load.
 */

type Listener = () => void;

const listeners = new Set<Listener>();

/** Call only after a plan mutation has succeeded. */
export function notifyPlansChanged(): void {
  for (const listener of listeners) listener();
}

/** Subscribe; returns the unsubscribe. */
export function onPlansChanged(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
