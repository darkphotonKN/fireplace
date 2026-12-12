import { useLayoutEffect, useRef } from 'react';
import { MembersOnlyLine } from '@/components/MembersOnly';
import type { LayoutSaveState } from './useLayoutSave';
import type { HiddenBlock } from './usePlanLayout';
import { DragGrip } from './LayoutDragArea';

/** What the bar says about saving (R30, R31); nothing before the first change. */
export const SAVE_MESSAGES: Record<LayoutSaveState, string> = {
  idle: '',
  saving: 'Saving…',
  saved: 'Saved',
  failed: "Couldn't save your layout.",
  invalid: "This layout couldn't be saved.",
};

/**
 * The bar under the title card in edit mode (FS-QMRB1 R24, R28–R31): Reset to
 * default, Done, how saving stands and the hidden list. A failed save offers
 * Retry; a refused one offers only Reset to default, which always gives a
 * valid layout. Each hidden block that can be shown has Show, which is also
 * how a widget first gets onto the page (every widget starts hidden), and a
 * grip to drag it into a slot instead (R33), inside the page's
 * `LayoutDragArea`. A block the caller's role lacks (`membersOnly`) is listed
 * disabled with "Members only · sign up free", with no Show and no grip, so
 * it can't be chosen (FS-Y3QMN R34).
 */
export default function EditBar({
  state,
  onReset,
  onDone,
  onRetry,
  hidden,
  onShow,
}: {
  state: LayoutSaveState;
  onReset: () => void;
  onDone: () => void;
  onRetry: () => void;
  /** Edit mode's hidden list (`hiddenBlocks`): the blocks that can be shown, and those listed `membersOnly`. */
  hidden: readonly HiddenBlock[];
  onShow: (id: string) => void;
}) {
  const failed = state === 'failed' || state === 'invalid';
  const shown = useRef<string | null>(null);

  // Show removes its own entry, so focus goes to the block just shown: its
  // handle (`data-handle`), at the bottom of the page (R25, R28).
  // A DOM focus contract with `PlanLayoutView`, both ways: this bar finds a
  // handle by `[data-handle]` (BlockHandle), and the view finds a Show button
  // here by `[data-show]` when Hide takes away the handle that had focus.
  useLayoutEffect(() => {
    const id = shown.current;
    shown.current = null;
    if (id) document.querySelector<HTMLElement>(`[data-handle="${id}"]`)?.focus();
  }, [hidden]);

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-card p-4 shadow-tile dark:bg-gray-900/10 dark:shadow-lg">
      <p className="text-base font-semibold">Customize layout</p>
      <p role="status" className={`text-sm ${failed ? 'text-destructive' : 'text-muted-foreground'}`}>
        {SAVE_MESSAGES[state]}
      </p>
      {state === 'failed' && (
        <button type="button" onClick={onRetry} className={`${BUTTON} underline underline-offset-4`}>
          Retry
        </button>
      )}
      {hidden.length > 0 && (
        <ul aria-label="Hidden" className="flex flex-wrap items-center gap-2">
          {hidden.map(({ id, name, membersOnly }) =>
            membersOnly ? (
              <li key={id} className="flex items-center gap-2 rounded-md bg-foreground/5 px-3 py-1.5 text-sm">
                <span className="text-muted-foreground">{name}</span>
                <MembersOnlyLine />
              </li>
            ) : (
              <li key={id} className="flex items-center gap-1 rounded-md bg-foreground/5 py-0.5 pl-1 text-sm">
                <DragGrip id={id} name={name} />
                {name}
                <button
                  type="button"
                  aria-label={`Show ${name}`}
                  data-show={id}
                  onClick={() => {
                    shown.current = id;
                    onShow(id);
                  }}
                  className={BUTTON}
                >
                  Show
                </button>
              </li>
            ),
          )}
        </ul>
      )}
      <div className="ml-auto flex items-center gap-2">
        <button type="button" onClick={onReset} className={BUTTON}>
          Reset to default
        </button>
        <button type="button" onClick={onDone} className={`${BUTTON} bg-foreground/10`}>
          Done
        </button>
      </div>
    </div>
  );
}

const BUTTON =
  'rounded-md px-3 py-1.5 text-sm transition-colors hover:bg-foreground/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
