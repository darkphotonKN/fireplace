import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DailyResetSettings } from '@/components/DayPlanReset';
import type { DailyReset } from '@/lib/dayPlan';

/**
 * The Daily reset block's hour dropdown as the block wires it (FS-KK5FT
 * R67–R71): its label, the setting a choice hands on, and disabled while the
 * reset is off. The widget's own keys and pointer are HourDropdown's tests;
 * the saves, the revert and the re-reads behind it are DayPlanSection's.
 */
describe('DailyResetSettings: New day starts at', () => {
  const renderBlock = (reset: DailyReset) => {
    const onChange = vi.fn();
    const view = render(
      <DailyResetSettings reset={reset} failed={false} onChange={onChange} />
    );
    return { onChange, ...view };
  };
  const trigger = () =>
    screen.getByRole('button', { name: /^New day starts at/ });
  const list = () => screen.queryByRole('listbox', { name: 'New day starts at' });

  it('should open a listbox on a click, choose with the arrows and Enter, and hand focus back', async () => {
    const { onChange } = renderBlock({ enabled: true, hour: 0, keep: true });
    expect(trigger()).toHaveAccessibleName('New day starts at 12am');
    expect(trigger()).toHaveAttribute('aria-haspopup', 'listbox');
    expect(trigger()).toHaveAttribute('aria-expanded', 'false');

    await userEvent.click(trigger());

    expect(trigger()).toHaveAttribute('aria-expanded', 'true');
    const options = within(list()!).getAllByRole('option');
    expect(options.map((o) => o.textContent)).toEqual([
      '12am', '1am', '2am', '3am', '4am', '5am', '6am',
      '7am', '8am', '9am', '10am', '11am', '12pm',
    ]);
    expect(screen.getByRole('option', { selected: true })).toHaveTextContent('12am');
    expect(list()).toHaveFocus();

    await userEvent.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}');
    expect(list()).toHaveAttribute(
      'aria-activedescendant',
      screen.getByRole('option', { name: '4am' }).id
    );
    await userEvent.keyboard('{Enter}');

    expect(onChange).toHaveBeenCalledTimes(1);
    // The whole setting, keep as it was (R64).
    expect(onChange).toHaveBeenCalledWith({ enabled: true, hour: 4, keep: true });
    expect(list()).toBeNull();
    expect(trigger()).toHaveAttribute('aria-expanded', 'false');
    expect(trigger()).toHaveFocus();
  });

  it('should show the kept hour on a disabled trigger that cannot open, and close an open list when the reset goes off', async () => {
    const { onChange, rerender } = renderBlock({ enabled: true, hour: 4, keep: false });
    await userEvent.click(trigger());
    expect(list()).toBeTruthy();

    rerender(
      <DailyResetSettings
        reset={{ enabled: false, hour: 4, keep: false }}
        failed={false}
        onChange={onChange}
      />
    );

    expect(list()).toBeNull();
    expect(trigger()).toBeDisabled();
    expect(trigger()).toHaveAccessibleName('New day starts at 4am');
    await userEvent.click(trigger());
    expect(list()).toBeNull();

    rerender(
      <DailyResetSettings
        reset={{ enabled: true, hour: 4, keep: false }}
        failed={false}
        onChange={onChange}
      />
    );
    expect(list()).toBeNull();
  });

  it('should hand focus to the switch when the reset goes off while the list has it', async () => {
    const { onChange, rerender } = renderBlock({ enabled: true, hour: 4, keep: false });
    await userEvent.click(trigger());
    expect(list()).toHaveFocus();

    rerender(
      <DailyResetSettings
        reset={{ enabled: false, hour: 4, keep: false }}
        failed={false}
        onChange={onChange}
      />
    );

    expect(list()).toBeNull();
    expect(screen.getByRole('switch', { name: 'Start fresh each day' })).toHaveFocus();
  });
});
