'use client';

import { useState, useEffect, useRef, useMemo } from 'react';
import {
  fetchChecklist,
  createChecklistItem,
  updateChecklistItem,
  deleteChecklistItem,
  updateChecklistDates,
  ChecklistItem,
  scope,
  ScopeEnum,
  archiveChecklistItem,
  fetchArchivedChecklist,
  reorderChecklistItems,
  ChecklistResponse,
} from '@/services/api';
import {
  announcePlanItemsChanged,
  onPlanItemsChanged,
} from '@/lib/planItemsChanged';
import {
  applyOrder,
  moveOneStep,
  moveOnto,
  siblingsOf,
  type MoveDirection,
} from '@/lib/reorder';
import {
  moveDrawingOnto,
  moveDrawingStep,
  moveRowOnto,
  moveRowStep,
  placeAtSlot,
  placeLastInRow,
  planRows,
} from '@/lib/marginOrder';
import { besidePhrase, clipToastWords, marginRows, reclipWords } from '@/lib/margin';
import { clippedItemIn, useBoardLink } from '@/lib/useBoardLink';
import { DrawingRowText, drawingSpotId, FROM_YOUR_BOARD } from '@/components/DrawingTile';
import { useWideEnough } from '@/components/PlanMargin';
import {
  DndContext,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import SortableItem from '@/components/SortableItem';
import {
  marginCollision,
  marginKeyboardCoordinates,
  marginLandingOf,
} from '@/lib/marginCollision';
import { getChecklistSuggestion } from '@/api/insights';
import { useEntitlements } from '@/context/EntitlementsContext';
import { duplicateChecklistItem } from '@/api/checklists';
import { createPlanDrawing } from '@/api/drawings';
import { drawingDocument } from '@/drawing/document/drawingDocument';
import { makeThumbnail } from '@/drawing/thumbnail';
import { errorCode, NOTE_HAS_COMMENTS_MESSAGE } from '@/api/client';
import { insertDuplicate } from '@/lib/duplicate';
import {
  cardText,
  itemName,
  NOTE_ROW_CHIP,
  NOTE_ROW_LINK,
  notePageHref,
} from '@/lib/noteText';
import { useParams } from 'next/navigation';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useToast } from '@/components/ui/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Card } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { cn } from '@/lib/utils';
import {
  type ChecklistGroup,
  collapsedCount,
  findAddBarTarget,
  groupChecklistItems,
  resolveAddBarTarget,
  visibleRows,
} from '@/lib/nesting';
import { pagesOf, PAGE_SIZE } from '@/lib/paging';
import ChecklistGrid from '@/components/ChecklistGrid';
import MilestoneRibbon from '@/components/MilestoneRibbon';
import MilestoneComposer from '@/components/MilestoneComposer';
import { isTask, readMilestones } from '@/lib/milestones';
import { MATCH_WASH, searchRows } from '@/lib/itemSearch';
import ItemActions from '@/components/ItemActions';
import { ItemSearchBox } from '@/components/ItemSearchBox';
import ItemDateChip from '@/components/ItemDateChip';
import DeleteConfirm from '@/components/DeleteConfirm';
import { findDayEntries, removeDayEntries, type DayEntryRef } from '@/lib/dayPlanLinks';
import { loadCollapsedIds, saveCollapsedIds } from '@/lib/collapsedGroups';
import { loadMarginHidden, saveMarginHidden } from '@/lib/marginVisibility';
import { format } from 'date-fns';
import {
  CalendarIcon,
  CheckCircle2,
  Clock,
  Plus,
  Trash2,
  XCircle,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  ArrowUpDown,
  Info,
  CheckSquare,
  FileText,
  ChevronsDownUp,
  ChevronsUpDown,
  PanelRight,
  PanelRightDashed,
  LayoutGrid,
  List,
  Shapes,
  ArrowUpRight,
} from 'lucide-react';

interface Plan {
  id: string;
  name: string;
  planType: string;
  focus?: string;
  description?: string;
  dailyReset: boolean;
}

interface VideoSuggestion {
  title: string;
  url: string;
  source: string;
  type: string;
  description: string;
}

// Blocks are taller than rows, so a page of them is shorter (FS-0008 R26).
// Twelve is twice the old six, and fills a 3-wide grid four deep or a 2-wide
// grid six deep with no ragged last row.
const GRID_PAGE_SIZE = 12;

// The list area's one height cap, min(80vh, 60rem), in its two forms (FS-0008
// R27): a single page is bounded by it and hugs its content below it, a paged
// list is fixed at it. 80vh keeps the card on a short screen; on a tall one
// 60rem stops the window before it leaves a band of empty space. The two
// drifting apart is how page 2 used to shrink the board; the shared-cap test
// in Todo.pinned-add-bar.test.tsx ("should use one cap expression for both
// states") fails if they do again. Each string is written out whole because
// Tailwind only generates classes it finds literally.
const LIST_AREA_HEIGHT = {
  hug: '-mx-1 max-h-[min(80vh,60rem)] overflow-y-auto px-1',
  paged: '-mx-1 h-[min(80vh,60rem)] overflow-y-auto px-1',
} as const;

// Where the list / blocks choice is remembered, per device rather than per
// plan: it says how you like to read a plan, not something about one plan.
const VIEW_KEY = 'checklistView';

// Previous / next share their quiet register with the header's collapse-all
// toggle (FS-0008 R5); a disabled one only dims, since it can't be hovered.
const pageButtonClass =
  'flex items-center transition-colors hover:text-primary focus-visible:text-primary disabled:pointer-events-none disabled:opacity-30';

// Nothing collapsed: what both readings draw from while searching (FS-MKX8V R12).
const NO_IDS: ReadonlySet<string> = new Set();

interface TodoProps {
  /**
   * The list is always long-term: the daily scope is retired (FS-02JBZ R62,
   * R91) and the Day plan is its own section. Kept so the plan page's
   * `fixedTaskType="longterm"` still type-checks.
   */
  fixedTaskType?: 'longterm';
  /** Surfaces the All | Notes | Checklist | Drawings filter tabs over the list (longterm only). */
  enableTypeFilter?: boolean;
}

type ListTypeFilter = 'all' | 'note' | 'task' | 'drawing';

const isDrawing = (item: { type?: string | null }) => item.type === 'drawing';

/**
 * A drawing made from a card is "Drawing for ‹card›" (a note by its first line), cut to the 200
 * characters plan-service allows, counted as it counts them, in code points, with trailing
 * whitespace trimmed (FS-KP5R3 R223, G8).
 */
const cardDrawingTitle = (card: ChecklistItem) =>
  Array.from(`Drawing for ${itemName(card)}`).slice(0, 200).join('').trimEnd();

const CREATE_DRAWING_FAILED = "Couldn't create the drawing. Please try again.";

/** The 1-based page holding an item, heading a group or inside one, or null. */
function pageHolding(pages: readonly ChecklistGroup[][], id: string): number | null {
  const index = pages.findIndex((p) =>
    p.some((g) => g.item.id === id || g.children.some((c) => c.id === id))
  );
  return index === -1 ? null : index + 1;
}

// How long a drawing arrived at by `#drawing-<id>` stays highlighted (FS-KP5R3 G32).
const ARRIVAL_HIGHLIGHT_MS = 2000;

