import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { SERVICE_MAP } from './content';
import { shown } from './shown';
import DrawingBoardTileMock from './DrawingBoardTileMock';

const { boxes, note, arriving } = SERVICE_MAP.diagram;

/** The longest a part may wait (R36): REVEAL_MS less the module's --reveal-ms. */
const MAX_DELAY_MS = 500;

const delayOf = (el: Element) => parseInt((el as HTMLElement).style.getPropertyValue('--reveal-delay') || '0', 10);

/** The arrows drawn in a phase: at start, none inside a part that only arrives. */
function arrowsAt(el: Element, phase: 'start' | 'end'): number {
  const all = el.querySelectorAll('[data-diagram-arrow]').length;
  return phase === 'end' ? all : all - el.querySelectorAll('[data-reveal-part="enter"] [data-diagram-arrow]').length;
}

describe('DrawingBoardTileMock', () => {
  it("should float the board's toolbar: seven tools, a divider, undo and redo, with Arrow pressed", () => {
    const { container } = render(<DrawingBoardTileMock />);
    const toolbar = container.querySelector('[data-board-toolbar]')!;
    const items = Array.from(toolbar.querySelectorAll<HTMLElement>('[data-tool], [data-toolbar-divider]'));

    expect(items.map((el) => el.dataset.tool ?? '|')).toEqual([
      'select',
      'rectangle',
      'ellipse',
      'line',
      'arrow',
      'text',
      'pen',
      '|',
      'undo',
      'redo',
    ]);
    expect(Array.from(toolbar.querySelectorAll<HTMLElement>('[data-pressed]'), (el) => el.dataset.tool)).toEqual(['arrow']);
  });

  it('should start with the three boxes, two arrows and the note, and end with the queue and its arrow added', () => {
    const { container } = render(<DrawingBoardTileMock />);
    const diagram = container.querySelector('[data-diagram]')!;

    expect(shown(diagram, 'start')).toBe([...boxes, note].join(' '));
    expect(arrowsAt(diagram, 'start')).toBe(2);
    expect(shown(diagram, 'end')).toBe([...boxes, arriving.label, note].join(' '));
    expect(arrowsAt(diagram, 'end')).toBe(3);
  });

  it('should bring the arrow in, then the box, inside the reveal budget, and nothing else', () => {
    const { container } = render(<DrawingBoardTileMock />);
    const parts = Array.from(container.querySelectorAll<HTMLElement>('[data-reveal-part]'));
    const [arrow, box] = parts;

    expect(parts.map((part) => part.dataset.revealPart)).toEqual(['enter', 'enter']);
    expect(arrow.querySelector('[data-diagram-arrow]')).not.toBeNull();
    expect(box.querySelector(`[data-diagram-box="${arriving.label}"]`)).not.toBeNull();
    expect(delayOf(arrow)).toBeLessThan(delayOf(box));
    expect(delayOf(box)).toBeLessThanOrEqual(MAX_DELAY_MS);
  });
});
