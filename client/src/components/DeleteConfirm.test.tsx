import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import DeleteConfirm from './DeleteConfirm';

describe('DeleteConfirm', () => {
  it('should ask the permanent-delete question, in red, given only a description', () => {
    render(<DeleteConfirm description="Learn Go" onCancel={() => {}} onConfirm={() => {}} />);

    expect(screen.getByRole('dialog', { name: 'Delete Task' })).toBeInTheDocument();
    expect(screen.getByText(/permanently delete "Learn Go"\? This action cannot be undone/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete' }).className).toMatch(/text-red-500/);
  });

  it('should take a title, a body, a confirm label and a calm tone (FS-9UZD3 R8)', () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(
      <DeleteConfirm
        description="Learn Go"
        title="Archive 'Learn Go'?"
        body="It's on today's plan, so archiving it also takes it off there."
        confirmLabel="Archive"
        tone="calm"
        onCancel={onCancel}
        onConfirm={onConfirm}
      />,
    );

    expect(screen.getByRole('dialog', { name: "Archive 'Learn Go'?" })).toBeInTheDocument();
    expect(screen.getByText("It's on today's plan, so archiving it also takes it off there.")).toBeInTheDocument();
    expect(screen.queryByText(/permanently delete/)).toBeNull();
    const archive = screen.getByRole('button', { name: 'Archive' });
    expect(archive.className).not.toMatch(/red/);

    fireEvent.click(archive);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
