'use client';

import { useRef, useState } from 'react';
import { ApiError } from '@/api/client';
import type { DayPlanSettings } from '@/api/insights';

/**
 * What the Day plan's cog settings share (FS-02JBZ R116, R117; FS-KK5FT
 * R39, R41): the cog, the settings view it opens, one save of a setting,
 * the queue every change saves through, and the quiet card and failure line
 * the rows sit on. The rows themselves are `DayPlanHours`' and
 * `DayPlanReset`'. Nothing here draws (ADR-0019).
 */

/** How one save of a Day plan setting went. */
export type SettingsSave =
  | { outcome: 'saved'; settings: DayPlanSettings }
  /** A 404: the plan is not reachable, and the section follows R70. */
  | { outcome: 'gone' }
  /** Any other error, already logged. */
  | { outcome: 'failed' };

const NOT_FOUND = 'NOT_FOUND';

/**
 * Runs one save of a setting and says how it went; `what` names it in the
 * log. Never throws.
 */
export async function saveSetting(
  send: () => Promise<DayPlanSettings>,
  what: string
): Promise<SettingsSave> {
  try {
    return { outcome: 'saved', settings: await send() };
  } catch (err) {
    // Switch on the domain code, never on `detail` (ADR-0004).
    if (err instanceof ApiError && err.code === NOT_FOUND) {
      return { outcome: 'gone' };
    }
    console.error(`Failed to save ${what}:`, err);
    return { outcome: 'failed' };
  }
}

/**
 * A cog setting's saves (R117; FS-KK5FT R41): each change is shown at once
 * and saved behind any save still in flight, so requests go one after
 * another and the stored value is the last one made. Only the last change
 * decides how the setting settles: on its value, or, if its save fails, back
 * on the last saved one with `failed` set. A 404 calls `onGone` and drops
 * what is still queued.
 */
export function useSaveQueue<T>({
  send,
  onSaved,
  onGone,
}: {
  send: (value: T) => Promise<SettingsSave>;
  onSaved: (settings: DayPlanSettings) => void;
  onGone: () => void;
}) {
  // The value being saved; `null` while nothing is in flight.
  const [draft, setDraft] = useState<{ value: T } | null>(null);
  const [failed, setFailed] = useState(false);
  const chainRef = useRef<Promise<void>>(Promise.resolve());
  const pressRef = useRef(0);
  // Bumped by a 404: a change queued before it belongs to a plan that's gone.
  const epochRef = useRef(0);

  const save = (value: T) => {
    const press = ++pressRef.current;
    const epoch = epochRef.current;
    const latest = () => press === pressRef.current;
    setDraft({ value });
    setFailed(false);
    chainRef.current = chainRef.current.then(async () => {
      if (epoch !== epochRef.current) return;
      const result = await send(value);
      if (result.outcome === 'gone') {
        epochRef.current++;
        setDraft(null);
        onGone();
        return;
      }
      if (result.outcome === 'saved') onSaved(result.settings);
      // A later change is queued behind this one and will decide.
      if (!latest()) return;
      setDraft(null);
      setFailed(result.outcome === 'failed');
    });
  };

  return {
    /** The value being saved, or null when nothing is in flight. */
    draft,
    failed,
    save,
    clearFailed: () => setFailed(false),
  };
}

/** The card surface the not-planned states and the settings row share. */
export const QUIET_CARD =
  'rounded-xl bg-foreground/[0.04] px-4 py-4 backdrop-blur-sm';

/**
 * The Day plan's settings button (R116): the Items card's cog, glyph and
 * all, on tokens.
 */
export function SettingsCog({ onOpen }: { onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label="Day plan settings"
      title="Settings"
      className="rounded-full p-1.5 text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 20 20"
        fill="currentColor"
        aria-hidden
        className="h-4 w-4"
      >
        <path
          fillRule="evenodd"
          d="M11.49 3.17c-.38-1.56-2.6-1.56-2.98 0a1.532 1.532 0 01-2.286.948c-1.372-.836-2.942.734-2.106 2.106.54.886.061 2.042-.947 2.287-1.561.379-1.561 2.6 0 2.978a1.532 1.532 0 01.947 2.287c-.836 1.372.734 2.942 2.106 2.106a1.532 1.532 0 012.287.947c.379 1.561 2.6 1.561 2.978 0a1.533 1.533 0 012.287-.947c1.372.836 2.942-.734 2.106-2.106a1.533 1.533 0 01.947-2.287c1.561-.379 1.561-2.6 0-2.978a1.532 1.532 0 01-.947-2.287c.836-1.372-.734-2.942-2.106-2.106a1.532 1.532 0 01-2.287-.947zM10 13a3 3 0 100-6 3 3 0 000 6z"
          clipRule="evenodd"
        />
      </svg>
    </button>
  );
}

/**
 * The cog's settings view (R116; FS-KK5FT R39): "Back to day plan" over the
 * rows the cog it was opened from holds. Nothing here draws (ADR-0019).
 */
export function SettingsView({
  onBack,
  children,
}: {
  onBack: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-4 animate-in fade-in-0 slide-in-from-top-1 duration-200 motion-reduce:slide-in-from-top-0">
      <button
        type="button"
        onClick={onBack}
        className="flex items-center gap-1 text-base text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:text-foreground"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 20 20"
          fill="currentColor"
          aria-hidden
          className="h-4 w-4"
        >
          <path
            fillRule="evenodd"
            d="M9.707 14.707a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414l4-4a1 1 0 011.414 1.414L7.414 9H15a1 1 0 110 2H7.414l2.293 2.293a1 1 0 010 1.414z"
            clipRule="evenodd"
          />
        </svg>
        Back to day plan
      </button>
      {children}
    </div>
  );
}

/** A setting's failed save, said quietly (R117; FS-KK5FT R41). */
export function SaveFailed() {
  return (
    <p aria-live="polite" className="text-sm text-foreground/50">
      Couldn&apos;t save. Try again.
    </p>
  );
}
