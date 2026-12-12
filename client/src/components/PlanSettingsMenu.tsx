'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Settings } from 'lucide-react';
import PlanSharing from '@/components/PlanSharing';
import type { PlanMember } from '@/api/plans';

/**
 * The plan's own settings, behind a cog in the title card's top right
 * (FS-QMRB1 §Change: Plan settings cog). Both things here are plan-wide
 * rather than about one section: the page's layout (FS-QMRB1 R23) and who
 * the plan is shared with (FS-12ZMF R28). Archived items stay with the Items
 * card, which owns them.
 *
 * The cog shows while the title card is hovered or the cog has focus, and
 * stays while its panel is open. A device with no hover (a phone) always
 * shows it, or it couldn't be found. The title card must be `group/title`.
 */
interface PlanSettingsMenuProps {
  planId: string;
  /** The viewer's relation to the plan, from getPlan. Null hides Sharing (FS-12ZMF R31). */
  relation: PlanMember['relation'] | null;
  /** Whether Customize layout can turn edit mode on now (R23). */
  canCustomize: boolean;
  /** Why it can't, when there's something to say (a failed layout read, R17). */
  customizeHint?: string;
  onCustomize: () => void;
  /** Where the cog sits. By default pinned to the title card's top right. */
  className?: string;
}

export default function PlanSettingsMenu({
  planId,
  relation,
  canCustomize,
  customizeHint,
  onCustomize,
  className = 'absolute right-4 top-4 z-20',
}: PlanSettingsMenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const cogRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  // Another plan closes it, as its Sharing belongs to the plan left behind.
  useEffect(() => {
    setOpen(false);
  }, [planId]);

  // A press outside closes the panel; Escape closes it and gives focus back
  // to the cog, so the keyboard user lands where they started.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      cogRef.current?.focus();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className={className}>
      <button
        ref={cogRef}
        type="button"
        aria-label="Plan settings"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        title="Plan settings"
        onClick={() => setOpen((o) => !o)}
        className={`rounded-full p-2 text-muted-foreground transition-opacity hover:bg-foreground/10 hover:text-foreground focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(hover:none)]:opacity-100 ${
          open ? 'opacity-100 bg-foreground/10 text-foreground' : 'opacity-0 group-hover/title:opacity-100'
        }`}
      >
        <Settings className="h-4 w-4" strokeWidth={1.75} />
      </button>

      {open && (
        <div
          id={panelId}
          role="dialog"
          aria-label="Plan settings"
          className="absolute right-0 top-full mt-2 w-[22rem] max-w-[calc(100vw-2.5rem)] space-y-3 rounded-xl border border-border bg-card p-3 text-left shadow-xl animate-slideIn"
        >
          <section aria-labelledby={`${panelId}-layout`} className="space-y-2 p-1">
            <h3 id={`${panelId}-layout`} className="text-base font-medium">
              Layout
            </h3>
            <p className="text-sm text-muted-foreground">
              Arrange the sections and widgets on every plan&apos;s page.
            </p>
            {/* The wrapper carries the hint, which a disabled button can't. */}
            <span className="inline-block" title={canCustomize ? undefined : customizeHint}>
              <button
                type="button"
                disabled={!canCustomize}
                onClick={() => {
                  setOpen(false);
                  onCustomize();
                }}
                className="rounded-md border border-border px-3 py-1.5 text-sm transition-colors hover:bg-foreground/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50"
              >
                Customize layout
              </button>
            </span>
          </section>

          {relation && <PlanSharing planId={planId} relation={relation} />}
        </div>
      )}
    </div>
  );
}
