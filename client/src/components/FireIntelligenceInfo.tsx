'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Info } from 'lucide-react';
import { FireIntelligence } from '@/components/FireIntelligence';

/**
 * The title card's "i": what FireIntelligence reads from this plan, in plain
 * words. It replaced the focus tooltip once the focus itself moved onto the
 * card.
 *
 * Every line below has to stay true of insights-service. Today the plan's
 * own fields it reads are only the focus and the plan type (dayplan
 * PlanProfile, insights PlanContext); the name and description never reach a
 * prompt, and drawings are dropped. If a prompt starts reading something new,
 * or stops, change this list with it.
 */
const READS: ReadonlyArray<[string, string]> = [
  ['Your focus', 'and what kind of plan this is. It decides what comes first.'],
  ['Your items and milestones', "what's left, what's done, and when things are due."],
  ['Today so far', "what you've already ticked off, and how much time you set aside each day."],
  ['Your notes', 'a short summary of each, when it suggests new items to add.'],
  [
    'Things to revisit',
    'on a learning plan, topics you finished a while back come round again for review.',
  ],
];

export default function FireIntelligenceInfo() {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  // As the settings cog's panel: a press outside closes it, and Escape closes
  // it and hands focus back to the button.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-label="What FireIntelligence looks at"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((o) => !o)}
        className={`rounded-full p-2 transition-colors hover:bg-foreground/10 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
          open ? 'bg-foreground/10 text-foreground' : 'text-muted-foreground'
        }`}
      >
        <Info className="h-4 w-4" strokeWidth={1.75} />
      </button>

      {open && (
        <div
          id={panelId}
          role="dialog"
          aria-labelledby={`${panelId}-title`}
          className="absolute right-0 top-full z-20 mt-2 w-[22rem] max-w-[calc(100vw-2.5rem)] rounded-xl border border-border bg-card p-4 text-left shadow-xl animate-slideIn"
        >
          <h3 id={`${panelId}-title`} className="text-base font-medium">
            What <FireIntelligence /> looks at
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            When you ask for a day plan or suggestions, it reads this plan and nothing else:
          </p>
          <ul className="mt-3 space-y-2.5">
            {READS.map(([what, detail]) => (
              <li key={what} className="flex gap-2.5 text-sm">
                <span aria-hidden className="mt-2 h-1.5 w-1.5 flex-none rounded-full bg-primary" />
                <span>
                  <span className="font-medium text-foreground">{what}</span>{' '}
                  <span className="text-muted-foreground">{detail}</span>
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-4 border-t border-border pt-3 text-xs text-muted-foreground">
            It only runs when you ask, never just because you opened the page. Your plan&apos;s
            name, description, drawings and other plans stay out of it.
          </p>
        </div>
      )}
    </div>
  );
}
