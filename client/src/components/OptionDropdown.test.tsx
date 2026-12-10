import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { OptionDropdown } from '@/components/OptionDropdown';

/**
 * The shared options dropdown (FS-BQ6GA R68) over options of its caller's
 * own. Its keys, pointer and focus as a listbox are pinned through
 * HourDropdown's tests, its first use; these pin what the options bring.
 */
describe('OptionDropdown', () => {
  const OPTIONS = [
    { value: 'spotlight', label: 'Spotlight' },
    { value: 'up_next', label: 'Up next' },
    { value: 'path', label: 'Path' },
    { value: 'deck', label: 'Deck' },
  ] as const;

  const renderDropdown = (value: (typeof OPTIONS)[number]['value']) => {
    const onChoose = vi.fn();
    render(
      <>
        <p id="style-label">Focus style</p>
        <OptionDropdown
          options={OPTIONS}
          value={value}
          disabled={false}
          labelledBy="style-label"
          onChoose={onChoose}
        />
      </>
    );
    return { onChoose };
  };
  const trigger = () => screen.getByRole('button', { name: /^Focus style/ });

  it('should show the chosen label and hand the next value to onChoose on ArrowDown and Enter', async () => {
    const { onChoose } = renderDropdown('path');
    expect(trigger()).toHaveAccessibleName('Focus style Path');

    await userEvent.click(trigger());
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Spotlight',
      'Up next',
      'Path',
      'Deck',
    ]);
    expect(screen.getByRole('option', { selected: true })).toHaveTextContent('Path');
    await userEvent.keyboard('{ArrowDown}{Enter}');

    expect(onChoose).toHaveBeenCalledExactlyOnceWith('deck');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(trigger()).toHaveFocus();
  });

  it('should not hand on the value already chosen', async () => {
    const { onChoose } = renderDropdown('up_next');

    await userEvent.click(trigger());
    await userEvent.click(screen.getByRole('option', { name: 'Up next' }));

    expect(onChoose).not.toHaveBeenCalled();
    expect(screen.queryByRole('listbox')).toBeNull();
  });
});
