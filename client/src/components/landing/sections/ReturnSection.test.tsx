import { describe, it, expect, beforeEach } from 'vitest';
import { render, act } from '@testing-library/react';
import { mockMatchMedia, mockIntersectionObserver, stubElementTop, BELOW_FOLD } from '@/test/motion';
import ReturnSection from './ReturnSection';

describe('ReturnSection', () => {
  beforeEach(() => {
    mockMatchMedia({ wide: true });
    mockIntersectionObserver();
  });

  it('should keep its CTAs out of reach until the section is revealed', () => {
    // This section sits below the fold and carries the page's closing CTAs, so
    // it is the one place where hiding-by-opacity would strand a keyboard
    // visitor on an invisible button.
    const observer = mockIntersectionObserver();
    stubElementTop(BELOW_FOLD);
    const { container } = render(<ReturnSection />);

    const revealed = container.querySelector('[data-landing-reveal]') as HTMLElement;
    expect(revealed).toHaveAttribute('inert');

    act(() => observer.enter());
    expect(revealed).not.toHaveAttribute('inert');
  });
});
