'use client';

import { useEffect, useId, useRef } from 'react';

/**
 * The plan's one confirmation dialog: lifted out of the archived list so a
 * milestone's page asks the same question the same way (FS-043WP R18). With
 * no more than `description` it is the permanent-delete ask; `title`, `body`
 * and `confirmLabel` reword it, and `tone="calm"` drops the red for an action
 * that isn't destructive, such as an archive (FS-9UZD3 R8).
 *
 * It takes the keyboard while it is open, so Enter can't press what is under
 * it: the focus moves to the dialog and back on close, and Escape cancels.
 */
export default function DeleteConfirm({
  description,
  title = 'Delete Task',
  body,
  confirmLabel = 'Delete',
  cancelLabel = 'Cancel',
  tone = 'destructive',
  onCancel,
  onConfirm,
}: {
  description: string;
  title?: string;
  body?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'destructive' | 'calm';
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const titleId = useId();
  const dialog = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement;
    dialog.current?.focus({ preventScroll: true });
    return () => {
      if (before instanceof HTMLElement && before.isConnected) {
        before.focus({ preventScroll: true });
      }
    };
  }, []);
  return (
    <div className="fixed inset-0 bg-scrim backdrop-blur-sm flex items-center justify-center z-50">
      <div
        ref={dialog}
        tabIndex={-1}
        onKeyDown={(e) => {
          if (e.key !== 'Escape') return;
          e.stopPropagation();
          onCancel();
        }}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="bg-card text-card-foreground border border-border rounded-lg p-6 max-w-md w-full mx-4 animate-slideIn outline-none"
      >
        <h3 id={titleId} className="text-lg font-medium mb-2">
          {title}
        </h3>
        <p className="text-muted-foreground mb-4">
          {body ?? (
            <>
              Are you sure you want to permanently delete &quot;{description}&quot;? This
              action cannot be undone.
            </>
          )}
        </p>
        <div className="flex justify-end space-x-3">
          <button
            onClick={onCancel}
            className="px-4 py-2 rounded bg-muted hover:bg-muted/70 border border-border text-base"
          >
            {cancelLabel}
          </button>
          <button
            onClick={onConfirm}
            className={
              tone === 'destructive'
                ? 'px-4 py-2 rounded bg-red-500/10 hover:bg-red-500/20 border border-red-500/20 text-red-500 text-base'
                : 'px-4 py-2 rounded bg-primary/10 hover:bg-primary/20 border border-primary/20 text-primary text-base'
            }
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
