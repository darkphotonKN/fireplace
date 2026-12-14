import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { InfoTooltip } from './InfoTooltip';
import { PlanMargin } from './PlanMargin';
import { DndContext } from '@dnd-kit/core';

/**
 * The shared "i" and its dark note: the Day plan's, the title card's and the
 * margin's. jsdom has no hover, so the reveal is read off its classes.
 */
describe('InfoTooltip', () => {
  it('should name the button and describe it by the note', () => {
    render(
      <InfoTooltip label="About this" title="The title">
        <p>The body</p>
      </InfoTooltip>
    );
    const button = screen.getByRole('button', { name: 'About this' });
    const tip = screen.getByRole('tooltip');
    expect(button).toHaveAttribute('aria-describedby', tip.id);
    expect(tip).toHaveTextContent('The titleThe body');
  });

  it('should show the note on hover and on keyboard focus, from its own named group', async () => {
    render(<InfoTooltip label="About this" title="The title" />);
    const tip = screen.getByRole('tooltip');
    expect(tip.className).toContain('opacity-0');
    expect(tip.className).toContain('group-hover/info:opacity-100');
    expect(tip.className).toContain('group-focus-within/info:opacity-100');
    expect(tip.className).toContain('pointer-events-none');

    await userEvent.tab();
    expect(screen.getByRole('button', { name: 'About this' })).toHaveFocus();
  });

  it('should sit the note under the icon, or line its right edge up with it', () => {
    const { rerender } = render(<InfoTooltip label="About this" title="t" />);
    expect(screen.getByRole('tooltip').className).toContain('-translate-x-1/2');

    rerender(<InfoTooltip label="About this" title="t" align="end" />);
    expect(screen.getByRole('tooltip').className).toContain('right-0');
    expect(screen.getByRole('tooltip').className).not.toContain('-translate-x-1/2');
  });

  it('should fit a 375px screen and keep a header\'s caps out of the note', () => {
    render(<InfoTooltip label="About this" title="t" />);
    const tip = screen.getByRole('tooltip');
    expect(tip.className).toContain('w-64');
    expect(tip.className).toContain('max-w-[calc(100vw-2rem)]');
    expect(tip.className).toContain('normal-case');
  });
});

describe('PlanMargin "i" (FS-KP5R3)', () => {
  it('should say what the margin is for, shown only while the margin or its header is hovered, or on focus', () => {
    render(
      <DndContext>
        <PlanMargin
          rows={[{ key: 'r1', head: 'r1', card: <div>Card</div>, tiles: [], tileIds: [], beside: 'beside Card' }]}
          copyOf={() => null}
        />
      </DndContext>
    );
    const button = screen.getByRole('button', { name: 'What the margin is for' });
    const tip = screen.getByRole('tooltip');
    expect(tip).toHaveTextContent('Drawings that go with each row sit beside it here.');
    expect(tip).toHaveTextContent('Open Board to draw one.');

    const wrapper = button.parentElement!;
    expect(wrapper.className).toContain('opacity-0');
    expect(wrapper.className).toContain('group-has-[[data-margin-cell]:hover]/margin:opacity-100');
    expect(wrapper.className).toContain('group-has-[[data-margin-head]:hover]/margin:opacity-100');
    expect(wrapper.className).toContain('focus-within:opacity-100');
    expect(wrapper.className).toContain('[@media(hover:none)]:opacity-100');
    expect(wrapper.closest('.group\\/margin')).not.toBeNull();
  });
});
