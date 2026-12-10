'use client';

import { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { useSidebar } from './LayoutWrapper';
import PlansPanel from './PlansPanel';
import { FOCUS_RING } from '@/lib/chrome';
import { useMediaQuery } from './landing/motion/useMediaQuery';
import { cn } from '@/lib/utils';
import { keepsRail } from '@/lib/sidebarState';

const PANEL_ID = 'plans-panel';

/** Hover intent: a cursor crossing the rail doesn't flash the panel (FS-S6WVY R22). */
const PEEK_DELAY_MS = 150;

/**
 * Only a device that can really hover peeks (FS-49CQ2 R11): a tap on a touch
 * screen fires a synthetic `mouseenter`, and the overlay it opened would only
 * close on a `mouseleave` that never comes.
 */
const CAN_HOVER_QUERY = '(hover: hover)';

/**
 * Stamp when the panel was last seen open, for the discovery tip's 24h reminder
 * (R9). Not the remembered state; blocked storage just skips it (R8).
 */
function stampLastOpen() {
  try {
    localStorage.setItem('lastSidebarOpen', new Date().toISOString());
  } catch {
    // Blocked: the reminder may come a little early, which is harmless.
  }
}

export default function Sidebar() {
  const pathname = usePathname();
  const { isCollapsed, setIsCollapsed } = useSidebar();

  // The board keeps the rail, and its toggle floats the panel instead of
  // pinning it, so the remembered choice is never spent there (FS-3YT0H R19).
  const onRailRoute = keepsRail(pathname);

  // The peek: the hidden panel shown over the page while the pointer rests on
  // the rail. Local to the sidebar and never remembered (R21-R24). It records
  // the route it opened on, so navigating closes it, as does the panel opening
  // (here or in another tab), without an effect. On the board the toggle holds
  // it open: a held peek outlasts the pointer and closes on a second press.
  const [peek, setPeek] = useState<{ at: string; held: boolean } | null>(null);
  if (peek !== null && (!isCollapsed || peek.at !== pathname)) setPeek(null);
  const isPeeking = isCollapsed && peek?.at === pathname;
  const isHeld = isPeeking && peek.held;
  const peekTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // Starts false and stays false when the answer is unknown: no peek.
  const canHover = useMediaQuery(CAN_HOVER_QUERY);

  const closePeek = () => {
    clearTimeout(peekTimer.current);
    setPeek(null);
  };

  const startPeek = () => {
    // Already showing (a held panel included): a hover leaves it as it is.
    if (!isCollapsed || !canHover || isPeeking) return;
    clearTimeout(peekTimer.current);
    peekTimer.current = setTimeout(() => {
      setPeek({ at: pathname, held: false });
      stampLastOpen();
    }, PEEK_DELAY_MS);
  };

  useEffect(() => () => clearTimeout(peekTimer.current), []);

  // When the panel goes out of reach (a peek closes, or it's hidden from
  // another tab) with focus inside, hand focus to the toggle rather than let
  // it drop to the page as the panel turns inert (R20, R22). A layout effect,
  // so it runs before the browser's own inert focus fix-up.
  const isPanelReachable = !isCollapsed || isPeeking;
  const panelRef = useRef<HTMLElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (isPanelReachable) return;
    if (panelRef.current?.contains(document.activeElement)) toggleRef.current?.focus();
  }, [isPanelReachable]);

  useEffect(() => {
    if (!isPeeking) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPeek(null);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isPeeking]);

  // A panel held open over the board also closes on a press anywhere outside
  // the dock, as an overlay should: Safari doesn't focus a pressed button, so
  // a press on the canvas may never bring the focus-out. A press inside (the
  // toggle included) is left to its own handler, so the toggle flips once.
  // Capture phase, so a canvas that stops the event still closes it.
  const dockRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!isHeld) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!dockRef.current?.contains(event.target as Node)) setPeek(null);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [isHeld]);

  const toggle = () => {
    if (onRailRoute) {
      clearTimeout(peekTimer.current);
      setPeek(isHeld ? null : { at: pathname, held: true });
      if (!isHeld) stampLastOpen();
      return;
    }
    const next = !isCollapsed;
    setIsCollapsed(next);
    closePeek();
    if (!next) {
      stampLastOpen();
    }
  };

  const isExpanded = onRailRoute ? isHeld : !isCollapsed;
  const toggleLabel = isExpanded ? 'Hide plans panel' : 'Show plans panel';

  return (
    // The dock: beneath the top bar, on the page's own surface. Its width (16rem
    // open, a 3rem rail hidden) comes from `<html data-sidebar>` in globals.css,
    // as does main's matching offset, so the first frame is already right and
    // the two animate together (FS-S6WVY R5, R15–R19).
    <div
      ref={dockRef}
      data-peek={isPeeking}
      data-held={isHeld}
      className="fp-sidebar-dock fixed bottom-0 left-0 top-16 z-20 border-r border-border bg-layout"
      onMouseEnter={startPeek}
      onMouseLeave={() => {
        if (!isHeld) closePeek();
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) closePeek();
      }}
    >
      {/* The one toggle, at the top of the column in both states (R16). Both
          icons render and CSS shows the one for the painted state, so a hidden
          load has the right icon before React knows the state; a panel held
          open over the board (`data-held`) shows the close icon, as its label
          says Hide (FS-3YT0H R19). */}
      <button
        ref={toggleRef}
        type="button"
        onClick={toggle}
        aria-label={toggleLabel}
        title={toggleLabel}
        aria-expanded={isExpanded}
        aria-controls={PANEL_ID}
        className={cn(
          'absolute left-2 top-3 z-10 flex h-8 w-8 items-center justify-center rounded-control text-muted-foreground transition-colors hover:bg-muted hover:text-foreground',
          FOCUS_RING,
        )}
      >
        <PanelLeftClose aria-hidden strokeWidth={1.5} className="fp-sidebar-when-open h-4 w-4" />
        <PanelLeftOpen aria-hidden strokeWidth={1.5} className="fp-sidebar-when-hidden h-4 w-4" />
      </button>

      <aside
        id={PANEL_ID}
        aria-label="Plans panel"
        ref={panelRef}
        inert={!isPanelReachable}
        className={cn(
          'fp-sidebar-panel absolute inset-y-0 left-0 flex flex-col border-r border-border bg-layout',
          isPeeking && 'shadow-lg',
        )}
      >
        {/* The title sits beside the toggle; the filter spans the panel below. */}
        <PlansPanel titleClassName="pl-9" />
      </aside>
    </div>
  );
}
