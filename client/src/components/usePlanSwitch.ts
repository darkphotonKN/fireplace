'use client';

import { useCallback, useEffect, useState } from 'react';
import { dayPlanView, type DayPlanView } from '@/lib/dayPlan';

/** The plan switch's last choice, one key across plans (FS-QVWTD R26, S9). */
const VIEW_KEY = 'dayPlanView';

/**
 * The Day plan card's plan switch (FS-QVWTD R26): which plan shows, the
 * choice made this visit, and the last one stored on this browser. The rule
 * itself is `dayPlanView`'s; this keeps its two inputs and their storage.
 */
export function usePlanSwitch(): {
  /** The plan to show for what exists, or null for the unplanned card. */
  viewOf: (plans: {
    generated: boolean;
    custom: boolean;
    building: boolean;
  }) => DayPlanView | null;
  /** A choice on the switch: shown now and stored for next time. */
  pick: (view: DayPlanView) => void;
  /** A new day starts from the default again; the stored choice stays. */
  unpick: () => void;
} {
  const [picked, setPicked] = useState<DayPlanView | null>(null);
  const [stored, setStored] = useState<DayPlanView | null>(null);

  // Loaded in an effect, not the initializer: there is no storage during the
  // server render.
  useEffect(() => {
    try {
      const view = window.localStorage.getItem(VIEW_KEY);
      if (view === 'fireIntelligence' || view === 'myDay') setStored(view);
    } catch {
      // Storage blocked: not remembered.
    }
  }, []);

  const pick = useCallback((view: DayPlanView) => {
    setPicked(view);
    setStored(view);
    try {
      window.localStorage.setItem(VIEW_KEY, view);
    } catch {
      // As above.
    }
  }, []);

  const unpick = useCallback(() => setPicked(null), []);

  const viewOf = useCallback(
    (plans: { generated: boolean; custom: boolean; building: boolean }) =>
      dayPlanView({ ...plans, picked, stored }),
    [picked, stored]
  );

  return { viewOf, pick, unpick };
}
