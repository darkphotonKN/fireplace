import { afterEach, describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';
import type { ComponentType } from 'react';
import { expectMockContract } from '@/test/mockContract';
import CalendarTileMock from './CalendarTileMock';
import FocusTileMock from './FocusTileMock';
import MilestonesTileMock from './MilestonesTileMock';
import MyDayTileMock from './MyDayTileMock';
import NotesTileMock from './NotesTileMock';
import PlanTileMock from './PlanTileMock';
import ReviewTileMock from './ReviewTileMock';
import SearchTileMock from './SearchTileMock';
import TodayTileMock from './TodayTileMock';

/**
 * What every landing tile mock owes the page, checked once for all of them:
 * decorative and inert (the mock contract), drawable with no app around it,
 * and never touching the network.
 */

const MOCKS: [string, ComponentType][] = [
  ['PlanTileMock', PlanTileMock],
  ['TodayTileMock', TodayTileMock],
  ['ReviewTileMock', ReviewTileMock],
  ['MilestonesTileMock', MilestonesTileMock],
  ['CalendarTileMock', CalendarTileMock],
  ['FocusTileMock', FocusTileMock],
  ['MyDayTileMock', MyDayTileMock],
  ['SearchTileMock', SearchTileMock],
  ['NotesTileMock', NotesTileMock],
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
