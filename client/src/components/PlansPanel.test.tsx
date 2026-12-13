import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';

/**
 * FS-3YT0H R8, N15: the panel's "Plans" heading is the one way to the overview
 * (`/myplans`) from the chrome, with its "all" inside the same link, and it
 * is the place marked while the overview shows. R34: the current plan's row
 * alone carries the soft dot.
 */

const listPlans = vi.fn();
let pathname = '/';

vi.mock('@/api/plans', () => ({ listPlans: (...a: unknown[]) => listPlans(...a) }));
vi.mock('next/navigation', () => ({ usePathname: () => pathname }));
let features: Record<string, boolean> = { plan_create: true };
vi.mock('@/context/EntitlementsContext', () => ({
  useEntitlements: () => ({ can: (feature: string) => features[feature] === true }),
}));

import PlansPanel from './PlansPanel';
import { PlansListProvider } from './PlansList';

const renderPanel = () => render(<PlansPanel />, { wrapper: PlansListProvider });
const heading = () => screen.getByRole('link', { name: 'Plans, all plans' });

describe('PlansPanel — the Plans heading (FS-3YT0H R8)', () => {
  beforeEach(() => {
    listPlans.mockReset().mockResolvedValue([
      { id: 'mine', name: 'My garden', planType: 'project', relation: 'owner' },
    ]);
  });

  it('should be one link to the overview holding "Plans" and "all", marked on /myplans', async () => {
    pathname = '/myplans';
    renderPanel();
    await screen.findByRole('link', { name: 'My garden' });

    const link = heading();
    expect(link).toHaveAttribute('href', '/myplans');
    expect(link).toHaveAttribute('aria-current', 'page');
    expect(link).toHaveTextContent('Plans');
    expect(link).toHaveTextContent(/^Plans\s*all$/);
    expect(screen.getAllByRole('link', { name: /\ball\b/i })).toHaveLength(1);
  });

  it.each([['/'], ['/plan/mine'], ['/myplans/other'], ['/create-plan']])(
    'should not be marked on %s',
    async (route) => {
      pathname = route;
      renderPanel();
      await screen.findByRole('link', { name: 'My garden' });

      expect(heading()).not.toHaveAttribute('aria-current');
    },
  );
});

describe('PlansPanel — the current plan (FS-3YT0H R11, R34)', () => {
  beforeEach(() => {
    listPlans.mockReset().mockResolvedValue([
      { id: 'mine', name: 'My garden', planType: 'project', relation: 'owner' },
      { id: 'theirs', name: 'Their kitchen', planType: 'project', relation: 'member' },
    ]);
  });

  /**
   * A class's utility, whatever variants (dark:, hover:, data-[…]:) prefix it: the part after the
   * last colon outside brackets, so `[box-shadow:…]` stays whole. `!` and `-` prefixes dropped.
   */
  const utility = (cls: string) => {
    let depth = 0;
    let start = 0;
    [...cls].forEach((ch, i) => {
      if (ch === '[') depth++;
      else if (ch === ']') depth--;
      else if (ch === ':' && depth === 0) start = i + 1;
    });
    return cls.slice(start).replace(/^!?-?/, '');
  };

  /** A row's decoration: an aria-hidden element with no text of its own. */
  const dots = (row: HTMLElement) =>
    Array.from(row.querySelectorAll('[aria-hidden="true"]')).filter((el) => !el.textContent);

  it('should mark only the current row with the soft dot, and leave no edge bar on any row', async () => {
    pathname = '/plan/mine';
    renderPanel();

    const current = await screen.findByRole('link', { name: 'My garden' });
    const other = screen.getByRole('link', { name: /Their kitchen/ });
    expect(current).toHaveAttribute('aria-current', 'page');
    expect(dots(current)).toHaveLength(1);
    expect(dots(other)).toHaveLength(0);
    expect(document.querySelector('.inset-y-1\\.5, .w-0\\.5')).toBeNull();
  });

  /**
   * R34, owner change (a): "a very small and sweet, almost indistinguishable
   * from a bullet dot". About 4px, round, coral at reduced opacity, no glow.
   * Guards a later restyle from quietly enlarging it or making it glow.
   */
  it('should keep the dot a small, soft, glowless bullet', async () => {
    pathname = '/plan/mine';
    renderPanel();

    const [dot] = dots(await screen.findByRole('link', { name: 'My garden' }));
    const utilities = Array.from(dot.classList).map(utility);

    // About 4px square: h-1 and w-1, or size-1 for both, and nothing else that sizes it.
    const sizing = utilities
      .filter((u) => /^(size|min-h|min-w|max-h|max-w|h|w|p[xytrbl]?)-/.test(u))
      .flatMap((u) => (u.startsWith('size-') ? [`h-${u.slice(5)}`, `w-${u.slice(5)}`] : [u]));
    expect([...new Set(sizing)].sort()).toEqual(['h-1', 'w-1']);
    expect(utilities).toContain('rounded-full');

    // Coral at reduced opacity, in every theme that sets a fill.
    const fills = utilities.filter((u) => u.startsWith('bg-'));
    expect(fills.length).toBeGreaterThan(0);
    for (const fill of fills) {
      const opacity = Number(/^bg-primary\/(\d+)$/.exec(fill)?.[1]);
      expect(opacity, fill).toBeGreaterThan(0);
      expect(opacity, fill).toBeLessThan(100);
    }

    // Nothing that enlarges it or makes it glow: no border or outline width, no scale, no
    // shadow, ring, blur or filter, and no arbitrary property (`[box-shadow:…]`, `[filter:…]`).
    const enlargers = utilities.filter((u) =>
      /^border(-[xytrblse])?(-\d+|-\[[^\]]*\])?$|^outline(-\d+|-\[[^\]]*\])?$|^scale-|^(drop-)?shadow|^ring|blur|glow|filter|^\[/.test(u),
    );
    expect(enlargers).toEqual([]);
  });

  it('should show no dot on any row away from a plan page', async () => {
    pathname = '/plan/mine/m/m1';
    renderPanel();

    await screen.findByRole('link', { name: 'My garden' });
    screen.getAllByRole('link').forEach((row) => expect(dots(row)).toHaveLength(0));
  });
});

describe('PlansPanel — New plan for a role without plan_create (FS-Y3QMN R33)', () => {
  beforeEach(() => {
    listPlans.mockReset().mockResolvedValue([
      { id: 'mine', name: 'My garden', planType: 'project', relation: 'owner' },
    ]);
    pathname = '/plan/mine';
  });

  it('should offer New plan to a member', async () => {
    features = { plan_create: true };
    renderPanel();

    expect(await screen.findByRole('link', { name: /New plan/ })).toHaveAttribute('href', '/create-plan');
    expect(screen.queryByText(/Members only/)).toBeNull();
  });

  it('should keep New plan in place, not clickable, with the members-only popup and no way to /create-plan', async () => {
    features = {};
    renderPanel();

    await screen.findByRole('link', { name: 'My garden' });
    expect(screen.queryByRole('link', { name: /New plan/ })).toBeNull();
    const button = screen.getByRole('button', { name: /New plan/ });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAccessibleDescription('Members only · sign up free');
  });
});
