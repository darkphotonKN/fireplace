import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { House, Shapes } from 'lucide-react';

let pathname = '/';
vi.mock('next/navigation', () => ({ usePathname: () => pathname }));

import TopBarPlace from './TopBarPlace';

/**
 * The account's places in the top bar, Home and the board item, as words
 * (FS-3YT0H R26, R28). The breakpoint itself is CSS, so the contract is pinned
 * by class: below `sm` the word is read but not shown (`sr-only`), from `sm` it
 * shows; Home's icon is only for below `sm`, the board's always shows.
 */
describe('TopBarPlace', () => {
  const word = (link: HTMLElement, text: string) =>
    Array.from(link.querySelectorAll('span')).find((span) => span.textContent === text)!;

  it.each([
    ['Home', '/', House, true, 'lucide-house'],
    ['Drawing board', '/board', Shapes, false, 'lucide-shapes'],
  ] as const)(
    'should read %s below sm without showing the word, with a 1.5-stroke icon',
    (label, href, icon, wordAloneFromSm, iconClass) => {
      pathname = '/elsewhere';
      render(<TopBarPlace href={href} label={label} icon={icon} wordAloneFromSm={wordAloneFromSm} />);

      const link = screen.getByRole('link', { name: label });
      expect(link).toHaveAttribute('href', href);
      expect(word(link, label)).toHaveClass('sr-only', 'sm:not-sr-only');

      const glyph = link.querySelector(`svg.${iconClass}`)!;
      expect(glyph).toHaveAttribute('aria-hidden', 'true');
      expect(glyph).toHaveAttribute('stroke-width', '1.5');
      expect(glyph.classList.contains('sm:hidden')).toBe(wordAloneFromSm);
    },
  );

  it('should mark the current place with aria-current and the coral dot, and no other', () => {
    pathname = '/board';
    render(
      <>
        <TopBarPlace href="/" label="Home" icon={House} wordAloneFromSm />
        <TopBarPlace href="/board" label="Drawing board" icon={Shapes} />
      </>,
    );

    const dots = (link: HTMLElement) =>
      Array.from(link.querySelectorAll('[aria-hidden="true"]:not(svg)')).filter(
        (el) => !el.textContent,
      );
    const board = screen.getByRole('link', { name: 'Drawing board' });
    const home = screen.getByRole('link', { name: 'Home' });

    expect(board).toHaveAttribute('aria-current', 'page');
    expect(dots(board).length).toBeGreaterThan(0);
    expect(home).not.toHaveAttribute('aria-current');
    expect(dots(home)).toHaveLength(0);
  });
});
