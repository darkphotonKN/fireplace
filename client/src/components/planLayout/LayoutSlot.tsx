import type { CSSProperties } from 'react';
import { useDroppable } from '@dnd-kit/core';
import { slotKey, type DropTarget } from '@/lib/planLayout';

/**
 * A dotted slot a dragged block can drop into (FS-QMRB1 R33), drawn only
 * while a drag is on. It carries its `target` for `LayoutDragArea`'s drop.
 * Mouse only, like the grips, so it is hidden from assistive tech.
 */
export default function LayoutSlot({
  target,
  className = '',
  style,
}: {
  target: DropTarget;
  className?: string;
  style?: CSSProperties;
}) {
  const key = slotKey(target);
  const { setNodeRef, isOver } = useDroppable({ id: key, data: { target } });
  return (
    <div
      ref={setNodeRef}
      aria-hidden="true"
      data-slot={key}
      style={style}
      className={`rounded-2xl border-2 border-dotted motion-safe:transition-colors ${
        isOver ? 'border-primary bg-primary/10' : 'border-foreground/30 bg-background/60'
      } ${className}`}
    />
  );
}