export default function Todo({
  enableTypeFilter = false,
}: TodoProps = {}) {
  const params = useParams();
  const planId = params?.planId as string;
  const router = useRouter();
  const { toast } = useToast();

  // First-time hint for Tab-to-nest, rate-limited to once per 24h.
  const TAB_HINT_KEY = 'tabHintLastShown';
  const TAB_HINT_TTL_MS = 24 * 60 * 60 * 1000;
  const maybeShowTabHint = () => {
    if (typeof window === 'undefined') return;
    const last = Number(window.localStorage.getItem(TAB_HINT_KEY) ?? 0);
    if (Date.now() - last < TAB_HINT_TTL_MS) return;
    window.localStorage.setItem(TAB_HINT_KEY, String(Date.now()));
    toast({
      title: 'Tip: Tab to nest',
      description:
        'Tab nests the add bar under the item above, so what you add goes in as its child. Shift+Tab brings it back to top level.',
      position: 'bottom-left',
    });
  };
  const [todos, setTodos] = useState<ChecklistItem[]>([]);
  // Where a move just put an item, read out politely rather than interrupting.
  // The panel closes on the move, so without this the keyboard path lands the
  // item somewhere with nothing said about where.
  const [moveAnnouncement, setMoveAnnouncement] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Task type: always long-term. The daily scope is retired and the plan
  // page's Day plan is its own section, not a <Todo> (FS-02JBZ R62, R91).
  // 'archived' stays in the type only for the `taskType === 'archived'`
  // branches below, which nothing has set since the internal switcher went;
  // the cast keeps TypeScript from narrowing them into errors until the
  // component is reshaped (the archived list is driven by showArchived).
  const taskType = 'longterm' as 'longterm' | 'archived';

  // Filter tab for All | Notes | Checklist | Drawings (only used when enableTypeFilter).
  const [listTypeFilter, setListTypeFilter] = useState<ListTypeFilter>('all');

  // The Items search (FS-MKX8V). Component state only, never stored anywhere
  // (R21); an empty or whitespace-only query is no query (R4).
  const [query, setQuery] = useState('');

  // Which page of top-level items the list is showing (FS-0008 R3). Never
  // stored: a fresh mount starts on page 1 (R9), unlike collapse state.
  const [page, setPage] = useState(1);
  // Whether the items read as a list of rows or as blocks of progress. Blocks
  // are the default: a parent with its steps inside it is what a plan mostly
  // is, and a card says how far along each one is without being opened.
  // Loaded in an effect, not the initializer — there is no storage during the
  // server render — so the first paint is always the default.
  const [view, setView] = useState<'list' | 'grid'>('grid');
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(VIEW_KEY);
      if (saved === 'grid' || saved === 'list') setView(saved);
    } catch {
      // Storage blocked; the toggle still works, it just isn't remembered.
    }
  }, []);
  const chooseView = (next: 'list' | 'grid') => {
    // Choosing the view already showing changes nothing, so a nest made in
    // it stays put.
    if (next === view) return;
    setView(next);
    // Either way the list bar comes back at top level: a nest from before the
    // grid would otherwise catch text typed for a milestone (FS-FSFEC R41,
    // FS-0007 R8.10).
    setAddBarParentId(null);
    try {
      window.localStorage.setItem(VIEW_KEY, next);
    } catch {
      // As above: not remembered this time.
    }
  };

  // Whether the plan's drawings are left out of the All reading (FS-KP5R3
  // R217–R219): one choice for every plan on this device. Read after mount,
  // as the view is, so the first paint shows the margin.
  const [marginHidden, setMarginHidden] = useState(false);
  useEffect(() => {
    setMarginHidden(loadMarginHidden());
  }, []);
  const chooseMarginHidden = (hidden: boolean) => {
    setMarginHidden(hidden);
    saveMarginHidden(hidden);
  };

  // An item just created, still to be caught up with: the view follows it to
  // whatever page it landed on (R16, R17), then this clears.
  const [pendingJumpId, setPendingJumpId] = useState<string | null>(null);

  // Parent Items whose children are folded away (FS-0007 R5), remembered per
  // plan and list on this device (R6). A parent not in the set is expanded.
  const [collapsedIds, setCollapsedIds] = useState<ReadonlySet<string>>(
    () => new Set()
  );
  // Mirrors collapsedIds so several changes in one event (e.g. collapse all)
  // build on each other instead of on a stale render's set.
  const collapsedIdsRef = useRef<ReadonlySet<string>>(collapsedIds);

  // Loaded in an effect, not the initializer: there is no storage during the
  // server render. The list shows "Loading tasks…" until its fetch lands, so
  // nothing renders expanded first.
  useEffect(() => {
    if (!planId) return;
    const loaded = loadCollapsedIds(planId, taskType);
    collapsedIdsRef.current = loaded;
    setCollapsedIds(loaded);
  }, [planId, taskType]);

  // Type to use when creating the next item via the add form. Task unless
  // the Notes tab is on (FS-0008 R33): every arrival, plan and non-Notes tab
  // starts it at task, and only the type icon makes a note elsewhere.
  const [newTodoType, setNewTodoType] = useState<'task' | 'note'>('task');
  const listTypeFilterRef = useRef(listTypeFilter);
  listTypeFilterRef.current = listTypeFilter;
  useEffect(() => {
    setNewTodoType(listTypeFilterRef.current === 'note' ? 'note' : 'task');
  }, [planId]);

  const [newTodo, setNewTodo] = useState('');
  // Parent the add bar is nested under (Tab), or null at top level. Never
  // persisted, so every load starts at top level (FS-0007 R8.10).
  const [addBarParentId, setAddBarParentId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const newTodoInputRef = useRef<HTMLInputElement>(null);
  // The milestone the grid's composer is filling, reported by the composer
  // (which owns its own state) so the grid can trace its card (FS-FSFEC R33).
  const [tracedId, setTracedId] = useState<string | null>(null);
  // Where an empty plan's grid invites its first milestone. The composer draws
  // the invitation into it and stands in for its resting bar with it, so it is
  // the composer's own door rather than a second one (FS-FSFEC R46, D5).
  const [invitationSlot, setInvitationSlot] = useState<HTMLDivElement | null>(
    null
  );

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [isUpdating, setIsUpdating] = useState(false);
  const editInputRef = useRef<HTMLInputElement>(null);

  // AI suggestion state
  const [suggestion, setSuggestion] = useState<string | null>(null);
  const [displaySuggestion, setDisplaySuggestion] = useState('');
  const [isSuggestionTyping, setIsSuggestionTyping] = useState(false);
  const [isFetchingSuggestion, setIsFetchingSuggestion] = useState(false);
  // A members' feature (FS-Y3QMN R33). No surface draws the suggestion today;
  // whichever does next shows it disabled with MembersOnly, and this keeps the
  // call from being made for a role without it.
  const canSuggest = useEntitlements().can('checklist_suggestions');

  // Typing animation state
  const [isTyping, setIsTyping] = useState(false);
  const [typingIndex, setTypingIndex] = useState(0);
  const [fullText, setFullText] = useState('');
  const typingSpeed = 15; // milliseconds per character (faster)

  // New todo animation state
  const [newTodoAnimations, setNewTodoAnimations] = useState<
    Record<string, boolean>
  >({});

  // Archived state
  const [showArchived, setShowArchived] = useState(false);
  const [archivedTodos, setArchivedTodos] = useState<ChecklistItem[]>([]);

  // Delete confirmation state
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [todoToDelete, setTodoToDelete] = useState<ChecklistItem | null>(null);
  // An archive or a delete of an item on today's plan, waiting on its
  // dialog (FS-9UZD3 R8), with the entries it will take off.
  const [dayPlanAsk, setDayPlanAsk] = useState<{
    action: 'archive' | 'delete';
    item: ChecklistItem;
    found: DayEntryRef[];
  } | null>(null);

  // Fetch todos on component mount and when planId or taskType changes.
  //
  // Race-condition guard: under React StrictMode (dev double-invoke) and any
  // parent re-render that causes this effect to re-fire mid-flight, multiple
  // fetches can be in-flight at once. Without a guard, whichever resolves
  // LAST wins — including the catch-block's setTodos([]) from a transient
  // error, which silently wipes data a sibling fetch had just loaded.
  //
  // `cancelled` short-circuits any state writes from a stale effect. The
  // cleanup function flips it on next-effect-run / unmount.
  useEffect(() => {
    let cancelled = false;

    const loadTodos = async () => {
      try {
        setLoading(true);
        // Bare array, not {statusCode, message, result} — serialized (FS-0004).
        let items: ChecklistItem[];

        if (taskType === 'archived') {
          items = await fetchArchivedChecklist(planId);
        } else {
          items = await fetchChecklist(
            planId,
            'longterm'
          );
        }

        if (cancelled) return;
        setTodos(items);
        setError(null);
      } catch (error) {
        if (cancelled) return;
        console.error('Failed to fetch checklist items:', error);
        setError('Failed to load tasks. Please try again later.');
        // Intentionally do NOT setTodos([]) here. A transient gateway/gRPC
        // error shouldn't wipe data that a successful concurrent fetch may
        // already have loaded. Stale-but-correct beats empty-and-wrong.
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    loadTodos();

    return () => {
      cancelled = true;
    };
  }, [planId, taskType]);

  // Another part of the page wrote this plan's items (the Day plan section's
  // "Also mark done" or Add, FS-02JBZ R77): re-read quietly, no loading
  // state, so the progress strip moves. A failed re-read keeps what is shown.
  const announcingRef = useRef(false);
  // Tells the page this plan's items changed, once a write from this list has
  // landed (FS-02JBZ R77, FS-9UZD3 R1): the Day plan card re-reads, so a rename,
  // a done, an archive or a delete shows there without a refocus. The dispatch
  // is synchronous: the flag keeps this list from re-reading its own write.
  const announceItems = () => {
    announcingRef.current = true;
    try {
      announcePlanItemsChanged(planId);
    } finally {
      announcingRef.current = false;
    }
  };
  useEffect(() => {
    if (taskType === 'archived') return;
    let cancelled = false;
    const off = onPlanItemsChanged(planId, () => {
      if (announcingRef.current) return;
      fetchChecklist(planId, 'longterm')
        .then((items) => {
          if (!cancelled) setTodos(items);
        })
        .catch((err) => console.error('Failed to re-read checklist items:', err));
    });
    return () => {
      cancelled = true;
      off();
    };
  }, [planId, taskType]);

  // Handle typing animation for input
  useEffect(() => {
    if (!isTyping || typingIndex >= fullText.length) return;

    const timeout = setTimeout(() => {
      setNewTodo(fullText.slice(0, typingIndex + 1));
      setTypingIndex((prevIndex) => prevIndex + 1);
    }, typingSpeed);

    return () => clearTimeout(timeout);
  }, [isTyping, typingIndex, fullText]);

  // End typing animation when complete
  useEffect(() => {
    if (isTyping && typingIndex >= fullText.length) {
      setIsTyping(false);
    }
  }, [typingIndex, fullText, isTyping]);

  // Handle typing animation for suggestion display
  useEffect(() => {
    if (!isSuggestionTyping || !suggestion) return;

    let currentIndex = 0;
    setDisplaySuggestion('');

    const interval = setInterval(() => {
      if (currentIndex < suggestion.length) {
        setDisplaySuggestion((prev) => prev + suggestion[currentIndex]);
        currentIndex++;
      } else {
        clearInterval(interval);
        setIsSuggestionTyping(false);
      }
    }, typingSpeed);

    return () => clearInterval(interval);
  }, [isSuggestionTyping, suggestion, typingSpeed]);

  // Focus on edit input when entering edit mode
  useEffect(() => {
    if (editingId && editInputRef.current) {
      editInputRef.current.focus();
    }
  }, [editingId]);

  // Toggle todo completion status
  const toggleTodo = async (id: string) => {
    // Find the todo
    const todoToToggle = todos?.find((todo) => todo.id === id);
    if (!todoToToggle) return;

    // Optimistic update
    const newDoneStatus = !todoToToggle.done;
    setTodos(
      todos?.map((todo) =>
        todo.id === id ? { ...todo, done: newDoneStatus } : todo
      )
    );

    try {
      // API update
      const response = await updateChecklistItem(
        id,
        { done: newDoneStatus },
        planId,
        'longterm'
      );
      announceItems();
    } catch (error) {
      console.error('Error toggling todo:', error);
      // Revert if exception
      setTodos(
        todos?.map((todo) =>
          todo.id === id ? { ...todo, done: todoToToggle.done } : todo
        )
      );
      setError('Failed to update task status. Please try again.');
    }
  };

  // Both ends of an item's date range at once (either may be null, which
  // clears that end). Date-only strings, inclusive, exactly what the plan
  // calendar reads — so a range set here draws a bar there.
  const setItemDates = async (
    id: string,
    startDate: string | null,
    dueDate: string | null
  ) => {
    const before = todos?.find((t) => t.id === id);
    if (!before) return;

    // scheduledTime is the deprecated mirror of start_date; clearing it here
    // keeps the chip from falling back to a date that was just removed.
    setTodos((prev) =>
      prev.map((t) =>
        t.id === id
          ? { ...t, startDate: startDate ?? undefined, dueDate: dueDate ?? undefined, scheduledTime: undefined }
          : t
      )
    );

    try {
      await updateChecklistDates(planId, id, { startDate, dueDate });
    } catch (error) {
      console.error('Error setting item dates:', error);
      setTodos((prev) => prev.map((t) => (t.id === id ? before : t)));
      setError('Failed to save the dates. Please try again.');
    }
  };

  const startEditing = (todo: ChecklistItem) => {
    setEditingId(todo.id);
    setEditText(todo.description);
  };

  const cancelEditing = () => {
    setEditingId(null);
    setEditText('');
  };

  // Check if scheduled time is in the past
  const isScheduledTimePast = (dateString: string) => {
    const scheduledDate = new Date(dateString);
    const now = new Date();
    return scheduledDate < now;
  };

  // Format date for display
  const formatScheduleTime = (dateString: string) => {
    const date = new Date(dateString);

    // Format: "Today at 3:00 PM" or "Tomorrow at 3:00 PM" or "Mon, Jan 1 at 3:00 PM"
    const today = new Date();
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    const isToday = date.toDateString() === today.toDateString();
    const isTomorrow = date.toDateString() === tomorrow.toDateString();

    const timeString = date.toLocaleTimeString([], {
      hour: 'numeric',
      minute: '2-digit',
    });

    if (isToday) {
      return `Today at ${timeString}`;
    } else if (isTomorrow) {
      return `Tomorrow at ${timeString}`;
    } else {
      return `${date.toLocaleDateString([], {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      })} at ${timeString}`;
    }
  };

  const handleMoveItem = async (id: string, scope: ScopeEnum) => {
    // optimisitic update
    const oldTodos = todos;
    const newTodos = todos?.filter((todo) => todo.id !== id);
    setTodos(newTodos);
    setEditingId(null);

    try {
      const res = await updateChecklistItem(id, { scope }, planId, scope);
      console.log('res:', res);
    } catch (error) {
      // undo optimistic update
      console.error(`Error moving item to ${scope}:`, error);
      setTodos(oldTodos);
      setError(`Error when attempting to move item to ${scope}.`);
    }
  };

  // Update todo description
  // Defaults to the list's edit buffer; the grid keeps its own and passes it.
  const updateTodoDescription = async (id: string, text: string = editText) => {
    if (text.trim() === '') return;

    // Find the original todo
    const originalTodo = todos?.find((todo) => todo.id === id);
    if (!originalTodo) return;

    const originalText = originalTodo.description;

    // Optimistic update
    setIsUpdating(true);

    const updatedText = text.trim();

    setTodos(
      todos?.map((todo) =>
        todo.id === id ? { ...todo, description: updatedText } : todo
      )
    );

    try {
      // API update
      const response = await updateChecklistItem(
        id,
        {
          description: updatedText,
        },
        planId,
        'longterm'
      );
      announceItems();
    } catch (error) {
      console.error('Error updating todo description:', error);
      // Revert if exception
      setTodos(
        todos?.map((todo) =>
          todo.id === id ? { ...todo, description: originalText } : todo
        )
      );
      setError('Failed to update task. Please try again.');
    } finally {
      setIsUpdating(false);
      setEditingId(null);
      setEditText('');
    }
  };

  // A just-created item fades in where it landed, so the eye finds it; the
  // flag clears after a second so a re-render never replays it.
  const markArriving = (id: string) => {
    setNewTodoAnimations((prev) => ({ ...prev, [id]: true }));
    setTimeout(
      () => setNewTodoAnimations((prev) => ({ ...prev, [id]: false })),
      1000
    );
  };

  // The one create path behind both add bars, the list's and the grid's
  // composer (FS-FSFEC R31, R39): the item is appended, followed to whatever
  // page it landed on (FS-0008 R16, R17) and faded in there. A search is
  // cleared as it lands, so that page is the unsearched list's and the
  // arrival is seen (FS-MKX8V R20); a failed add leaves the search alone.
  // Throws, so each bar reports a failure in its own words and keeps its
  // text to retry.
  const createArriving = async (
    text: string,
    type: 'task' | 'note',
    parentId?: string
  ): Promise<ChecklistItem> => {
    const created = await createChecklistItem(
      text,
      planId,
      'longterm',
      { type, parentId }
    );
    setTodos((prev) => [...prev, created]);
    setQuery('');
    setPendingJumpId(created.id);
    markArriving(created.id);
    // The Day plan card shows "nothing to plan from" until a plan has a task
    // (FS-QVWTD §Change: Nothing to plan from), so tell it one landed.
    if (type === 'task') announceItems();
    return created;
  };

  // Add a new todo
  const addTodo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTodo.trim() || isSubmitting || isTyping) return;

    try {
      setIsSubmitting(true);
      // addBarParent is only ever a real top-level task, never a note or a
      // child, so this can't ask for a nest the server would refuse. The add
      // bar sits outside the paged list, so its text, nesting and focus are
      // untouched by the jump to the new item's page (R18).
      await createArriving(newTodo, newTodoType, addBarParent?.id);
      // A child landing in a collapsed parent would be invisible; open it so
      // the arrival is seen, and remember that (R8.9). After the create, so a
      // failure leaves the parent as it was.
      if (addBarParent) setParentCollapsed(addBarParent.id, false);
      setNewTodo('');
    } catch (error) {
      console.error('Failed to add todo:', error);
    } finally {
      setIsSubmitting(false);
      // Keep the cursor in the add bar so items can be entered back to back,
      // including when the Add button (not Enter) was used, and so a failed
      // add leaves the text ready to retry.
      newTodoInputRef.current?.focus();
    }
  };

  // Get AI suggestion for a new todo
  const getAISuggestion = async () => {
    if (!canSuggest || isFetchingSuggestion || isTyping || isSuggestionTyping) return;

    try {
      setIsFetchingSuggestion(true);
      const suggestion = await getChecklistSuggestion(planId);
      setSuggestion(suggestion);
    } catch (error) {
      console.error('Failed to get suggestion:', error);
    } finally {
      setIsFetchingSuggestion(false);
    }
  };

  // Start typing animation for the suggestion
  const useSuggestion = () => {
    if (suggestion) {
      // Clear current input and prepare for typing animation
      setNewTodo('');
      setFullText(suggestion);
      setTypingIndex(0);
      setIsTyping(true);
      setSuggestion(null);
      setDisplaySuggestion('');
    }
  };

  // Delete a todo.
  //
  // Through the API layer like every other mutation (I-0058): the generated
  // client is the only thing that attaches the bearer token and knows the base
  // URL, and `deleteChecklistItem` is also where the touched-today stamp is
  // written (FS-KSJFR R11–R12). The hand-written `fetch` this replaced sent no
  // Authorization header and read an env var that exists nowhere in the repo,
  // so it could only ever 404. The API layer throws on a non-2xx, so there is
  // no `response.ok` to check here.
  const deleteTodo = async (todoId: string) => {
    if (!planId) return;
    const target = todos?.find((todo) => todo.id === todoId);
    if (!target) return;

    // Today's plans first (FS-9UZD3 R7): only an item on them gets a dialog.
    const found = await findDayEntries(planId, todoId, [...todos, ...archivedTodos]);
    if (found.length > 0) {
      setDayPlanAsk({ action: 'delete', item: target, found });
      return;
    }
    await runDelete(todoId, []);
  };

  const runDelete = async (todoId: string, found: DayEntryRef[]) => {
    setIsUpdating(true);
    try {
      await deleteChecklistItem(todoId, planId);

      // Remove the deleted todo from the state
      setTodos((prevTodos) => prevTodos?.filter((todo) => todo.id !== todoId));
    } catch (error) {
      console.error('Error deleting task:', error);
      setError('Failed to delete task');
      return;
    } finally {
      setIsUpdating(false);
    }
    await removeDayEntries(found);
    announceItems();
  };

  // Archive a todo
  const archiveTodo = async (id: string) => {
    const todoToArchive = todos?.find((todo) => todo.id === id);
    if (!todoToArchive) return;

    // As for a delete (FS-9UZD3 R7): look first, ask only when it's on today's plan.
    const found = await findDayEntries(planId, id, [...todos, ...archivedTodos]);
    if (found.length > 0) {
      setDayPlanAsk({ action: 'archive', item: todoToArchive, found });
      return;
    }
    await runArchive(todoToArchive, []);
  };

  // Functional updaters throughout: the look-up above means `todos` may be
  // older than the list by the time this runs.
  const runArchive = async (todoToArchive: ChecklistItem, found: DayEntryRef[]) => {
    const id = todoToArchive.id;
    // Optimistic archive
    setTodos((prev) => prev?.filter((todo) => todo.id !== id));
    setArchivedTodos((prev) => [...prev, todoToArchive]);

    try {
      await archiveChecklistItem(id, planId, 'longterm');
    } catch (error) {
      console.error('Error archiving todo:', error);
      // Restore if exception
      setTodos((prevTodos) => [...prevTodos, todoToArchive]);
      setArchivedTodos((prev) => prev?.filter((todo) => todo.id !== id));
      setError('Failed to archive task. Please try again.');
      return;
    }
    await removeDayEntries(found);
    announceItems();
  };

  // The R8 dialog's answer: Cancel changes nothing; confirm runs the action
  // and then takes the found entries off today's plans (R9).
  const confirmDayPlanAsk = () => {
    if (!dayPlanAsk) return;
    const { action, item, found } = dayPlanAsk;
    setDayPlanAsk(null);
    void (action === 'archive' ? runArchive(item, found) : runDelete(item.id, found));
  };

  // Flip type between 'task' and 'note'. A drawing has no flip (FS-KP5R3 D12).
  // Switching to 'note' optimistically clears `done` (backend enforces the same).
  const toggleTodoType = async (id: string) => {
    const todo = todos?.find((t) => t.id === id);
    if (!todo || todo.type === 'drawing') return;
    const currentType = todo.type ?? 'task';
    const nextType = currentType === 'task' ? 'note' : 'task';
    const previous = { type: currentType, done: todo.done };

    // Optimistic update
    setTodos(
      todos?.map((t) =>
        t.id === id
          ? { ...t, type: nextType, done: nextType === 'note' ? false : t.done }
          : t
      )
    );

    try {
      const response = await updateChecklistItem(
        id,
        { type: nextType },
        planId,
        'longterm'
      );
    } catch (err) {
      console.error('Error toggling item type:', err);
      setTodos((prev) =>
        prev.map((t) =>
          t.id === id ? { ...t, type: previous.type, done: previous.done } : t
        )
      );
      setError(
        // A note with comments stays a note, and says why (FS-65B3N R4, R31).
        errorCode(err) === 'NOTE_HAS_COMMENTS'
          ? NOTE_HAS_COMMENTS_MESSAGE
          : 'Failed to change item type. Please try again.'
      );
    }
  };

  // Apply the active type filter (used by the longterm "All | Notes |
  // Checklist | Drawings" tab strip). For archived, this is a no-op. Drawings
  // are read like any item (FS-KP5R3 R59): All shows them beside the item
  // they follow, Drawings shows only them, Notes and Checklist none.
  const isAll = !enableTypeFilter || taskType !== 'longterm' || listTypeFilter === 'all';
  // Under Drawings nothing here makes an item: drawings are made on the board,
  // so the add bar becomes the way there instead of a milestone composer.
  const drawingsOnly =
    enableTypeFilter && taskType === 'longterm' && listTypeFilter === 'drawing';
  const drawingCount = useMemo(() => (todos ?? []).filter(isDrawing).length, [todos]);
  // The margin's toggle is offered only in the long-term list under All while
  // the plan has a drawing (R217), and a stored "hidden" applies only where it
  // is offered, so nowhere is left with drawings gone and no way back.
  const offersMarginToggle =
    enableTypeFilter && taskType === 'longterm' && isAll && drawingCount > 0;
  // A hidden margin leaves the drawings out of All in every reading (R218):
  // they stay in `todos`, so a row's move still carries them (R57) and the
  // Drawings filter and its count still have them (R70).
  const hidesDrawings = offersMarginToggle && marginHidden;
  const filteredTodos = useMemo(() => {
    if (hidesDrawings) return (todos ?? []).filter((t) => !isDrawing(t));
    if (isAll) return todos ?? [];
    return (todos ?? []).filter((t) => (t.type ?? 'task') === listTypeFilter);
  }, [todos, isAll, hidesDrawings, listTypeFilter]);

  // The viewer's own clipped copy, if it is in this plan: the only drawing
  // that wears the clip (FS-KP5R3 G31, R75).
  const clippedId = clippedItemIn(useBoardLink(), planId);

  // Where each drawing sits, in the words a caption uses: "beside ‹item›", or
  // the lead row's (G25). Read off the whole plan, not this page or filter.
  const besideOf = useMemo(() => {
    const out = new Map<string, string>();
    for (const row of marginRows(todos ?? [])) {
      const phrase = besidePhrase(row.item ? { kind: 'item', item: row.item } : { kind: 'lead' });
      for (const d of row.drawings) out.set(d.id, phrase);
    }
    return out;
  }, [todos]);

  // What the type filter is letting through. A move steps between these, so
  // "one place" means one place as the user sees it — stepping through the
  // hidden ones would leave the screen unchanged (R7.2) — while the order the
  // request carries is still the whole set.
  const visibleIds = useMemo(
    () => new Set(filteredTodos.map((t) => t.id)),
    [filteredTodos]
  );
  // The visible milestones and notes: the rows a row's move steps among and
  // is counted in, its drawings riding with it (FS-KP5R3 G28).
  const visibleRowIds = useMemo(
    () => new Set(filteredTodos.filter((t) => !isDrawing(t)).map((t) => t.id)),
    [filteredTodos]
  );

  // How a drag starts, in the three ways an item can be picked up.
  //
  // A mouse has to travel before the gesture counts as a drag, so a click on
  // a grip is still a click and a row's own "click to tick" is unharmed. A
  // finger has to rest first: a press starts a drag, a swipe scrolls the page
  // (§Edge States). The keyboard needs neither — the grip is a button, and
  // Space picks it up — and is why this is dnd-kit at all rather than the
  // browser's own drag-and-drop.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 250, tolerance: 6 },
    }),
    useSensor(KeyboardSensor, { coordinateGetter: marginKeyboardCoordinates })
  );

  // Top-level rows, each with its visible children. Children whose parent
  // isn't in the filtered set fall through as top-level (no visual indent).
  const rowGroups = useMemo(
    () => groupChecklistItems(filteredTodos),
    [filteredTodos]
  );

  // What the search leaves of the filtered groups (FS-MKX8V R9, R10, R14):
  // whole groups, exact-tier first, and the ids that matched for the wash.
  // Over what the type filter let through, before paging (R15). No query
  // hands rowGroups back untouched.
  const searchedQuery = query.trim();
  const isSearching = searchedQuery !== '';
  // Under All, the unit is the plan's row: an item with the drawings beside
  // it, so a drawing's match shows its neighbour too (FS-KP5R3 G30) and a
  // page never splits them (G27). Under a type filter each group is its own.
  const planRowsShown = useMemo(
    () => (isAll ? planRows(rowGroups) : rowGroups.map((g) => [g])),
    [isAll, rowGroups]
  );
  const { rows: searchedRows, matchedIds } = useMemo(
    () =>
      searchRows<ChecklistGroup[], ChecklistItem>(
        planRowsShown,
        query,
        (row) => row.flatMap((g) => [g.item, ...g.children]),
        itemName
      ),
    [planRowsShown, query]
  );
  const searchedGroups = useMemo(() => searchedRows.flat(), [searchedRows]);

  // Render order: each top-level row followed by its children.
  const orderedRows = useMemo(
    () => rowGroups.flatMap((g) => [g.item, ...g.children]),
    [rowGroups]
  );

  // Pages are cut after the type filter, so what is paged is what is shown
  // (R4). The page is clamped on the way out rather than only when it changes,
  // so archiving a whole page lands on the new last page instead of an empty
  // one (R10) even before the effect below tidies the state.
  // Derived above the add bar, not below the rail, because the bar now reads
  // the current page: Tab targets what is on screen (R15).
  //
  // Blocks only make sense where nesting does, so the long-term list is the
  // only place the toggle is offered; archived stays rows whatever
  // is remembered. A block is taller than a row, hence its own page size.
  const canUseGrid = taskType === 'longterm' && !showArchived;
  const isGrid = canUseGrid && view === 'grid';

  // The plan's milestones read off the whole list, not this page or this
  // filter (FS-FSFEC R16), and off the same optimistic state the items are
  // drawn from, so a tick moves its segment at once (R20).
  const milestoneReading = useMemo(() => readMilestones(todos), [todos]);
  // An empty plan invites its first milestone instead of showing a lone bar
  // under nothing (R46). Empty means the whole list, as the strip reads it,
  // so a list the filter has emptied keeps its filter-empty text (R47); and
  // under Notes the composer makes notes, so the notes-empty text stays too.
  // A plan of only drawings shows them in its lead row, so it isn't empty.
  const invitesFirstMilestone =
    isGrid &&
    !todos.length &&
    !(enableTypeFilter && listTypeFilter === 'note') &&
    !drawingsOnly;
  const pageSize = isGrid ? GRID_PAGE_SIZE : PAGE_SIZE;

  // Cut from the searched rows, so what is paged is what is shown (FS-MKX8V
  // R15); with no query they are every row. Under All only milestones and
  // notes count: a drawing rides on its row's page, the lead row on page 1
  // (FS-KP5R3 G27). Under Drawings, the drawings are what is paged.
  // Each page keeps its rows, so the margin reading draws the rows the search
  // and the pages left, in their order, rather than cutting them again (G25, G30).
  const rowPages = useMemo(
    () =>
      pagesOf(
        searchedRows,
        pageSize,
        isAll ? (row) => !isDrawing(row[0].item) : undefined
      ),
    [searchedRows, pageSize, isAll]
  );
  const pages = useMemo(() => rowPages.map((p) => p.flat()), [rowPages]);
  const totalPages = pages.length;
  const currentPage = Math.min(Math.max(page, 1), totalPages);
  const pagedRows = rowPages[currentPage - 1];
  const pagedGroups = pages[currentPage - 1];

  // Keep the state honest once clamped, or a page the list has grown back into
  // would resurrect the moment the items return.
  useEffect(() => {
    if (currentPage !== page) setPage(currentPage);
  }, [currentPage, page]);

  // A different list, or a different slice of it, always starts again at the
  // top (R8). The list is always long-term, so in practice only the filter,
  // the view and the search query can move (FS-MKX8V R15).
  useEffect(() => {
    setPage(1);
  }, [taskType, listTypeFilter, isGrid, query]);

  // Another plan, or leaving the list for Archived, starts the search again
  // empty (FS-MKX8V R21).
  useEffect(() => {
    setQuery('');
  }, [planId, showArchived]);

  // A row lands where the list puts it, which is rarely the page being looked
  // at, so the view goes to meet it and the arrival is seen (R16, R17). Read
  // once the rows already hold it, so one rule covers both a child joining a
  // family paged away and a top-level item appended to the end. An item the
  // current filter hides has no page to go to, and nothing moves.
  useEffect(() => {
    if (!pendingJumpId) return;
    const landed = pageHolding(pages, pendingJumpId);
    if (landed) setPage(landed);
    setPendingJumpId(null);
  }, [pendingJumpId, pages]);

  // The add bar's target while nested, re-checked on every render so it drops
  // out once the parent is archived, converted, outdented or filtered out.
  // Over the whole set, not the page: a target paged away is still eligible,
  // and an add jumps back to it (R16).
  const addBarParent = useMemo(
    () => resolveAddBarTarget(rowGroups, addBarParentId),
    [rowGroups, addBarParentId]
  );
  // The grid composer's traced milestone, by the same rule: it can take steps
  // exactly when the list bar could nest under it (FS-FSFEC R38).
  const resolveMilestone = (id: string) => resolveAddBarTarget(rowGroups, id);
  // Short enough for the placeholder; the aria-label carries the full text.
  const addBarParentLabel =
    addBarParent && addBarParent.description.length > 32
      ? `${addBarParent.description.slice(0, 31).trimEnd()}…`
      : addBarParent?.description;
  // The rail only reaches the add bar from the group directly above it, which
  // is the last one on the page (R15); a target higher up, or on another page,
  // still receives the child, and the input names it instead.
  const addBarRailParentId =
    addBarParent &&
    pagedGroups[pagedGroups.length - 1]?.item.id === addBarParent.id
      ? addBarParent.id
      : null;

  // The add bar is absent in the archived view. Named because the list area's
  // scroller (FS-0008 R13) only exists to serve the pinned bar, so both keys
  // off the same answer.
  const showAddBar = taskType !== 'archived';

  // Forget an ineligible target rather than holding it, so it can't silently
  // re-nest the bar when, say, the type filter is switched back.
  useEffect(() => {
    if (addBarParentId && !addBarParent) setAddBarParentId(null);
  }, [addBarParentId, addBarParent]);

  // Tab nests the add bar under the parent above; Shift+Tab brings it back.
  // Both are swallowed even when nothing changes, so focus never leaves the
  // input mid-entry (R8.2–R8.8).
  const handleAddBarKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Tab') return;
    e.preventDefault();
    if (e.shiftKey) {
      setAddBarParentId(null);
    } else if (!addBarParent) {
      // The page's groups, not the whole set: the gesture means "the item
      // above", and the item above is the last one on screen (R15).
      const target = findAddBarTarget(pagedGroups);
      setAddBarParentId(target?.id ?? null);
      // Joining a collapsed parent opens it, so what you type lands in view
      // and the parent's own rail is there for the bar's to meet (R8.9).
      // Not while searching: every group draws open then, and searching
      // saves nothing (FS-MKX8V R12). The add clears the query, then opens
      // the parent it joins as any add does.
      if (target && !isSearching) setParentCollapsed(target.id, false);
    }
  };

  // Each row's place on a guide rail: a parent with visible children starts
  // one and its children continue it. Rows not in the map draw no rail.
  // A childless parent also starts one while the add bar is joining it.
  const guideRail = useMemo(() => {
    const roles = new Map<string, 'parent' | 'child'>();
    for (const { item, children } of rowGroups) {
      if (children.length === 0 && item.id !== addBarRailParentId) continue;
      roles.set(item.id, 'parent');
      for (const child of children) roles.set(child.id, 'child');
    }
    return roles;
  }, [rowGroups, addBarRailParentId]);

  // The parents drawn collapsed. While searching, none: a match is never
  // found and then hidden (FS-MKX8V R12). Display only: collapsedIds keeps
  // what the user folded, unsaved, for when the query clears.
  const drawnCollapsedIds = isSearching ? NO_IDS : collapsedIds;
  // A query that matches nothing: the empty state shows, the drawings hide.
  const nothingMatched = isSearching && searchedGroups.length === 0;

  // The margin reading (FS-KP5R3 R67, G26): the All filter, the grid, an item
  // area at least ~900px wide (its own width, not the viewport's) and a
  // drawing on this page. Anything else is today's card grid, a drawing
  // woven in as a tile after the item it follows (R72).
  const [listArea, setListArea] = useState<HTMLDivElement | null>(null);
  const wideArea = useWideEnough(listArea);
  const showsMargin = isGrid && isAll && wideArea && pagedGroups.some((g) => isDrawing(g.item));

  // Arriving at `/plan/<planId>#drawing-<itemId>` (G32): the page holding it,
  // scrolled into view, briefly highlighted. An id that isn't one of this
  // plan's drawings, or one the search or a type filter hides (no page holds
  // it), leaves the plan where it is: arriving would light it up later with
  // no scroll.
  const [spotId, setSpotId] = useState<string | null>(null);
  const [arrivedId, setArrivedId] = useState<string | null>(null);
  // The arrival scrolled to, so it scrolls once however often the page redraws.
  const [scrolledId, setScrolledId] = useState<string | null>(null);
  useEffect(() => {
    const read = () => {
      const match = window.location.hash.match(/^#drawing-(.+)$/);
      setSpotId(match ? decodeURIComponent(match[1]) : null);
    };
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);
  useEffect(() => {
    if (!spotId || loading) return;
    const known = todos.some((t) => t.id === spotId && isDrawing(t));
    // A hidden margin is shown, and remembered, first (R220); the arrival
    // runs on the redraw that has the drawing on a page again.
    if (known && hidesDrawings) {
      setMarginHidden(false);
      saveMarginHidden(false);
      return;
    }
    setSpotId(null);
    if (!known) return;
    if (pageHolding(pages, spotId) === null) return;
    setScrolledId(null);
    setPendingJumpId(spotId);
    setArrivedId(spotId);
  }, [spotId, loading, todos, pages, hidesDrawings]);
  // Scrolled once it is drawn, which may be a page change later.
  useEffect(() => {
    if (!arrivedId || scrolledId === arrivedId) return;
    const el = document.getElementById(drawingSpotId(arrivedId));
    if (!el) return;
    setScrolledId(arrivedId);
    el.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
  }, [arrivedId, scrolledId, currentPage, showsMargin]);
  // The highlight fades a fixed while after the scroll, apart from the redraws above: a page or
  // reading that changes mid-highlight must not keep it on.
  useEffect(() => {
    if (!arrivedId || scrolledId !== arrivedId) return;
    const fade = setTimeout(() => setArrivedId(null), ARRIVAL_HIGHLIGHT_MS);
    return () => clearTimeout(fade);
  }, [arrivedId, scrolledId]);
  // A drawing just clipped to a new card takes the arrival's highlight in its
  // new place, for as long, with no scroll: it is already where the user put
  // it (FS-KP5R3 R215). A fresh object per move, so a second re-clip of the
  // same drawing starts its own 2 s.
  const [reclipped, setReclipped] = useState<{ id: string } | null>(null);
  useEffect(() => {
    if (!reclipped) return;
    const fade = setTimeout(() => setReclipped(null), ARRIVAL_HIGHLIGHT_MS);
    return () => clearTimeout(fade);
  }, [reclipped]);
  const highlightedId = arrivedId ?? reclipped?.id ?? null;

  // What the list draws: this page's rows minus the children of collapsed
  // parents. Everything else — counts, the rail, collapse — stays over the
  // whole set (R11).
  const renderedRows = useMemo(
    () => visibleRows(pagedGroups, drawnCollapsedIds),
    [pagedGroups, drawnCollapsedIds]
  );

  // Visible children of each parent that has any. Only these parents get a
  // chevron, so a stale collapsed id on a now-childless row shows nothing.
  const childrenOf = useMemo(
    () =>
      new Map(
        rowGroups
          .filter((g) => g.children.length > 0)
          .map((g) => [g.item.id, g.children])
      ),
    [rowGroups]
  );

  const isCollapsed = (id: string) =>
    childrenOf.has(id) && drawnCollapsedIds.has(id);

  // Collapse/expand all acts on the parents on screen only — this page's,
  // after the type filter — so parents on other pages, and parents the filter
  // hides, keep whatever state they were remembered with (FS-0007 R7.4,
  // FS-0008 R23). The label follows from the same set (R24).
  const collapsibleIds = useMemo(
    () =>
      pagedGroups.filter((g) => g.children.length > 0).map((g) => g.item.id),
    [pagedGroups]
  );
  const anyCollapsed = collapsibleIds.some((id) => collapsedIds.has(id));

  // Parents opened this session. Only their children play the reveal, so a
  // plain page load doesn't animate every child row.
  const revealedIds = useRef(new Set<string>());

  // Collapse or expand several parents as one change, so "collapse all" is a
  // single render and a single write rather than one per parent.
  const setParentsCollapsed = (ids: readonly string[], collapsed: boolean) => {
    const prev = collapsedIdsRef.current;
    const next = new Set(prev);
    for (const id of ids) {
      if (collapsed) {
        revealedIds.current.delete(id);
        next.add(id);
      } else {
        revealedIds.current.add(id);
        next.delete(id);
      }
    }
    // One call only ever adds or only ever removes, so equal size means the
    // set is unchanged.
    if (next.size === prev.size) return;
    collapsedIdsRef.current = next;
    setCollapsedIds(next);

    // Remembered here, on the user's action, not in an effect on collapsedIds:
    // that would also fire when stored state loads, before todos arrive, and
    // prune every id. Live parents come from the unfiltered todos so a type
    // filter never prunes the parents it hides (R7.4).
    if (planId) {
      const liveParentIds = new Set(
        todos.flatMap((t) => (t.parentId ? [t.parentId] : []))
      );
      saveCollapsedIds(planId, taskType, next, liveParentIds);
    }
  };

  const setParentCollapsed = (id: string, collapsed: boolean) =>
    setParentsCollapsed([id], collapsed);

  const toggleCollapsed = (id: string) =>
    setParentCollapsed(id, !isCollapsed(id));

  // A block's own composer. The gesture already says which parent, so unlike
  // the add bar there is no Tab to interpret and no page to jump to: the step
  // lands in the card it was typed into, which is on screen by definition.
  // Also the grid composer's step add, which fills a milestone it traces
  // (FS-FSFEC R32, R34). Resolves to the step, or null once the failure is
  // shown, so a caller can keep its text to retry.
  const addChildTodo = async (
    parentId: string,
    text: string
  ): Promise<ChecklistItem | null> => {
    try {
      const created = await createChecklistItem(
        text,
        planId,
        'longterm',
        { type: 'task', parentId }
      );
      setTodos((prev) => [...prev, created]);
      // A first step turns a childless block into one that folds, so make
      // sure it isn't born folded on a stale collapsed id.
      setParentCollapsed(parentId, false);
      markArriving(created.id);
      return created;
    } catch (error) {
      console.error('Failed to add step:', error);
      setError('Failed to add step. Please try again.');
      return null;
    }
  };

  // The grid composer's naming step: a new top-level item at the end of the
  // list, a milestone or a note card (FS-FSFEC R39), arriving the way the
  // list bar's rows do (R31). Null once a failure is shown, and the composer
  // keeps the name.
  const createTopLevel = async (
    text: string,
    type: 'task' | 'note'
  ): Promise<ChecklistItem | null> => {
    try {
      return await createArriving(text, type);
    } catch (error) {
      console.error(`Failed to add ${type}:`, error);
      setError(
        `Failed to add ${type === 'note' ? 'note' : 'milestone'}. Please try again.`
      );
      return null;
    }
  };

  // The grid composer's filling step. Unlike a card's own composer, the
  // traced milestone may have been paged away from, so the view goes back to
  // meet the step, as the list bar's nested add does (FS-FSFEC R37, FS-0008
  // R16). An add from the composer, so it clears a search as the naming step
  // does (FS-MKX8V R20); a card's own composer doesn't, its step landing in
  // a card already on screen.
  const addMilestoneStep = async (
    parentId: string,
    text: string
  ): Promise<ChecklistItem | null> => {
    const created = await addChildTodo(parentId, text);
    if (created) {
      setQuery('');
      setPendingJumpId(created.id);
    }
    return created;
  };

  /**
   * Write one sibling set's new order (R2.1), whichever gesture produced it.
   *
   * Every order reaching here is already the WHOLE set — the panel's step and
   * the drag both compute it over `todos`, never over the rows on screen,
   * because the type filter hides siblings without removing them and a set
   * sent short of them is not a permutation of itself (R7.2). Only the move
   * announcement reads the visible rows.
   *
   * The screen changes before the request is sent (R9.1). If the write fails
   * the set goes back to the order it had and a toast says so, because a
   * revert nobody explains reads as a bug in the control (R9.2, R9.3).
   */
  const commitOrder = async (id: string, ids: string[]) => {
    // Archived sets are not reorderable (§Edge States, §Out of Scope).
    if (taskType === 'archived') return;

    const item = todos.find((t) => t.id === id);
    const before = siblingsOf(todos, id).map((s) => s.id);

    setTodos((prev) => applyOrder(prev, ids));
    // The reading is of what is on screen, though the request carries the
    // whole set: a sibling the type filter hides is not a place anyone can
    // hear counted (FS-KP5R3 R57). A row is counted among the rows, its
    // drawings riding with it; a drawing among everything shown (G28).
    // A drawing clipped to a new card is read out in the toast's words
    // instead (FS-KP5R3 R213, R215).
    const counted = movesAsRow(id) ? visibleRowIds : visibleIds;
    const shown = ids.filter((s) => counted.has(s));
    const reclip = reclipWords(todos, applyOrder(todos, ids), id);
    setMoveAnnouncement(
      reclip ??
        `${item?.description ?? 'Item'} moved to position ${
          shown.indexOf(id) + 1
        } of ${shown.length}`
    );

    try {
      await reorderChecklistItems(planId, {
        scope: taskType,
        parentId: item?.parentId ?? null,
        ids,
      });
      // Said only once it is saved: a refused move is put back with no clip
      // toast (R216).
      if (reclip) {
        toast({ title: reclip });
        setReclipped({ id });
      }
    } catch (err) {
      console.error('Error reordering items:', err);
      // Re-seat the set only, rather than restoring the whole array: anything
      // else that changed while the write was in flight keeps its change.
      setTodos((prev) => applyOrder(prev, before));
      setMoveAnnouncement('');
      toast({
        title: 'Could not move that item',
        description: 'Its order has been put back. Please try again.',
      });
    }
  };

  /**
   * Whether `id` moves as a row: a top-level milestone or note, carrying the
   * drawings that follow it so they stay beside it (FS-KP5R3 G28). A drawing
   * moves alone (`movesAlone`); a step moves within its parent.
   */
  const movesAsRow = (id: string) => {
    const self = todos.find((t) => t.id === id);
    return !!self && !self.parentId && !isDrawing(self);
  };

  /** Whether `id` is a drawing: it moves alone, only its own place changing (G28). */
  const movesAlone = (id: string) => todos.some((t) => t.id === id && isDrawing(t));

  /** The whole set's order after one step, or null at an end (R6.1, G28). */
  const stepOrder = (id: string, direction: MoveDirection) =>
    movesAsRow(id)
      ? moveRowStep(todos, id, direction, visibleIds)
      : movesAlone(id)
        ? moveDrawingStep(todos, id, direction, visibleIds)
        : moveOneStep(todos, id, direction, visibleIds);

  /** One place within the sibling set, from the actions panel (R6.1). */
  const moveItem = (id: string, direction: MoveDirection) => {
    const ids = stepOrder(id, direction);
    // An end of the set, or a set of one: there is no new order to write.
    if (!ids) return;
    void commitOrder(id, ids);
  };

  /**
   * A drop, in either view (R3.1, R4.1, R4.2).
   *
   * The same write as the panel's move, by design: the two paths cannot
   * diverge if there is only one of them (R6.3). Everything the drop has to
   * refuse — a landing outside the item's own sibling set, which would
   * re-parent it (R5.1), and a drop where the drag began (R3.4, R4.4) — comes
   * back from `moveOnto` as "no order to write", and nothing is sent. An
   * abandoned drag (Escape, R3.5) never reaches here at all: dnd-kit cancels
   * it, and since the view only changes on drop there is nothing to restore.
   */
  const dropItem = ({ active, over, collisions }: DragEndEvent) => {
    if (!over) return;
    const id = String(active.id);
    const overId = String(over.id);
    // A drawing let go over a row of the margin reading lands where its open
    // slot showed: last over the card, at the slot over the margin (FS-KP5R3
    // R211). A row dropped anywhere in a row lands in its place, drawings and
    // all (G28).
    const landing = marginLandingOf(collisions);
    const ids = landing
      ? placeAtSlot(todos, id, landing.head, landing.slot)
      : movesAsRow(id)
        ? moveRowOnto(todos, id, overId, visibleIds)
        : movesAlone(id)
          ? moveDrawingOnto(todos, id, overId, visibleIds)
          : moveOnto(todos, id, overId, visibleIds);
    if (!ids) return;
    void commitOrder(id, ids);
  };

  /**
   * Where this item could go: whether it has a sibling above it, and one
   * below, as the screen currently shows the set. Asked here for both views
   * because only this component holds every item: what counts as the end of a
   * set is settled over the whole set, not over the page or the filter that
   * happens to be on screen (R6.2, R7.2).
   */
  const roomToMove = (id: string) => ({
    up: stepOrder(id, 'up') !== null,
    down: stepOrder(id, 'down') !== null,
  });

  /**
   * The move actions one item's panel should carry (R6.1, R6.2). None while
   * searching: they make a drag's write, and order within a searched subset
   * is ambiguous (FS-MKX8V R19).
   */
  const moveProps = (id: string) => {
    if (isSearching) return {};
    const room = roomToMove(id);
    return {
      onMoveUp: room.up ? () => moveItem(id, 'up') : undefined,
      onMoveDown: room.down ? () => moveItem(id, 'down') : undefined,
    };
  };

  /**
   * Whether this item gets a grip at all.
   *
   * The same question the panel's two moves answer between them: an item with
   * nowhere to go in either direction is alone in its visible set, and a set
   * of one has nothing to reorder (§Edge States). The archived view is not
   * reorderable, so nothing there is draggable either, and nor is anything
   * while searching: search reorders by tier, so a drop's place in the plan
   * can't be seen (FS-MKX8V R19).
   */
  const canDrag = (id: string) => {
    if (taskType === 'archived' || isSearching) return false;
    const room = roomToMove(id);
    return room.up || room.down;
  };

  // Indent a row under the nearest top-level row above it in render order.
  // We walk upward past any child rows so indenting row 3 still works after
  // row 2 has been nested under row 1 — the target is row 1.
  const indentTodo = async (id: string) => {
    const idx = orderedRows.findIndex((t) => t.id === id);
    if (idx <= 0) return; // first row, nothing above
    // A drawing is never nested, nor anything under one (FS-KP5R3 R43): its
    // row's indent is display only, so the walk passes over drawings.
    if (isDrawing(orderedRows[idx])) return;
    // Walk up to find the nearest top-level row
    let above: ChecklistItem | null = null;
    for (let i = idx - 1; i >= 0; i--) {
      if (!orderedRows[i].parentId && !isDrawing(orderedRows[i])) {
        above = orderedRows[i];
        break;
      }
    }
    if (!above) return; // nothing top-level above us
    const self = orderedRows[idx];
    if (self.parentId === above.id) return; // already nested under that row
    // pre-flight: don't try to re-parent a row that has children
    const hasChildren = todos.some((t) => t.parentId === self.id);
    if (hasChildren) return;
    // Joining a collapsed parent opens it, so the row doesn't vanish.
    setParentCollapsed(above.id, false);

    const previousParentId = self.parentId ?? null;
    // Optimistic update
    setTodos((prev) =>
      prev.map((t) => (t.id === id ? { ...t, parentId: above.id } : t))
    );

    try {
      const response = await updateChecklistItem(
        id,
        { parentId: above.id },
        planId,
        'longterm'
      );
    } catch (err) {
      console.error('Error indenting item:', err);
      setTodos((prev) =>
        prev.map((t) =>
          t.id === id ? { ...t, parentId: previousParentId } : t
        )
      );
      setError('Failed to indent item. Please try again.');
    }
  };

  // Outdent a row back to top-level (parent_id := null).
  const outdentTodo = async (id: string) => {
    const self = todos?.find((t) => t.id === id);
    if (!self || !self.parentId) return; // already top-level
    const previousParentId = self.parentId;
    setTodos((prev) =>
      prev.map((t) => (t.id === id ? { ...t, parentId: null } : t))
    );

    try {
      const response = await updateChecklistItem(
        id,
        { parentId: null },
        planId,
        'longterm'
      );
    } catch (err) {
      console.error('Error outdenting item:', err);
      setTodos((prev) =>
        prev.map((t) =>
          t.id === id ? { ...t, parentId: previousParentId } : t
        )
      );
      setError('Failed to outdent item. Please try again.');
    }
  };

  // Duplicate (FS-F6AEE R16–R18). Nothing shows until the server answers;
  // then the copy and its steps go in right after the source, and the view
  // follows the copy to its page and fades it in, as an added item does
  // (FS-0008 R16, R17). A failure inserts nothing. Never handed to an
  // archived item (R15).
  const duplicateTodo = async (id: string) => {
    try {
      const created = await duplicateChecklistItem(planId, id);
      if (!created.length) return;
      setTodos((prev) => insertDuplicate(prev, id, created));
      setPendingJumpId(created[0].id);
      markArriving(created[0].id);
    } catch (err) {
      console.error('Error duplicating item:', err);
      setError('Failed to duplicate item. Please try again.');
    }
  };

  // Create drawing (FS-KP5R3 R221–R229): a blank drawing made in the plan,
  // clipped last beside the card, then opened. One at a time per plan page
  // (R228); a choice while one is in flight is dropped.
  const creatingDrawing = useRef(false);
  // The list as it is when the create answers, not as it was when it was
  // chosen: the placement is a permutation of the whole top-level set.
  const latestTodos = useRef(todos);
  useEffect(() => {
    latestTodos.current = todos;
  }, [todos]);

  const createDrawingFor = async (cardId: string) => {
    const card = todos.find((t) => t.id === cardId);
    if (!card || creatingDrawing.current) return;
    creatingDrawing.current = true;
    try {
      let thumbnail: string;
      try {
        thumbnail = (await makeThumbnail([])).base64;
      } catch (err) {
        // Nothing is sent without a thumbnail (R223, R49).
        console.error('Error making a blank thumbnail:', err);
        toast({ title: CREATE_DRAWING_FAILED });
        return;
      }
      let created: ChecklistItem;
      try {
        ({ item: created } = await createPlanDrawing(planId, {
          title: cardDrawingTitle(card),
          document: drawingDocument([]),
          thumbnail,
        }));
      } catch (err) {
        // On the code, never the detail (ADR-0004). The 403 also refreshes
        // the entitlements, in the API client (FS-Y3QMN R31).
        console.error('Error creating a drawing:', err);
        toast({
          title:
            errorCode(err) === 'FEATURE_NOT_IN_ROLE'
              ? (err as Error).message
              : CREATE_DRAWING_FAILED,
        });
        return;
      }
      const placed = await placeBesideCard(created, card.id);
      router.push(`/plan/${planId}/d/${created.id}`);
      toast({
        title: placed
          ? clipToastWords(created, { kind: 'item', item: card })
          : `Created ${created.description}, but couldn't put it beside ${itemName(card)}. It's at the end of the plan.`,
      });
    } finally {
      creatingDrawing.current = false;
    }
  };

  /**
   * Adds a new drawing where plan-service put it, last, then moves it to the
   * end of card `cardId`'s margin with one reorder of the whole top-level set
   * (R226, R211, G28). Nothing is sent when the card's row is already the
   * last. False when the reorder failed, the order put back, or when the card
   * no longer heads a top-level row (archived, deleted or nested while the
   * create was in flight): either way the drawing is last in the plan.
   */
  const placeBesideCard = async (drawing: ChecklistItem, cardId: string) => {
    const added = [...latestTodos.current, drawing];
    setTodos((prev) => [...prev, drawing]);
    const ids = placeLastInRow(added, drawing.id, cardId);
    if (!ids) return marginRows(added).some((row) => row.item?.id === cardId);
    const before = siblingsOf(added, drawing.id).map((s) => s.id);
    setTodos((prev) => applyOrder(prev, ids));
    try {
      await reorderChecklistItems(planId, { scope: 'longterm', parentId: null, ids });
      return true;
    } catch (err) {
      console.error('Error placing the new drawing:', err);
      setTodos((prev) => applyOrder(prev, before));
      return false;
    }
  };

  // Re-parenting, in every place it is offered: a list row's Tab / Shift+Tab
  // and its panel's "Nest under above" / "Move out", and a grid step's
  // "Move out". None while searching (FS-MKX8V R19): indent picks its parent
  // from plan order, and search reorders by tier, so Tab could nest a row
  // under one the user can't see; the panel's nest / move out make the same
  // write, so they rest with the keys.
  const reparent = isSearching
    ? null
    : { indent: indentTodo, outdent: outdentTodo };

  // The panel's "Nest under above" / "Move out" for one list row.
  const reparentProps = (id: string) =>
    reparent
      ? {
          onIndent: () => reparent.indent(id),
          onOutdent: () => reparent.outdent(id),
        }
      : {};

  // Handle Tab / Shift+Tab on a focused row or edit input. The key is
  // swallowed even while searching, so focus stays put (FS-MKX8V R19).
  const handleRowKeyDown = (e: React.KeyboardEvent, id: string) => {
    if (e.key !== 'Tab') return;
    e.preventDefault();
    if (!reparent) return;
    if (e.shiftKey) {
      reparent.outdent(id);
    } else {
      reparent.indent(id);
    }
  };

  // The rename field: Enter saves and Escape cancels, as Save and Cancel do
  // (FS-9UZD3 R3); Tab still nests the row. Neither reaches the row's own
  // handler, and Enter mid-composition (an IME) is the IME's.
  const handleEditKeyDown = (e: React.KeyboardEvent, id: string) => {
    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
      e.preventDefault();
      e.stopPropagation();
      void updateTodoDescription(id);
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      cancelEditing();
      return;
    }
    // The row's own handler would nest it a second time.
    if (e.key === 'Tab') e.stopPropagation();
    handleRowKeyDown(e, id);
  };

  // Load archived todos
  const loadArchivedTodos = async () => {
    try {
      setArchivedTodos(await fetchArchivedChecklist(planId));
    } catch (error) {
      console.error('Failed to load archived todos:', error);
      setError('Failed to load archived tasks. Please try again.');
    }
  };

  // Load archived todos when showing archived view
  useEffect(() => {
    if (showArchived) {
      loadArchivedTodos();
    }
  }, [showArchived, planId]);

  // Delete archived todo with confirmation
  const confirmDeleteTodo = (todo: ChecklistItem) => {
    setTodoToDelete(todo);
    setShowDeleteModal(true);
  };

  // The archived list's permanent delete. Same path as `deleteTodo` above and
  // for the same reasons (I-0058) — this call site had its own copy of the
  // broken `fetch`.
  const handleDeleteConfirm = async () => {
    if (!todoToDelete) return;

    try {
      await deleteChecklistItem(todoToDelete.id, planId);

      // Remove the deleted todo from the state
      setArchivedTodos((prevTodos) =>
        prevTodos.filter((todo) => todo.id !== todoToDelete.id)
      );
      // Its own confirm already asked; any entry it still has on today's
      // plans goes quietly (FS-9UZD3 R9), and a failed look-up leaves them
      // hidden by existence.
      await removeDayEntries(
        await findDayEntries(planId, todoToDelete.id, [...todos, ...archivedTodos])
      );
      announceItems();
    } catch (error) {
      console.error('Error deleting task:', error);
      setError('Failed to delete task');
    } finally {
      setShowDeleteModal(false);
      setTodoToDelete(null);
    }
  };

  if (loading) {
    return <div className="py-4">Loading tasks...</div>;
  }

  return (
    <div className="space-y-4">
      {/* Header with Back button in the archived view */}
      {showArchived && (
        <button
          onClick={() => setShowArchived(false)}
          className="flex items-center text-base text-muted-foreground hover:text-foreground dark:hover:text-gray-300 mb-4"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 20 20"
            fill="currentColor"
            className="w-4 h-4 mr-1"
          >
            <path
              fillRule="evenodd"
              d="M9.707 14.707a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414l4-4a1 1 0 011.414 1.414L7.414 9H15a1 1 0 110 2H7.414l2.293 2.293a1 1 0 010 1.414z"
              clipRule="evenodd"
            />
          </svg>
          Back to tasks
        </button>
      )}

      {/* Section Title with Task Type Switcher or Settings Title */}
      <div className="flex flex-wrap justify-between items-center gap-x-3 gap-y-2 mb-4">
        <h2 className="text-lg font-semibold">
          {showArchived ? 'Archived Tasks' : 'Items'}
        </h2>
        {!showArchived && (
          <div className="flex flex-wrap items-center gap-3">
            {/* Item search (FS-MKX8V R1, R2): the long-term list only, in
                both readings. */}
            {taskType === 'longterm' && (
              <ItemSearchBox value={query} onChange={setQuery} />
            )}
            {enableTypeFilter && taskType === 'longterm' && (
              <div className="flex items-center gap-0.5 text-xs">
                {(
                  [
                    ['all', 'All'],
                    ['note', 'Notes'],
                    ['task', 'Checklist'],
                    ['drawing', 'Drawings'],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    onClick={() => {
                      // The tab also says what the add bar creates: Notes
                      // makes notes, All and Checklist make tasks (R19,
                      // R34). Only on the click that changes the filter, so
                      // the type icon still wins afterwards — re-choosing
                      // the tab you are on changes nothing (R21). Nothing
                      // makes a drawing here, so Drawings leaves it.
                      if (value !== 'drawing' && value !== listTypeFilter)
                        setNewTodoType(value === 'note' ? 'note' : 'task');
                      setListTypeFilter(value);
                    }}
                    className={`px-2 py-1 rounded-control transition-colors ${
                      listTypeFilter === value
                        ? 'bg-muted font-medium text-foreground dark:bg-amber-500/20 dark:font-normal dark:text-amber-400'
                        : 'opacity-60 hover:opacity-100 hover:bg-muted dark:hover:bg-white/5'
                    }`}
                    aria-pressed={listTypeFilter === value}
                  >
                    {label}
                    {/* How many drawings the plan has (FS-KP5R3 R70). */}
                    {value === 'drawing' && (
                      <span className="tabular-nums opacity-70"> {drawingCount}</span>
                    )}
                  </button>
                ))}
              </div>
            )}
            {/* The checklist or the milestone reading. Two glyphs in one pill
                rather than a single switch, so which reading you are in is
                visible without remembering what the icon means. Grouped as
                "View" so its "Checklist" is told apart from the type
                filter's (FS-FSFEC R3). */}
            {canUseGrid && (
              <div
                role="group"
                aria-label="View"
                className="flex items-center gap-0.5 rounded-full border border-foreground/10 p-0.5"
              >
                {(
                  [
                    ['list', List, 'Checklist'],
                    ['grid', LayoutGrid, 'Milestones'],
                  ] as const
                ).map(([value, Icon, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => chooseView(value)}
                    aria-pressed={view === value}
                    aria-label={label}
                    title={label}
                    className={cn(
                      'grid h-6 w-6 place-items-center rounded-full outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-primary/40',
                      view === value
                        ? 'bg-primary/15 text-primary'
                        : 'text-foreground/40 hover:text-primary'
                    )}
                  >
                    <Icon strokeWidth={1.75} className="h-3.5 w-3.5" />
                  </button>
                ))}
              </div>
            )}
            {/* One quiet toggle for every parent on screen (R7). It rests
                while searching: every group draws open then (FS-MKX8V R13).
                Just the glyph, its words in the tooltip and for readers, so
                it sits with the view pill instead of reading as a label. */}
            {!isSearching && collapsibleIds.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  setParentsCollapsed(collapsibleIds, !anyCollapsed)
                }
                title={anyCollapsed ? 'Expand all' : 'Collapse all'}
                className="-ml-1.5 grid h-7 w-7 place-items-center rounded-full text-foreground/40 outline-none transition-colors hover:text-primary focus-visible:ring-2 focus-visible:ring-primary/40"
              >
                {anyCollapsed ? (
                  <ChevronsUpDown aria-hidden strokeWidth={1.75} className="h-3.5 w-3.5" />
                ) : (
                  <ChevronsDownUp aria-hidden strokeWidth={1.75} className="h-3.5 w-3.5" />
                )}
                <span className="sr-only">{anyCollapsed ? 'Expand all' : 'Collapse all'}</span>
              </button>
            )}
            {/* The margin's toggle (FS-KP5R3 R217), in collapse-all's look:
                offered under All while the plan has a drawing to hide. */}
            {offersMarginToggle && (
              <button
                type="button"
                onClick={() => chooseMarginHidden(!marginHidden)}
                aria-pressed={!marginHidden}
                aria-label="Margin"
                title={marginHidden ? 'Show the margin' : 'Hide the margin'}
                className="-ml-1.5 grid h-7 w-7 place-items-center rounded-full text-foreground/40 outline-none transition-colors hover:text-primary focus-visible:ring-2 focus-visible:ring-primary/40"
              >
                {marginHidden ? (
                  <PanelRightDashed aria-hidden strokeWidth={1.75} className="h-3.5 w-3.5" />
                ) : (
                  <PanelRight aria-hidden strokeWidth={1.75} className="h-3.5 w-3.5" />
                )}
              </button>
            )}
            <button
              onClick={() => setShowArchived(true)}
              className="ml-2 p-1.5 rounded-full hover:bg-muted dark:hover:bg-gray-800 transition-colors"
              title="Archived tasks"
              aria-label="Archived tasks"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 20 20"
                fill="currentColor"
                className="w-4 h-4 text-muted-foreground"
              >
                <path
                  fillRule="evenodd"
                  d="M11.49 3.17c-.38-1.56-2.6-1.56-2.98 0a1.532 1.532 0 01-2.286.948c-1.372-.836-2.942.734-2.106 2.106.54.886.061 2.042-.947 2.287-1.561.379-1.561 2.6 0 2.978a1.532 1.532 0 01.947 2.287c-.836 1.372.734 2.942 2.106 2.106a1.532 1.532 0 012.287.947c.379 1.561 2.6 1.561 2.978 0a1.533 1.533 0 012.287-.947c1.372.836 2.942-.734 2.106-2.106a1.533 1.533 0 01.947-2.287c1.561-.379 1.561-2.6 0-2.978a1.532 1.532 0 01-.947-2.287c.836-1.372-.734-2.942-2.106-2.106a1.532 1.532 0 01-2.287-.947zM10 13a3 3 0 100-6 3 3 0 000 6z"
                  clipRule="evenodd"
                />
              </svg>
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="p-2 text-base text-red-600 bg-red-50 rounded-md">
          {error}
        </div>
      )}

      {/* Archived Tasks View */}
      {showArchived && (
        <div className="space-y-4">
          {archivedTodos.length === 0 ? (
            <div className="py-4 text-center">
              <p className="text-muted-foreground text-base">No archived tasks found.</p>
            </div>
          ) : (
            <ul className="space-y-4 divide-y divide-gray-200 dark:divide-gray-800/50">
              {archivedTodos.map((todo, index) => (
                <li
                  key={todo.id}
                  className="relative flex items-center justify-between group transition-all duration-200 opacity-60 pt-4 first:pt-0"
                >
                  <div className="flex min-w-0 items-center space-x-3 flex-1">
                    <div className="flex min-w-0 flex-col flex-1">
                      <label className="min-w-0 break-words text-base cursor-default flex-1">
                        {todo.description}
                      </label>
                      {todo.scheduledTime && (
                        <div
                          className={`mt-1 text-sm flex items-center ${
                            isScheduledTimePast(todo.scheduledTime)
                              ? 'text-red-500'
                              : 'text-muted-foreground'
                          }`}
                        >
                          <svg
                            xmlns="http://www.w3.org/2000/svg"
                            viewBox="0 0 20 20"
                            fill="currentColor"
                            className={`w-3 h-3 mr-1 ${
                              isScheduledTimePast(todo.scheduledTime)
                                ? 'text-red-500'
                                : 'text-orange-400'
                            }`}
                          >
                            <path
                              fillRule="evenodd"
                              d="M10 18a8 8 0 100-16 8 8 0 000 16zm1-12a1 1 0 10-2 0v4a1 1 0 00.293.707l2.828 2.829a1 1 0 101.415-1.415L11 9.586V6z"
                              clipRule="evenodd"
                            />
                          </svg>
                          {formatScheduleTime(todo.scheduledTime)}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleMoveItem(todo.id, 'up' as ScopeEnum)}
                      className="p-1 hover:bg-muted dark:hover:bg-gray-800 rounded"
                      disabled={index === 0}
                    >
                      <ChevronUp className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => handleMoveItem(todo.id, 'down' as ScopeEnum)}
                      className="p-1 hover:bg-muted dark:hover:bg-gray-800 rounded"
                      disabled={index === archivedTodos.length - 1}
                    >
                      <ChevronDown className="h-4 w-4" />
                    </button>
                  </div>
                  <button
                    onClick={() => confirmDeleteTodo(todo)}
                    title="Delete task permanently"
                    className="opacity-0 group-hover:opacity-100 transition-opacity p-1.5 rounded-full hover:bg-muted dark:hover:bg-gray-800"
                    style={{ color: 'rgb(247, 111, 83)' }}
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      viewBox="0 0 20 20"
                      fill="currentColor"
                      className="w-4 h-4"
                    >
                      <path
                        fillRule="evenodd"
                        d="M9 2a1 1 0 00-.894.553L7.382 4H4a1 1 0 000 2v10a2 2 0 002 2h8a2 2 0 002-2V6a1 1 0 100-2h-3.382l-.724-1.447A1 1 0 0011 2H9zM7 8a1 1 0 012 0v6a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v6a1 1 0 102 0V8a1 1 0 00-1-1z"
                        clipRule="evenodd"
                      />
                    </svg>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {showDeleteModal && todoToDelete && (
        <DeleteConfirm
          description={itemName(todoToDelete)}
          onCancel={() => {
            setShowDeleteModal(false);
            setTodoToDelete(null);
          }}
          onConfirm={handleDeleteConfirm}
        />
      )}

      {/* An archive or a delete of an item on today's plan (FS-9UZD3 R8) */}
      {dayPlanAsk && (
        <DeleteConfirm
          description={itemName(dayPlanAsk.item)}
          {...(dayPlanAsk.action === 'archive'
            ? {
                title: `Archive '${itemName(dayPlanAsk.item)}'?`,
                body: "It's on today's plan, so archiving it also takes it off there.",
                confirmLabel: 'Archive',
                tone: 'calm' as const,
              }
            : {
                title: `Delete '${itemName(dayPlanAsk.item)}'?`,
                body: "This can't be undone, and it also comes off today's plan.",
                confirmLabel: 'Delete',
              })}
          onCancel={() => setDayPlanAsk(null)}
          onConfirm={confirmDayPlanAsk}
        />
      )}

      {/* Main Tasks View */}
      {!showArchived && (
        <div className="space-y-4">

          {/* The plan's progress across its milestones, in both readings.
              Outside the scrolling list area so it never scrolls away. Long-
              term only, which is exactly where the milestone reading exists
              (R15, R22). */}
          {canUseGrid && <MilestoneRibbon reading={milestoneReading} />}

          {/* List area (FS-0008 R13). The card has no height of its own, so
              sticky would have nothing to stick inside — this box supplies
              the bounded scrollport the rows scroll in and the add bar pins
              to. A single page is bounded by the cap and hugs its content
              below it, so a three-item plan doesn't sit in a mostly empty
              box; past the cap it scrolls inside (R28). Applied only when the
              add bar is there, so a list with no bar (archived) is never
              boxed in for nothing. space-y-4 is the gap
              the list and the add bar used to get from the wrapper above,
              which the add bar's guide rail measures its -top-7 against. */}
          {/* Once there is more than one page the area becomes a fixed window
              so every page is the same height and the controls never move
              under the cursor (FS-0008 R5's "bottom-right" has to mean the
              same place on page 1 and page 3), a short last page included
              (R29). Both states share the one cap in LIST_AREA_HEIGHT, in
              list and grid alike (R27): the window is exactly as tall as one
              page is allowed to grow, so the item that opens page 2 can grow
              the board but never shrink it. Dropping back to one page hugs again
              (R31). flex-col with the rows growing keeps the bar
              at the bottom of the window when a page is short; when a page
              overflows, the area scrolls and the bar pins as before.
              A scroll box clips on every side, so -mx-1 px-1 widens it past
              the content by the 2px a traced card's ring draws outside its
              edge — without it the edge cards lose their outer side. */}
          <div
            ref={setListArea}
            data-list-area
            className={cn(
              'flex flex-col space-y-4',
              totalPages > 1
                ? LIST_AREA_HEIGHT.paged
                : showAddBar && LIST_AREA_HEIGHT.hug
            )}
          >
          <div className="flex-1">

          {/* Where a move landed the item, for anyone not watching it move.
              Mounted whether or not it has anything to say: a live region
              added at the same moment as its text is not reliably read. */}
          <span
            role="status"
            aria-live="polite"
            data-testid="move-live"
            className="sr-only"
          >
            {moveAnnouncement}
          </span>

          {invitesFirstMilestone ? (
            <div ref={setInvitationSlot} className="mt-4" />
          ) : orderedRows.length === 0 ? (
            <div className="py-4 text-center">
              <p className="text-muted-foreground text-base">
                {enableTypeFilter && taskType === 'longterm' && listTypeFilter === 'note'
                  ? 'No notes yet.'
                  : enableTypeFilter && taskType === 'longterm' && listTypeFilter === 'drawing'
                  ? 'No drawings yet.'
                  : enableTypeFilter && taskType === 'longterm' && listTypeFilter === 'task'
                  ? 'No tasks yet.'
                  : taskType === 'longterm'
                  ? 'No items yet. Add one below!'
                  : 'No archived items found.'}
              </p>
            </div>
          ) : (
          <>
          {nothingMatched && (
            // Nothing matched (FS-MKX8V R17). After the empty-plan and
            // filter-empty texts: a query has nothing to narrow there.
            <div className="py-4 text-center">
              <p className="text-muted-foreground text-base">
                No items match &quot;{searchedQuery}&quot;
              </p>
              <button
                type="button"
                onClick={() => setQuery('')}
                className="mt-2 text-sm text-foreground/60 underline-offset-4 transition-colors hover:text-primary hover:underline"
              >
                Clear search
              </button>
            </div>
          )}
          {/* One drag context over both drawings. The drop targets are the
              rows or cards of this page, so a drag reorders within the page
              it happens on (R8.1) while the order sent is still the whole
              set. It stays mounted, hidden, while nothing matches, so each
              card's Show / Hide outlives a query that briefly matches
              nothing (FS-MKX8V R12). */}
          <DndContext
            sensors={sensors}
            collisionDetection={marginCollision}
            onDragEnd={dropItem}
          >
          {isGrid ? (
            // Same groups, same page, same collapse state — only the drawing
            // differs. No pl-8 gutter: a card carries its own chevron inside.
            <div className="mt-4" hidden={nothingMatched}>
              <ChecklistGrid
                groups={pagedGroups}
                collapsedIds={drawnCollapsedIds}
                onToggleCollapsed={toggleCollapsed}
                onToggleDone={toggleTodo}
                onRename={updateTodoDescription}
                onDelete={deleteTodo}
                onAddChild={addChildTodo}
                onToggleType={toggleTodoType}
                onArchive={archiveTodo}
                onSetDates={setItemDates}
                onOutdent={reparent?.outdent}
                moveProps={moveProps}
                canDrag={canDrag}
                tracedId={tracedId}
                arriving={newTodoAnimations}
                milestoneHref={(id) => `/plan/${planId}/m/${id}`}
                onOpenMilestone={(id) => router.push(`/plan/${planId}/m/${id}`)}
                noteHref={(id) => notePageHref(planId, id)}
                onEditNote={(id) => router.push(notePageHref(planId, id, true))}
                onDuplicate={duplicateTodo}
                onCreateDrawing={createDrawingFor}
                matchedIds={matchedIds}
                searching={isSearching}
                drawings={{
                  planId,
                  clippedId,
                  captionOf:
                    listTypeFilter === 'drawing' && !isAll
                      ? (id) => besideOf.get(id) ?? null
                      : undefined,
                  highlightedId,
                }}
                margin={showsMargin ? pagedRows : undefined}
              />
            </div>
          ) : (
            // space-y-4 = 16px gap so the hover-menu has room above each row;
            // divide-y adds a subtle 1px line between rows for visual structure.
            // pl-8 reserves the chevron's gutter INSIDE the card: the button
            // hangs 32px left of each row, which would otherwise spill past
            // the card's own padding. The add form below carries the same
            // padding so its icon stays in the checkbox column.
            <SortableContext
              items={renderedRows.map((r) => r.id)}
              strategy={verticalListSortingStrategy}
            >
            <ul
              hidden={nothingMatched}
              className="space-y-4 divide-y divide-gray-200 dark:divide-gray-800/50 mt-4 pl-8"
            >
              {renderedRows.map((todo) => (
                <SortableItem
                  key={todo.id}
                  id={todo.id}
                  label={itemName(todo)}
                  disabled={!canDrag(todo.id)}
                >
                {({ bind, handle }) => (
                <li
                  {...bind}
                  tabIndex={0}
                  onKeyDown={(e) => handleRowKeyDown(e, todo.id)}
                  // pt-4 + first:pt-0 → content sits 16px below the divider
                  // line above it, mirroring the 16px gap below (space-y-4),
                  // so each row's content is centred between consecutive
                  // divider lines. First row has no line above → no top padding.
                  // focus-visible, not focus: rows are tabIndex=0 for Tab
                  // indent/outdent, so keyboard focus must show — but a mouse
                  // click on the row, its chevron or a hover action should not
                  // leave a ring drawn around the whole row.
                  // A drawing's row is indented under the item it follows,
                  // display only (FS-KP5R3 R71), and is `#drawing-<id>`'s
                  // target (G32).
                  id={isDrawing(todo) ? drawingSpotId(todo.id) : undefined}
                  className={`relative flex items-center justify-between group group/row transition-all duration-200 motion-reduce:transition-none outline-none focus-visible:ring-1 focus-visible:ring-primary/30 rounded pt-4 first:pt-0 ${
                    guideRail.get(todo.id) === 'child' ||
                    (isDrawing(todo) && isAll)
                      ? 'ml-6'
                      : ''
                  } ${
                    highlightedId === todo.id ? 'ring-2 ring-primary/60' : ''
                  } ${
                    todo.parentId && revealedIds.current.has(todo.parentId)
                      ? 'animate-groupReveal'
                      : ''
                  } ${
                    newTodoAnimations[todo.id] ? 'animate-fadeIn' : ''
                  } ${taskType === 'archived' ? 'opacity-60' : ''} ${
                    // The match wash (FS-MKX8V R11): the row, not its text,
                    // clipped to the content so the pt-4 spacer above stays bare.
                    matchedIds.has(todo.id) ? `${MATCH_WASH} bg-clip-content` : ''
                  }`}
                >
                  {/* Guide rail: a 1px hairline in the add bar's resting token,
                      on the checkbox column's centre (8px). The parent's piece
                      starts 4px beneath its checkbox, which is centred in the
                      content below pt-4 (no padding on the first row). Children
                      sit at ml-6 so their checkbox lines up with the parent's
                      text; each child's piece reaches up 17px through the
                      space-y-4 gap and its divider so the rail reads as one line. */}
                  {guideRail.has(todo.id) && !isCollapsed(todo.id) && (
                    <span
                      aria-hidden
                      data-guide-rail={guideRail.get(todo.id)}
                      className={cn(
                        'pointer-events-none absolute bottom-0 w-px bg-foreground/15',
                        guideRail.get(todo.id) === 'parent'
                          ? 'left-2 top-[calc(50%+20px)] group-first:top-[calc(50%+12px)]'
                          : '-left-4 -top-[17px]'
                      )}
                    />
                  )}
                  {/* Collapse chevron: in the gutter left of the checkbox
                      column so the text never moves, a 32px hit area centred
                      on the row content (below pt-4; none on the first row).
                      Keys stop here so the row's Tab handler can't swallow Tab
                      and trap focus, and a click never reaches the done toggle.
                      None while searching: the group draws open (FS-MKX8V R13). */}
                  {!isSearching && childrenOf.has(todo.id) && (
                    <button
                      type="button"
                      aria-expanded={!isCollapsed(todo.id)}
                      aria-label={`${
                        isCollapsed(todo.id) ? 'Expand' : 'Collapse'
                      } ${todo.description}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleCollapsed(todo.id);
                      }}
                      onKeyDown={(e) => e.stopPropagation()}
                      className={cn(
                        'absolute -left-8 top-[calc(50%+8px)] group-first:top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-foreground/40 outline-none transition-[color,background-color,opacity] duration-200 hover:text-primary focus-visible:bg-primary/10 focus-visible:text-primary',
                        // Hover devices: hidden until the row is hovered or
                        // focused. Touch: always there, quietly. Collapsed:
                        // always fully visible so the fold can be found.
                        isCollapsed(todo.id)
                          ? 'opacity-100'
                          : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-40'
                      )}
                    >
                      <ChevronRight
                        aria-hidden
                        className={cn(
                          'h-4 w-4 transition-transform duration-200',
                          !isCollapsed(todo.id) && 'rotate-90'
                        )}
                      />
                    </button>
                  )}
                  {editingId === todo.id ? (
                    <div className="flex items-center space-x-3 flex-1">
                      <div className="flex flex-1 space-x-2">
                        <input
                          ref={editInputRef}
                          type="text"
                          value={editText}
                          onChange={(e) => setEditText(e.target.value)}
                          onKeyDown={(e) => handleEditKeyDown(e, todo.id)}
                          className="flex-1 px-0 py-0 text-base bg-transparent border-b border-gray-300 dark:border-gray-600 focus:border-orange-500 dark:focus:border-orange-500 focus:outline-none"
                          style={{
                            color: todo.done ? 'rgb(247, 111, 83)' : '',
                            textDecoration: todo.done ? 'line-through' : 'none',
                            opacity: todo.done ? 0.7 : 1,
                          }}
                          disabled={isUpdating}
                        />
                        <button
                          onClick={() => updateTodoDescription(todo.id)}
                          className="px-3 py-1 text-sm rounded-control bg-primary/10 dark:px-2 dark:bg-white/5"
                          style={{ color: 'rgb(247, 111, 83)' }}
                          disabled={isUpdating}
                        >
                          {isUpdating ? 'Saving...' : 'Save'}
                        </button>
                        <button
                          onClick={cancelEditing}
                          className="px-3 py-1 text-sm rounded-control bg-muted border border-border dark:px-2 dark:bg-transparent dark:bg-gradient-to-br dark:from-gray-800 dark:to-gray-900/80 dark:border-gray-700"
                          disabled={isUpdating}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : isDrawing(todo) ? (
                    // A drawing's row (R70, R71): its icon and title, what
                    // trails it, its grip and its own menu (R58). No
                    // thumbnail, so none is fetched.
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                      <DrawingRowText
                        planId={planId}
                        item={todo}
                        trail={[
                          ...(isAll ? [] : [besideOf.get(todo.id) ?? '']),
                          ...(clippedId === todo.id ? [FROM_YOUR_BOARD] : []),
                        ].filter(Boolean)}
                      />
                      {handle && (
                        <span className="self-center" onClick={(e) => e.stopPropagation()}>
                          {handle}
                        </span>
                      )}
                      <span className="self-center" onClick={(e) => e.stopPropagation()}>
                        <ItemActions
                          item={todo}
                          onEdit={() => startEditing(todo)}
                          onArchive={() => archiveTodo(todo.id)}
                          onDelete={() => deleteTodo(todo.id)}
                          {...moveProps(todo.id)}
                        />
                      </span>
                    </div>
                  ) : (
                    <>
                      <div
                        className="flex min-w-0 items-center space-x-3 flex-1"
                        onClick={
                          isTask(todo)
                            ? () => toggleTodo(todo.id)
                            : undefined
                        }
                        style={{
                          cursor:
                            isTask(todo) ? 'pointer' : 'default',
                        }}
                      >
                        <div className="flex min-w-0 flex-1 items-center space-x-2">
                          {isTask(todo) && (
                            <input
                              type="checkbox"
                              checked={todo.done}
                              onChange={() => toggleTodo(todo.id)}
                              // The row's click toggles too; one click, one toggle.
                              onClick={(e) => e.stopPropagation()}
                              className="w-4 h-4 rounded border-gray-300 dark:border-gray-600"
                              style={{
                                color: 'rgb(247, 111, 83)',
                                accentColor: 'rgb(247, 111, 83)',
                              }}
                              disabled={isUpdating}
                            />
                          )}
                          <div className="flex min-w-0 flex-col flex-1">
                            {/* The count sits right after the text, so the
                                label no longer stretches (flex-1). min-w-0 and
                                break-words down the chain let a long unbroken
                                word or URL wrap instead of widening the row
                                past a 375px card (FS-49CQ2 R23). */}
                            <div className="flex items-baseline gap-2">
                              <label
                                className={`min-w-0 break-words text-base cursor-pointer ${
                                  todo.done ? 'line-through opacity-70' : ''
                                } ${
                                  newTodoAnimations[todo.id] ? 'relative' : ''
                                }`}
                              >
                                {todo.type === 'note' ? (
                                  // Upright in a paper chip, the card text
                                  // clamped (FS-PGG2N R11, R48); a live note's
                                  // is the way to its page (R13), an archived
                                  // one's is not (R15).
                                  taskType !== 'archived' && !todo.archived ? (
                                    <Link
                                      href={notePageHref(planId, todo.id)}
                                      data-note-text={todo.id}
                                      onClick={(e) => e.stopPropagation()}
                                      className={NOTE_ROW_LINK}
                                    >
                                      {cardText(todo)}
                                    </Link>
                                  ) : (
                                    <span data-note-text={todo.id} className={NOTE_ROW_CHIP}>
                                      {cardText(todo)}
                                    </span>
                                  )
                                ) : (
                                  todo.description
                                )}
                              </label>
                              {isCollapsed(todo.id) && (
                                <span className="shrink-0 text-sm tabular-nums text-foreground/40 animate-in fade-in duration-200">
                                  {collapsedCount(childrenOf.get(todo.id)!)}
                                </span>
                              )}
                              <ItemDateChip item={todo} className="self-center" />
                              {/* Everything you can do to this row, opening
                                  beside the text instead of out at the card's
                                  edge. Stops the click so the row's own
                                  "click to tick" never fires under it. */}
                              {/* The grip sits with the row's other controls
                                  rather than out in the chevron's gutter,
                                  which is 32px wide and already spoken for.
                                  Inside the span that stops the click, so
                                  picking a row up never ticks it. */}
                              {handle && (
                                <span
                                  className="self-center"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  {handle}
                                </span>
                              )}
                              <span
                                className="self-center"
                                onClick={(e) => e.stopPropagation()}
                              >
                                {taskType === 'archived' ? (
                                  <button
                                    type="button"
                                    onClick={() => deleteTodo(todo.id)}
                                    aria-label={`Delete ${itemName(todo)} permanently`}
                                    title="Delete permanently"
                                    className="grid h-6 w-6 place-items-center rounded-full text-foreground/35 opacity-0 outline-none transition-[color,background-color,opacity] duration-200 hover:bg-foreground/[0.06] hover:text-primary focus-visible:text-primary group-hover/row:opacity-100 group-focus-visible/row:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-60"
                                  >
                                    <Trash2 aria-hidden strokeWidth={1.75} className="h-4 w-4" />
                                  </button>
                                ) : (
                                  <ItemActions
                                    item={todo}
                                    onEdit={
                                      todo.type === 'note'
                                        ? () => router.push(notePageHref(planId, todo.id, true))
                                        : () => startEditing(todo)
                                    }
                                    onToggleType={() => toggleTodoType(todo.id)}
                                    onArchive={() => archiveTodo(todo.id)}
                                    onDelete={() => deleteTodo(todo.id)}
                                    onSetDates={(start, due) =>
                                      setItemDates(todo.id, start, due)
                                    }
                                    {...reparentProps(todo.id)}
                                    onDuplicate={
                                      todo.archived
                                        ? undefined
                                        : () => duplicateTodo(todo.id)
                                    }
                                    onCreateDrawing={
                                      todo.archived || todo.parentId
                                        ? undefined
                                        : () => createDrawingFor(todo.id)
                                    }
                                    {...moveProps(todo.id)}
                                  />
                                )}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>

                    </>
                  )}
                </li>
                )}
                </SortableItem>
              ))}
            </ul>
            </SortableContext>
          )}
          </DndContext>
          </>
          )}

          {/* end rows region — it grows so the bar sits at the window's
              bottom on a short page. */}
          </div>

          {/* Add form — moved to the bottom so adding a row reads as
              "append to list", and Tab on the new row indents under the
              one above.
              Pinned to the bottom of the list area (FS-0008 R13), still the
              last thing in it so an add reads as appending and Tab-to-nest
              keeps pointing at the item above. bg-card because the rows pass
              underneath while pinned; z-20 clears the rows' own z-10 hover
              menus. It occupies real flow space at the end of the list, so
              scrolling to the bottom always brings the last row fully clear
              of it (R14) — pt-3 and pb-6 keep the air they always had. */}
          {showAddBar && (
            <div className="sticky bottom-0 z-20 bg-card pt-3 pb-6 pl-8">
              {/* Rows dissolve into the strip instead of being sliced by a
                  hard edge at its top. Sits in the gap above, outside the
                  wrapper's own box, so it never shifts the bar. */}
              <span
                aria-hidden
                data-add-bar-fade
                className="pointer-events-none absolute inset-x-0 -top-6 h-6 bg-gradient-to-t from-card to-transparent"
              />
              {/* In the grid the bar is the new-milestone composer instead:
                  Tab there steps out to a new milestone, so none of this
                  form's nesting, type toggle or Tab tip applies (FS-FSFEC
                  R29, R44). */}
              {/* List view: one hairline runs under the whole row (icon, text, button) so
                  everything sits on the same line with py-3 of air above it.
                  On focus an ember underline draws in from the left over it. */}
              {drawingsOnly ? (
                // Drawings are made on the board, not here: no milestone or
                // checklist composer under this filter, just the way there,
                // drawn on the add bar's hairline so the list keeps its foot.
                <Link
                  href="/board"
                  className="group/draw flex items-center gap-2 border-b border-foreground/15 py-3 text-sm text-foreground/60 outline-none transition-colors hover:text-primary focus-visible:text-primary"
                >
                  <span className="-ml-2 grid h-8 w-8 shrink-0 place-items-center">
                    <Shapes aria-hidden strokeWidth={1.5} className="h-[18px] w-[18px]" />
                  </span>
                  Create drawing
                  <ArrowUpRight
                    aria-hidden
                    strokeWidth={1.75}
                    className="h-3.5 w-3.5 transition-transform group-hover/draw:-translate-y-px group-hover/draw:translate-x-px"
                  />
                </Link>
              ) : isGrid ? (
                // The type and the typed text are the list bar's own, so the
                // filter sets both bars' type (R39) and text survives a
                // switch of view either way (R41).
                <MilestoneComposer
                  type={newTodoType}
                  onToggleType={() =>
                    setNewTodoType((t) => (t === 'task' ? 'note' : 'task'))
                  }
                  text={newTodo}
                  onTextChange={setNewTodo}
                  onCreate={createTopLevel}
                  onAddStep={addMilestoneStep}
                  resolveMilestone={resolveMilestone}
                  onTraceChange={setTracedId}
                  invitation={invitesFirstMilestone ? invitationSlot : null}
                />
              ) : (
                <form
                  onSubmit={addTodo}
                  className={cn(
                    'group/add relative flex items-center border-b border-foreground/15 py-3 transition-[margin,border-color] duration-300 focus-within:border-transparent',
                    addBarParent && 'ml-6'
                  )}
                >
                  {/* Nested under the last group, the bar joins its guide rail:
                      at ml-6, -left-4 is the checkbox column (8px). The piece
                      reaches 28px up (space-y-4 + pt-3) to the list's bottom
                      edge and 28px down (py-3 + half of h-8) to the icon's centre. */}
                  {addBarRailParentId && (
                    <span
                      aria-hidden
                      data-guide-rail="add-bar"
                      className="pointer-events-none absolute -left-4 -top-7 h-14 w-px bg-foreground/15 animate-in fade-in duration-300"
                    />
                  )}
                  <span
                    aria-hidden
                    className="pointer-events-none absolute inset-x-0 -bottom-px h-px origin-left scale-x-0 bg-gradient-to-r from-primary via-primary/60 to-primary/0 shadow-[0_0_10px_rgba(247,111,83,0.45)] transition-transform duration-500 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] group-focus-within/add:scale-x-100"
                  />

                  {/* Type toggle for the next item to be created. -ml-2 on a w-8
                      hit area centres the glyph over the list's checkbox column,
                      so the typed text starts where row text starts (24px). */}
                  <button
                    type="button"
                    onClick={() =>
                      setNewTodoType((t) => (t === 'task' ? 'note' : 'task'))
                    }
                    title={
                      newTodoType === 'task'
                        ? 'Creating a task — click to switch to note'
                        : 'Creating a note — click to switch to task'
                    }
                    aria-label={
                      newTodoType === 'task'
                        ? 'Switch to adding a note'
                        : 'Switch to adding a task'
                    }
                    className="-ml-2 grid h-8 w-8 shrink-0 place-items-center rounded-full text-foreground/40 transition-colors duration-300 hover:bg-primary/10 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 group-focus-within/add:text-primary"
                  >
                    {/* Both glyphs share one grid cell and cross-fade on swap. */}
                    <CheckSquare
                      strokeWidth={1.75}
                      className={cn(
                        'col-start-1 row-start-1 h-[18px] w-[18px] transition-all duration-300',
                        newTodoType === 'task'
                          ? 'rotate-0 scale-100 opacity-100'
                          : '-rotate-90 scale-75 opacity-0'
                      )}
                    />
                    <FileText
                      strokeWidth={1.75}
                      className={cn(
                        'col-start-1 row-start-1 h-[18px] w-[18px] transition-all duration-300',
                        newTodoType === 'note'
                          ? 'rotate-0 scale-100 opacity-100'
                          : 'rotate-90 scale-75 opacity-0'
                      )}
                    />
                  </button>
                  {/* readOnly, not disabled, while saving: a disabled input
                      drops focus, which would break rapid back-to-back entry.
                      addTodo already ignores submits while one is in flight. */}
                  <input
                    ref={newTodoInputRef}
                    type="text"
                    value={newTodo}
                    onChange={(e) => setNewTodo(e.target.value)}
                    onFocus={maybeShowTabHint}
                    onKeyDown={handleAddBarKeyDown}
                    placeholder={
                      addBarParent
                        ? `${newTodoType === 'note' ? 'Jot a note' : 'Add'} under “${addBarParentLabel}”…`
                        : newTodoType === 'note'
                        ? 'Jot down a note…'
                        : 'Add something to do…'
                    }
                    aria-label={`${newTodoType === 'note' ? 'New note' : 'New task'}${
                      addBarParent ? ` under “${addBarParent.description}”` : ''
                    }`}
                    className="h-8 min-w-0 flex-1 bg-transparent text-base leading-8 text-foreground caret-primary placeholder:italic placeholder:text-foreground/35 focus:outline-none read-only:opacity-60"
                    readOnly={isSubmitting || isTyping}
                  />
                  {/* Quiet until there's something to add, then it warms up. */}
                  <button
                    type="submit"
                    className={cn(
                      'ml-3 inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium transition-all duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:pointer-events-none disabled:opacity-60',
                      newTodo.trim()
                        ? 'bg-action text-action-foreground shadow-[0_2px_14px_-3px_hsl(var(--action)/0.6)] hover:bg-action/90'
                        : 'text-foreground/40 hover:bg-primary/10 hover:text-primary'
                    )}
                    disabled={isSubmitting || isTyping}
                  >
                    <Plus strokeWidth={2.25} className="h-3.5 w-3.5" />
                    {isSubmitting ? 'Adding…' : 'Add'}
                  </button>
                </form>
              )}

              {/* The "Get Suggestion" trigger and its result panel are gone for
                  now — the space mattered more than the button. getAISuggestion
                  / useSuggestion and their state above are kept, unwired, for
                  whatever surface this capability gets next. pb-6 on the wrapper
                  keeps air under the add bar where the button used to sit. */}
            </div>
          )}

          {/* end list area — its children keep the outer indent so the list
              rendering above stays diffable. */}
          </div>

          {/* Page controls sit OUTSIDE the scrolling list area, below the
              pinned add bar, so they stay in view however far the list is
              scrolled (R5) — inside it they would scroll away with the rows.
              Quiet by default, warming to primary on hover and focus like the
              header's collapse-all toggle, and absent entirely while
              everything fits on one page (R6). pr-1 keeps the last chevron off
              the card's edge; pl-8 matches the list's gutter. */}
          {totalPages > 1 && (
            <div className="flex items-center justify-end gap-2 pl-8 pr-1 pb-2 text-sm text-foreground/50">
              <button
                type="button"
                onClick={() => setPage(currentPage - 1)}
                disabled={currentPage === 1}
                aria-label="Previous page"
                className={pageButtonClass}
              >
                <ChevronLeft strokeWidth={1.75} className="h-4 w-4" />
              </button>
              {/* The visible count is decoration; the live region beside it
                  carries the announcement so it reads as a sentence (R12). */}
              <span data-testid="page-counter" aria-hidden="true">
                {currentPage} of {totalPages}
              </span>
              <span
                role="status"
                aria-live="polite"
                data-testid="page-live"
                className="sr-only"
              >
                Page {currentPage} of {totalPages}
              </span>
              <button
                type="button"
                onClick={() => setPage(currentPage + 1)}
                disabled={currentPage === totalPages}
                aria-label="Next page"
                className={pageButtonClass}
              >
                <ChevronRight strokeWidth={1.75} className="h-4 w-4" />
              </button>
            </div>
          )}

        </div>
      )}

      <style jsx global>{`
        /* DatePicker Dark Theme Styles */
        .react-datepicker {
          background-color: rgb(17, 24, 39) !important;
          border: 1px solid rgba(255, 255, 255, 0.1) !important;
          border-radius: 0.5rem !important;
          font-family: inherit !important;
          position: relative !important;
        }

        .react-datepicker::before {
          content: '' !important;
          position: absolute !important;
          inset: 0 !important;
          background-color: rgba(255, 255, 255, 0.05) !important;
          border-radius: 0.5rem !important;
          pointer-events: none !important;
        }

        .react-datepicker__header {
          background-color: rgb(17, 24, 39) !important;
          border-bottom: 1px solid rgba(255, 255, 255, 0.1) !important;
          padding-top: 0.5rem !important;
          position: relative !important;
        }

        .react-datepicker__header::before {
          content: '' !important;
          position: absolute !important;
          inset: 0 !important;
          background-color: rgba(255, 255, 255, 0.05) !important;
          pointer-events: none !important;
        }

        .react-datepicker__time-box {
          background-color: rgb(17, 24, 39) !important;
          position: relative !important;
        }

        .react-datepicker__time-box::before {
          content: '' !important;
          position: absolute !important;
          inset: 0 !important;
          background-color: rgba(255, 255, 255, 0.05) !important;
          pointer-events: none !important;
        }

        .react-datepicker__current-month,
        .react-datepicker__day-name,
        .react-datepicker__day {
          color: rgb(229, 231, 235) !important;
        }

        .react-datepicker__day:hover {
          background-color: rgba(255, 255, 255, 0.1) !important;
        }

        .react-datepicker__day--selected {
          background-color: rgb(247, 111, 83) !important;
          color: white !important;
        }

        .react-datepicker__day--keyboard-selected {
          background-color: rgba(247, 111, 83, 0.5) !important;
        }

        .react-datepicker__time-container {
          border-left: 1px solid rgba(255, 255, 255, 0.1) !important;
        }

        .react-datepicker__time-list-item {
          color: rgb(229, 231, 235) !important;
        }

        .react-datepicker__time-list-item:hover {
          background-color: rgba(255, 255, 255, 0.1) !important;
        }

        .react-datepicker__time-list-item--selected {
          background-color: rgb(247, 111, 83) !important;
          color: white !important;
        }

        .react-datepicker__navigation {
          top: 0.5rem !important;
        }

        .react-datepicker__navigation-icon::before {
          border-color: rgb(229, 231, 235) !important;
        }

        .react-datepicker__navigation:hover *::before {
          border-color: rgb(247, 111, 83) !important;
        }

        .react-datepicker__day--disabled {
          color: rgba(229, 231, 235, 0.3) !important;
        }

        .react-datepicker__day--outside-month {
          color: rgba(229, 231, 235, 0.5) !important;
        }

        .react-datepicker__input-container input {
          background-color: transparent !important;
          color: rgb(229, 231, 235) !important;
          border: 1px solid rgba(255, 255, 255, 0.1) !important;
          border-radius: 0.375rem !important;
          padding: 0.5rem !important;
          width: 100% !important;
        }

        .react-datepicker__input-container input:focus {
          outline: none !important;
          border-color: rgb(247, 111, 83) !important;
        }

        /* Animation for the popup */
        .react-datepicker-popper {
          z-index: 50 !important;
          animation: datepickerFadeIn 0.2s ease-out !important;
        }

        @keyframes datepickerFadeIn {
          from {
            opacity: 0;
            transform: translateY(-10px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
      `}</style>
    </div>
  );
}
