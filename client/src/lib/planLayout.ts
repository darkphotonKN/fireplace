import type { PlanLayout, PlanLayoutRow } from '@/api/planLayout';

/**
 * The plan page layout model (FS-QMRB1 R1–R5, R14, R18–R19): pure and
 * framework-free. A layout is rows of sections and widgets below the title
 * card, plus the hidden ids. The gateway stores it and checks the row rule
 * (`planlayout.Validate`); the client normalises whatever it reads, so a
 * layout from an older or newer build never breaks the page.
 */
export type { PlanLayout, PlanLayoutRow };

/** Section ids, in the default order (R1, R5). Stable: stored layouts hold them. */
export const SECTIONS = ['day_plan', 'items', 'schedule', 'videos'] as const;
export type SectionId = (typeof SECTIONS)[number];

/** Widget ids (R1). The same list as the widget registry's `WIDGET_IDS`. */
export const WIDGETS = ['pomodoro', 'scratchpad', 'today_tally', 'break_reminder'] as const;
export type LayoutWidgetId = (typeof WIDGETS)[number];

/** Sections that can move but never hide (R2). Every other id is hideable. */
const ALWAYS_ON: ReadonlySet<string> = new Set<SectionId>(['day_plan', 'items', 'schedule']);

/** The most widgets a row holds, beside a section or on their own (R4a). */
const MAX_WIDGETS = 2;

export function isSectionId(id: string): id is SectionId {
  return (SECTIONS as readonly string[]).includes(id);
}

export function isLayoutWidgetId(id: string): id is LayoutWidgetId {
  return (WIDGETS as readonly string[]).includes(id);
}

/** Today's page (R5): the four sections, each alone, every widget hidden. */
export const DEFAULT_LAYOUT: PlanLayout = {
  rows: SECTIONS.map((section) => ({ section, widgets: [], side: 'right' })),
  hidden: [...WIDGETS],
};

/** The row rule (R4), clause for clause the gateway's `Validate`. */
export function isValid(layout: PlanLayout): boolean {
  const seen = new Set<string>();
  const see = (id: string) => !seen.has(id) && Boolean(seen.add(id));

  for (const { section, widgets } of layout.rows) {
    if (section !== undefined && !isSectionId(section)) return false; // (a, f)
    if (!widgets.every(isLayoutWidgetId)) return false; // (b, f)
    if (section === undefined && widgets.length === 0) return false; // (a)
    if (widgets.length > MAX_WIDGETS) return false; // (a)
    if (section !== undefined && !see(section)) return false; // (c)
    if (!widgets.every(see)) return false; // (c)
  }
  for (const id of layout.hidden) {
    if (ALWAYS_ON.has(id)) return false; // (d, e)
    if (!isSectionId(id) && !isLayoutWidgetId(id)) return false; // (f)
    if (!see(id)) return false; // (c)
  }
  return [...ALWAYS_ON].every((id) => seen.has(id)); // (d)
}

/**
 * Turns any stored layout into a valid one (R14), given the widgets this
 * build has a registry entry for (R22). Unknown ids are dropped; a repeated
 * id stays where it first appears (rows top to bottom, then hidden); an
 * always-on section is never hidden; a widget with no entry, or past a row's
 * second, is hidden; an empty row goes; a missing section gets a row of its
 * own at its default position; a missing widget is hidden. `side` is `right`
 * on every row but a section with widgets (R3). Idempotent; the default comes
 * back unchanged. Never changes `stored`.
 */
export function normalize(stored: PlanLayout, builtWidgets: ReadonlySet<string>): PlanLayout {
  const seen = new Set<string>();
  const hidden: string[] = [];
  const hide = (id: string) => {
    seen.add(id);
    hidden.push(id);
  };

  const rows: PlanLayoutRow[] = [];
  for (const storedRow of stored.rows) {
    const section =
      storedRow.section !== undefined && isSectionId(storedRow.section) && !seen.has(storedRow.section)
        ? storedRow.section
        : undefined;
    if (section) seen.add(section);

    const widgets: string[] = [];
    for (const id of storedRow.widgets) {
      if (!isLayoutWidgetId(id) || seen.has(id)) continue;
      if (!builtWidgets.has(id) || widgets.length === MAX_WIDGETS) hide(id);
      else {
        seen.add(id);
        widgets.push(id);
      }
    }

    if (!section && widgets.length === 0) continue;
    rows.push(makeRow(section, widgets, storedRow.side));
  }

  for (const id of stored.hidden) {
    if (seen.has(id) || ALWAYS_ON.has(id)) continue;
    if (isSectionId(id) || isLayoutWidgetId(id)) hide(id);
  }

  SECTIONS.forEach((section, order) => {
    if (seen.has(section)) return;
    const before = SECTIONS.slice(0, order).reverse();
    const anchor = before
      .map((id) => rows.findIndex((r) => r.section === id))
      .find((index) => index !== -1);
    rows.splice(anchor === undefined ? 0 : anchor + 1, 0, makeRow(section, [], 'right'));
    seen.add(section);
  });

  for (const id of WIDGETS) if (!seen.has(id)) hide(id);

  return { rows, hidden };
}

function makeRow(section: string | undefined, widgets: string[], side: PlanLayoutRow['side'] | undefined): PlanLayoutRow {
  const placedSide = section !== undefined && widgets.length > 0 && side === 'left' ? 'left' : 'right';
  return section === undefined ? { widgets, side: placedSide } : { section, widgets, side: placedSide };
}

/**
 * Where an item sits on the plan page grid. At md and up the grid has four
 * tracks, `300px 1fr 1fr 300px` (R18): a section alone spans them all, a
 * widget column beside a section takes an outer track, and each half of a
 * widget row takes two. `column` is that track span and `row` the layout row
 * (from 1). Below md the grid is one column and items fall in the order
 * `placeLayout` returns them, a section before its widgets (R19).
 */
export type LayoutItem =
  | { kind: 'section'; id: SectionId; row: number; column: string }
  | { kind: 'widgets'; key: string; ids: LayoutWidgetId[]; row: number; column: string };

const COLUMN = {
  full: '1 / -1',
  leftSide: '1 / 2',
  besideLeft: '2 / 5',
  besideRight: '1 / 4',
  rightSide: '4 / 5',
  leftHalf: '1 / 3',
  rightHalf: '3 / 5',
} as const;

/**
 * The layout as one flat list (R20): each section once, keyed by its id, so a
 * layout change moves a section but never changes its parent. Expects a
 * normalised layout.
 */
export function placeLayout(layout: PlanLayout): LayoutItem[] {
  return layout.rows.flatMap(({ section, widgets, side }, index): LayoutItem[] => {
    const row = index + 1;
    const ids = widgets.filter(isLayoutWidgetId);

    if (section === undefined || !isSectionId(section)) {
      return ids.map((id, i) => ({
        kind: 'widgets',
        key: `widget:${id}`,
        ids: [id],
        row,
        column: i === 0 ? COLUMN.leftHalf : COLUMN.rightHalf,
      }));
    }
    if (ids.length === 0) return [{ kind: 'section', id: section, row, column: COLUMN.full }];

    const left = side === 'left';
    return [
      { kind: 'section', id: section, row, column: left ? COLUMN.besideLeft : COLUMN.besideRight },
      { kind: 'widgets', key: `beside:${section}`, ids, row, column: left ? COLUMN.leftSide : COLUMN.rightSide },
    ];
  });
}
