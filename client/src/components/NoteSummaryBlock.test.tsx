import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createRef } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';

let features: Record<string, boolean> = {};
vi.mock('@/context/EntitlementsContext', () => ({
  useEntitlements: () => ({ can: (feature: string) => features[feature] === true }),
}));

import NoteSummaryBlock, { type NoteSummaryHandle } from './NoteSummaryBlock';

/**
 * The "On the card" block (FS-PGG2N R28, R29, G10): what the card shows, and
 * a hand-written summary in one short paragraph.
 */

const onSave = vi.fn();
const renderBlock = (summary?: string | null) => {
  const ref = createRef<NoteSummaryHandle>();
  const view = render(<NoteSummaryBlock ref={ref} summary={summary} onSave={onSave} />);
  return { ...view, ref };
};
const editor = () => screen.getByRole('textbox', { name: 'Summary' }) as HTMLTextAreaElement;

beforeEach(() => {
  onSave.mockReset();
  features = { note_summaries: true };
});

describe('NoteSummaryBlock showing (R28)', () => {
  it('should say there is no summary yet, and offer Write a summary', () => {
    renderBlock(null);
    expect(screen.getByRole('region', { name: 'On the card' })).toBeInTheDocument();
    expect(
      screen.getByText('No summary yet. The card shows the start of the note.')
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Write a summary' })).toBeInTheDocument();
  });
});

describe('NoteSummaryBlock editing (R29, G10)', () => {
  it('should save the trimmed summary once on Enter', () => {
    renderBlock(null);
    fireEvent.click(screen.getByRole('button', { name: 'Write a summary' }));
    fireEvent.change(editor(), { target: { value: '  gist ' } });
    fireEvent.keyDown(editor(), { key: 'Enter' });
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith('gist');
    expect(screen.queryByRole('textbox', { name: 'Summary' })).toBeNull();
  });

  it('should save on blur', () => {
    renderBlock('The gist');
    fireEvent.click(screen.getByRole('button', { name: 'Edit summary' }));
    fireEvent.change(editor(), { target: { value: 'A better gist' } });
    fireEvent.blur(editor());
    expect(onSave).toHaveBeenCalledWith('A better gist');
  });

  it('should cancel on Esc, saving nothing, even as the editor blurs away', () => {
    renderBlock('The gist');
    fireEvent.click(screen.getByRole('button', { name: 'Edit summary' }));
    const box = editor();
    fireEvent.change(box, { target: { value: 'Something else' } });
    fireEvent.keyDown(box, { key: 'Escape' });
    fireEvent.blur(box);
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText('The gist')).toBeInTheDocument();
  });

  it('should stop input at 280 characters', () => {
    renderBlock(null);
    fireEvent.click(screen.getByRole('button', { name: 'Write a summary' }));
    fireEvent.change(editor(), { target: { value: 'x'.repeat(300) } });
    expect(editor().value).toBe('x'.repeat(280));
  });

  // The server counts characters (runes), not UTF-16 units: an emoji is one.
  it('should count and stop by character, so 280 emoji fit and none is split', () => {
    renderBlock(null);
    fireEvent.click(screen.getByRole('button', { name: 'Write a summary' }));
    fireEvent.change(editor(), { target: { value: '🔥'.repeat(281) } });
    expect(editor().value).toBe('🔥'.repeat(280));
  });

  it('should clear the summary when saved empty', () => {
    renderBlock('The gist');
    fireEvent.click(screen.getByRole('button', { name: 'Edit summary' }));
    fireEvent.change(editor(), { target: { value: '   ' } });
    fireEvent.keyDown(editor(), { key: 'Enter' });
    expect(onSave).toHaveBeenCalledWith('');
  });

  it('should send nothing when the trimmed text is the same summary', () => {
    renderBlock('The gist');
    fireEvent.click(screen.getByRole('button', { name: 'Edit summary' }));
    fireEvent.change(editor(), { target: { value: '  The gist  ' } });
    fireEvent.keyDown(editor(), { key: 'Enter' });
    expect(onSave).not.toHaveBeenCalled();
  });
});

describe('NoteSummaryBlock an AI proposal (R30, G11, ADR-0007)', () => {
  it('should keep a proposal only on Save, not on blur', () => {
    const { ref } = renderBlock('The gist');
    act(() => ref.current!.open('A proposal'));
    fireEvent.blur(editor());
    expect(onSave).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSave).toHaveBeenCalledWith('A proposal');
  });

  it('should drop a proposal on Cancel and show the old summary', () => {
    const { ref } = renderBlock('The gist');
    act(() => ref.current!.open('A proposal'));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText('The gist')).toBeInTheDocument();
  });
});

describe('NoteSummaryBlock Summarize with AI (R30, R31)', () => {
  it('should say it could not summarize on a paused budget, with the paused line', () => {
    render(<NoteSummaryBlock summary={null} onSave={onSave} onSummarize={vi.fn()} summarizeFailure="paused" />);
    expect(screen.getByText("Couldn't summarize")).toBeInTheDocument();
    expect(screen.getByText('AI summaries are paused until tomorrow')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Write a summary' })).toBeInTheDocument();
  });
});

/** FS-Y3QMN R33: without note_summaries, the button is disabled with the line. */
describe('NoteSummaryBlock Summarize with AI, without note_summaries', () => {
  it('should be disabled with the members-only line and never summarize, while writing stays open', () => {
    features = {};
    const onSummarize = vi.fn();
    render(<NoteSummaryBlock summary={null} onSave={onSave} onSummarize={onSummarize} />);

    const summarize = screen.getByRole('button', { name: 'Summarize with AI' });
    expect(summarize).toBeDisabled();
    fireEvent.click(summarize);

    expect(onSummarize).not.toHaveBeenCalled();
    expect(screen.getByText(/Members only ·/)).toHaveTextContent('Members only · sign up free');
    expect(screen.getByRole('button', { name: 'Write a summary' })).toBeEnabled();
  });
});
