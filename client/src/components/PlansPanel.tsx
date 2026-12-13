'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import SharedMark from './SharedMark';
import { MembersOnlyHover } from './MembersOnly';
import { usePlansList, type PlanFilter } from './PlansList';
import { FOCUS_RING } from '@/lib/chrome';
import { cn } from '@/lib/utils';

const FILTERS: { value: PlanFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'project', label: 'Projects' },
  { value: 'learning', label: 'Learning' },
];

/** What the list says when the filter matches nothing (R31, FS-S6WVY R40). */
const EMPTY: Record<PlanFilter, string> = {
  all: 'No plans yet',
  project: 'No projects yet',
  learning: 'No learning plans yet',
};

/**
 * The plans panel's body: the "Plans" heading, which links the overview
 * (`/myplans`, FS-3YT0H R8), the All / Projects / Learning filter, the plan list
 * (with the shared mark) and "New plan" pinned at the bottom. The dock and the
 * narrow-width drawer both render it, so its look is defined once (FS-S6WVY
 * R25–R31, FS-49CQ2 R4). The list and the filter come from the shell's
 * `PlansListProvider`, so both surfaces show the same ones. The caller supplies
 * the surface it sits on, and the dock indents the title past its toggle.
 *
 * Its look is C3 "Quiet ink" (FS-3YT0H R32–R36): type, not controls. No hover
 * fills, no icons; coral only on the place you are.
 */
export default function PlansPanel({ titleClassName }: { titleClassName?: string }) {
  const pathname = usePathname();
  const planId = pathname?.split('/plan/')?.[1] || '';
  const isOverview = pathname === '/myplans';

  const { plans, isLoading, error, activeFilter, setActiveFilter } = usePlansList();

  const filteredPlans = plans
    // All is every plan in API order, unknown types included (FS-S6WVY R39).
    .filter((plan) => activeFilter === 'all' || plan.planType === activeFilter)
    .map((plan) => ({
      name: plan.name,
      href: `/plan/${plan.id}`,
      isActive: plan.id === planId,
      relation: plan.relation,
    }));

  return (
    <>
      {/* Header: the title on the toggle's row, then the filter across the
          panel's full width, so three labels never crowd beside the toggle. */}
      <div className="shrink-0 px-3 pb-3 pt-3">
        <h2
          className={cn(
            'flex h-8 items-center font-medium text-foreground',
            titleClassName ?? 'px-3',
          )}
        >
          {/* The one way to the overview from the chrome, its "all" inside
              the same link (FS-3YT0H R8, N15). Italic "Plans", coral on the
              overview; "all" underlines on hover, and nothing fills (R32). The
              negative margin keeps the focus ring off the text. The aria-label
              names it whole, in step with the visible "Plans all": the two
              adjacent texts would otherwise be read "Plansall". */}
          <Link
            href="/myplans"
            aria-label="Plans, all plans"
            aria-current={isOverview ? 'page' : undefined}
            className={cn(
              'group -mx-2 flex h-8 flex-1 items-baseline gap-2.5 rounded-control px-2',
              FOCUS_RING,
            )}
          >
            <span className={cn('text-xl italic', isOverview && 'text-primary')}>Plans</span>
            <span className="text-xs font-normal text-muted-foreground underline-offset-[3px] transition-colors group-hover:text-foreground group-hover:underline">
              all
            </span>
          </Link>
        </h2>
        {/* Text tabs: no track, the chosen one underlined in coral (R33). */}
        <div className="ml-1 mt-2 flex gap-4">
          {FILTERS.map(({ value, label }) => {
            const isActive = activeFilter === value;
            return (
              <button
                key={value}
                type="button"
                aria-pressed={isActive}
                onClick={() => setActiveFilter(value)}
                className={cn(
                  'relative h-7 whitespace-nowrap rounded-control text-xs transition-colors',
                  FOCUS_RING,
                  isActive
                    ? 'font-medium text-foreground after:absolute after:inset-x-0 after:bottom-0 after:h-[1.5px] after:bg-primary'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Plan list: scrolls inside the panel; New plan stays pinned below. */}
      <nav aria-label="Plans" className="min-h-0 flex-1 overflow-y-auto px-3">
        <ul className="space-y-0.5">
          {isLoading ? (
            <li className="px-3 py-2 text-sm text-muted-foreground">Loading…</li>
          ) : error ? (
            <li className="px-3 py-2 text-sm text-muted-foreground">{error}</li>
          ) : filteredPlans.length === 0 ? (
            <li className="px-3 py-2 text-sm text-muted-foreground">{EMPTY[activeFilter]}</li>
          ) : (
            filteredPlans.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={item.isActive ? 'page' : undefined}
                  className={cn(
                    'relative flex items-center rounded-control py-1.5 pl-4 pr-1 text-sm transition-colors focus-visible:ring-inset',
                    FOCUS_RING,
                    item.isActive
                      ? 'font-medium text-primary'
                      : 'text-foreground/70 hover:text-foreground',
                  )}
                >
                  {/* The current plan: coral, and a very small, soft dot on the
                      name's line, almost a list bullet. No glow (R34). */}
                  {item.isActive && (
                    <span
                      aria-hidden
                      className="absolute left-1.5 top-1/2 h-1 w-1 -translate-y-1/2 rounded-full bg-primary/60"
                    />
                  )}
                  <span className="min-w-0 truncate">{item.name}</span>
                  <SharedMark plan={item} className="ml-2" />
                </Link>
              </li>
            ))
          )}
        </ul>
      </nav>

      <div className="shrink-0 p-3">
        {/* A role without plan_create sees New plan, not clickable, with
            "Members only" popping up above it on hover or focus. */}
        <MembersOnlyHover feature="plan_create" side="top" align="start" className="flex w-full">
          {(allowed, hintId) =>
            allowed ? (
              <Link
                href="/create-plan"
                className={cn(
                  // Plain text, no border, fill or icon (R35).
                  'flex w-full items-center rounded-control px-1 py-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground',
                  FOCUS_RING,
                )}
              >
                <span aria-hidden>+&nbsp;</span>
                New plan
              </Link>
            ) : (
              <button
                type="button"
                aria-disabled="true"
                aria-describedby={hintId}
                className={cn(
                  'flex w-full cursor-not-allowed items-center rounded-control px-1 py-1.5 text-sm text-muted-foreground opacity-50',
                  FOCUS_RING,
                )}
              >
                <span aria-hidden>+&nbsp;</span>
                New plan
              </button>
            )
          }
        </MembersOnlyHover>
      </div>
    </>
  );
}
