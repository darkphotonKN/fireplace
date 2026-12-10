import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { MICROSERVICES_MILESTONE, NOTE, REVIEW_BUBBLE_MAX_CHARS, noteOf } from './content';
import { shown } from './shown';
import NotesTileMock from './NotesTileMock';

/** A note that passes every guard, for the guards to break one rule at a time. */
const GOOD = {
  milestone: MICROSERVICES_MILESTONE,
  body: 'Retry three times, then park the message on the DLQ.',
  summary: 'Three retries, then the DLQ.',
  comment: { author: 'Sam', text: 'We set the retry cap per queue.', time: 'just now' },
};

describe('NOTE', () => {
  it('should be a short note under Microservices with a shorter summary and one comment from a member', () => {
    expect(NOTE.milestone).toBe('Microservices');
    expect(NOTE.body.length).toBeLessThanOrEqual(140);
    expect(NOTE.summary.length).toBeLessThanOrEqual(60);
    expect(NOTE.summary.length).toBeLessThan(NOTE.body.length);
    expect(NOTE.comment).toMatchObject({ author: 'Sam', time: 'just now' });
    expect(NOTE.comment.text.length).toBeLessThanOrEqual(REVIEW_BUBBLE_MAX_CHARS);
  });

  it.each([
    ['a body over 140 characters', { body: 'x'.repeat(141) }, /body runs 141/],
    ['an empty body', { body: '  ' }, /body is empty/],
    ['a summary over 60 characters', { body: 'x'.repeat(120), summary: 'y'.repeat(61) }, /summary runs 61/],
    ['a summary not shorter than the body', { summary: GOOD.body }, /not shorter than/],
    [
      'a comment longer than a review bubble',
      { comment: { ...GOOD.comment, text: 'z'.repeat(REVIEW_BUBBLE_MAX_CHARS + 1) } },
      /comment runs/,
    ],
    ['a member with a full name', { comment: { ...GOOD.comment, author: 'Sam Lee' } }, /first name only/],
    ['the persona as the member', { comment: { ...GOOD.comment, author: 'Chris' } }, /is the persona/],
  ])('should throw for %s', (_, change, why) => {
    expect(() => noteOf({ ...GOOD, ...change })).toThrow(why);
  });
});

describe('NotesTileMock', () => {
  it('should show the note on paper, "On the card" with its summary, and "Comments" with room held for the one that arrives', () => {
    const { container } = render(<NotesTileMock />);
    const one = (selector: string) => container.querySelector(selector)!;

    expect(one('[data-note-sheet]').textContent).toBe(NOTE.body);
    expect(shown(one('[data-note-summary]'), 'start')).toBe(`On the card ${NOTE.summary}`);
    expect(shown(one('[data-note-comments]'), 'start')).toBe('Comments');
    expect(shown(one('[data-note-comments]'), 'end')).toBe(
      `Comments S ${NOTE.comment.author} · ${NOTE.comment.time} ${NOTE.comment.text}`
    );
  });

  it('should bring the comment in inside the reveal budget, and nothing else', () => {
    const { container } = render(<NotesTileMock />);
    const parts = Array.from(container.querySelectorAll<HTMLElement>('[data-reveal-part]'));

    expect(parts.map((part) => part.dataset.revealPart)).toEqual(['enter']);
    // R36: REVEAL_MS less the module's --reveal-ms.
    expect(parseInt(parts[0].style.getPropertyValue('--reveal-delay') || '0', 10)).toBeLessThanOrEqual(500);
  });
});
