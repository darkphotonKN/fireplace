'use client';

import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * The Day plan card header's switches: a pill of pressed-state buttons, like
 * the Items card's view toggle, so the choice on screen shows at a glance.
 * The plan switch (FS-QVWTD R26) and the List | Focus switch (FS-BQ6GA R40)
 * are both this.
 */
export function PillSwitch<V extends string>({
  label,
  options,
  value,
  onPick,
}: {
  /** The group's accessible name. */
  label: string;
  options: readonly (readonly [V, ReactNode])[];
  value: V;
  onPick: (value: V) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex items-center gap-0.5 rounded-full border border-foreground/10 p-0.5"
    >
      {options.map(([option, text]) => (
        <button
          key={option}
          type="button"
          onClick={() => onPick(option)}
          aria-pressed={value === option}
          className={cn(
            'rounded-full px-2.5 py-0.5 text-sm outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-primary/40 motion-reduce:transition-none',
            value === option
              ? 'bg-primary/15 text-primary'
              : 'text-foreground/50 hover:text-primary'
          )}
        >
          {text}
        </button>
      ))}
    </div>
  );
}
