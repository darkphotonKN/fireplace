'use client';

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowUpRight, ChevronRight, Plus } from 'lucide-react';
import {
  SortableContext,
  rectSortingStrategy,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { Checkbox } from '@/components/ui/checkbox';
import ItemActions from '@/components/ItemActions';
import SortableItem from '@/components/SortableItem';
import ItemDateChip from '@/components/ItemDateChip';
import CompletionNudge, { useCompletionNudges } from '@/components/CompletionNudge';
import ProgressMeter from '@/components/ProgressMeter';
import { cn } from '@/lib/utils';
import { MATCH_WASH } from '@/lib/itemSearch';
import {
  isComplete,
  isNote,
  isTask,
  readMilestones,
  type Milestone,
} from '@/lib/milestones';
import {
  cardText,
  clampClass,
  itemName,
  NOTE_CARD_LINES,
  NOTE_ROW_CHIP,
  NOTE_ROW_LINES,
  NOTE_ROW_LINK,
} from '@/lib/noteText';
import { BOUNDED_MILESTONE_CARDS, fitCard, type CardFit } from '@/lib/boundedCard';
import { useFoldMotion, type CardFrame } from '@/lib/useFoldMotion';
import type { ChecklistGroup } from '@/lib/nesting';
import type { ChecklistItem } from '@/services/api';
import { DrawingTile } from '@/components/DrawingTile';
import { PlanMargin } from '@/components/PlanMargin';
import { MARGIN_SET } from '@/lib/marginCollision';
import { besidePhrase } from '@/lib/margin';

/**
 * The same groups the list renders, drawn as cards: one card per top-level
 * item, its children inside it, and a progress meter over the task children.
 *
 * The milestone reading of a plan, behind the header's view toggle. It shares
 * the list's collapse state, its type filter and its paging — only the drawing
 * differs. Cards and steps carry the list row's actions panel — rename,
 * dates, duplicate, the note/task flip, archive, remove, move — less indent,
 * which has nowhere to go between cards; a step can be outdented out of its
 * card.
 */

export interface ChecklistGridProps {
  /**
   * This page's groups, already filtered — same input the list rows get. A
   * drawing's group is drawn as its tile (FS-KP5R3 R68), every other one as a
   * milestone's or a note's card.
   */
  groups: ChecklistGroup[];
  /**
   * What a drawing's tile needs from the plan (FS-KP5R3 R68, R70, G31, G32):
   * the plan, the viewer's own clipped copy, the Drawings filter's "beside"
   * caption, and the drawing just arrived at. Without it no tile can be drawn,
   * so the caller passes it whenever a group may be a drawing.
   */
  drawings?: {
    planId: string;
    clippedId: string | null;
    captionOf?: (id: string) => string | null;
    highlightedId?: string | null;
  };
  /**
   * This page's rows, to lay it out as the margin reading (FS-KP5R3 R67): each
   * row's card in the plan column, the drawings after it in its margin, a row
   * led by a drawing being the lead row. Drawn as given, in the caller's order,
   * so a search's order never moves a drawing into another row (G25, G30).
   * Omitted, the card grid, a drawing a tile among the cards (R72).
   */
  margin?: readonly ChecklistGroup[][];
  /** The cards drawn collapsed. While searching the caller passes none. */
  collapsedIds: ReadonlySet<string>;
  onToggleCollapsed: (id: string) => void;
  onToggleDone: (id: string) => void;
  onRename: (id: string, text: string) => unknown;
  onDelete: (id: string) => unknown;
  onAddChild: (parentId: string, text: string) => Promise<unknown>;
  onToggleType: (id: string) => unknown;
  onArchive: (id: string) => unknown;
  onSetDates: (id: string, startDate: string | null, dueDate: string | null) => unknown;
  /**
   * A step can be pulled out of its block; a block has nothing to leave.
   * Absent while searching, so no step offers "Move out" (FS-MKX8V R19).
   */
  onOutdent?: (id: string) => unknown;
  /**
   * The move actions one item's panel should carry — blocks among blocks,
   * steps within their own block. Handed over ready-made rather than worked
   * out here: the ends of a set are decided over every sibling, including the
   * ones this page and this filter are not showing (R6.2, R7.2), and the grid
   * only ever sees its own slice.
   */
  moveProps: (id: string) => {
    onMoveUp?: () => void;
    onMoveDown?: () => void;
  };
  /**
   * Whether this item gets a grip. Decided by the caller for the same reason
   * `moveProps` is: an item alone in its set has nothing to be dragged past,
   * and only the whole set can say so. The drag itself belongs to a
   * `DndContext` above this component — cards and steps are drop targets for
   * each other only within their own sets (R4.1, R4.2, R5.1).
   */
  canDrag: (id: string) => boolean;
  /**
   * The milestone the new-milestone composer is filling, if any. Its card is
   * ringed and starred so the target of the composer's input can be found
   * wherever it sits on the page (FS-FSFEC R33).
   */
  tracedId?: string | null;
  /**
   * Items just created, which fade in where they landed — the same arrival
   * the list gives a new row, so a card made from the composer is found.
   */
  arriving?: Readonly<Record<string, boolean>>;
  /**
   * Where a milestone's own page lives (FS-043WP R5, R6). Given it, every
   * milestone card carries a link there and an Open entry in its menu; note
   * cards and steps never do, being no milestone. The grid knows which cards
   * are milestones; the caller knows the plan and its URLs.
   */
  milestoneHref?: (id: string) => string;
  /**
   * The menu's Open on a milestone card (FS-043WP R6). Navigation stays with
   * the caller, as the URLs do; without it the menu offers no Open.
   */
  onOpenMilestone?: (id: string) => void;
  /**
   * The menu's Duplicate, on cards and steps alike (FS-F6AEE R14). The caller
   * owns the list the copy goes into, so the grid only says which item; without
   * it, and on any archived item (R15), the menu offers no Duplicate.
   */
  onDuplicate?: (id: string) => unknown;
  /**
   * The menu's Create drawing on a live milestone or note card, grid and
   * narrow fold alike (FS-KP5R3 R221): the cards that head a margin row. The
   * caller makes the drawing and places it; never on a step, a drawing's tile
   * or an archived card.
   */
  onCreateDrawing?: (id: string) => unknown;
  /**
   * Where a note's own page lives (FS-PGG2N R12, R13). Given it, a note card
   * is one link there and a child note row's text is another. The caller
   * knows the plan and its URLs.
   */
  noteHref?: (id: string) => string;
  /**
   * The menu's Rename on a note: its page, in writing mode (R14). Navigation
   * stays with the caller, as the URLs do.
   */
  onEditNote?: (id: string) => void;
  /**
   * Whether a milestone card with a page link is bounded: drawn whole while
   * it fits, done steps folded into a chip when that makes it fit, the rest a
   * link away (FS-FSFEC R48, R64–R76). Defaults to the client flag (R49);
   * tests pin either state.
   */
  boundedCards?: boolean;
  /**
   * Items the plan's search matched (FS-MKX8V R11). Each gets the match wash
   * on its own row: a step's row, a card's head. A card shown only for a
   * matching step carries none of its own.
   */
  matchedIds?: ReadonlySet<string>;
  /**
   * A search query is active (FS-MKX8V R12, R13): a bounded card draws whole,
   * with no chip or "N more", and no card offers a chevron. Drawing cards open
   * is the caller's, through `collapsedIds`. Each card's Show state is left as
   * it was.
   */
  searching?: boolean;
}

/**
 * The match wash on a card's row (FS-MKX8V R11). It bleeds a little past the
 * row on each side, margin and padding cancelling, so the fill doesn't sit
 * hard against the text and nothing moves.
 */
const ROW_WASH = cn(MATCH_WASH, '-mx-1.5 px-1.5');

/**
 * A task step's text on a bounded card (R58): line breaks kept, a long word
 * wrapping, clamped to the note row's lines.
 */
const STEP_CLAMP = cn('whitespace-pre-line break-words', clampClass(NOTE_ROW_LINES));

/**
 * A chip or overflow count (R74): when it changes it pops once. Keyed by its
 * value so a new number remounts and replays the pulse.
 */
function Count({ n, pulse }: { n: number; pulse: boolean }) {
  return (
    <span
      key={n}
      className={cn('inline-block tabular-nums', pulse && 'animate-countPulse motion-reduce:animate-none')}
    >
      {n}
    </span>
  );
}

/**
 * done / total over the task children only; notes never count as progress,
 * and nor would a drawing (FS-KP5R3 R56).
 */
function taskProgress(children: ChecklistItem[]) {
  const tasks = children.filter(isTask);
  return { done: tasks.filter((c) => c.done).length, total: tasks.length };
}

export default function ChecklistGrid({
  groups,
  collapsedIds,
  onToggleCollapsed,
  onToggleDone,
  onRename,
  onDelete,
  onAddChild,
  onToggleType,
  onArchive,
  onSetDates,
  onOutdent,
  moveProps,
  canDrag,
  tracedId = null,
  arriving = {},
  milestoneHref,
  onOpenMilestone,
  onDuplicate,
  onCreateDrawing,
  noteHref,
  onEditNote,
  boundedCards = BOUNDED_MILESTONE_CARDS,
  matchedIds,
  searching = false,
  drawings,
  margin,
}: ChecklistGridProps) {
  // Rename and add live here rather than in the list's shared edit state: the
  // two views are never on screen together, and a card's input has nothing to
  // say to the list's.
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [addingIn, setAddingIn] = useState<string | null>(null);
  const [addText, setAddText] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const addInputRef = useRef<HTMLInputElement>(null);
  // Prefixes the per-card ids the meter row's description points at.
  const uid = useId();

  // Cards whose folded done steps are shown, by the chip's Show (R72). Memory
  // only, so it goes when the grid unmounts; paging only changes `groups`.
  const [shown, setShown] = useState<ReadonlySet<string>>(() => new Set());
  const toggleShown = (id: string) =>
    setShown((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  // Each card's milestone, read by the same derivation the strip uses so the
  // two can't disagree about a card's progress or whether it is complete.
  const reading = useMemo(
    () => readMilestones(groups.flatMap((g) => [g.item, ...g.children])).milestones,
    [groups]
  );
  const milestones = useMemo(
    () => new Map<string, Milestone>(reading.map((m) => [m.id, m])),
    [reading]
  );
  // Each bounded card's fit (R48, R64–R72): a milestone with a page to point
  // at and its steps open. Anything else draws every step, as before, and so
  // does every card while searching (FS-MKX8V R12).
  const fits = useMemo(() => {
    const out = new Map<string, CardFit<ChecklistItem>>();
    if (!boundedCards || !milestoneHref || searching) return out;
    for (const { item, children } of groups) {
      if (milestones.has(item.id) && !collapsedIds.has(item.id)) {
        out.set(item.id, fitCard(children, shown.has(item.id)));
      }
    }
    return out;
  }, [boundedCards, milestoneHref, searching, groups, milestones, collapsedIds, shown]);
  // What is folding in or out right now, card by card (R74–R76).
  const motion = useFoldMotion(
    useMemo(
      () =>
        new Map<string, CardFrame>(
          [...fits].map(([id, fit]) => [
            id,
            { ids: fit.drawn.map((c) => c.id), done: fit.doneCount, more: fit.moreCount },
          ])
        ),
      [fits]
    )
  );

  // The nudge and its memory of being waved off, shared with the milestone
  // page so the offer behaves the same wherever it is made (FS-043WP R21).
  const nudges = useCompletionNudges(reading);

  // Opening the composer, or coming back after a save, puts the cursor in it
  // so steps can be entered back to back the way the add bar allows.
  useEffect(() => {
    if (addingIn && !isAdding) addInputRef.current?.focus();
  }, [addingIn, isAdding]);

  const commitEdit = (id: string) => {
    const text = editText.trim();
    if (text) onRename(id, text);
    setEditingId(null);
    setEditText('');
  };

  const submitChild = async (parentId: string) => {
    const text = addText.trim();
    if (!text || isAdding) return;
    setIsAdding(true);
    try {
      await onAddChild(parentId, text);
      setAddText('');
    } finally {
      setIsAdding(false);
    }
  };

  const duplicateFor = (item: ChecklistItem) =>
    onDuplicate && !item.archived ? () => onDuplicate(item.id) : undefined;

  const startEdit = (item: ChecklistItem) => {
    setEditingId(item.id);
    setEditText(item.description);
  };

  const renderInput = (item: ChecklistItem, className: string) => (
    <input
      autoFocus
      value={editText}
      onChange={(e) => setEditText(e.target.value)}
      onBlur={() => commitEdit(item.id)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commitEdit(item.id);
        if (e.key === 'Escape') setEditingId(null);
      }}
      aria-label={`Rename ${itemName(item)}`}
      className={cn(
        className,
        'min-w-0 flex-1 border-b border-primary/50 bg-transparent caret-primary focus:outline-none'
      )}
    />
  );

  /** `clamp` bounds the shown text only; renaming always edits it in full (R58). */
  const renderText = (item: ChecklistItem, className: string, clamp = false) =>
    editingId === item.id ? (
      renderInput(item, className)
    ) : (
      <span
        onClick={() => startEdit(item)}
        className={cn(className, 'min-w-0 flex-1 cursor-text', clamp && STEP_CLAMP)}
      >
        {item.description}
      </span>
    );

  /**
   * A milestone card's title when it has a page: the way in (FS-043WP R5, R7,
   * R42, R43). A real link, so cmd-, ctrl- and middle-click open a new tab;
   * a click never renames, and Rename from the menu puts the input in its
   * place (G21). The ↗ is the link's own, decorative, shown on card hover or
   * keyboard focus and never on touch (G17).
   */
  const renderTitleLink = (item: ChecklistItem, href: string, className: string) =>
    editingId === item.id ? (
      renderInput(item, className)
    ) : (
      <Link
        href={href}
        aria-label={`Open ${item.description}`}
        className={cn(
          className,
          'group/title min-w-0 flex-1 rounded-sm outline-none transition-colors',
          'hover:text-primary focus-visible:text-primary focus-visible:ring-2 focus-visible:ring-ring/60'
        )}
      >
        {item.description}
        <ArrowUpRight
          aria-hidden
          strokeWidth={1.75}
          className={cn(
            'ml-1 inline-block h-3.5 w-3.5 align-[-1px] opacity-0 transition-opacity',
            'group-hover/card:opacity-100 group-focus-visible/title:opacity-100',
            '[@media(hover:none)]:hidden'
          )}
        />
      </Link>
    );

  /**
   * A card's meter row: progress (or "N notes"), then the date chip. The
   * meter is the whole point of the card: progress at a glance without
   * opening anything. A block whose children are all notes has no progress to
   * show, so it says what it holds instead. Outside a search the whole row
   * folds the card, its chevron at the right end (FS-043WP R44), above a note
   * card's stretched link (R46). Its name is the action (G19), so what it
   * shows is its description.
   */
  const renderMeterRow = (
    item: ChecklistItem,
    {
      done,
      total,
      noteCount,
      collapsed,
    }: { done: number; total: number; noteCount: number; collapsed: boolean }
  ) => {
    const shownId = `${uid}-meter-${item.id}`;
    const shows = (
      // `contents`: a wrapper the description can point at that leaves the
      // pieces in the row's own flex layout.
      <span id={shownId} className="contents">
        {total > 0 ? (
          <ProgressMeter done={done} total={total} />
        ) : (
          <span className="text-sm text-foreground/45">
            {noteCount === 1 ? '1 note' : `${noteCount} notes`}
          </span>
        )}
        <ItemDateChip item={item} />
      </span>
    );
    // No toggle while searching: the card draws open (FS-MKX8V R13).
    if (searching) {
      return <div className="mt-2.5 flex items-center gap-2.5">{shows}</div>;
    }
    return (
      <button
        type="button"
        aria-expanded={!collapsed}
        aria-label={`${collapsed ? 'Expand' : 'Collapse'} ${itemName(item)}`}
        aria-describedby={shownId}
        onClick={() => onToggleCollapsed(item.id)}
        className="group/meter relative z-10 mt-2.5 flex w-full items-center gap-2.5 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
      >
        {shows}
        <ChevronRight
          aria-hidden
          className={cn(
            '-mr-1 ml-auto h-4 w-4 shrink-0 text-foreground/35 transition-[transform,color] duration-200',
            'group-hover/meter:text-primary group-focus-visible/meter:text-primary',
            !collapsed && 'rotate-90'
          )}
        />
      </button>
    );
  };

  /**
   * A note's card text, upright on paper (FS-PGG2N R10, R11, R47, R48): the
   * card is already paper, so its text is set straight on it; a row's text
   * sits in a small chip of its own. Line breaks are kept and the text
   * clamps, and a long unbroken URL wraps rather than widening the card
   * (FS-49CQ2 R23). Clicking it never renames: notes are written on their
   * page, so a row's chip is a link there (R13) and the card has its own
   * stretched link (R12).
   */
  const renderNoteText = (item: ChecklistItem, place: 'card' | 'row') => {
    const size = place === 'card' ? 'text-base leading-6' : 'text-sm leading-5';
    if (editingId === item.id) return renderInput(item, cn(size, 'text-foreground/88'));
    if (place === 'card') {
      // An index card: when the text runs past one line, its first line sits
      // over a rule (FS-PGG2N, Change: off-white paper). Only the look: the
      // text is the same card text, a single line gets no rule.
      const text = cardText(item);
      const cut = text.indexOf('\n');
      return (
        <span
          data-note-text={item.id}
          className={cn(
            size,
            'min-w-0 flex-1 whitespace-pre-line break-words text-foreground/88',
            clampClass(NOTE_CARD_LINES)
          )}
        >
          {cut < 0 ? (
            text
          ) : (
            <>
              <span
                data-note-head
                className="inline-block w-full border-b border-[hsl(var(--note-rule))] pb-1 font-medium text-foreground"
              >
                {text.slice(0, cut)}
              </span>
              {text.slice(cut)}
            </>
          )}
        </span>
      );
    }
    const href = !item.archived && noteHref?.(item.id);
    return (
      <span className="min-w-0 flex-1">
        {href ? (
          <Link
            href={href}
            data-note-text={item.id}
            className={cn(NOTE_ROW_LINK, 'text-sm leading-5')}
          >
            {cardText(item)}
          </Link>
        ) : (
          <span data-note-text={item.id} className={cn(NOTE_ROW_CHIP, 'text-sm leading-5')}>
            {cardText(item)}
          </span>
        )}
      </span>
    );
  };

  /** A note's Rename opens its page in writing mode, where there is one (R14). */
  const editFor = (item: ChecklistItem) =>
    isNote(item) && onEditNote ? () => onEditNote(item.id) : () => startEdit(item);

  /** A milestone's or a note's card: the head, its meter and its steps. */
  const renderCard = ({ item, children }: ChecklistGroup) => {
        const collapsed = collapsedIds.has(item.id);
        const milestone = milestones.get(item.id);
        const { done, total } = milestone?.steps ?? taskProgress(children);
        const noteCount = children.length - total;
        const composing = addingIn === item.id;
        const complete = !!milestone && isComplete(milestone);
        const traced = item.id === tracedId;
        const openHref = milestone && milestoneHref?.(item.id);
        const noteOpenHref = isNote(item) && !item.archived && noteHref?.(item.id);
        const fit = fits.get(item.id) ?? null;
        const drawn = fit?.drawn ?? children;
        // The drawn rows, plus any still folding out, in plan order (R74).
        const drawnIds = new Set(drawn.map((c) => c.id));
        const rows = fit
          ? children.filter((c) => drawnIds.has(c.id) || motion.leaving.has(c.id))
          : children;
        const isShown = shown.has(item.id);
        const titleClass = cn(
          'text-base leading-6 text-foreground',
          children.length > 0 && 'font-medium',
          item.done && 'line-through text-foreground/50'
        );

        // One step's row content: the same whether it is drawn or folding out.
        const stepBody = (child: ChecklistItem, childHandle: ReactNode) => (
          <>
            {isNote(child) ? (
              <span
                aria-hidden
                className="mt-[9px] h-1 w-1 shrink-0 rounded-full bg-foreground/30"
              />
            ) : (
              <span className="mt-[2px] shrink-0">
                <Checkbox
                  id={`card-step-${child.id}`}
                  checked={child.done}
                  onCheckedChange={() => onToggleDone(child.id)}
                  aria-label={`Mark ${child.description} done`}
                />
              </span>
            )}
            {isNote(child)
              ? renderNoteText(child, 'row')
              : renderText(
                  child,
                  cn(
                    'text-sm leading-5',
                    child.done ? 'text-foreground/40 line-through' : 'text-foreground/80'
                  ),
                  !!fit
                )}
            <ItemDateChip item={child} className="self-center" />
            {childHandle && (
              <span className="self-center" onClick={(e) => e.stopPropagation()}>
                {childHandle}
              </span>
            )}
            <span className="self-center" onClick={(e) => e.stopPropagation()}>
              <ItemActions
                item={child}
                onEdit={editFor(child)}
                onToggleType={() => onToggleType(child.id)}
                onDuplicate={duplicateFor(child)}
                onArchive={() => onArchive(child.id)}
                onDelete={() => onDelete(child.id)}
                onSetDates={(start, due) => onSetDates(child.id, start, due)}
                onOutdent={onOutdent && (() => onOutdent(child.id))}
                {...moveProps(child.id)}
              />
            </span>
          </>
        );

        return (
          <SortableItem
            key={item.id}
            id={item.id}
            label={itemName(item)}
            disabled={!canDrag(item.id)}
            // The card is its own hover group; the shared grip waits on a row.
            handleClassName="group-hover/card:opacity-100"
          >
          {({ bind, handle }) => (
          <div
            {...bind}
            data-checklist-card={item.id}
            data-complete={complete || undefined}
            data-traced={traced || undefined}
            data-actions-anchor
            className={cn(
              'group/card relative px-4 py-4 backdrop-blur-sm',
              'transition-[background-color,box-shadow,filter] duration-300',
              // No border to thicken on hover — the fill lifts instead, and
              // an ember glow sits under it, the same one the Add button
              // wears once there is something to add. A note is an index
              // card of off-white paper instead: a squarer corner, its fold,
              // and a hover that only dims the paper a touch, no ember
              // (FS-PGG2N, Change: off-white paper).
              isNote(item)
                ? 'note-paper note-fold rounded-md hover:brightness-[.985]'
                : 'rounded-xl bg-foreground/[0.04] hover:bg-foreground/[0.06] hover:shadow-[0_2px_18px_-12px_rgba(247,111,83,0.55)]',
              // Complete: the hover glow, held, with a hairline of ember so
              // it reads as a state rather than a hover.
              complete &&
                'shadow-[0_0_0_1px_rgba(247,111,83,0.28),0_4px_24px_-10px_rgba(247,111,83,0.6)]',
              item.done && 'opacity-60',
              // Traced: a ring of ember, composing with any glow above. Inside
              // on a note, whose folded corner clips anything outside it.
              traced && cn('ring-2 ring-primary/60', isNote(item) && 'ring-inset'),
              arriving[item.id] && 'animate-fadeIn'
            )}
          >
            {/* The way into a note: the whole card, as one real link that
                opens in a new tab and copies (R12). Stretched under the
                card's controls, which sit above it; a drag starts only on
                the grip, so it never opens. */}
            {noteOpenHref && (
              <Link
                href={noteOpenHref}
                aria-label={`Open note: ${itemName(item)}`}
                className="absolute inset-0 rounded-[inherit] outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60"
              />
            )}
            {/* Head: what the block is, and how far along it is. */}
            <div
              className={cn(
                'flex items-start gap-2.5 rounded-md',
                matchedIds?.has(item.id) && ROW_WASH
              )}
            >
              {/* A note has no checkbox and, on paper, no icon either. */}
              {!isNote(item) && (
                <span className="mt-[3px] shrink-0">
                  <Checkbox
                    id={`card-${item.id}`}
                    checked={item.done}
                    onCheckedChange={() => onToggleDone(item.id)}
                    aria-label={`Mark ${item.description} done`}
                  />
                </span>
              )}
              {isNote(item)
                ? renderNoteText(item, 'card')
                : openHref
                  ? renderTitleLink(item, openHref, titleClass)
                  : renderText(item, titleClass)}
              {traced && (
                <span
                  aria-hidden
                  data-traced-mark
                  className="shrink-0 text-sm leading-6 text-primary"
                >
                  ✦
                </span>
              )}
              {handle && (
                <span
                  className="relative z-10 mt-[1px] shrink-0"
                  onClick={(e) => e.stopPropagation()}
                >
                  {handle}
                </span>
              )}
              <span
                className="relative z-10 mt-[1px] shrink-0"
                onClick={(e) => e.stopPropagation()}
              >
                <ItemActions
                  item={item}
                  onOpen={
                    openHref && onOpenMilestone
                      ? () => onOpenMilestone(item.id)
                      : undefined
                  }
                  onEdit={editFor(item)}
                  onToggleType={() => onToggleType(item.id)}
                  onDuplicate={duplicateFor(item)}
                  onCreateDrawing={
                    onCreateDrawing && !item.archived
                      ? () => onCreateDrawing(item.id)
                      : undefined
                  }
                  onArchive={() => onArchive(item.id)}
                  onDelete={() => onDelete(item.id)}
                  onSetDates={(start, due) => onSetDates(item.id, start, due)}
                  {...moveProps(item.id)}
                />
              </span>
            </div>

            {children.length > 0 &&
              renderMeterRow(item, { done, total, noteCount, collapsed })}
            {children.length === 0 && (
              <ItemDateChip item={item} className="mt-2" />
            )}

            {/* Every step done: say so and offer to close it. Only an offer,
                through the checkbox's own handler; nothing here sets done on
                its own (R10, R11, R13). */}
            {milestone && nudges.shows(milestone) && (
              <CompletionNudge
                title={item.description}
                onClose={() => onToggleDone(item.id)}
                onDismiss={() => nudges.dismiss(milestone)}
                className="mt-2.5"
              />
            )}

            {/* Steps. Folded away with the same state the list folds with, so
                a block collapsed here is collapsed there. */}
            {children.length > 0 && !collapsed && (
              // Only drawn steps are drag sources and drop targets (R60).
              <SortableContext
                items={drawn.map((c) => c.id)}
                strategy={verticalListSortingStrategy}
              >
              <ul className="relative z-10 mt-3 space-y-0.5 border-t border-foreground/[0.07] pt-2.5">
                {/* The done chip, a way to the page, and beside it the
                    Show / Hide toggle that waits for a hover (R69, R71). */}
                {openHref && fit && fit.doneCount > 0 && (
                  <li className="group/chip flex items-center gap-1.5 py-1">
                    <Link
                      href={openHref}
                      aria-label={`${fit.doneCount} done steps: open ${item.description}`}
                      className="ml-[3px] inline-flex items-center rounded-full bg-foreground/[0.06] px-2 py-px text-[11px] leading-4 text-foreground/50 outline-none transition-colors hover:text-primary focus-visible:text-primary focus-visible:ring-2 focus-visible:ring-ring/60"
                    >
                      <Count n={fit.doneCount} pulse={motion.pulses.has(`${item.id}:done`)} />
                      &nbsp;done
                    </Link>
                    <button
                      type="button"
                      aria-expanded={isShown}
                      aria-label={`${isShown ? 'Hide' : 'Show'} done steps: ${item.description}`}
                      onClick={() => toggleShown(item.id)}
                      className="rounded-sm text-[11px] leading-4 text-foreground/40 opacity-0 outline-none transition-[opacity,color] hover:text-primary focus-visible:text-primary focus-visible:opacity-100 group-hover/chip:opacity-100 [@media(hover:none)]:opacity-100"
                    >
                      {isShown ? 'Hide' : 'Show'}
                    </button>
                  </li>
                )}
                {rows.map((child) =>
                  !drawnIds.has(child.id) ? (
                    // Folding out (R74): drawn a moment longer, inert, then gone.
                    <li
                      key={child.id}
                      aria-hidden
                      inert
                      data-folding={child.id}
                      className="grid animate-foldOut motion-reduce:hidden"
                    >
                      <div
                        className={cn(
                          'flex min-h-0 items-start gap-2.5 overflow-hidden rounded-md py-1 animate-rowLiftOut motion-reduce:animate-none',
                          matchedIds?.has(child.id) && ROW_WASH
                        )}
                      >
                        {stepBody(child, null)}
                      </div>
                    </li>
                  ) : (
                    <SortableItem
                      key={child.id}
                      id={child.id}
                      label={itemName(child)}
                      disabled={!canDrag(child.id)}
                    >
                      {({ bind, handle: childHandle }) => {
                        const entering = motion.entering.has(child.id);
                        return (
                          <li
                            {...bind}
                            className={cn(
                              'group/row grid',
                              entering && 'animate-foldIn motion-reduce:animate-none'
                            )}
                          >
                            <div
                              className={cn(
                                'flex min-h-0 items-start gap-2.5 rounded-md py-1 transition-opacity',
                                matchedIds?.has(child.id) && ROW_WASH,
                                entering &&
                                  'overflow-hidden animate-rowLiftIn motion-reduce:animate-none',
                                // The last row above the overflow fades, so the
                                // list reads as going on (R68); a hover brings it back.
                                fit?.fadedId === child.id &&
                                  'opacity-40 focus-within:opacity-100 group-hover/row:opacity-100'
                              )}
                            >
                              {stepBody(child, childHandle)}
                            </div>
                          </li>
                        );
                      }}
                    </SortableItem>
                  )
                )}
                {/* Rows that don't fit: a way to the page, never an inline
                    expand (R68). */}
                {openHref && fit && fit.moreCount > 0 && (
                  <li className="flex justify-end py-1">
                    <Link
                      href={openHref}
                      aria-label={`${fit.moreCount} more steps: open ${item.description}`}
                      className="rounded-sm text-xs leading-4 text-foreground/40 outline-none transition-colors hover:text-primary focus-visible:text-primary focus-visible:ring-2 focus-visible:ring-ring/60"
                    >
                      <Count n={fit.moreCount} pulse={motion.pulses.has(`${item.id}:more`)} /> more
                    </Link>
                  </li>
                )}
              </ul>
              </SortableContext>
            )}

            {/* Nesting by hand: in a block, a step goes in the block. No Tab
                gesture to know about. Quiet until the card is hovered, so a
                page of blocks isn't a page of buttons. */}
            {!isNote(item) && !collapsed && (
              <div className={cn('mt-1', children.length === 0 && 'mt-2')}>
                {composing ? (
                  <div className="ml-[3px] flex items-center gap-[13px] border-b border-foreground/[0.12] py-1 pl-0 focus-within:border-primary/50">
                    <Plus
                      aria-hidden
                      strokeWidth={1.75}
                      className="h-3.5 w-3.5 shrink-0 text-primary/70"
                    />
                    <input
                      ref={addInputRef}
                      value={addText}
                      onChange={(e) => setAddText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') submitChild(item.id);
                        if (e.key === 'Escape') {
                          setAddingIn(null);
                          setAddText('');
                        }
                      }}
                      onBlur={() => {
                        if (!addText.trim()) setAddingIn(null);
                      }}
                      readOnly={isAdding}
                      placeholder="Add a step…"
                      aria-label={`Add a step to ${item.description}`}
                      className="min-w-0 flex-1 bg-transparent text-sm leading-5 text-foreground caret-primary placeholder:italic placeholder:text-foreground/35 focus:outline-none read-only:opacity-60"
                    />
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setAddingIn(item.id)}
                    className="ml-[3px] flex items-center gap-[13px] py-1 text-sm text-foreground/0 outline-none transition-colors group-hover/card:text-foreground/40 hover:!text-primary focus-visible:text-primary [@media(hover:none)]:text-foreground/40"
                  >
                    <Plus strokeWidth={2} className="h-3.5 w-3.5" />
                    add step
                  </button>
                )}
              </div>
            )}
          </div>
          )}
          </SortableItem>
        );
  };

  /**
   * A drawing's tile (FS-KP5R3 R68): its menu is the drawing's own (R58),
   * Rename renaming the title in place. Its grip drags it among the tiles.
   */
  const renderTile = (item: ChecklistItem, tilt: 'left' | 'right' | null) => (
    <SortableItem
      key={item.id}
      id={item.id}
      label={itemName(item)}
      disabled={!canDrag(item.id)}
      handleClassName="group-hover/card:opacity-100"
    >
      {({ bind, handle }) => (
        <DrawingTile
          bind={bind}
          planId={drawings?.planId ?? ''}
          item={item}
          clipped={drawings?.clippedId === item.id}
          caption={drawings?.captionOf?.(item.id)}
          tilt={tilt}
          title={
            editingId === item.id ? (
              <span className="relative z-10 flex">{renderInput(item, 'text-sm font-semibold leading-5')}</span>
            ) : (
              item.description
            )
          }
          handle={handle}
          actions={
            <ItemActions
              item={item}
              onEdit={() => startEdit(item)}
              onArchive={() => onArchive(item.id)}
              onDelete={() => onDelete(item.id)}
              {...moveProps(item.id)}
            />
          }
          matched={matchedIds?.has(item.id)}
          highlighted={drawings?.highlightedId === item.id}
          arriving={arriving[item.id]}
        />
      )}
    </SortableItem>
  );

  /** The copy of a drawing's tile a margin drag's overlay carries (R212). */
  const renderTileCopy = (id: string) => {
    const item = groups.find((g) => g.item.id === id)?.item;
    return item ? (
      <DrawingTile
        copy
        planId={drawings?.planId ?? ''}
        item={item}
        clipped={drawings?.clippedId === item.id}
        title={item.description}
        actions={null}
      />
    ) : null;
  };

  const isDrawingGroup = (g: ChecklistGroup) => g.item.type === 'drawing';
  // Cards and tiles are separate drag sets: a card moves among cards, with its
  // drawings (FS-KP5R3 G28), and a tile into a row of the margin reading
  // (R210) or, folded, among the tiles.
  const cardIds = groups.filter((g) => !isDrawingGroup(g)).map((g) => g.item.id);
  const tileIds = groups.filter(isDrawingGroup).map((g) => g.item.id);

  return (
    <SortableContext items={cardIds} strategy={rectSortingStrategy}>
    <SortableContext id={MARGIN_SET} items={tileIds} strategy={rectSortingStrategy}>
    {margin ? (
      <PlanMargin
        rows={margin.map((row) => {
          const head = isDrawingGroup(row[0]) ? null : row[0];
          const beside = head ? row.slice(1) : row;
          return {
            key: head?.item.id ?? 'lead',
            head: head?.item.id ?? null,
            card: head && renderCard(head),
            tiles: beside.map((g, i) => renderTile(g.item, i % 2 === 0 ? 'left' : 'right')),
            tileIds: beside.map((g) => g.item.id),
            beside: besidePhrase(head ? { kind: 'item', item: head.item } : { kind: 'lead' }),
          };
        })}
        copyOf={renderTileCopy}
      />
    ) : (
      // items-start so a one-line block stays one line instead of stretching to
      // its neighbour's height — a block with no steps yet should look like it.
      <div className="grid grid-cols-cards items-start gap-4">
        {groups.map((g) => (isDrawingGroup(g) ? renderTile(g.item, null) : renderCard(g)))}
      </div>
    )}
    </SortableContext>
    </SortableContext>
  );
}
