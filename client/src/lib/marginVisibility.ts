// Whether a plan's margin (its drawings beside the items, FS-KP5R3 R217–R219)
// is hidden, remembered on this device only and for every plan: view state,
// like collapse (lib/collapsedGroups.ts) and the grid/list view, not an
// account preference.
//
// Every storage touch is guarded: private mode, blocked site data or a full
// quota mean "shown, not remembered", never an error. Some browsers throw on
// the window.localStorage getter itself.

const KEY = 'planMargin';
const HIDDEN = 'hidden';

/** True only when this device stored the margin as hidden; anything else is shown. */
export function loadMarginHidden(): boolean {
  try {
    return window.localStorage.getItem(KEY) === HIDDEN;
  } catch {
    return false;
  }
}

export function saveMarginHidden(hidden: boolean): void {
  try {
    if (hidden) window.localStorage.setItem(KEY, HIDDEN);
    else window.localStorage.removeItem(KEY);
  } catch {
    // Not remembered this time; the in-memory state still works.
  }
}
