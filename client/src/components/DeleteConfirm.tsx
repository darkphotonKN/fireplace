'use client';

import { useId } from 'react';

/**
 * The plan's one confirmation dialog: lifted out of the archived list so a
 * milestone's page asks the same question the same way (FS-043WP R18). With
 * no more than `description` it is the permanent-delete ask; `title`, `body`
 * and `confirmLabel` reword it, and `tone="calm"` drops the red for an action
 * that isn't destructive, such as an archive (FS-9UZD3 R8).
 */
export default function DeleteConfirm({
  description,
  title = 'Delete Task',
  body,
  confirmLabel = 'Delete',
  tone = 'destructive',
  onCancel,
  onConfirm,
}: {
  description: string;
  title?: string;
  body?: string;
  confirmLabel?: string;
  tone?: 'destructive' | 'calm';
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const titleId = useId();
  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="bg-white/5 backdrop-blur-md border border-white/10 rounded-lg p-6 max-w-md w-full mx-4 animate-slideIn"
      >
        <h3 id={titleId} className="text-lg font-medium mb-2">
          {title}
        </h3>
        <p className="text-gray-300 mb-4">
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
            className="px-4 py-2 rounded bg-white/5 hover:bg-white/10 border border-white/10 text-base"
          >
            Cancel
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
