import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import WidgetFrame from '@/components/widgets/WidgetFrame';
import { getWidget } from '@/components/widgets/registry';
import {
  SECTION_NAMES,
  canMoveSection,
  canMoveWidget,
  moveSection,
  moveWidget,
  placeLayout,
  type LayoutItem,
  type LayoutWidgetId,
  type MoveDirection,
  type PlanLayout,
  type SectionId,
} from '@/lib/planLayout';
import BlockHandle from './BlockHandle';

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
 * handle with the arrows (R25–R27); a move goes to `onChange`. The handle is
 * an extra child beside the block, never a wrapper around it, so turning edit
 * mode on or off remounts nothing.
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
  /** Takes the layout after a move in edit mode. */
  onChange?: (layout: PlanLayout) => void;
}) {
  const grid = useRef<HTMLDivElement>(null);
  const pressed = useRef<{ id: string; direction: MoveDirection } | null>(null);

  // Focus stays on the arrow pressed (R25). A move can re-create its handle
  // (a widget changing rows) or disable the arrow (at an end); then the
  // handle itself takes focus, so the keyboard user stays where they were.
  useLayoutEffect(() => {
    const target = pressed.current;
    pressed.current = null;
    if (!target || !grid.current) return;
    const handle = grid.current.querySelector<HTMLElement>(`[data-handle="${target.id}"]`);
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
          pressed.current = { id, direction };
          onChange?.(move(layout, id, direction));
        }}
      />
    );
  const outline = editing ? ` ${OUTLINE}` : '';

  // At md: four tracks, 300px 1fr 1fr 300px (placeLayout's columns). Below
  // md: one column, items in DOM order.
  return (
    <div ref={grid} className="grid grid-cols-1 gap-6 md:grid-cols-[300px_1fr_1fr_300px]">
      {placeLayout(layout).map((item) =>
        item.kind === 'section' ? (
          <div key={item.id} className={`${CELL}${outline}`} style={place(item)}>
            {handle(item.id, SECTION_NAMES[item.id], moveSection, canMoveSection)}
            {sections[item.id]}
          </div>
        ) : (
          <div key={item.key} className={`${CELL} flex flex-col gap-6`} style={place(item)}>
            {item.ids.map((id) => (
              <div key={id} className={`min-w-0${outline}`}>
                {handle(id, widgetName(id), moveWidget, canMoveWidget)}
                <WidgetFrame id={id} planId={planId} />
              </div>
            ))}
          </div>
        ),
      )}
    </div>
  );
}

// A cell creates no stacking context, so a section's own z-index (the Day
// plan's tooltip lift) still competes with the cards around it.
const CELL = 'min-w-0 md:[grid-row:var(--layout-row)] md:[grid-column:var(--layout-column)]';

// An outline, not a border, so edit mode shifts nothing on the page.
const OUTLINE = 'rounded-2xl outline-dashed outline-2 outline-offset-4 outline-foreground/30';

function place(item: LayoutItem): CSSProperties {
  return { '--layout-row': item.row, '--layout-column': item.column } as CSSProperties;
}

function widgetName(id: LayoutWidgetId): string {
  return getWidget(id)?.title ?? id;
}
