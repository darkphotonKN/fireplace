/**
 * The sidebar's remembered open/hidden choice (FS-S6WVY §Remembered state).
 *
 * One key, `sidebar`, holding `open` or `hidden`. A `<head>` script reads it
 * before first paint and mirrors it onto `<html data-sidebar>`, and CSS takes
 * the sidebar geometry from that attribute, so a reload paints the right state
 * on the first frame (R5). The attribute is then the page's live copy of the
 * state: React reads it, the toggle and other tabs update it. On the Drawing
 * board it shows the rail instead, and the choice waits in storage (FS-3YT0H).
 */

export type SidebarState = 'open' | 'hidden';

const SIDEBAR_KEY = 'sidebar';
/** Written for nearly everyone by the old home effect, so never read (R4). */
const LEGACY_SIDEBAR_KEY = 'sidebarCollapsed';
const SIDEBAR_ATTRIBUTE = 'data-sidebar';

/**
 * The Drawing board shows the rail whatever the remembered choice, and never
 * spends it (FS-3YT0H R18–R20): the one route where what the page shows and
 * what the user chose differ.
 */
const BOARD_PATH = '/board';

export function keepsRail(pathname: string): boolean {
  return pathname === BOARD_PATH;
}

/** Only an explicit `hidden` hides; anything else is "no preference" (R1, R2). */
export function parseSidebarState(raw: string | null): SidebarState {
  return raw === 'hidden' ? 'hidden' : 'open';
}

/**
 * Pre-paint apply, inlined into `<head>` beside the theme script. It runs
 * before any bundle, so it cannot import parseSidebarState or keepsRail; it
 * restates both rules, and sidebarState.test.ts holds them to the same cases.
 * On the board it paints the rail without asking storage (FS-3YT0H R18).
 */
export const SIDEBAR_HEAD_SCRIPT = `(function () {
  var state = 'hidden';
  if (location.pathname !== '${BOARD_PATH}') {
    state = 'open';
    try {
      if (localStorage.getItem('${SIDEBAR_KEY}') === 'hidden') state = 'hidden';
    } catch (e) {}
  }
  document.documentElement.setAttribute('${SIDEBAR_ATTRIBUTE}', state);
})();`;

/** Set once the first frame has painted; CSS animates the sidebar only after it (R6). */
const SIDEBAR_READY_ATTRIBUTE = 'data-sidebar-ready';

const listeners = new Set<() => void>();

/**
 * A choice made in this page that storage refused to keep. It still holds for
 * the page (R8), so leaving the board shows it rather than the stale store.
 */
let unsavedChoice: SidebarState | null = null;

/** The remembered choice, read fresh; blocked storage reads as no preference (R8). */
function readRememberedSidebarState(): SidebarState {
  if (unsavedChoice !== null) return unsavedChoice;
  try {
    return parseSidebarState(window.localStorage.getItem(SIDEBAR_KEY));
  } catch {
    return 'open';
  }
}

/** What a route shows: the rail on the board, the remembered choice elsewhere. */
function sidebarStateFor(pathname: string, remembered: () => SidebarState): SidebarState {
  return keepsRail(pathname) ? 'hidden' : remembered();
}

/**
 * The page's live state: what the head script painted and the toggle or
 * another tab has since updated. Falls back to storage only if nothing has
 * painted yet. Holding the state on the attribute, not in storage, is what
 * keeps the toggle working when storage is blocked.
 */
export function getSidebarState(): SidebarState {
  const painted = document.documentElement.getAttribute(SIDEBAR_ATTRIBUTE);
  return painted === null
    ? sidebarStateFor(window.location.pathname, readRememberedSidebarState)
    : parseSidebarState(painted);
}

/** The server has no storage; it renders open and the attribute corrects the paint. */
export function getServerSidebarState(): SidebarState {
  return 'open';
}

/** Show a state in this page. Never writes storage. */
function applySidebarState(state: SidebarState) {
  document.documentElement.setAttribute(SIDEBAR_ATTRIBUTE, state);
  listeners.forEach((notify) => notify());
}

/**
 * The pin/hide toggle's write, and the only write of the choice anywhere
 * (R3). Drops the legacy key on the way (R4).
 */
export function chooseSidebarState(state: SidebarState) {
  applySidebarState(state);
  try {
    window.localStorage.setItem(SIDEBAR_KEY, state);
    unsavedChoice = null;
    window.localStorage.removeItem(LEGACY_SIDEBAR_KEY);
  } catch {
    // Blocked: the choice holds for this page, it just isn't remembered (R8).
    unsavedChoice = state;
  }
}

/**
 * Client navigation's mirror of the head script: entering the board shows the
 * rail, leaving it shows the remembered choice again. Never writes storage
 * (FS-3YT0H R18, R20).
 */
export function showSidebarFor(pathname: string) {
  applySidebarState(sidebarStateFor(pathname, readRememberedSidebarState));
}

/**
 * Another tab's write arrives here as a `storage` event and is applied, never
 * re-written (R7). One listener for the page, however many subscribers.
 */
function followOtherTabs(event: StorageEvent) {
  // A null key means another tab cleared storage: no preference, so open.
  if (event.key !== SIDEBAR_KEY && event.key !== null) return;
  // The other tab's write is now the remembered choice; on the board it waits
  // behind the rail until the user leaves (FS-3YT0H R18, R20).
  unsavedChoice = null;
  const remembered = parseSidebarState(event.key === null ? null : event.newValue);
  applySidebarState(sidebarStateFor(window.location.pathname, () => remembered));
}

/**
 * useSyncExternalStore's subscribe. The first subscriber starts following
 * other tabs and the last one out stops.
 */
export function subscribeSidebarState(onChange: () => void) {
  listeners.add(onChange);
  if (listeners.size === 1) window.addEventListener('storage', followOtherTabs);
  return () => {
    listeners.delete(onChange);
    if (listeners.size === 0) window.removeEventListener('storage', followOtherTabs);
  };
}

export function markSidebarReady() {
  document.documentElement.setAttribute(SIDEBAR_READY_ATTRIBUTE, '');
}
