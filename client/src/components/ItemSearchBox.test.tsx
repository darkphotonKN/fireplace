import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ItemSearchBox } from '@/components/ItemSearchBox';

/**
 * The Items search box on its own (FS-MKX8V R1, R18): its name, the × and
 * Escape. What a query does to the list, and where the box shows, is Todo's
 * search tests.
 */
describe('ItemSearchBox', () => {
  const renderBox = (value: string) => {
    const onChange = vi.fn();
    render(<ItemSearchBox value={value} onChange={onChange} />);
    return { onChange };
  };
  const box = () => screen.getByRole('searchbox', { name: 'Search items' });
  const cross = () => screen.queryByRole('button', { name: 'Clear search' });

  it('should report what is typed, offering the × only while it holds text', () => {
    const { onChange } = renderBox('');
    expect(cross()).toBeNull();

    fireEvent.change(box(), { target: { value: 'dep' } });
    expect(onChange).toHaveBeenCalledWith('dep');
  });

  it('should clear from the ×, keeping focus in the box', () => {
    const { onChange } = renderBox('deploy');
    box().focus();
    fireEvent.click(cross()!);

    expect(onChange).toHaveBeenCalledWith('');
    expect(box()).toHaveFocus();
  });

  it('should clear on Escape, taking the key', () => {
    const { onChange } = renderBox('deploy');
    // fireEvent returns false once a handler has prevented the default.
    expect(fireEvent.keyDown(box(), { key: 'Escape' })).toBe(false);
    expect(onChange).toHaveBeenCalledWith('');
  });

  it('should pass Escape on when empty', () => {
    const { onChange } = renderBox('');
    expect(fireEvent.keyDown(box(), { key: 'Escape' })).toBe(true);
    expect(onChange).not.toHaveBeenCalled();
  });
});
