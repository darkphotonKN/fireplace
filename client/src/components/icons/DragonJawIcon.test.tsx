import { render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { mockMatchMedia } from '@/test/motion';
import DragonJawIcon from './DragonJawIcon';

const originalMatchMedia = window.matchMedia;

afterEach(() => {
  window.matchMedia = originalMatchMedia;
});

describe('dragon-jaw logo — heat haze', () => {
  it('should animate the haze when motion is allowed', () => {
    mockMatchMedia({ reducedMotion: false });
    const { container } = render(<DragonJawIcon />);
    expect(container.querySelector('feTurbulence animate')).not.toBeNull();
  });

  it('should hold the haze still under prefers-reduced-motion', () => {
    mockMatchMedia({ reducedMotion: true });
    const { container } = render(<DragonJawIcon />);
    expect(container.querySelector('feTurbulence')).not.toBeNull();
    expect(container.querySelector('feTurbulence animate')).toBeNull();
  });

  it('should keep each instance’s mask and haze filter ids apart', () => {
    mockMatchMedia({});
    const { container } = render(
      <>
        <DragonJawIcon />
        <DragonJawIcon />
      </>,
    );
    const ids = [...container.querySelectorAll('mask, filter')].map((el) => el.id);
    expect(new Set(ids).size).toBe(4);
  });
});
