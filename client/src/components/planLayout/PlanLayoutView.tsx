import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import WidgetFrame from '@/components/widgets/WidgetFrame';
import { getWidget } from '@/components/widgets/registry';
import {
  SECTION_NAMES,
  canMoveSection,
  canMoveWidget,
  hide,
  isHideable,
  moveSection,
  moveWidget,
  placeLayout,
  slotsFor,
  type LayoutItem,
  type LayoutWidgetId,
  type MoveDirection,
  type PlanLayout,
  type SectionId,
} from '@/lib/planLayout';
import BlockHandle from './BlockHandle';
import LayoutSlot from './LayoutSlot';
import { useDragging } from './LayoutDragArea';

/**
 * The plan page below its title card, drawn from the layout (FS-QMRB1 R16,
 * R18–R22, R25). Every section and widget column is a direct, keyed child of
 * one CSS grid, placed by `placeLayout`: a layout change moves a section within
 * the same parent, so it never remounts (R20). A section not in a row, such as
 * a hidden Recommended videos, isn't rendered at all, so it fetches nothing
 * (R21). Widgets mount only through the widget registry's `WidgetFrame` (R22).
 *
 * `sections` holds each section's element; the `items` one carries the route
 * slot, so the route swaps what is inside it, never where it sits.
 *
 * In edit mode each visible section and widget gets a dashed outline and a
 * handle with the arrows (R25–R27) and, on a hideable one, Hide (R28); a move
 * or a hide goes to `onChange`. The handle is an extra child beside the block,
 * never a wrapper around it, so turning edit mode on or off remounts nothing.
 *
 * Inside a `LayoutDragArea`, a block dragged by its grip shows the dotted
 * slots `slotsFor` offers it (R33), as keyed children of the same grid, so
 * they come and go, and a drop moves a section, without remounting it (R20).
 * The drop itself is the drag area's, through the same `onChange`.
 */
export default function PlanLayoutView({
  layout,
  planId,
  sections,
  editing = false,
  onChange,
}: {
  /** null until the first read settles: nothing mounts (R16). */
  layout: PlanLayout | null;
  planId: string;
  sections: Record<SectionId, ReactNode>;
  editing?: boolean;
  /** Takes the layout after a move or a hide in edit mode. */
  onChange?: (layout: PlanLayout) => void;
}) {
  const grid = useRef<HTMLDivElement>(null);
  const pressed = useRef<Pressed | null>(null);
  const dragging = useDragging();

  // Focus stays on the arrow pressed (R25). A move can re-create its handle
  // (a widget changing rows) or disable the arrow (at an end); then the
  // handle itself takes focus, so the keyboard user stays where they were.
  // Hide unmounts its own handle, so focus goes to that block's Show in the
  // edit bar's hidden list (`data-show`), or, with no list drawn, to the
  // handle of the block that followed it.
  // A DOM focus contract with `EditBar`, both ways: this view finds a Show
  // button there by `[data-show]`, and the bar finds a handle here by
  // `[data-handle]` (BlockHandle) after Show.
  useLayoutEffect(() => {
    const target = pressed.current;
    pressed.current = null;
    if (!target || !grid.current) return;
    if (target.action === 'hide') {
      const show = grid.current.ownerDocument.querySelector<HTMLElement>(`[data-show="${target.id}"]`);
      (show ?? handleOf(grid.current, target.next))?.focus();
      return;
    }
    const handle = handleOf(grid.current, target.id);
    const arrow = handle?.querySelector<HTMLButtonElement>(`[data-direction="${target.direction}"]`);
    (arrow && !arrow.disabled ? arrow : handle)?.focus();
  }, [layout]);

  if (!layout) {
    return <div role="status" aria-label="Loading the plan page" className="h-48 rounded-2xl bg-card/40" />;
  }

  const handle = (
    id: string,
    name: string,
    move: typeof moveSection,
    canMove: typeof canMoveSection,
  ) =>
    editing && (
      <BlockHandle
        id={id}
        name={name}
        canMove={(direction) => canMove(layout, id, direction)}
        onMove={(direction) => {
          pressed.current = { action: 'move', id, direction };
          onChange?.(move(layout, id, direction));
        }}
        onHide={
          isHideable(id)
            ? () => {
                pressed.current = { action: 'hide', id, next: neighbourOf(grid.current, id) };
                onChange?.(hide(layout, id));
              }
            : undefined
        }
      />
    );
  const outline = (id: string) =>
    editing ? ` ${OUTLINE}${id === dragging ? ' opacity-40' : ''}` : '';
  const slots = editing && dragging ? slotsFor(layout, dragging) : [];

  // At md: four tracks, 300px 1fr 1fr 300px (placeLayout's columns). Below
  // md: one column, items in DOM order.
  return (
    <div ref={grid} className="grid grid-cols-1 gap-6 md:grid-cols-[300px_1fr_1fr_300px]">
      {placeLayout(layout, slots).map((item) => {
        if (item.kind === 'slot') {
          // A beside slot over a section's outer track lies on top of it.
          return (
            <LayoutSlot
              key={item.key}
              target={item.target}
              className={`${CELL} relative z-20 ${item.target.kind === 'between' ? 'min-h-12' : 'min-h-24'}`}
              style={place(item)}
            />
          );
        }
        if (item.kind === 'section') {
          return (
            <div key={item.id} className={`${CELL}${outline(item.id)}`} style={place(item)}>
              {handle(item.id, SECTION_NAMES[item.id], moveSection, canMoveSection)}
              {sections[item.id]}
            </div>
          );
        }
        return (
          <div key={item.key} className={`${CELL} flex flex-col gap-6`} style={place(item)}>
            {item.ids.map((id) => (
              <div key={id} className={`min-w-0${outline(id)}`}>
                {handle(id, widgetName(id), moveWidget, canMoveWidget)}
                <WidgetFrame id={id} planId={planId} />
              </div>
            ))}
            {item.slot && <LayoutSlot key="slot" target={item.slot} className="min-h-24" />}
          </div>
        );
      })}
    </div>
  );
}

// A cell creates no stacking context, so a section's own z-index (the Day
// plan's tooltip lift) still competes with the cards around it.
const CELL = 'min-w-0 md:[grid-row:var(--layout-row)] md:[grid-column:var(--layout-column)]';

// An outline, not a border, so edit mode shifts nothing on the page.
const OUTLINE = 'rounded-2xl outline-dashed outline-2 outline-offset-4 outline-foreground/30';

/** The control just pressed on a handle, for putting focus back after the change. */
type Pressed =
  | { action: 'move'; id: string; direction: MoveDirection }
  | { action: 'hide'; id: string; next: string | null };

function handleOf(grid: HTMLElement, id: string | null): HTMLElement | null {
  return id === null ? null : grid.querySelector<HTMLElement>(`[data-handle="${id}"]`);
}

/** The handle after `id`'s in page order, or before it for the last one. */
function neighbourOf(grid: HTMLElement | null, id: string): string | null {
  const ids = Array.from(grid?.querySelectorAll<HTMLElement>('[data-handle]') ?? [], (el) => el.dataset.handle!);
  const at = ids.indexOf(id);
  return ids[at + 1] ?? ids[at - 1] ?? null;
}

function place(item: LayoutItem): CSSProperties {
  return { '--layout-row': item.row, '--layout-column': item.column } as CSSProperties;
}

function widgetName(id: LayoutWidgetId): string {
  return getWidget(id)?.title ?? id;
}
