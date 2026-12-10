import type { CSSProperties, ReactNode } from 'react';
import WidgetFrame from '@/components/widgets/WidgetFrame';
import { placeLayout, type LayoutItem, type PlanLayout, type SectionId } from '@/lib/planLayout';

/**
 * The plan page below its title card, drawn from the layout (FS-QMRB1 R16,
 * R18–R22). Every section and widget column is a direct, keyed child of one
 * CSS grid, placed by `placeLayout`: a layout change moves a section within
 * the same parent, so it never remounts (R20). A section not in a row, such as
 * a hidden Recommended videos, isn't rendered at all, so it fetches nothing
 * (R21). Widgets mount only through the widget registry's `WidgetFrame` (R22).
 *
 * `sections` holds each section's element; the `items` one carries the route
 * slot, so the route swaps what is inside it, never where it sits.
 */
export default function PlanLayoutView({
  layout,
  planId,
  sections,
}: {
  /** null until the first read settles: nothing mounts (R16). */
  layout: PlanLayout | null;
  planId: string;
  sections: Record<SectionId, ReactNode>;
}) {
  if (!layout) {
    return <div role="status" aria-label="Loading the plan page" className="h-48 rounded-2xl bg-card/40" />;
  }

  // At md: four tracks, 300px 1fr 1fr 300px (placeLayout's columns). Below
  // md: one column, items in DOM order.
  return (
    <div className="grid grid-cols-1 gap-6 md:grid-cols-[300px_1fr_1fr_300px]">
      {placeLayout(layout).map((item) =>
        item.kind === 'section' ? (
          <div key={item.id} className={CELL} style={place(item)}>
            {sections[item.id]}
          </div>
        ) : (
          <div key={item.key} className={`${CELL} flex flex-col gap-6`} style={place(item)}>
            {item.ids.map((id) => (
              <WidgetFrame key={id} id={id} planId={planId} />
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

function place(item: LayoutItem): CSSProperties {
  return { '--layout-row': item.row, '--layout-column': item.column } as CSSProperties;
}
