"use client";

import { ReactNode, useEffect } from "react";
import Sidebar from "./Sidebar";
import UserProfile from "./UserProfile";
import Logo from "./Logo";
import { usePathname } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import AuthGuard from "./AuthGuard";
import ThemeToggle from "./ThemeToggle";
import HomeButton from "./HomeButton";
import BoardButton from "./BoardButton";
import { toast } from "@/components/ui/use-toast";
import { getSidebarState } from "@/lib/sidebarState";
import PlansDrawer, { PlansMenuButton, usePlansDrawer } from "./PlansDrawer";
import { PlansListProvider } from "./PlansList";
import { DOCKED_QUERY } from "@/lib/chrome";
import { cn } from "@/lib/utils";
import { isPlanDrawingPath } from "@/drawing/routes";
import GuestBanner from "./GuestBanner";

/** The tip's own flags; blocked storage reads as unset and drops writes (FS-S6WVY R8). */
function readFlag(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeFlag(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Blocked: the tip may show again next time, which is harmless.
  }
}

interface LayoutContentProps {
  children: ReactNode;
}

export default function LayoutContent({ children }: LayoutContentProps) {
  const { isAuthenticated } = useAuth();
  const pathname = usePathname();
  const isHomePage = pathname === "/";
  // /try is the auth page's sibling (FS-Y3QMN R29): a signed-out visitor
  // reaches it, and it renders outside AuthGuard and the chrome, whose plan
  // list would 401 before the guest session exists.
  const isAuthPage = pathname === "/auth" || pathname === "/try";
  const isPlanPage = pathname.startsWith("/plan/");
  // The Drawing board fills everything under the top bar and beside the
  // sidebar: its main has no gutters and no centred column (FS-KP5R3 R19).
  const isBoardPage = pathname === "/board";
  // A plan drawing is full screen too, and covers the sidebar as well: no
  // dock, no rail, no offset for them (FS-KP5R3 R51). It covers the top bar
  // too: the page carries the account's places itself.
  const isPlanDrawingPage = isPlanDrawingPath(pathname);
  const isFullBleed = isBoardPage || isPlanDrawingPage;

  // Sidebar hints for plan pages only (FS-KSJFR R46).
  //
  // This used to fire on the authenticated home too. Home now lists plans on
  // the page — Continue cards and Your other plans — so a tip pointing at a
  // panel that shows what the user can already see reads as an unfinished
  // redesign.
  //
  // Nor does it fire when the sidebar is already open (FS-S6WVY R12): the tip
  // would point at a panel the user can see, so it is skipped and the
  // first-timer flag is left unspent. It is decided on arrival from the
  // remembered state, never from the context, whose pre-hydration value is
  // always open; toggling on the page doesn't re-run it (R13).
  //
  // Nor below md (FS-49CQ2 R21): the copy says "hover the left edge", and there
  // is no edge there, only the drawer. Skipped the same way, flag unspent, so
  // a phone visit doesn't use up the tip a later docked visit would show. The
  // width is read once on arrival like the rest; resizing doesn't re-run it.
  //
  // Same localStorage-gated behavior as before: first-timer toast once, then
  // a 24hr reminder — so dismissed hints don't re-appear.
  useEffect(() => {
    if (!isPlanPage || isPlanDrawingPage || !isAuthenticated) return;
    if (getSidebarState() !== "hidden") return;
    if (!window.matchMedia(DOCKED_QUERY).matches) return;

    // First-timer hint
    const hasSeenHint = readFlag("hasSeenSidebarHint");
    if (!hasSeenHint) {
      setTimeout(() => {
        toast({
          title: "Tip: Your plans live in the side panel",
          description: "← Hover or click the left edge to browse",
          position: "bottom-left",
        });
        writeFlag("hasSeenSidebarHint", "true");
      }, 1500);
      return;
    }

    // 24hr reminder
    const lastOpen = readFlag("lastSidebarOpen");
    if (!lastOpen) {
      toast({
        title: "Tip: Switch plans from the side panel",
        description: "← Hover or click the left edge",
        position: "bottom-left",
      });
      return;
    }

    const hoursSinceOpen = (Date.now() - new Date(lastOpen).getTime()) / (1000 * 60 * 60);
    if (hoursSinceOpen > 24) {
      toast({
        title: "Tip: Switch plans from the side panel",
        description: "← Hover or click the left edge",
        position: "bottom-left",
      });
    }
  }, [isPlanPage, isPlanDrawingPage, isAuthenticated]);

  // Below md the plans panel is a drawer, local to the page (FS-49CQ2 R3-R8).
  const drawer = usePlansDrawer();

  // Auth and try pages always get the minimal layout
  if (isAuthPage) {
    return <>{children}</>;
  }

  // Home page: minimal layout for unauthenticated (splash), full layout for authenticated (dashboard)
  if (isHomePage && !isAuthenticated) {
    return <>{children}</>;
  }

  return (
    <AuthGuard>
      {/* One plan list and filter for the dock and the drawer (FS-49CQ2 R4). */}
      <PlansListProvider>
        {!isPlanDrawingPage && <Sidebar />}
        <PlansDrawer drawer={drawer} />
      </PlansListProvider>

      {/* The top bar spans the viewport whatever the sidebar does, so the logo
          and title never move (FS-S6WVY R14). Its bottom hairline and the
          sidebar's right one frame the page as one surface (R15). With the
          narrow-width drawer open it rises over the scrim and stays usable,
          and a tap on any of its links closes the drawer (FS-49CQ2 R5, R8).
          z-30 sits over the page's own stacking layers (the plan title card
          is z-10, the Day plan z-[5], the sidebar z-20), which scroll under
          the bar and would otherwise hide "Sign Out" (FS-49CQ2 R22); it stays
          under the z-50 menus, dialogs and toasts. */}
      {/* A plan drawing has no top bar: its page floats Back, the brand and the account's places
          over the canvas instead (variant C), so the drawing starts at the very top. */}
      {!isPlanDrawingPage && (
      <header
        onClick={drawer.closeOnLinkTap}
        className={cn(
          "fixed inset-x-0 top-0 z-30 h-16 border-b border-border bg-layout",
          drawer.isOpen && "z-40",
        )}
      >
        {/* From md, pl-2.5 centres the logo on the rail, over the sidebar
            toggle. Below md there is no rail, so the left gutter matches the
            right (FS-49CQ2 R19). */}
        <div className="flex h-full items-center justify-between gap-3 px-4 md:pl-2.5">
          <div className="flex shrink-0 items-center gap-2 text-2xl">
            <PlansMenuButton drawer={drawer} />
            {/* The logo and title are brand only: not a link, not focusable.
                Home is the one way home (FS-3YT0H R2, R3). Below sm the title
                is read, not shown: title plus four controls don't fit 375px
                (FS-49CQ2 R16). */}
            <div className="flex items-center gap-2">
              <Logo />
              <h1 className="sr-only text-2xl font-bold sm:not-sr-only">Fireplace</h1>
            </div>
          </div>
          {/* The account's own places, then theme and account (FS-3YT0H R6),
              with a small space, not a divider, before the theme (R29). */}
          <div className="flex min-w-0 items-center gap-1">
            <HomeButton />
            <BoardButton />
            <span aria-hidden className="w-2 shrink-0" />
            <ThemeToggle />
            <UserProfile />
          </div>
        </div>
      </header>
      )}

      {/* Main content. Its offset follows the docked sidebar's width (open or
          the rail) through `<html data-sidebar>` in globals.css, so it is right
          on the first frame, the same on every route, `/` included, and moves
          in step with the sidebar (FS-S6WVY R5, R18, R19). Below md the offset
          is 0 and the gutters tighten (FS-49CQ2 R1, R15); while the drawer is
          open the page behind it is out of reach (R8). */}
      <div className={cn(!isPlanDrawingPage && "fp-sidebar-offset")} inert={drawer.isOpen}>
        {/* Main content with top padding to accommodate the top bar. On
            /board and a plan drawing it is the viewport's height below the
            bar, edge to edge. */}
        {/* A guest's banner sits first in the page, on every signed-in route
            (FS-Y3QMN R32); a member gets none. On a full-bleed page it
            takes a strip off the top and the page fills the rest. */}
        {isFullBleed ? (
          <main className={cn("flex h-dvh flex-col", !isPlanDrawingPage && "pt-16")}>
            <GuestBanner className="shrink-0 border-b border-border" />
            <div className="min-h-0 flex-1">{children}</div>
          </main>
        ) : (
          <main className="px-4 pb-4 pt-20 md:px-8 md:pb-8">
            <div className="max-w-7xl mx-auto">
              <GuestBanner className="mb-4 rounded-md" />
              {children}
            </div>
          </main>
        )}
      </div>
    </AuthGuard>
  );
}
