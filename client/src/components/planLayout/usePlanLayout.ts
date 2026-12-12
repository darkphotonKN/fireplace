import { useEffect, useSyncExternalStore } from 'react';
import { getPlanLayout, setPlanLayout } from '@/api/planLayout';
import { getWidget, isWidgetId, WIDGET_IDS } from '@/components/widgets/registry';
import {
  DEFAULT_LAYOUT,
  SECTION_NAMES,
  hide,
  isAllowed,
  isSectionId,
  normalize,
  showable,
  type PlanLayout,
} from '@/lib/planLayout';

/**
 * The account's plan page layout (FS-QMRB1 R15–R17, R22): read once per app
 * load, kept in memory and shared by every plan and route, normalised against
 * the widgets this build has (R14). A failed read gives the default and is not
 * retried until the next app load.
 */
export type PlanLayoutStatus = 'loading' | 'ready' | 'failed';

interface Snapshot {
  status: PlanLayoutStatus;
  layout: PlanLayout;
}

const LOADING: Snapshot = { status: 'loading', layout: DEFAULT_LAYOUT };

let snapshot: Snapshot = LOADING;
let reading = false;
const listeners = new Set<() => void>();

function publish(next: Snapshot) {
  snapshot = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const getSnapshot = () => snapshot;
const getServerSnapshot = () => LOADING;

/** The widgets with a registry entry: the only ones the layout may show (R22). */
function builtWidgets(): ReadonlySet<string> {
  return new Set(WIDGET_IDS.filter((id) => getWidget(id)));
}

/**
 * The one read. After it succeeds, every hidden widget's on-hidden action runs
 * once: a widget hidden on another device stops here too. After a failure none
 * runs, because the real layout is unknown (R22).
 */
function read() {
  if (reading) return;
  reading = true;
  getPlanLayout().then(
    (stored) => {
      const layout = normalize(stored, builtWidgets());
      publish({ status: 'ready', layout });
      callOnHidden(layout.hidden);
    },
    (error: unknown) => {
      console.error('Error loading the plan layout:', error);
      publish({ status: 'failed', layout: DEFAULT_LAYOUT });
    },
  );
}

/**
 * Calls the on-hidden action of each of `ids` that is a widget with one
 * (FS-7VZMC R4). One that throws is logged and the rest still run.
 */
export function callOnHidden(ids: readonly string[]) {
  for (const id of ids) {
    if (!isWidgetId(id)) continue;
    try {
      getWidget(id)?.onHidden?.();
    } catch (error) {
      console.error(`Error stopping the ${id} widget:`, error);
    }
  }
}

/** An entry of edit mode's hidden list. A `membersOnly` one is listed but can't be shown (FS-Y3QMN R34). */
export interface HiddenBlock {
  id: string;
  name: string;
  membersOnly: boolean;
}

/**
 * Edit mode's hidden list (R28): the hidden blocks that could be shown, with
 * their names on screen. Only widgets with a registry entry appear (R22). A
 * block whose feature the caller's role lacks (`can`) is still listed, marked
 * `membersOnly` and not showable, so a guest learns it exists (FS-Y3QMN R34).
 */
export function hiddenBlocks(layout: PlanLayout, can: (feature: string) => boolean): HiddenBlock[] {
  return showable(layout, builtWidgets()).map((id) => ({
    id,
    name: isSectionId(id) ? SECTION_NAMES[id] : (isWidgetId(id) && getWidget(id)?.title) || id,
    membersOnly: !isAllowed(id, can),
  }));
}

/** Replaces the kept layout, for every mount: what a successful save stored (R15). */
function setCached(layout: PlanLayout) {
  publish({ status: snapshot.status, layout: normalize(layout, builtWidgets()) });
}

/**
 * Stores the account's layout with `id` hidden, unless it is hidden already, and keeps what was
 * stored for every mount. For a claim (FS-Y3QMN §Edge States): a guest's videos were hidden by
 * role, not by the layout, and the new member must still find them hidden until shown. Reads the
 * stored layout first, not the kept one, which may be stale or unread. THROWS the read's or the
 * save's `ApiError`.
 */
export async function storeHidden(id: string): Promise<void> {
  const layout = normalize(await getPlanLayout(), builtWidgets());
  const hidden = hide(layout, id);
  if (hidden === layout) return;
  setCached(await setPlanLayout(hidden));
}

export function usePlanLayout(): Snapshot & { setCached: (layout: PlanLayout) => void } {
  const current = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  useEffect(read, []);
  return { ...current, setCached };
}

/** Tests only: forgets the read, so the next mount reads again. */
export function forgetPlanLayout() {
  snapshot = LOADING;
  reading = false;
}
