import { readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';
import type { ComponentType } from 'react';
import { expectMockContract } from '@/test/mockContract';
import CalendarTileMock from './CalendarTileMock';
import DrawingBoardTileMock from './DrawingBoardTileMock';
import FocusTileMock from './FocusTileMock';
import MilestonesTileMock from './MilestonesTileMock';
import MyDayTileMock from './MyDayTileMock';
import NotesTileMock from './NotesTileMock';
import PlanDrawingsTileMock from './PlanDrawingsTileMock';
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
  ['DrawingBoardTileMock', DrawingBoardTileMock],
  ['PlanDrawingsTileMock', PlanDrawingsTileMock],
];

/** Every mock module's source, tests aside: the mocks and the parts they share. */
const HERE = dirname(fileURLToPath(import.meta.url));
const SOURCES = readdirSync(HERE)
  .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
  .map((file) => [file, readFileSync(resolve(HERE, file), 'utf8')] as const);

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

  // Bespoke and isolated (Mock.tsx rule 2, R80): never a product component, the board's included,
  // in either quote style, nor by climbing out of landing: a mock reaches no further than
  // `../bento/`, so two `../` or more is the product. lucide comes inline, from ./glyphs.
  it.each(SOURCES)('%s imports nothing from the product', (_, source) => {
    expect(source).not.toMatch(/from ['"]@\/(components|drawing)(['"/])/);
    expect(source).not.toMatch(/from ['"](\.\.\/){2,}/);
    expect(source).not.toMatch(/from ['"]lucide-react(['"/])/);
  });

  // FireIntelligence lost its ™ product-wide (c89fdf9); the landing says it the same way (R73).
  it.each(MOCKS)('%s draws no ™ and no raised mark', (_, Mock) => {
    const { container } = render(<Mock />);

    expect(container.textContent).not.toContain('™');
    expect(container.querySelector('sup')).toBeNull();
  });
});
