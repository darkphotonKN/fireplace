import { useCallback, useEffect, useRef, useState } from 'react';
import { errorCode } from '@/api/client';
import { setPlanLayout } from '@/api/planLayout';
import type { PlanLayout } from '@/lib/planLayout';

/** About how long a change waits for the next before it is sent (R30). */
const DEBOUNCE_MS = 500;

/**
 * Where the layout's saving stands (R30, R31): nothing changed yet (`idle`),
 * a save pending or in flight (`saving`), the last one stored (`saved`), the
 * last one failed (`failed`) or was refused as an invalid layout (`invalid`).
 */
export type LayoutSaveState = 'idle' | 'saving' | 'saved' | 'failed' | 'invalid';

/**
 * Saves the plan page layout behind the user's changes (FS-QMRB1 R30, R31).
 * `change` hands a layout to `apply` at once (the kept copy, optimistic) and
 * PUTs the whole layout about 500 ms after the last change.
 */
export function useLayoutSave(apply: (layout: PlanLayout) => void) {
  const [state, setState] = useState<LayoutSaveState>('idle');
  const pending = useRef<PlanLayout | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const inFlight = useRef(false);
  /** The last layout changed to, what Retry sends again. */
  const latest = useRef<PlanLayout | null>(null);

  // Sends the pending layout now, or, with a PUT in flight, as soon as it
  // settles, so saves never overtake each other and the last change is the
  // one stored.
  const send = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = undefined;
    const body = pending.current;
    if (!body || inFlight.current) return;
    pending.current = null;
    inFlight.current = true;

    const settled = (outcome: LayoutSaveState) => {
      inFlight.current = false;
      if (!pending.current) setState(outcome);
      else if (timer.current === undefined) send();
    };
    setPlanLayout(body).then(
      () => settled('saved'),
      (error: unknown) => {
        console.error('Error saving the plan layout:', error);
        // A refused layout is a client bug; switched on the code (ADR-0004).
        settled(errorCode(error) === 'VALIDATION_FAILED' ? 'invalid' : 'failed');
      },
    );
  }, []);

  const change = useCallback(
    (layout: PlanLayout) => {
      apply(layout);
      latest.current = layout;
      pending.current = layout;
      setState('saving');
      clearTimeout(timer.current);
      timer.current = setTimeout(send, DEBOUNCE_MS);
    },
    [apply, send],
  );

  /** Sends the current layout again after a failure (R31). */
  const retry = useCallback(() => {
    if (!latest.current) return;
    pending.current = latest.current;
    setState('saving');
    send();
  }, [send]);

  // Leaving the plan page sends what is pending (R30).
  useEffect(() => send, [send]);

  /** `flush` sends a pending change now (Done, R29), not after the debounce. */
  return { state, change, flush: send, retry };
}
