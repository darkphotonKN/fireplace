import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HourDropdown } from '@/components/HourDropdown';

/**
 * The hour dropdown on its own (FS-KK5FT R67–R70, S26): keyboard, pointer and
 * focus. How the Daily reset block wires it (its label, the setting it saves,
 * disabled while off) is DayPlanReset's tests.
 */
describe('HourDropdown', () => {
  const renderDropdown = (hour: number) => {
    const onChoose = vi.fn();
    render(
      <>
        <p id="hour-label">New day starts at</p>
        <HourDropdown
          hour={hour}
          disabled={false}
          labelledBy="hour-label"
          onChoose={onChoose}
        />
        <button type="button">Next</button>
      </>
    );
    return { onChoose };
  };
  const trigger = () =>
    screen.getByRole('button', { name: /^New day starts at/ });
  const list = () => screen.queryByRole('listbox', { name: 'New day starts at' });

  // The trigger holds every hour, hidden, to size itself (R67). A reader that
  // follows aria-labelledby into hidden content (VoiceOver on Safari) would
  // read all 13 if the trigger named itself, so its name comes only from the
  // label and the shown hour, whatever an engine does with hidden text.
  it('should be named by the label and the shown hour, never the hidden sizing hours', () => {
    renderDropdown(4);
    const ids = trigger().getAttribute('aria-labelledby')!.split(' ');

    const named = ids.map((id) => document.getElementById(id)!.textContent);

    expect(named).toEqual(['New day starts at', '4am']);
    expect(trigger()).toHaveAccessibleName('New day starts at 4am');
  });

  it.each(['{Enter}', ' ', '{ArrowDown}', '{ArrowUp}'])(
    'should open from the keyboard on %s with the selected hour active',
    async (key) => {
      renderDropdown(6);
      trigger().focus();

      await userEvent.keyboard(key);

      expect(list()).toHaveFocus();
      expect(list()).toHaveAttribute(
        'aria-activedescendant',
        screen.getByRole('option', { name: '6am' }).id
      );
    }
  );

  it('should stop the arrows at the ends, jump with Home and End, and choose with Space', async () => {
    const { onChoose } = renderDropdown(1);
    await userEvent.click(trigger());
    const active = () => list()!.getAttribute('aria-activedescendant');
    const id = (name: string) => screen.getByRole('option', { name }).id;

    await userEvent.keyboard('{ArrowUp}{ArrowUp}{ArrowUp}');
    expect(active()).toBe(id('12am'));
    await userEvent.keyboard('{End}');
    expect(active()).toBe(id('12pm'));
    await userEvent.keyboard('{ArrowDown}');
    expect(active()).toBe(id('12pm'));
    await userEvent.keyboard('{Home}{ArrowDown}{ArrowDown}');
    expect(active()).toBe(id('2am'));

    await userEvent.keyboard(' ');

    expect(onChoose).toHaveBeenCalledExactlyOnceWith(2);
    expect(list()).toBeNull();
    expect(trigger()).toHaveFocus();
  });

  // Space chooses on keydown and hands focus to the trigger; Firefox then
  // clicks the trigger on that Space's keyup, which would open the list
  // again. Opening is keydown-driven, so the trigger refuses Space's keyup.
  // jsdom never clicks on a keyup, so the list staying shut proves nothing
  // here: the keyup being cancelled is the guard.
  it("should refuse the Space keyup that lands on the trigger after a choice", async () => {
    renderDropdown(1);
    await userEvent.click(trigger());
    await userEvent.keyboard('{ArrowDown}[Space>]');
    expect(trigger()).toHaveFocus();

    const notCancelled = fireEvent.keyUp(trigger(), { key: ' ', code: 'Space' });

    expect(notCancelled).toBe(false);
  });

  it('should close without a choice on Escape, a click outside, or the hour already chosen', async () => {
    const { onChoose } = renderDropdown(3);

    await userEvent.click(trigger());
    await userEvent.keyboard('{ArrowDown}{Escape}');
    expect(list()).toBeNull();
    expect(trigger()).toHaveFocus();

    await userEvent.click(trigger());
    await userEvent.click(screen.getByText('New day starts at', { selector: 'p' }));
    expect(list()).toBeNull();

    await userEvent.click(trigger());
    await userEvent.click(trigger());
    expect(list()).toBeNull();
    expect(trigger()).toHaveFocus();

    await userEvent.click(trigger());
    await userEvent.click(screen.getByRole('option', { name: '3am' }));
    expect(list()).toBeNull();
    expect(trigger()).toHaveFocus();

    expect(onChoose).not.toHaveBeenCalled();
  });

  it('should choose an hour with a click on its row', async () => {
    const { onChoose } = renderDropdown(0);

    await userEvent.click(trigger());
    await userEvent.click(screen.getByRole('option', { name: '9am' }));

    expect(onChoose).toHaveBeenCalledExactlyOnceWith(9);
    expect(list()).toBeNull();
  });

  it('should close on Tab and let focus move on', async () => {
    renderDropdown(0);

    await userEvent.click(trigger());
    await userEvent.tab();

    expect(list()).toBeNull();
    expect(screen.getByRole('button', { name: 'Next' })).toHaveFocus();
  });

  it('should close on Shift+Tab back to the trigger, which can open it again', async () => {
    renderDropdown(0);

    await userEvent.click(trigger());
    await userEvent.tab({ shift: true });

    expect(list()).toBeNull();
    expect(trigger()).toHaveAttribute('aria-expanded', 'false');
    expect(trigger()).toHaveFocus();

    await userEvent.keyboard('{Enter}');

    expect(trigger()).toHaveAttribute('aria-expanded', 'true');
    expect(list()).toHaveFocus();
  });
});
