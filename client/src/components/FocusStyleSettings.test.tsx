import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FocusStyleSettings } from '@/components/FocusStyleSettings';
import type { FocusStyle } from '@/lib/dayPlan';

/**
 * The Focus style block on its own (FS-BQ6GA R67, S11): the style shown, the
 * one a choice hands on, and the quiet lines. The saves, the revert and Focus
 * re-rendering behind it are DayPlanSection's tests.
 */
describe('FocusStyleSettings', () => {
  const renderBlock = (style: FocusStyle, failed = false) => {
    const onChange = vi.fn();
    render(<FocusStyleSettings style={style} failed={failed} onChange={onChange} />);
    return { onChange };
  };
  const trigger = () => screen.getByRole('button', { name: /^Focus style/ });

  it("should show the style and its line, and hand on the one chosen", async () => {
    const { onChange } = renderBlock('path');
    expect(trigger()).toHaveAccessibleName('Focus style Path');
    expect(screen.getByText('Your day as steps, and why each leads on.')).toBeTruthy();

    await userEvent.click(trigger());
    await userEvent.click(screen.getByRole('option', { name: 'Up next' }));

    expect(onChange).toHaveBeenCalledExactlyOnceWith('up_next');
  });

  it.each([
    ['spotlight', 'Spotlight', 'One to-do fills the card.'],
    ['up_next', 'Up next', 'The current to-do, and the next two.'],
    ['deck', 'Deck', 'A stack: done flies off, skip tucks under.'],
  ] as const)('should say what %s does', (style, label, line) => {
    renderBlock(style);
    expect(trigger()).toHaveAccessibleName(`Focus style ${label}`);
    expect(screen.getByText(line)).toBeTruthy();
  });

  it('should say a failed save quietly', () => {
    renderBlock('deck', true);
    expect(screen.getByText("Couldn't save. Try again.")).toBeTruthy();
  });
});
