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

/** Widget ids (R1), the one list: the widget registry re-exports it as `WIDGET_IDS`. */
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
 *
 * While a block is dragged, its dotted slots (R33) are items too: a `slot`
 * of its own, or, for a beside slot that joins a widget column, the column's
 * `slot`, drawn at its bottom.
 */
export type LayoutItem =
  | { kind: 'section'; id: SectionId; row: number; column: string }
  | { kind: 'widgets'; key: string; ids: LayoutWidgetId[]; row: number; column: string; slot?: DropTarget }
  | { kind: 'slot'; key: string; target: DropTarget; row: number; column: string };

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
 *
 * Given the `slots` of a drag (`slotsFor`), a slot between rows takes a full
 * width grid row of its own there, so `row` counts grid rows, not layout
 * rows, and leaves none empty. A beside slot joins the bottom of the widget column on
 * its side, or, where there is none, lies over that side's outer track of a
 * section alone, or over the right half of a widget row: placing it moves
 * nothing already on the page.
 */
export function placeLayout(layout: PlanLayout, slots: readonly DropTarget[] = []): LayoutItem[] {
  let gridRow = 0;
  const slotItem = (target: DropTarget, row: number, column: string): LayoutItem => ({
    kind: 'slot',
    key: slotKey(target),
    target,
    row,
    column,
  });
  const between = (index: number) => {
    const target = slots.find((t) => t.kind === 'between' && t.index === index);
    return target ? [slotItem(target, ++gridRow, COLUMN.full)] : [];
  };

  const items = layout.rows.flatMap(({ section, widgets, side }, index): LayoutItem[] => {
    const above = between(index);
    const row = ++gridRow;
    const ids = widgets.filter(isLayoutWidgetId);
    const beside = slots.filter((t) => t.kind === 'beside' && t.row === index);
    const placed: LayoutItem[] = [];

    if (section === undefined || !isSectionId(section)) {
      ids.forEach((id, i) =>
        placed.push({ kind: 'widgets', key: `widget:${id}`, ids: [id], row, column: i === 0 ? COLUMN.leftHalf : COLUMN.rightHalf }),
      );
      for (const t of beside) placed.push(slotItem(t, row, COLUMN.rightHalf));
    } else if (ids.length === 0) {
      placed.push({ kind: 'section', id: section, row, column: COLUMN.full });
      for (const t of beside) placed.push(slotItem(t, row, outerTrack(t)));
    } else {
      const left = side === 'left';
      const joins = beside.find((t) => t.kind === 'beside' && t.side === side);
      placed.push(
        { kind: 'section', id: section, row, column: left ? COLUMN.besideLeft : COLUMN.besideRight },
        {
          kind: 'widgets',
          key: `beside:${section}`,
          ids,
          row,
          column: left ? COLUMN.leftSide : COLUMN.rightSide,
          ...(joins && { slot: joins }),
        },
      );
      for (const t of beside) if (t !== joins) placed.push(slotItem(t, row, outerTrack(t)));
    }
    return [...above, ...placed];
  });
  return [...items, ...between(layout.rows.length)];
}

function outerTrack(target: DropTarget): string {
  return target.kind === 'beside' && target.side === 'left' ? COLUMN.leftSide : COLUMN.rightSide;
}

