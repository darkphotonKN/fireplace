import { describe, it, expect } from 'vitest';
import { DAY_PLAN, REVIEW_THREAD } from './content';

describe('ReviewTileMock', () => {
  it('should talk about the same Tuesday the TODAY tile plans', () => {
    const entries = DAY_PLAN.flatMap((g) => g.entries);
    const finished = entries.find((e) => e.ticked)!;
    const open = entries.filter((e) => !e.ticked).map((e) => e.step);
    const note = REVIEW_THREAD.start[0].text;

    expect(note).toContain(finished.step);
    expect(open.some((step) => note.includes(step))).toBe(true);
  });
});
