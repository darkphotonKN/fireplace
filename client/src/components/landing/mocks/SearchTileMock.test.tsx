import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { MICROSERVICES_MILESTONE, SEARCH, SEARCH_QUERY, searchOf } from './content';
import { shown } from './shown';
import SearchTileMock from './SearchTileMock';

describe('SEARCH', () => {
  it("should compute the query's matches from the plan's steps: the two gRPC steps of Microservices", () => {
    expect(SEARCH_QUERY).toBe('grpc');
    expect(SEARCH.milestone.title).toBe('Microservices');
    expect(SEARCH.matches).toEqual(['gRPC connection load balancing', 'gRPC deadline propagation']);
  });

  it.each([
    ['a query matching a Database step', 'drill', /outside Microservices/],
    ['a query matching nothing', 'kubernetes', /matches no step/],
    ['an empty query', '  ', /empty/],
  ])('should throw for %s', (_, query, why) => {
    expect(() => searchOf(query)).toThrow(why);
  });
});

/** The longest a part may wait (R36): REVEAL_MS less the module's --reveal-ms. */
const MAX_DELAY_MS = 500;

const delayOf = (el: Element) => parseInt((el as HTMLElement).style.getPropertyValue('--reveal-delay') || '0', 10);

describe('SearchTileMock', () => {
  it('should start with an empty "Search items" box and end with the query in it, one character at a time', () => {
    const { container } = render(<SearchTileMock />);
    const box = container.querySelector('[data-search-box]')!;
    const typed = Array.from(box.querySelectorAll('[data-reveal-part="enter"]'));

    expect(shown(box, 'start')).toBe('Search items');
    expect(shown(box, 'end').replace(/ /g, '')).toBe(SEARCH_QUERY);
    expect(typed.map((c) => c.textContent)).toEqual(SEARCH_QUERY.split(''));
  });

  it('should show the Microservices card at 6/8, the same rows in both phases, and wash exactly the matching steps', () => {
    const { container } = render(<SearchTileMock />);
    const card = container.querySelector('[data-milestone]')!;
    // Trimmed after the last match, as the card's overflow line says.
    const text = ['Microservices', '6/8', ...MICROSERVICES_MILESTONE.steps.slice(0, 7).map((s) => s.label), '1 more'].join(
      ' '
    );

    expect(shown(card, 'start')).toBe(text);
    expect(shown(card, 'end')).toBe(text);
    const washed = Array.from(card.querySelectorAll('[data-step]')).filter((row) =>
      row.querySelector('[data-reveal-part="glow"]')
    );
    expect(washed.map((row) => row.textContent)).toEqual(SEARCH.matches);
    // Row-level only: the card carries no wash of its own.
    expect(card.querySelectorAll('[data-reveal-part="glow"]')).toHaveLength(SEARCH.matches.length);
  });

  it('should light the washes after the last character lands, every part inside the reveal budget', () => {
    const { container } = render(<SearchTileMock />);
    const delays = (selector: string) => Array.from(container.querySelectorAll(selector), delayOf);
    const typed = delays('[data-search-box] [data-reveal-part="enter"]');

    // Staggered: each character after the one before.
    typed.slice(1).forEach((delay, i) => expect(delay).toBeGreaterThan(typed[i]));
    delays('[data-reveal-part="glow"]').forEach((wash) => expect(wash).toBeGreaterThan(Math.max(...typed)));
    delays('[data-reveal-part]').forEach((delay) => expect(delay).toBeLessThanOrEqual(MAX_DELAY_MS));
  });
});
