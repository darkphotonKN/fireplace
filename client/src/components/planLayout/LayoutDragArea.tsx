import { createContext, useContext, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  DndContext,
  DragOverlay,
  MeasuringStrategy,
  type Announcements,
  PointerSensor,
  pointerWithin,
  useDraggable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { GripVertical } from 'lucide-react';
import { dropAt, type DropTarget, type PlanLayout } from '@/lib/planLayout';

/** The id being dragged, or null: what `PlanLayoutView` draws its slots for. */
const Dragging = createContext<string | null>(null);

/** The id of the block being dragged in the surrounding drag area, or null. */
export function useDragging(): string | null {
  return useContext(Dragging);
}

/**
 * Where the plan page's blocks can be dragged in edit mode (FS-QMRB1 R33): one
 * drag context around everything that offers a grip (the handles in
 * `PlanLayoutView` and the edit bar's hidden list), so an entry of the hidden
 * list can drop into a slot of the grid.
 *
 * Pointer only: the arrows are the keyboard and touch path (D5), so there is
 * no keyboard sensor. A drop over a slot (`LayoutSlot`) goes to `onChange` as
 * `dropAt` gives it, the same path an arrow takes (R30); a drop outside a
 * slot, or one that changes nothing, calls nothing.
 *
 * It adds no element where it sits: the chip under the pointer and dnd-kit's
 * screen-reader nodes go to `document.body`, so the page's spacing (a
 * `space-y-*` parent) can't push the chip off the pointer.
 */
export default function LayoutDragArea({
  layout,
  onChange,
  children,
}: {
  layout: PlanLayout | null;
  onChange?: (layout: PlanLayout) => void;
  children: ReactNode;
}) {
  const [dragging, setDragging] = useState<{ id: string; name: string } | null>(null);
  // A few pixels of travel before a drag starts, so a click on the grip stays a click.
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));
  // `document.body` exists only in the browser; on the server and during
  // hydration this is false and nothing is portalled.
  const inBrowser = useSyncExternalStore(subscribeNever, () => true, () => false);

  const overlay = (
    <DragOverlay dropAnimation={prefersReducedMotion() ? null : undefined}>
      {dragging && (
        <div className="inline-flex cursor-grabbing items-center gap-2 rounded-lg bg-card px-3 py-2 text-sm font-medium shadow-lg">
          <GripVertical aria-hidden strokeWidth={1.75} className="h-4 w-4 text-muted-foreground" />
          {dragging.name}
        </div>
      )}
    </DragOverlay>
  );

  return (
    <DndContext
      sensors={sensors}
      accessibility={{
        announcements: SILENT,
        screenReaderInstructions: { draggable: '' },
        container: inBrowser ? document.body : undefined,
      }}
      // Only a slot under the pointer counts: outside every slot is no drop.
      collisionDetection={pointerWithin}
      // Slots appear once the drag starts and move the page, so measure as it goes.
      measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
      onDragStart={({ active }) => {
        const id = String(active.id);
        setDragging({ id, name: (active.data.current?.name as string | undefined) ?? id });
      }}
      onDragCancel={() => setDragging(null)}
      onDragEnd={({ active, over }) => {
        setDragging(null);
        const target = over?.data.current?.target as DropTarget | undefined;
        if (!layout || !target) return;
        const next = dropAt(layout, String(active.id), target);
        if (next !== layout) onChange?.(next);
      }}
    >
      <Dragging.Provider value={dragging?.id ?? null}>{children}</Dragging.Provider>
      {inBrowser ? createPortal(overlay, document.body) : overlay}
    </DndContext>
  );
}

/**
 * A block's drag grip (R33), on its handle or its hidden-list entry. Mouse
 * only, so it is not a control for assistive tech or the keyboard: the arrows
 * and Show are. The drag carries `name` for the chip under the pointer.
 */
export function DragGrip({ id, name }: { id: string; name: string }) {
  const { setNodeRef, listeners } = useDraggable({ id, data: { name } });
  return (
    <span
      ref={setNodeRef}
      {...listeners}
      aria-hidden="true"
      data-grip={id}
      title={`Drag to move ${name}`}
      className="grid h-7 w-7 shrink-0 cursor-grab touch-none place-items-center rounded-md text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground active:cursor-grabbing"
    >
      <GripVertical strokeWidth={1.75} className="h-4 w-4" />
    </span>
  );
}

/**
 * dnd-kit announces drags in a live region, by raw id ("Picked up draggable
 * item schedule"). Nothing here is for assistive tech to say: the grips are
 * aria-hidden and the drag is mouse only, so a screen-reader or keyboard user
 * moves blocks with the arrows (R25, D5), which say what they do in their
 * names. So the announcements say nothing, and the instructions are empty.
 */
const SILENT: Announcements = {
  onDragStart: () => undefined,
  onDragOver: () => undefined,
  onDragEnd: () => undefined,
  onDragCancel: () => undefined,
};

const subscribeNever = () => () => {};

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true;
}
