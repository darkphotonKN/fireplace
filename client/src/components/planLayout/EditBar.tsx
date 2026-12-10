import type { LayoutSaveState } from './useLayoutSave';

/** What the bar says about saving (R30, R31); nothing before the first change. */
export const SAVE_MESSAGES: Record<LayoutSaveState, string> = {
  idle: '',
  saving: 'Saving…',
  saved: 'Saved',
  failed: "Couldn't save your layout.",
  invalid: "This layout couldn't be saved.",
};

/**
 * The bar under the title card in edit mode (FS-QMRB1 R24, R29–R31): Reset to
 * default, Done and how saving stands. A failed save offers Retry; a refused
 * one offers only Reset to default, which always gives a valid layout.
 */
export default function EditBar({
  state,
  onReset,
  onDone,
  onRetry,
}: {
  state: LayoutSaveState;
  onReset: () => void;
  onDone: () => void;
  onRetry: () => void;
}) {
  const failed = state === 'failed' || state === 'invalid';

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
      {/* Slice 4 puts the hidden list here. */}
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
