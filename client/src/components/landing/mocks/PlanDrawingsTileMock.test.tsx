import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { MICROSERVICES_MILESTONE, PLAN_DRAWINGS, SERVICE_MAP, drawingOf } from './content';
import { shown } from './shown';
import PlanDrawingsTileMock from './PlanDrawingsTileMock';

/** A drawing that passes every guard, for the guards to break one rule at a time. */
const GOOD = {
  title: 'Service map',
  follows: MICROSERVICES_MILESTONE.title,
  diagram: {
    boxes: ['API gateway', 'Plan service', 'Postgres'],
    note: '3 retries, then the DLQ',
    arriving: { label: 'Message queue', from: 'Plan service' },
  },
};

describe('SERVICE_MAP', () => {
  it("should be the plan's one drawing, after Microservices: three boxes, the note, and the queue arriving from Plan service", () => {
    expect(SERVICE_MAP).toEqual(GOOD);
    expect(PLAN_DRAWINGS).toEqual([SERVICE_MAP]);
  });

  it.each([
    ['a drawing following a milestone the plan does not have', { follows: 'Microservice' }, /not a milestone/],
    ['an empty box label', { diagram: { ...GOOD.diagram, boxes: ['API gateway', ' ', 'Postgres'] } }, /empty/],
    [
      'a box label over 16 characters',
      { diagram: { ...GOOD.diagram, boxes: ['API gateway', 'Plan service', 'Postgres replicas'] } },
      /runs 17 characters, over 16/,
    ],
    [
      'an arriving box label over 16 characters',
      { diagram: { ...GOOD.diagram, arriving: { label: 'Message queue xyz', from: 'Plan service' } } },
      /runs 17 characters, over 16/,
    ],
    ['a note over 28 characters', { diagram: { ...GOOD.diagram, note: 'n'.repeat(29) } }, /note runs 29 characters, over 28/],
    [
      'a note line too wide for its column',
      { diagram: { ...GOOD.diagram, note: 'Idempotency-keys everywhere' } },
      /note line "Idempotency-keys" runs 16 characters, over 13/,
    ],
    [
      'a diagram of one box',
      { diagram: { ...GOOD.diagram, boxes: ['Plan service'] } },
      /at least two boxes/,
    ],
    [
      'two boxes with the same label',
      { diagram: { ...GOOD.diagram, boxes: ['API gateway', 'Postgres', 'Postgres'] } },
      /"Postgres" twice/,
    ],
    [
      'an arriving box with a start box label',
      { diagram: { ...GOOD.diagram, arriving: { label: 'Postgres', from: 'Plan service' } } },
      /"Postgres" twice/,
    ],
    [
      'the arriving arrow leaving from a box not on the board',
      { diagram: { ...GOOD.diagram, arriving: { label: 'Message queue', from: 'Auth service' } } },
      /"Auth service" is not a start box/,
    ],
  ])('should throw for %s', (_, change, why) => {
    expect(() => drawingOf({ ...GOOD, ...change })).toThrow(why);
  });
});

/** The longest a part may wait (R36): REVEAL_MS less the module's --reveal-ms. */
const MAX_DELAY_MS = 500;

const delayOf = (el: Element) => parseInt((el as HTMLElement).style.getPropertyValue('--reveal-delay') || '0', 10);

describe('PlanDrawingsTileMock', () => {
  it('should draw the Microservices card, its first three steps and the rest as "5 more", then the open slot', () => {
    const { container } = render(<PlanDrawingsTileMock />);
    const card = container.querySelector('[data-milestone]')!;
    const slot = container.querySelector('[data-drawing-slot]')!;

    expect(card).toHaveAttribute('data-milestone', 'Microservices');
    expect(card.querySelectorAll('[data-step]')).toHaveLength(3);
    expect(shown(card, 'start')).toContain('6/8');
    expect(shown(card, 'end')).toContain('5 more');
    // The slot follows the card.
    expect(card.compareDocumentPosition(slot) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('should show the open slot at start with its quiet hint and, at the end, the clipped drawing in it with its end-state diagram', () => {
    const { container } = render(<PlanDrawingsTileMock />);
    const mock = container.querySelector('[data-landing-mock]')!;
    const card = container.querySelector('[data-milestone]')!;
    const cardText = shown(card, 'start');
    const { boxes, note, arriving } = SERVICE_MAP.diagram;

    // The hint sits inside the slot, so it fades with it, and is gone from the end state.
    const hint = container.querySelector('[data-drawing-slot] [data-slot-hint]')!;
    expect(hint.textContent).toBe('Drop a drawing here');
    expect(hint.parentElement!.querySelector('svg')).not.toBeNull();
    expect(shown(mock, 'start')).toBe(`${cardText} Drop a drawing here`);
    expect(shown(mock, 'end')).toBe(
      [cardText, ...boxes, arriving.label, note, SERVICE_MAP.title, 'Edited just now', 'Clipped from your board'].join(' ')
    );
    const tile = container.querySelector('[data-reveal-part="enter"] [data-drawing-tile]')!;
    expect(tile.querySelector('[data-clip]')).not.toBeNull();
    // The thumbnail holds what the board drew: all four boxes, three arrows, and no part of its own moves.
    expect(tile.querySelectorAll('[data-diagram-arrow]')).toHaveLength(3);
    expect(tile.querySelector('[data-reveal-part]')).toBeNull();
  });

  it('should drop the drawing in from above as the slot fades, inside the reveal budget, and move nothing else', () => {
    const { container } = render(<PlanDrawingsTileMock />);
    const card = container.querySelector('[data-milestone]')!;
    const parts = Array.from(container.querySelectorAll<HTMLElement>('[data-reveal-part]'));
    const moving = parts.filter((part) => !card.contains(part));
    const [slot, drop] = moving;
    const bar = card.querySelector<HTMLElement>('[data-reveal-part="fill"]')!;

    // The card holds still: its one part is the bar, already at rest at 6/8.
    expect(parts.filter((part) => card.contains(part))).toEqual([bar]);
    expect(bar.style.getPropertyValue('--reveal-from')).toBe(bar.style.getPropertyValue('--reveal-to'));
    expect(moving.map((part) => part.dataset.revealPart)).toEqual(['leave', 'enter']);
    expect(slot.querySelector('[data-drawing-slot]')).not.toBeNull();
    expect(drop).toHaveAttribute('data-reveal-from', 'above');
    expect(delayOf(drop)).toBe(delayOf(slot));
    expect(delayOf(drop)).toBeLessThanOrEqual(MAX_DELAY_MS);
  });
});
