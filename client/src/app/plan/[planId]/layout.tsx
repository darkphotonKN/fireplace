"use client";

import { Card } from "@/components/ui/card";
import DayPlanSection from "@/components/DayPlanSection";
import { CalendarCard } from "@/components/calendar/CalendarCard";
import RecommendedVideos from "@/components/RecommendedVideos";
import PlanLayoutView from "@/components/planLayout/PlanLayoutView";
import { callOnHidden, hiddenBlocks, usePlanLayout } from "@/components/planLayout/usePlanLayout";
import { useLayoutSave } from "@/components/planLayout/useLayoutSave";
import EditBar, { SAVE_MESSAGES } from "@/components/planLayout/EditBar";
import LayoutDragArea from "@/components/planLayout/LayoutDragArea";
import { toast } from "@/components/ui/use-toast";
import { DEFAULT_LAYOUT, newlyHidden, show } from "@/lib/planLayout";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { getPlan, type Plan } from "@/api/plans";
import PlanSettingsMenu from "@/components/PlanSettingsMenu";
import { ApiError } from "@/api/client";
import { recordLastOpenedPlan } from "@/lib/lastOpenedPlan";
import Link from "next/link";
import { isPlanDrawingPath } from "@/drawing/routes";

/**
 * The plan's routes. A plan drawing shows full screen, over none of the plan's
 * blocks (FS-KP5R3 R51): arriving at one mounts no block, so none fetches.
 * Blocks already shown stay mounted, hidden, while a drawing is open, so going
 * back to the plan refetches none of them (R3), as for a milestone or a note.
 */
export default function PlanLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const onDrawing = isPlanDrawingPath(pathname);
  const [blocksShown, setBlocksShown] = useState(!onDrawing);
  if (!onDrawing && !blocksShown) setBlocksShown(true);

  return (
    <>
      {onDrawing && children}
      {blocksShown && (
        <div hidden={onDrawing}>
          <PlanBlocks>{onDrawing ? null : children}</PlanBlocks>
        </div>
      )}
    </>
  );
}

/**
 * Everything on a plan's page but its middle card (FS-043WP R2, G1, as
 * amended by FS-QMRB1): the title card on top, then the sections in the
 * account's layout. By default that is the Day plan, the middle card, the
 * Schedule (Calendar) and Recommended videos. The middle card (the `items`
 * section) holds the route: the long-term Items at `/plan/<id>`, a milestone's
 * page at `/plan/<id>/m/<milestoneId>`, a note's page at
 * `/plan/<id>/n/<noteId>` (FS-PGG2N R16). A layout persists across its routes,
 * so moving between them swaps only the middle; nothing here refetches or
 * remounts (R3).
 */
