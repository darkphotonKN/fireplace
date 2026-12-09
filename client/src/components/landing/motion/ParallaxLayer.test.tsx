import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { mockMatchMedia } from '@/test/motion';
import ParallaxLayer from './ParallaxLayer';

function scroll(y: number) {
  window.scrollY = y;
  act(() => {
    window.dispatchEvent(new Event('scroll'));
  });
}

describe('ParallaxLayer', () => {
  beforeEach(() => {
    window.scrollY = 0;
  });

  it('should apply no transform when the user prefers reduced motion', () => {
    mockMatchMedia({ wide: true, reducedMotion: true });

    render(
      <ParallaxLayer speed={0.2} data-testid="layer">
        <p>ember</p>
      </ParallaxLayer>
    );
    scroll(500);

    expect(screen.getByTestId('layer').style.transform).toBe('');
  });
});
