import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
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

  it("should close on R43's heading and subhead, verbatim and uncoloured, over the sign-up CTA", () => {
    render(<ReturnSection />);

    const heading = screen.getByRole('heading', { level: 2 });
    expect(heading).toHaveTextContent("Come back tomorrow. The fire's still lit.");
    // The hero's underline is the page's one coral moment; none here.
    expect(heading).toHaveClass('text-foreground');
    expect(heading).not.toHaveClass('underline');
    expect(heading.querySelector('.underline')).toBeNull();
    expect(
      screen.getByText(
        "Every day adds a little to the thing you're making. Your milestones fill in, so you can watch it grow."
      )
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Start your project' })).toHaveAttribute('href', '/auth?tab=signup');
  });

  it('should offer the same "Try it free, no account" link to /try (FS-Y3QMN R28)', () => {
    render(<ReturnSection />);

    expect(screen.getByRole('link', { name: 'Try it free, no account' })).toHaveAttribute('href', '/try');
  });
});