function PlanBlocks({ children }: { children: ReactNode }) {
  const { planId } = useParams<{ planId: string }>();
  const [plan, setPlan] = useState<Plan | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [notHere, setNotHere] = useState(false);
  const { status: layoutStatus, layout, setCached } = usePlanLayout();
  // Edit mode is this layout's state, so it lasts across the plan's routes
  // and ends when the user leaves the plan, which changes `planId` (FS-QMRB1
  // R32). Every change is shown at once and saved behind it (R30).
  const [editing, setEditing] = useState(false);
  const [editingPlanId, setEditingPlanId] = useState(planId);
  if (editingPlanId !== planId) {
    setEditingPlanId(planId);
    setEditing(false);
  }

  // `?edit=1` (FS-QMRB1 R36, from /myplans' Customize layout, R34): once the
  // layout read settles, a ready layout opens edit mode and a failed one
  // doesn't; either way the param goes, replaced so no history entry keeps
  // it. This runs after commit, so arriving from another plan the reset
  // above (during render) comes first and this opens edit mode after it.
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const editRequested = searchParams.get("edit") === "1";
  useEffect(() => {
    if (!editRequested || layoutStatus === "loading") return;
    if (layoutStatus === "ready") setEditing(true);
    const rest = new URLSearchParams(searchParams.toString());
    rest.delete("edit");
    const query = rest.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }, [editRequested, layoutStatus, searchParams, pathname, router]);

  const save = useLayoutSave(setCached);
  const { state: saveState, retry: retrySave } = save;

  // Every change (a move, a hide, a show, Reset to default) is saved the
  // same way (R30), and a widget it hides that was showing gets its
  // on-hidden action (R22, R28, R29).
  const changeLayout = (next: typeof layout) => {
    callOnHidden(newlyHidden(layout, next));
    save.change(next);
  };
  const resetLayout = () => changeLayout(DEFAULT_LAYOUT);
  // The toast's Reset outlives the render that made it, so it calls the
  // latest, kept after each commit rather than during render.
  const latestReset = useRef(resetLayout);
  useLayoutEffect(() => {
    latestReset.current = resetLayout;
  });

  // Outside edit mode (a save flushed by Done), the edit bar isn't there to
  // say a save failed, so a toast does, with the same way out (R31).
  useEffect(() => {
    if (editing) return;
    if (saveState === "failed") {
      toast({
        title: SAVE_MESSAGES.failed,
        action: (
          <button type="button" onClick={retrySave} className="text-sm underline underline-offset-4">
            Retry
          </button>
        ),
      });
    } else if (saveState === "invalid") {
      toast({
        title: SAVE_MESSAGES.invalid,
        action: (
          <button
            type="button"
            onClick={() => latestReset.current()}
            className="text-sm underline underline-offset-4"
          >
            Reset to default
          </button>
        ),
      });
    }
  }, [editing, saveState, retrySave]);
  // The plan page used to also fetch daily + longterm checklists here in
  // parallel and stash the merged result in a `checklistItems` state — but
  // that state was never read, and the two extra fetches piled onto the
  // gateway alongside the per-Todo fetches, causing the request storm seen
  // in the network panel. Stripped: each <Todo> owns its own data, the page
  // just owns the plan metadata.
  // An answer for a plan the user has already left is dropped: on a fast
  // A→B, A's late answer must neither show A nor record it as last-opened.
  useEffect(() => {
    let cancelled = false;
    async function loadPlanData() {
      if (!planId) return;

      // The last plan's metadata goes with it, so a failed load of this one
      // shows the fallback heading rather than the plan the user just left.
      setPlan(null);
      setIsLoading(true);
      setNotHere(false);

      try {
        // Bare resource, not planResponse.result — serialized (FS-0004).
        // A failure now throws rather than returning a body with a message,
        // so the catch below is the only error path.
        const loaded = await getPlan(planId);
        if (cancelled) return;
        setPlan(loaded);
        // The plan the plans page's Customize layout opens (FS-QMRB1 R35);
        // only one that loaded, never a 404.
        recordLastOpenedPlan(planId);
      } catch (error) {
        if (cancelled) return;
        // 404 is how the gateway answers a stranger, a removed member and a
        // deleted plan alike (FS-12ZMF R32), so all three land here.
        if (error instanceof ApiError && error.status === 404) {
          setNotHere(true);
        } else {
          console.error("Error loading plan:", error);
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }

    loadPlanData();
    return () => {
      cancelled = true;
    };
  }, [planId]);

  if (notHere) return <PlanNotHere />;

  return (
    <main className="min-h-screen md:p-8">
      <div className="relative max-w-7xl mx-auto space-y-8">
        {/* Title Section. `relative z-10` lifts this card's stacking context
            (backdrop-blur creates one) above the later-in-DOM Day plan card,
            which is its own stacking context too; without it the focus tooltip
            that opens downward is painted under the Day plan whatever its own
            z-index. Keep it above the Day plan card's z-[5]. */}
        <div className="group/title relative z-10 backdrop-blur-sm rounded-2xl p-8 bg-card shadow-tile dark:shadow-lg dark:bg-gray-900/10">
          <h1 className="text-4xl font-bold mb-2 break-words pr-10">
            {isLoading ? "Loading..." : plan?.name || "Plan Details"}
          </h1>
          <p className="text-base opacity-80">
            {isLoading
              ? "..."
              : plan?.description || "Let's continue your development journey."}
          </p>

          {/* The plan's settings (FS-QMRB1 §Change: Plan settings cog): a cog
              in the top right, shown on hover, holding Customize layout
              (R23) and Sharing (FS-12ZMF R28). Customize layout waits for the
              layout to read and is off for good after a failed read (R17);
              in edit mode the edit bar below has the controls. */}
          <PlanSettingsMenu
            planId={planId}
            relation={plan?.relation ?? null}
            canCustomize={layoutStatus === "ready" && !editing}
            customizeHint={layoutStatus === "failed" ? "Your layout couldn't load." : undefined}
            onCustomize={() => setEditing(true)}
          />

          <div className="absolute bottom-[20px] right-[20px] z-10">
            <div className="relative group">
              <button
                className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors"
                aria-label="Information about plan focus"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 20 20"
                  fill="currentColor"
                  className="w-4 h-4"
                >
                  <path
                    fillRule="evenodd"
                    d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a.75.75 0 000 1.5h.253a.25.25 0 01.244.304l-.459 2.066A1.75 1.75 0 0010.747 15H11a.75.75 0 000-1.5h-.253a.25.25 0 01-.244-.304l.459-2.066A1.75 1.75 0 009.253 9H9z"
                    clipRule="evenodd"
                  />
                </svg>
              </button>
              <div className="absolute right-0 top-full mt-2 w-64 opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none z-[9999]">
                <div className="bg-gray-900 border border-gray-700 rounded-lg p-3 shadow-xl">
                  <p className="text-xs text-white mb-1">{plan?.focus}</p>
                  <p className="text-xs text-gray-400">
                    Your focus is one of the primary components that drive the
                    insights and suggestions provided for your plan.
                  </p>
                </div>
                <div className="absolute right-1 -top-1 w-2 h-2 bg-gray-900 border-l border-t border-gray-700 transform -rotate-45"></div>
              </div>
            </div>
          </div>
        </div>

        {/* One drag area over the edit bar's hidden list and the view's
            grips (R33). It is always here, so turning edit mode on or off
            remounts nothing, and it adds no element to this column: its
            drag chip and dnd-kit's (silenced) screen-reader nodes render in
            document.body. A drop changes the layout as an arrow does. */}
        <LayoutDragArea layout={layout} onChange={changeLayout}>
          {editing && (
            <EditBar
              state={save.state}
              onReset={resetLayout}
              onRetry={save.retry}
              hidden={hiddenBlocks(layout)}
              onShow={(id) => changeLayout(show(layout, id))}
              onDone={() => {
                save.flush();
                setEditing(false);
              }}
            />
          )}

          {/* The sections, in the account's layout (FS-QMRB1 R16–R22). Nothing
              mounts until the layout read settles; a hidden Recommended videos
              never mounts, so it never fetches. */}
          <PlanLayoutView
            layout={layoutStatus === "loading" ? null : layout}
            planId={planId}
            editing={editing}
            onChange={changeLayout}
            sections={{
              // Day plan (FS-02JBZ R62), where the Daily card was. The same
              // neutral card as the Items card, so the page reads as one set of
              // sections; the section itself carries the ember accents.
              // Stacking: backdrop-blur makes this card a stacking context, as it
              // does the middle card. `relative z-[5]` lifts it above the other
              // sections so the section's "i" tooltip, which opens downward, can
              // spill past a short card; 5 stays under the title card's z-10 so
              // the focus tooltip still paints over this card. The card doesn't
              // clip, which would cut the tooltip off. The layout's grid cells
              // create no stacking context, so this holds wherever the layout
              // puts the Day plan.
              day_plan: (
                <Card className="relative z-[5] backdrop-blur-sm border-0">
                  <div className="p-6">
                    <DayPlanSection planId={planId} />
                  </div>
                </Card>
              ),
              // PRIMARY — the middle card: the plan's long-term Items, one
              // milestone's page, or one note's. Only what is inside it changes
              // with the route; the card itself stays put.
              items: (
                <Card className="backdrop-blur-sm border-0">
                  <div className="p-6">{children}</div>
                </Card>
              ),
              schedule: <CalendarCard planId={planId} />,
              videos: <RecommendedVideos planId={planId} />,
            }}
          />
        </LayoutDragArea>
      </div>
    </main>
  );
}

/**
 * What a plan URL shows when the plan answers 404 (FS-12ZMF R32): it was
 * deleted, it was never yours, or you were removed from it. The page doesn't
 * say which, because the 404 doesn't either (a stranger learns nothing). It
 * replaces the whole plan view, not just the middle card: there is no title,
 * Day plan or calendar to show around it.
 */
function PlanNotHere() {
  return (
    <main className="min-h-screen md:p-8">
      <div className="max-w-xl mx-auto space-y-4 py-16 text-center">
        <h1 className="text-3xl font-bold">This plan isn&apos;t here</h1>
        <p className="text-base text-muted-foreground">
          It may have been deleted, or it&apos;s no longer shared with you.
        </p>
        <Link
          href="/"
          className="inline-block text-base text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Back home
        </Link>
      </div>
    </main>
  );
}
