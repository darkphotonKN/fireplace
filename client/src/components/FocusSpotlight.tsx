'use client';

import { cn } from '@/lib/utils';
import {
  FocusActions,
  FocusCue,
  FocusCurrent,
  type FocusStyleProps,
} from '@/components/FocusActions';

/**
 * Spotlight (FS-BQ6GA R59): the current to-do fills the card on its own, and
 * a slim bar under the actions shows how far through the day you are.
 */
export default function FocusSpotlight({ entries, counter, actions }: FocusStyleProps) {
  const entry = actions.entry;
  return (
    <div>
      <FocusCurrent
        entry={entry}
        counter={counter}
        cue={entry.skippedAt && <FocusCue>You skipped this earlier.</FocusCue>}
      />
      <FocusActions {...actions} />
      <Progress entries={entries} />
    </div>
  );
}

/**
 * One segment per entry on screen: the ticked ones filled, the current one
 * tinted, the rest empty. The counter says the same in words, so the bar is
 * hidden from assistive tech.
 */
function Progress({ entries }: { entries: FocusStyleProps['entries'] }) {
  const ticked = entries.filter((e) => e.ticked).length;
  return (
    <div aria-hidden className="mt-4 flex gap-1">
      {entries.map((e, i) => (
        <span
          key={e.id}
          className={cn(
            'h-1 flex-1 rounded-full',
            i < ticked ? 'bg-primary' : i === ticked ? 'bg-primary/35' : 'bg-foreground/[0.08]'
          )}
        />
      ))}
    </div>
  );
}
