import { afterEach, describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';
import type { ComponentType } from 'react';
import { expectMockContract } from '@/test/mockContract';
import CalendarTileMock from './CalendarTileMock';
import MilestonesTileMock from './MilestonesTileMock';
import PlanTileMock from './PlanTileMock';
import ReviewTileMock from './ReviewTileMock';
import TodayTileMock from './TodayTileMock';

/**
 * What every landing tile mock owes the page, checked once for all five:
 * decorative and inert (the mock contract), drawable with no app around it,
 * and never touching the network.
 */

const MOCKS: [string, ComponentType][] = [
  ['PlanTileMock', PlanTileMock],
  ['TodayTileMock', TodayTileMock],
  ['ReviewTileMock', ReviewTileMock],
  ['MilestonesTileMock', MilestonesTileMock],
  ['CalendarTileMock', CalendarTileMock],
];

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('landing tile mocks', () => {
  it('each honour the mock contract with no providers and no fetch', () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);

    MOCKS.forEach(([, Mock]) => {
      const { container, unmount } = render(<Mock />);
      expectMockContract(container);
      unmount();
    });

    expect(fetch).not.toHaveBeenCalled();
  });
});
