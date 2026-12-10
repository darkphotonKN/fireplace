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

/** Each section's name on screen (client/CONTEXT.md), as edit mode's labels use it (R25). */
export const SECTION_NAMES: Record<SectionId, string> = {
  day_plan: 'Day plan',
  items: 'Items',
  schedule: 'Schedule',
  videos: 'Recommended videos',
};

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

/**
 * The widgets showing in `before` that `after` hides: the ones whose
 * on-hidden action a change such as Reset to default owes (R22, R29).
 */
export function newlyHidden(before: PlanLayout, after: PlanLayout): LayoutWidgetId[] {
  const showing = new Set(before.rows.flatMap((r) => r.widgets));
  return after.hidden.filter((id): id is LayoutWidgetId => isLayoutWidgetId(id) && showing.has(id));
}

/** An arrow on a section's or widget's handle in edit mode (R25). */
export type MoveDirection = 'up' | 'down' | 'left' | 'right';

/** Where an id sits: its row's index, and its index among the row's widgets (-1 for the section). */
function locate(layout: PlanLayout, id: string): { row: number; at: number } | undefined {
  for (let row = 0; row < layout.rows.length; row++) {
    const { section, widgets } = layout.rows[row];
    if (section === id) return { row, at: -1 };
    const at = widgets.indexOf(id);
    if (at !== -1) return { row, at };
  }
  return undefined;
}

function withRows(layout: PlanLayout, rows: PlanLayoutRow[]): PlanLayout {
  return { rows, hidden: layout.hidden };
}

function swapped<T>(items: readonly T[], a: number, b: number): T[] {
  const next = [...items];
  [next[a], next[b]] = [next[b], next[a]];
  return next;
}

const OPPOSITE = { left: 'right', right: 'left' } as const;

/**
 * Moves a visible section one step (R26): ↑ / ↓ move its whole row, widgets
 * and all; ← / → put the section on that side of its row, so its widget
 * column goes to the other. Returns `layout` itself when the arrow is disabled
 * (`canMoveSection`). Never changes `layout`.
 */
export function moveSection(layout: PlanLayout, id: string, direction: MoveDirection): PlanLayout {
  const at = locate(layout, id);
  if (!at || at.at !== -1) return layout;
  const current = layout.rows[at.row];

  if (direction === 'up' || direction === 'down') {
    const target = at.row + (direction === 'up' ? -1 : 1);
    if (target < 0 || target >= layout.rows.length) return layout;
    return withRows(layout, swapped(layout.rows, at.row, target));
  }
  const side = OPPOSITE[direction];
  if (current.widgets.length === 0 || current.side === side) return layout;
  const rows = [...layout.rows];
  rows[at.row] = { ...current, side };
  return withRows(layout, rows);
}

/** Whether a section's arrow would change anything (R25, R26). */
export function canMoveSection(layout: PlanLayout, id: string, direction: MoveDirection): boolean {
  return moveSection(layout, id, direction) !== layout;
}

/**
 * Moves a visible widget one step (R27). Returns `layout` itself when the
 * arrow is disabled (`canMoveWidget`). Never changes `layout`.
 */
export function moveWidget(layout: PlanLayout, id: string, direction: MoveDirection): PlanLayout {
  const at = locate(layout, id);
  if (!at || at.at === -1) return layout;
  const current = layout.rows[at.row];
  const rows = [...layout.rows];

  if (current.section !== undefined && current.widgets.length === 2) {
    if ((direction === 'up' && at.at === 1) || (direction === 'down' && at.at === 0)) {
      rows[at.row] = { ...current, widgets: swapped(current.widgets, 0, 1) };
      return withRows(layout, rows);
    }
  }

  if (direction === 'up' || direction === 'down') {
    const up = direction === 'up';
    const target = at.row + (up ? -1 : 1);
    const into = layout.rows[target];
    const alone = current.section === undefined && current.widgets.length === 1;
    if (alone && !into) return layout;

    rows[at.row] = makeRow(current.section, current.widgets.filter((w) => w !== id), current.side);
    if (into && into.widgets.length < MAX_WIDGETS) {
      rows[target] = makeRow(into.section, up ? [...into.widgets, id] : [id, ...into.widgets], into.side);
    } else {
      // Just past the full row (or at that end of the page): before it going
      // up, after it going down.
      rows.splice(up ? Math.max(target, 0) : Math.min(target + 1, rows.length), 0, makeRow(undefined, [id], 'right'));
    }
    return withRows(layout, rows.filter((r) => r.section !== undefined || r.widgets.length > 0));
  }

  if (current.section !== undefined) {
    if (current.side === direction) return layout;
    rows[at.row] = { ...current, side: direction };
    return withRows(layout, rows);
  }
  // A widget row: ← on the right widget and → on the left swap the pair.
  if (current.widgets.length < 2 || at.at !== (direction === 'left' ? 1 : 0)) return layout;
  rows[at.row] = { ...current, widgets: swapped(current.widgets, 0, 1) };
  return withRows(layout, rows);
}

/** Whether a widget's arrow would change anything (R25, R27). */
export function canMoveWidget(layout: PlanLayout, id: string, direction: MoveDirection): boolean {
  return moveWidget(layout, id, direction) !== layout;
}

/** Whether an id can hide (R2): Recommended videos and every widget. */
export function isHideable(id: string): boolean {
  return id === 'videos' || isLayoutWidgetId(id);
}

/**
 * Hides a visible, hideable block (R28). A hidden section's widgets stay in
 * its place as a widget row; a row a widget leaves empty disappears. Returns
 * `layout` itself for an always-on or already hidden id. Never changes
 * `layout`.
 */
export function hide(layout: PlanLayout, id: string): PlanLayout {
  const at = locate(layout, id);
  if (!at || !isHideable(id)) return layout;
  const { section, widgets, side } = layout.rows[at.row];
  const rows = [...layout.rows];
  rows[at.row] =
    at.at === -1 ? makeRow(undefined, widgets, side) : makeRow(section, widgets.filter((w) => w !== id), side);
  return {
    rows: rows.filter((r) => r.section !== undefined || r.widgets.length > 0),
    hidden: [...layout.hidden, id],
  };
}

/**
 * Shows a hidden block at the bottom of the page (R28): a section in a row of
 * its own, a widget in a widget row of its own, the one place that never
 * breaks the row rule. Returns `layout` itself for an id that isn't hidden.
 * Never changes `layout`.
 */
export function show(layout: PlanLayout, id: string): PlanLayout {
  if (!layout.hidden.includes(id)) return layout;
  const row = isSectionId(id) ? makeRow(id, [], 'right') : makeRow(undefined, [id], 'right');
  return { rows: [...layout.rows, row], hidden: layout.hidden.filter((h) => h !== id) };
}

/**
 * The hidden blocks edit mode offers to show (R22, R28): Recommended videos if
 * hidden, then the hidden widgets this build has a registry entry for, in R1's
 * order. An unbuilt widget is never listed.
 */
export function showable(layout: PlanLayout, builtWidgets: ReadonlySet<string>): string[] {
  const hidden = new Set(layout.hidden);
  return [
    ...SECTIONS.filter((id) => hidden.has(id)),
    ...WIDGETS.filter((id) => hidden.has(id) && builtWidgets.has(id)),
  ];
}