/** A slot's stable key, for React and for the drag library's drop target id. */
export function slotKey(target: DropTarget): string {
  return target.kind === 'between' ? `slot:between:${target.index}` : `slot:beside:${target.row}:${target.side}`;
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
 * The catalog feature a block needs (FS-Y3QMN R34): without it the block is
 * hidden whatever the stored layout says, and edit mode can't show it.
 */
const BLOCK_FEATURES: Readonly<Record<string, string>> = { videos: 'video_recommendations' };

/** Whether the caller's role lets `id` show (R34). A block no feature gates always may. */
export function isAllowed(id: string, can: (feature: string) => boolean): boolean {
  const feature = BLOCK_FEATURES[id];
  return feature === undefined || can(feature);
}

/**
 * The layout the caller sees and saves (FS-Y3QMN R34): every block whose
 * feature is off hidden, as `hide` would, so it is never rendered and never
 * fetches. Returns `layout` itself when nothing changes. Never changes
 * `layout`.
 */
export function forFeatures(layout: PlanLayout, can: (feature: string) => boolean): PlanLayout {
  return Object.keys(BLOCK_FEATURES)
    .filter((id) => !isAllowed(id, can))
    .reduce(hide, layout);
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
 * A dotted slot a dragged block can drop into (R33): `between` puts it in a
 * row of its own above row `index` (`rows.length` for the bottom); `beside`
 * adds a widget to row `row`'s widget column on `side`, or to the right of a
 * widget row. Indexes are the layout's rows before the drag.
 */
export type DropTarget =
  | { kind: 'between'; index: number }
  | { kind: 'beside'; row: number; side: PlanLayoutRow['side'] };

/**
 * The slots a drag of `id` offers (R33), from the top: every slot between
 * rows, then for a widget the beside slots on each row with room once `id`
 * has left it. A slot that would leave the layout as it is (the item's own
 * place) is not offered. A section is never offered a beside slot. An id the
 * layout neither shows nor hides gets none.
 */
export function slotsFor(layout: PlanLayout, id: string): DropTarget[] {
  const rows = lifted(layout, id);
  if (!rows) return [];
  return targetsIn(rows, id).filter((target) => dropAt(layout, id, target) !== layout);
}

/**
 * Drops `id` into `target` (R33): a section gets a row of its own, leaving
 * any widgets it had in its place as a widget row; a widget gets a widget row
 * of its own, or joins a row with room at the bottom of its column (the right
 * of a widget row), setting the side on a section that had none. A hidden id
 * is shown there. Returns `layout` itself for a target `slotsFor` doesn't
 * offer, or a drop that changes nothing. Never changes `layout`.
 */
export function dropAt(layout: PlanLayout, id: string, target: DropTarget): PlanLayout {
  const rows = lifted(layout, id);
  if (!rows || !targetsIn(rows, id).some((t) => sameTarget(t, target))) return layout;

  if (target.kind === 'between') {
    rows.splice(target.index, 0, isSectionId(id) ? makeRow(id, [], 'right') : makeRow(undefined, [id], 'right'));
  } else {
    const { section, widgets, side } = rows[target.row];
    rows[target.row] = makeRow(section, [...widgets, id], widgets.length === 0 ? target.side : side);
  }
  const next = {
    rows: rows.filter((r) => r.section !== undefined || r.widgets.length > 0),
    hidden: layout.hidden.filter((h) => h !== id),
  };
  return sameLayout(layout, next) ? layout : next;
}

/**
 * The rows with `id` taken out, every row kept where it was (one it empties
 * stays, empty) so a target's indexes still hold. A section leaves its widgets
 * behind as a widget row. Undefined for an id neither in a row nor hidden.
 */
function lifted(layout: PlanLayout, id: string): PlanLayoutRow[] | undefined {
  if (layout.hidden.includes(id)) return [...layout.rows];
  const at = locate(layout, id);
  if (!at) return undefined;
  const rows = [...layout.rows];
  const { section, widgets, side } = rows[at.row];
  rows[at.row] =
    at.at === -1 ? makeRow(undefined, widgets, side) : makeRow(section, widgets.filter((w) => w !== id), side);
  return rows;
}

/** Every slot the row rule allows for `id` in `rows` (lifted), in-place ones included. */
function targetsIn(rows: readonly PlanLayoutRow[], id: string): DropTarget[] {
  const between = rows.map((_, index): DropTarget => ({ kind: 'between', index }));
  between.push({ kind: 'between', index: rows.length });
  if (!isLayoutWidgetId(id)) return between;
  return [
    ...between,
    ...rows.flatMap((r, row) => besideSides(r).map((side): DropTarget => ({ kind: 'beside', row, side }))),
  ];
}

/** The sides a widget can join a row on: none on a full or empty row. */
function besideSides({ section, widgets, side }: PlanLayoutRow): PlanLayoutRow['side'][] {
  if (section === undefined) return widgets.length === 1 ? ['right'] : [];
  if (widgets.length === 0) return ['left', 'right'];
  return widgets.length < MAX_WIDGETS ? [side] : [];
}

function sameTarget(a: DropTarget, b: DropTarget): boolean {
  return a.kind === 'between'
    ? b.kind === 'between' && a.index === b.index
    : b.kind === 'beside' && a.row === b.row && a.side === b.side;
}

function sameLayout(a: PlanLayout, b: PlanLayout): boolean {
  const same = (x: readonly string[], y: readonly string[]) => x.length === y.length && x.every((v, i) => v === y[i]);
  return (
    same(a.hidden, b.hidden) &&
    a.rows.length === b.rows.length &&
    a.rows.every((r, i) => r.section === b.rows[i].section && r.side === b.rows[i].side && same(r.widgets, b.rows[i].widgets))
  );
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
