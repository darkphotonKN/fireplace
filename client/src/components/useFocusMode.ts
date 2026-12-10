'use client';

import { useCallback, useEffect, useState } from 'react';

/** List is the card as it was; Focus serves one to-do at a time (FS-BQ6GA R40–R42). */
export type DayPlanMode = 'list' | 'focus';

/** The last choice, one key across plans and both plan views (FS-BQ6GA S10). */
const MODE_KEY = 'dayPlanMode';

/**
 * The Day plan card's List | Focus switch (FS-BQ6GA R40, C7): on this device
 * only, Focus until List is picked, and independent of the plan switch. With
 * storage blocked it is Focus every visit, and a pick lasts the visit.
 */
export function useFocusMode(): {
  mode: DayPlanMode;
  /** A choice on the switch: shown now and stored for next time. */
  pick: (mode: DayPlanMode) => void;
} {
  const [mode, setMode] = useState<DayPlanMode>('focus');

  // Loaded in an effect, not the initializer: there is no storage during the
  // server render.
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(MODE_KEY);
      if (saved === 'list' || saved === 'focus') setMode(saved);
    } catch {
      // Storage blocked: Focus, not remembered.
    }
  }, []);

  const pick = useCallback((next: DayPlanMode) => {
    setMode(next);
    try {
      window.localStorage.setItem(MODE_KEY, next);
    } catch {
      // As above.
    }
  }, []);

  return { mode, pick };
}
