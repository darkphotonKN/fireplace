import { errorCode } from '@/api/client';
import { getScratchpad, saveScratchpad } from '@/api/scratchpad';

/** A save goes this long after the last edit (FS-7VZMC R29). */
const SAVE_DELAY_MS = 800;
/** The most a save may carry, in code points (R24, R30). */
export const MAX_LENGTH = 10_000;
/** Past this the count shows (R30). */
export const COUNT_FROM = 9_000;

/** Code points, as the server counts them (R30): an emoji is one. */
function codePoints(text: string): number {
  return Array.from(text).length;
}

export type ScratchpadPhase = 'loading' | 'load_failed' | 'unreachable' | 'ready';
export type ScratchpadStatus = 'idle' | 'saving' | 'saved' | 'failed' | 'too_long';

/** What the widget draws: one immutable value per change. */
export interface ScratchpadView {
  phase: ScratchpadPhase;
  /** The draft: what the text box holds. */
  text: string;
  /** The draft's length in code points. */
  length: number;
  status: ScratchpadStatus;
  /** After a stale save: their newer text, shown above the draft (R31). */
  theirs: string | null;
}

export interface ScratchpadSession {
  subscribe(listener: () => void): () => void;
  getSnapshot(): ScratchpadView;
  /** Reads the scratchpad. Called when the widget mounts for this plan. */
  start(): void;
  edit(text: string): void;
  /** After a failed read, reads again; after a failed save, saves again. */
  retry(): void;
  /** Saves unsaved text now, without waiting for the delay (on blur). */
  flush(): void;
  /**
   * Saves unsaved text now, for this plan (on unmount or plan switch). A save
   * already in flight still finishes and sends what followed it.
   */
  dispose(): void;
  /**
   * Reads again to show other members' edits (R32), only when nothing is
   * unsaved and no save is in flight. Called when the window regains focus.
   */
  refresh(): void;
  /** In a conflict: saves the draft from their newer version. */
  keepMine(): void;
  /** In a conflict: drops the draft for their text. */
  takeTheirs(): void;
}

/**
 * One plan's scratchpad as this widget edits it (FS-7VZMC R27–R33). Framework
 * free: the widget subscribes to it and forwards the user's actions.
 */
export function createScratchpad(planId: string): ScratchpadSession {
  const listeners = new Set<() => void>();
  let phase: ScratchpadPhase = 'loading';
  let text = '';
  /** The server's text at `version`: what the draft is compared against. */
  let saved = '';
  let version = 0;
  let inFlight = false;
  let savedOnce = false;
  /** The last save failed for a reason other than a conflict or a 404 (R33). */
  let failed = false;
  let theirs: string | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let view = snapshot();

  function snapshot(): ScratchpadView {
    const length = codePoints(text);
    let status: ScratchpadStatus = 'idle';
    if (length > MAX_LENGTH) status = 'too_long';
    else if (inFlight) status = 'saving';
    else if (failed) status = 'failed';
    else if (savedOnce && text === saved) status = 'saved';
    return { phase, text, length, status, theirs };
  }

  function changed() {
    view = snapshot();
    listeners.forEach((l) => l());
  }

  async function load() {
    phase = 'loading';
    changed();
    try {
      const pad = await getScratchpad(planId);
      text = saved = pad.text;
      version = pad.version;
      phase = 'ready';
    } catch (err) {
      phase = errorCode(err) === 'NOT_FOUND' ? 'unreachable' : 'load_failed';
    }
    changed();
  }

  /** Nothing unsaved, nothing in flight, no conflict: safe to read again. */
  function clean() {
    return phase === 'ready' && !inFlight && theirs === null && text === saved;
  }

  async function refresh() {
    if (!clean()) return;
    try {
      const pad = await getScratchpad(planId);
      // Typed or saved meanwhile: the draft wins, and its save sees any
      // newer text as a conflict.
      if (!clean() || pad.version < version) return;
      text = saved = pad.text;
      version = pad.version;
      changed();
    } catch {
      // Quiet: the next focus, or the next save, finds out.
    }
  }

  /** Autosave holds while a conflict shows or the text is too long. */
  function held() {
    return phase !== 'ready' || theirs !== null || view.length > MAX_LENGTH;
  }

  async function save() {
    clearTimeout(timer);
    timer = undefined;
    if (inFlight || text === saved || held()) return;
    const sent = text;
    inFlight = true;
    failed = false;
    changed();
    try {
      const pad = await saveScratchpad(planId, { text: sent, version });
      saved = sent;
      version = pad.version;
      savedOnce = true;
    } catch (err) {
      await saveRefused(err, sent);
    } finally {
      inFlight = false;
      changed();
    }
    // Edits made meanwhile: save them now, unless a keystroke still has its
    // own delay running. A failed save waits for Retry or the next edit.
    if (!failed && timer === undefined) void save();
  }

  /**
   * A stale save reads again and shows the conflict (R31); a 404 means the
   * plan can't be reached, and the draft stays to be copied; anything else
   * keeps the text for a retry (R33). Branches on `code` only (R34).
   */
  async function saveRefused(err: unknown, sent: string) {
    try {
      if (errorCode(err) !== 'VERSION_CONFLICT') throw err;
      const pad = await getScratchpad(planId);
      saved = pad.text;
      version = pad.version;
      // Their newer text is the draft, or the text this save sent while the
      // draft moved on (a save that landed but whose answer was lost):
      // nothing to choose between, and any newer draft saves from here.
      if (pad.text === text || pad.text === sent) savedOnce = true;
      else theirs = pad.text;
    } catch (cause) {
      if (errorCode(cause) === 'NOT_FOUND') phase = 'unreachable';
      else failed = true;
    }
  }

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSnapshot: () => view,
    start() {
      void load();
    },
    retry() {
      if (phase === 'load_failed') void load();
      else if (failed) void save();
    },
    flush: () => void save(),
    dispose: () => void save(),
    edit(next) {
      text = next;
      clearTimeout(timer);
      timer = undefined;
      changed();
      if (!held()) timer = setTimeout(() => void save(), SAVE_DELAY_MS);
    },
    refresh: () => void refresh(),
    keepMine() {
      theirs = null;
      changed();
      void save();
    },
    takeTheirs() {
      text = saved;
      theirs = null;
      changed();
    },
  };
}
