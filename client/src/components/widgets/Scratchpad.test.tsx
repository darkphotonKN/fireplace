import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ApiError } from '@/api/client';
import type { Scratchpad } from '@/api/scratchpad';

const pads = vi.hoisted(() => ({ getScratchpad: vi.fn(), saveScratchpad: vi.fn() }));
vi.mock('@/api/scratchpad', () => pads);

import WidgetFrame from './WidgetFrame';

/**
 * The Scratchpad as the layout mounts it (FS-7VZMC R27–R33). When it saves and
 * what it does with each answer live in lib/scratchpad.test.ts; these are what
 * the widget alone does: its states on screen and the events it forwards.
 */
const pad = (text: string, version: number): Scratchpad => ({ text, version, updatedAt: null });
const problem = (code: string, status: number) => new ApiError({ code } as never, status);

const mount = (planId = 'plan-1') => render(<WidgetFrame id="scratchpad" planId={planId} />);
const box = () => screen.getByRole('textbox', { name: 'Scratchpad' });
const type = (value: string) => fireEvent.change(box(), { target: { value } });

beforeEach(() => {
  pads.getScratchpad.mockReset().mockResolvedValue(pad('hello', 2));
  pads.saveScratchpad.mockReset().mockImplementation(async (_id, body) => pad(body.text, body.version + 1));
});

describe('Scratchpad widget', () => {
  it('should show Loading… in a disabled box, then the text', async () => {
    mount();

    expect(screen.getByRole('region', { name: 'Scratchpad' })).toBeInTheDocument();
    expect(box()).toBeDisabled();
    expect(screen.getByText('Loading…')).toBeInTheDocument();

    await waitFor(() => expect(box()).toHaveValue('hello'));
    expect(box()).toBeEnabled();
    expect(box()).toHaveAttribute('placeholder', 'Capture a stray thought…');
  });

  it('should offer Retry after a failed read, and say a 404 plan is unreachable with no box', async () => {
    pads.getScratchpad.mockReset().mockRejectedValueOnce(problem('SERVICE_UNAVAILABLE', 503));
    pads.getScratchpad.mockResolvedValueOnce(pad('back', 1));
    const { unmount } = mount();

    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    expect(screen.queryByText("Couldn't load the scratchpad.")).not.toBeInTheDocument();
    await waitFor(() => expect(box()).toHaveValue('back'));
    unmount();

    pads.getScratchpad.mockRejectedValueOnce(problem('NOT_FOUND', 404));
    mount('plan-2');
    expect(await screen.findByText("This plan isn't reachable.")).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('should save at once on blur, reading Saving… then Saved', async () => {
    mount();
    await waitFor(() => expect(box()).toHaveValue('hello'));

    type('hello there');
    fireEvent.blur(box());

    expect(screen.getByText('Saving…')).toBeInTheDocument();
    expect(await screen.findByText('Saved')).toBeInTheDocument();
    expect(pads.saveScratchpad).toHaveBeenCalledWith('plan-1', { text: 'hello there', version: 2 });
  });

  it("should save the old plan's unsaved text on a plan switch and load the new plan's", async () => {
    const { rerender, unmount } = mount('plan-1');
    await waitFor(() => expect(box()).toHaveValue('hello'));
    type('for plan one');

    pads.getScratchpad.mockResolvedValueOnce(pad('plan two text', 7));
    rerender(<WidgetFrame id="scratchpad" planId="plan-2" />);

    expect(pads.saveScratchpad).toHaveBeenCalledWith('plan-1', { text: 'for plan one', version: 2 });
    await waitFor(() => expect(box()).toHaveValue('plan two text'));

    type('for plan two');
    unmount();
    expect(pads.saveScratchpad).toHaveBeenLastCalledWith('plan-2', { text: 'for plan two', version: 7 });
  });

  it('should count past 9,000 and read Too long to save over 10,000', async () => {
    mount();
    await waitFor(() => expect(box()).toHaveValue('hello'));

    type('a'.repeat(9_000));
    expect(screen.queryByText(/\/ 10,000/)).not.toBeInTheDocument();

    type('a'.repeat(9_412));
    expect(screen.getByText('9,412 / 10,000')).toBeInTheDocument();

    type('a'.repeat(10_001));
    expect(screen.getByText('10,001 / 10,000')).toHaveClass('text-destructive');
    expect(screen.getByText('Too long to save')).toBeInTheDocument();
  });

  it('should show their newer text above the editable draft on a conflict, and resolve it', async () => {
    mount();
    await waitFor(() => expect(box()).toHaveValue('hello'));
    pads.saveScratchpad.mockRejectedValueOnce(problem('VERSION_CONFLICT', 409));
    pads.getScratchpad.mockResolvedValueOnce(pad('their words', 5));

    type('my words');
    fireEvent.blur(box());

    expect(await screen.findByText('Someone else changed this.')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Their text' })).toHaveValue('their words');
    expect(screen.getByRole('textbox', { name: 'Their text' })).toHaveAttribute('readonly');
    expect(screen.getByRole('textbox', { name: 'Your draft' })).toHaveValue('my words');

    fireEvent.click(screen.getByRole('button', { name: 'Use theirs' }));
    expect(box()).toHaveValue('their words');
    expect(screen.queryByText('Someone else changed this.')).not.toBeInTheDocument();
  });

  it('should save the draft on Keep mine', async () => {
    mount();
    await waitFor(() => expect(box()).toHaveValue('hello'));
    pads.saveScratchpad.mockRejectedValueOnce(problem('VERSION_CONFLICT', 409));
    pads.getScratchpad.mockResolvedValueOnce(pad('their words', 5));
    type('my words');
    fireEvent.blur(box());

    fireEvent.click(await screen.findByRole('button', { name: 'Keep mine' }));

    expect(await screen.findByText('Saved')).toBeInTheDocument();
    expect(box()).toHaveValue('my words');
    expect(pads.saveScratchpad).toHaveBeenLastCalledWith('plan-1', { text: 'my words', version: 5 });
  });

  it('should read again when the window regains focus', async () => {
    mount();
    await waitFor(() => expect(box()).toHaveValue('hello'));
    pads.getScratchpad.mockResolvedValueOnce(pad('a member wrote this', 3));

    act(() => {
      window.dispatchEvent(new Event('focus'));
    });

    await waitFor(() => expect(box()).toHaveValue('a member wrote this'));
  });

  it("should keep the text with Retry after a failed save, and show it read-only on a 404", async () => {
    mount();
    await waitFor(() => expect(box()).toHaveValue('hello'));
    pads.saveScratchpad
      .mockRejectedValueOnce(problem('SERVICE_UNAVAILABLE', 503))
      .mockRejectedValueOnce(problem('NOT_FOUND', 404));

    type('keep me');
    fireEvent.blur(box());
    expect(await screen.findByText("Couldn't save.")).toBeInTheDocument();
    expect(box()).toHaveValue('keep me');

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    expect(await screen.findByText("This plan isn't reachable.")).toBeInTheDocument();
    expect(box()).toHaveValue('keep me');
    expect(box()).toHaveAttribute('readonly');
  });
});
