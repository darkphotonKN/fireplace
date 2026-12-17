import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';
import { SERVICE_MAP } from './content';
import ServiceDiagram from './ServiceDiagram';

describe('ServiceDiagram', () => {
  it('should draw a note whose two lines read the same, both lines, with no key clash', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const { container } = render(<ServiceDiagram diagram={{ ...SERVICE_MAP.diagram, note: 'retry retry' }} />);
      const lines = Array.from(container.querySelectorAll('[data-diagram-note] tspan'), (t) => t.textContent);

      expect(lines).toEqual(['retry', 'retry']);
      expect(error).not.toHaveBeenCalled();
    } finally {
      error.mockRestore();
    }
  });
});
