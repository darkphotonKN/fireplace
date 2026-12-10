import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import BentoTile, { REVEAL_MS } from './BentoTile';

/**
 * `@/test/motion`'s stub answers only width and reduced motion; the tile also
 * asks `(hover: none)`. A local stub, with a switch for the mid-visit toggle.
 */
function mockQueries(initial: { noHover?: boolean; reducedMotion?: boolean }) {
  const state = { noHover: false, reducedMotion: false, ...initial };
  const listeners = new Set<() => void>();
  const answer = (query: string) =>
    query.includes('hover: none')
      ? state.noHover
      : query.includes('prefers-reduced-motion')
        ? state.reducedMotion
        : false;

  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    get matches() {
      return answer(query);
    },
    media: query,
    onchange: null,
    addEventListener: (_: string, cb: () => void) => listeners.add(cb),
    removeEventListener: (_: string, cb: () => void) => listeners.delete(cb),
    addListener: (cb: () => void) => listeners.add(cb),
    removeListener: (cb: () => void) => listeners.delete(cb),
    dispatchEvent: vi.fn(),
  })) as unknown as typeof window.matchMedia;

  return {
    set(next: Partial<typeof state>) {
      Object.assign(state, next);
      act(() => listeners.forEach((cb) => cb()));
    },
  };
}

const VIEWPORT_HEIGHT = 800;
const TILE_HEIGHT = 200;

/** The top and bottom of a px `rootMargin`, read as CSS shorthand. */
function parseRootMargin(rootMargin = '0px') {
  const px = rootMargin.trim().split(/\s+/).map((part) => {
    if (!/^-?\d+(\.\d+)?px$|^0$/.test(part)) throw new Error(`model only speaks px: ${part}`);
    return parseFloat(part);
  });
  const [top, , bottom = top] = px;
  return { top, bottom };
}

/**
 * An `IntersectionObserver` that sends only what a browser sends, for the
 * default threshold of 0: one entry when observing starts, then one each time
 * `isIntersecting` flips. Nothing in between, so a jump from below the fold to
 * above the viewport is silent unless the observer's own margins make it a flip.
 * The tile sits at `top` in viewport coordinates; `place` moves it there in one
 * frame, the way a fling or a jump-scroll does.
 */
function mockViewport({ top: initialTop }: { top: number }) {
  let top = initialTop;
  const live = new Set<{ deliver: (force: boolean) => void }>();

  class BrowserIntersectionObserver {
    private last: boolean | undefined;
    private readonly margin: { top: number; bottom: number };
    private target: Element | undefined;
    constructor(
      private readonly cb: IntersectionObserverCallback,
      opts: IntersectionObserverInit = {}
    ) {
      this.margin = parseRootMargin(opts.rootMargin);
    }
    deliver(force: boolean) {
      if (!this.target) return;
      const bottom = top + TILE_HEIGHT;
      const isIntersecting = bottom >= -this.margin.top && top <= VIEWPORT_HEIGHT + this.margin.bottom;
      if (!force && isIntersecting === this.last) return;
      this.last = isIntersecting;
      const entry = { isIntersecting, target: this.target, boundingClientRect: { top, bottom } };
      this.cb([entry as unknown as IntersectionObserverEntry], this as unknown as IntersectionObserver);
    }
    observe(el: Element) {
      this.target = el;
      live.add(this);
      this.deliver(true);
    }
    unobserve() {
      live.delete(this);
    }
    disconnect() {
      live.delete(this);
    }
    takeRecords = () => [];
  }

  vi.stubGlobal('IntersectionObserver', BrowserIntersectionObserver);

  return {
    place(next: number) {
      top = next;
      act(() => live.forEach((o) => o.deliver(false)));
    },
  };
}

/** In view, comfortably. */
const IN_VIEW = 300;
/** Below the fold: nothing of it is on screen. */
const BELOW = 2000;
/** Wholly above the viewport, where a fling to the bottom leaves it. */
const ABOVE = -1500;

function renderTile() {
  render(
    <BentoTile label="Plan" mock={<div data-landing-mock aria-hidden="true">mock</div>} />
  );
  return screen.getByRole('link');
}

/** Every state the tile passed through, in order, without repeats. */
function recordStates(el: HTMLElement) {
  const seen: string[] = [el.dataset.reveal ?? ''];
  const observer = new MutationObserver(() => {
    const now = el.dataset.reveal ?? '';
    if (seen[seen.length - 1] !== now) seen.push(now);
  });
  observer.observe(el, { attributes: true, attributeFilter: ['data-reveal'] });
  return seen;
}

