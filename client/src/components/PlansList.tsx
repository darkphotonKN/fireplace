'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { listPlans } from '@/api/plans';
import { onPlansChanged } from '@/lib/plansChanged';

export interface PanelPlan {
  id: string;
  name: string;
  planType: string;
  focus?: string;
  description?: string;
  relation?: 'owner' | 'member';
}

export type PlanFilter = 'all' | 'learning' | 'project';

interface PlansList {
  plans: PanelPlan[];
  isLoading: boolean;
  error: string | null;
  activeFilter: PlanFilter;
  setActiveFilter: (filter: PlanFilter) => void;
  /** Fetch the list if no panel has yet; later calls are no-ops. */
  load: () => void;
}

const PlansListContext = createContext<PlansList | null>(null);

/**
 * The plan list and the All / Projects / Learning choice behind the plans
 * panel, held once for the shell (FS-49CQ2 R4). The dock and the narrow-width
 * drawer both read it, so a drawer that mounts on open shows the list at once
 * and keeps the filter, and the two never fetch twice. It fetches when the first
 * panel shows, not on mount, and lives as long as the shell does, as the
 * dock's own list used to (FS-S6WVY).
 *
 * Because it outlives every page, it refetches whenever the API layer
 * announces a plan was created, renamed or deleted (`@/lib/plansChanged`).
 * Before it fetched once and kept that list until a full reload, so a new plan
 * was on My Plans but not in the panel. A refetch keeps the current list on
 * screen (no "Loading…" flash) and only the latest response lands.
 */
export function PlansListProvider({ children }: { children: ReactNode }) {
  const [plans, setPlans] = useState<PanelPlan[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // All on every mount, held in memory only, never stored (FS-S6WVY R37).
  const [activeFilter, setActiveFilter] = useState<PlanFilter>('all');
  const requested = useRef(false);
  // Each fetch takes a number; only the newest may write.
  const latest = useRef(0);

  const fetchPlans = useCallback(async () => {
    const mine = ++latest.current;
    try {
      // Bare list, not data.result — this endpoint is serialized (FS-0004).
      const next = await listPlans();
      if (mine !== latest.current) return;
      setPlans(next);
      setError(null);
    } catch (err) {
      if (mine !== latest.current) return;
      console.error('Error fetching plans:', err);
      setError('Failed to load plans');
    } finally {
      if (mine === latest.current) setIsLoading(false);
    }
  }, []);

  const load = useCallback(() => {
    if (requested.current) return;
    requested.current = true;
    void fetchPlans();
  }, [fetchPlans]);

  // Follow the user's own changes, but only once a panel has asked for the
  // list: a closed drawer still fetches nothing.
  useEffect(
    () =>
      onPlansChanged(() => {
        if (requested.current) void fetchPlans();
      }),
    [fetchPlans],
  );

  const value = useMemo(
    () => ({ plans, isLoading, error, activeFilter, setActiveFilter, load }),
    [plans, isLoading, error, activeFilter, load],
  );

  return <PlansListContext.Provider value={value}>{children}</PlansListContext.Provider>;
}

/** The shell's plan list, fetched on first use. Needs a `PlansListProvider` above. */
export function usePlansList(): Omit<PlansList, 'load'> {
  const list = useContext(PlansListContext);
  if (!list) throw new Error('usePlansList needs a PlansListProvider above it');

  const { load } = list;
  useEffect(load, [load]);

  return list;
}
