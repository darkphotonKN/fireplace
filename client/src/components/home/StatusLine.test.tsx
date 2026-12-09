import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import StatusLine from './StatusLine';
import type { HomeWork } from '@/lib/homeWork';

/**
 * FS-KSJFR slice 4 (I-KSJFR-4): the dashboard's first line (R16–R17).
 *
 * The count itself is asserted through the dashboard tests, which drive it
 * from real data. What is pinned here is the one rule the line must keep: it
 * never claims anything about the day when no plan was read.
 */

// A Monday, so the weekday in every expectation below is a fact and not a
// property of the machine running the test.
const MONDAY = new Date(2026, 2, 16, 9, 0);

const work = (over: Partial<HomeWork> = {}): HomeWork => ({
  status: 'ready',
  mode: 'today',
  rows: [],
  dueCount: 0,
  waitingCount: 0,
  planCount: 3,
  ...over,
});

beforeEach(() => vi.setSystemTime(MONDAY));
afterEach(() => vi.useRealTimers());

describe('StatusLine', () => {
  it('should fall back to the weekday alone when no plan was read', () => {
    // `GET /api/plans` failed, or the account has none: "nothing due" would be
    // a statement about a day nobody looked at.
    render(<StatusLine work={work({ mode: 'nextUp', planCount: 0 })} />);
    expect(screen.getByText('Monday')).toBeInTheDocument();
  });

  it('should fall back to the weekday alone when every item fetch failed', () => {
    // §Edge States: all three item fetches fail. A count here would be a
    // number home never read.
    render(<StatusLine work={work({ status: 'failed', mode: 'today', dueCount: 0, planCount: 0 })} />);
    expect(screen.getByText('Monday')).toBeInTheDocument();
  });
});
