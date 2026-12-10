'use client';

import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { cn } from '@/lib/utils';
import {
  COUNT_FROM,
  createScratchpad,
  MAX_LENGTH,
  type ScratchpadStatus,
} from '@/lib/scratchpad';
import type { WidgetProps } from './registry';

const STATUS_TEXT: Record<ScratchpadStatus, string> = {
  idle: '',
  saving: 'Saving…',
  saved: 'Saved',
  failed: "Couldn't save.",
  too_long: 'Too long to save',
};

const numbers = new Intl.NumberFormat('en-US');

const field =
  'block w-full min-w-0 resize-none rounded-md border border-border bg-input px-3 py-2 text-base text-foreground placeholder:text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60 read-only:cursor-default';
/** Grows with its text to a cap, then scrolls (R28). */
const growing = 'min-h-24 max-h-80 overflow-y-auto [field-sizing:content]';

const textButton =
  'h-8 shrink-0 rounded-control px-3 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none';
const quiet = cn(textButton, 'text-foreground/80 hover:bg-muted hover:text-foreground');

function RetryButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={quiet}>
      Retry
    </button>
  );
}

/**
 * The plan's shared sticky note (FS-7VZMC R27–R33): one text box that saves
 * itself. All the saving rules live in `lib/scratchpad`; this draws its state
 * and forwards typing, blur, window focus and the buttons. Every member of
 * the plan edits the same text.
 */
export default function Scratchpad({ planId }: WidgetProps) {
  const session = useMemo(() => createScratchpad(planId), [planId]);
  const view = useSyncExternalStore(session.subscribe, session.getSnapshot, session.getSnapshot);

  // Read on mount and on plan switch; leaving saves unsaved text at once (R29).
  useEffect(() => {
    session.start();
    return () => session.dispose();
  }, [session]);

  // Other members' edits show when the window regains focus, if clean (R32).
  useEffect(() => {
    const onFocus = () => session.refresh();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [session]);

  if (view.phase === 'load_failed') {
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <p>Couldn&apos;t load the scratchpad.</p>
        <RetryButton onClick={session.retry} />
      </div>
    );
  }

  if (view.phase === 'unreachable') {
    return (
      <div className="flex min-w-0 flex-col gap-3">
        <p className="text-sm text-muted-foreground">This plan isn&apos;t reachable.</p>
        {/* A save that 404'd: the draft stays, to be copied (R33). */}
        {view.text && (
          <textarea aria-label="Scratchpad" readOnly value={view.text} className={cn(field, growing)} />
        )}
      </div>
    );
  }

  if (view.theirs !== null) {
    return (
      <div className="flex min-w-0 flex-col gap-3">
        <p className="text-sm font-medium">Someone else changed this.</p>
        <textarea
          aria-label="Their text"
          readOnly
          value={view.theirs}
          className={cn(field, growing, 'bg-muted')}
        />
        <textarea
          aria-label="Your draft"
          value={view.text}
          onChange={(e) => session.edit(e.target.value)}
          className={cn(field, growing)}
        />
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={session.keepMine}
            className={cn(textButton, 'bg-primary text-primary-foreground hover:bg-primary/90')}
          >
            Keep mine
          </button>
          <button type="button" onClick={session.takeTheirs} className={quiet}>
            Use theirs
          </button>
          <Count length={view.length} />
        </div>
      </div>
    );
  }

  const loading = view.phase === 'loading';
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <textarea
        aria-label="Scratchpad"
        placeholder="Capture a stray thought…"
        disabled={loading}
        value={view.text}
        onChange={(e) => session.edit(e.target.value)}
        onBlur={session.flush}
        className={cn(field, growing)}
      />
      <div className="flex min-h-8 flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
        <p aria-live="polite">{loading ? 'Loading…' : STATUS_TEXT[view.status]}</p>
        {view.status === 'failed' && <RetryButton onClick={session.retry} />}
        <Count length={view.length} />
      </div>
    </div>
  );
}

/** Shown past 9,000 code points; destructive over the limit (R30). */
function Count({ length }: { length: number }) {
  if (length <= COUNT_FROM) return null;
  return (
    <span
      className={cn(
        'ml-auto whitespace-nowrap text-sm tabular-nums',
        length > MAX_LENGTH ? 'text-destructive' : 'text-muted-foreground'
      )}
    >
      {numbers.format(length)} / {numbers.format(MAX_LENGTH)}
    </span>
  );
}