describe('BentoTile caption', () => {
  const CAPTION = 'Break a big goal into milestones, then tick off the steps.';

  beforeEach(() => {
    mockQueries({});
    mockViewport({ top: IN_VIEW });
  });

  it('should describe the link with the caption, keeping its name label plus "Try it"', () => {
    render(<BentoTile label="Plan" caption={CAPTION} mock={<div data-landing-mock aria-hidden="true" />} />);
    const tile = screen.getByRole('link', { name: 'Plan Try it' });

    expect(tile).toHaveAccessibleDescription(CAPTION);
    expect(screen.getByText(CAPTION)).toBeInTheDocument();
  });

  it.each([
    { name: 'top', captionAt: 'top' as const, before: true },
    { name: 'bottom', captionAt: 'bottom' as const, before: false },
    { name: 'default', captionAt: undefined, before: false },
  ])('should put the label and caption $name of the mock, with the same name and description', ({ captionAt, before }) => {
    const { container } = render(
      <BentoTile
        label="Plan"
        caption={CAPTION}
        captionAt={captionAt}
        mock={<div data-landing-mock aria-hidden="true" />}
      />
    );
    const tile = screen.getByRole('link', { name: 'Plan Try it' });
    const mock = container.querySelector('[data-landing-mock]')!;
    const follows = (el: Node) => Boolean(mock.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);

    expect(tile).toHaveAccessibleDescription(CAPTION);
    for (const el of [screen.getByText('Plan'), screen.getByText(CAPTION)]) {
      expect(follows(el), el.textContent ?? '').toBe(!before);
    }
  });

  it('should render no caption and no description without one', () => {
    const tile = renderTile();

    expect(tile).toHaveAccessibleName('Plan Try it');
    expect(tile).not.toHaveAttribute('aria-describedby');
    expect(tile).toHaveAccessibleDescription('');
  });
});

describe('BentoTile span', () => {
  beforeEach(() => {
    mockQueries({});
    mockViewport({ top: IN_VIEW });
  });

  it('should span both columns from md up with span="full", and nothing at lg', () => {
    render(<BentoTile label="My day" span="full" mock={<div data-landing-mock aria-hidden="true" />} />);
    const classes = screen.getByRole('link').className.split(/\s+/);

    expect(classes.filter((c) => /col-span/.test(c))).toEqual(['md:col-span-2']);
  });
});

describe('BentoTile', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should play once on first intersection on a no-hover device, then rest at end', () => {
    mockQueries({ noHover: true });
    const viewport = mockViewport({ top: BELOW });
    const tile = renderTile();
    expect(tile).toHaveAttribute('data-reveal', 'start');

    viewport.place(IN_VIEW);
    expect(tile).toHaveAttribute('data-reveal', 'playing');

    act(() => vi.advanceTimersByTime(REVEAL_MS));
    expect(tile).toHaveAttribute('data-reveal', 'end');

    // Scrolling away and back never replays it.
    viewport.place(BELOW);
    viewport.place(IN_VIEW);
    expect(tile).toHaveAttribute('data-reveal', 'end');
  });

  it('should land at end when flung past without an intersecting frame', () => {
    mockQueries({ noHover: true });
    const viewport = mockViewport({ top: BELOW });
    const tile = renderTile();
    const seen = recordStates(tile);
    expect(tile).toHaveAttribute('data-reveal', 'start');

    // One frame below the fold, the next wholly above it.
    viewport.place(ABOVE);

    expect(tile).toHaveAttribute('data-reveal', 'end');
    expect(seen).not.toContain('playing');
  });

  it('should render end, never playing, under reduced motion', () => {
    mockQueries({ noHover: true, reducedMotion: true });
    const viewport = mockViewport({ top: BELOW });
    const tile = renderTile();
    const seen = recordStates(tile);

    viewport.place(IN_VIEW);
    act(() => vi.advanceTimersByTime(REVEAL_MS));

    expect(tile).toHaveAttribute('data-reveal', 'end');
    expect(seen).not.toContain('playing');
  });

  it('should return a hover-capable tile to start when reduced motion is switched off', () => {
    const queries = mockQueries({ noHover: false, reducedMotion: true });
    mockViewport({ top: IN_VIEW });
    const tile = renderTile();
    expect(tile).toHaveAttribute('data-reveal', 'end');

    queries.set({ reducedMotion: false });

    // Its reveal is CSS on hover again, which a held "end" would pin open.
    expect(tile).toHaveAttribute('data-reveal', 'start');
  });
});
