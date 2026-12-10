import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ApiError } from '@/api/client';
import type { Scratchpad } from '@/api/scratchpad';

const pads = vi.hoisted(() => ({ getScratchpad: vi.fn(), saveScratchpad: vi.fn() }));
vi.mock('@/api/scratchpad', () => pads);

import { createScratchpad, type ScratchpadSession } from './scratchpad';

/**
 * One plan's scratchpad session (FS-7VZMC R27–R33): when it reads, when it
 * saves and what it does with each answer. The widget only draws it.
 */
const pad = (text: string, version: number): Scratchpad => ({
  text,
  version,
  updatedAt: version ? '2026-12-11T09:00:00Z' : null,
});
const problem = (code: string, status: number) => new ApiError({ code } as never, status);

/** A request the test answers when it chooses. */
function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const settle = () => vi.advanceTimersByTimeAsync(0);
const saves = () => pads.saveScratchpad.mock.calls.map(([, body]) => body);

let session: ScratchpadSession;

async function started(text = 'hello', version = 2) {
  pads.getScratchpad.mockResolvedValueOnce(pad(text, version));
  session = createScratchpad('plan-1');
  session.start();
  await settle();
}

beforeEach(() => {
  vi.useFakeTimers();
  pads.getScratchpad.mockReset();
  pads.saveScratchpad.mockReset().mockImplementation(async (_id, body) => pad(body.text, body.version + 1));
});
afterEach(() => vi.useRealTimers());

describe('reading', () => {
  it('should be loading until the read lands, then hold the text', async () => {
    const read = deferred<Scratchpad>();
    pads.getScratchpad.mockReturnValueOnce(read.promise);
    session = createScratchpad('plan-1');
    session.start();
    expect(session.getSnapshot().phase).toBe('loading');

    read.resolve(pad('hello', 2));
    await settle();

    expect(session.getSnapshot()).toMatchObject({ phase: 'ready', text: 'hello' });
    expect(pads.getScratchpad).toHaveBeenCalledWith('plan-1');
  });

  it('should offer a retry after a failed read, and call a 404 unreachable', async () => {
    pads.getScratchpad
      .mockRejectedValueOnce(problem('SERVICE_UNAVAILABLE', 503))
      .mockResolvedValueOnce(pad('hello', 2))
      .mockRejectedValueOnce(problem('NOT_FOUND', 404));
    session = createScratchpad('plan-1');
    session.start();
    await settle();
    expect(session.getSnapshot().phase).toBe('load_failed');

    session.retry();
    await settle();
    expect(session.getSnapshot()).toMatchObject({ phase: 'ready', text: 'hello' });

    session = createScratchpad('plan-2');
    session.start();
    await settle();
    expect(session.getSnapshot()).toMatchObject({ phase: 'unreachable', text: '' });
  });
});

describe('refresh (window focus)', () => {
  it("should show another member's edit when nothing is unsaved", async () => {
    await started('hello', 2);
    pads.getScratchpad.mockResolvedValueOnce(pad('hello from a member', 3));

    session.refresh();
    await settle();
    expect(session.getSnapshot().text).toBe('hello from a member');

    // The next save starts from the version that read returned.
    session.edit('mine now');
    session.flush();
    expect(saves()).toEqual([{ text: 'mine now', version: 3 }]);
  });

  it('should not read while text is unsaved or a save is in flight', async () => {
    await started();
    session.edit('unsaved');
    session.refresh();

    pads.saveScratchpad.mockReturnValueOnce(deferred<Scratchpad>().promise);
    session.flush();
    session.refresh();

    expect(pads.getScratchpad).toHaveBeenCalledTimes(1);
  });

  it('should drop a read that lands after the user started typing', async () => {
    await started('hello', 2);
    const read = deferred<Scratchpad>();
    pads.getScratchpad.mockReturnValueOnce(read.promise);

    session.refresh();
    session.edit('typed meanwhile');
    read.resolve(pad('theirs', 3));
    await settle();

    expect(session.getSnapshot().text).toBe('typed meanwhile');
  });
});

describe('the length limit', () => {
  it('should count code points and hold autosave over 10,000 until the text is back within it', async () => {
    await started('', 0);

    // Each emoji is one code point and two UTF-16 units.
    session.edit('😀'.repeat(10_000));
    await vi.advanceTimersByTimeAsync(800);
    expect(session.getSnapshot()).toMatchObject({ length: 10_000, status: 'saved' });
    expect(saves()).toHaveLength(1);

    session.edit('😀'.repeat(10_001));
    session.flush();
    await vi.advanceTimersByTimeAsync(800);
    session.dispose();
    expect(session.getSnapshot()).toMatchObject({ length: 10_001, status: 'too_long' });
    expect(session.getSnapshot().text).toHaveLength(20_002);
    expect(saves()).toHaveLength(1);

    session.edit('short again');
    await vi.advanceTimersByTimeAsync(800);
    expect(saves()).toHaveLength(2);
  });
});

describe('a stale save (VERSION_CONFLICT)', () => {
  async function conflicted() {
    await started('hello', 2);
    pads.saveScratchpad.mockRejectedValueOnce(problem('VERSION_CONFLICT', 409));
    pads.getScratchpad.mockResolvedValueOnce(pad('their words', 5));
    session.edit('my words');
    session.flush();
    await settle();
  }

  it('should read again and show their newer text beside the draft, holding autosave', async () => {
    await conflicted();

    expect(session.getSnapshot()).toMatchObject({ text: 'my words', theirs: 'their words' });

    session.edit('my words, more');
    session.flush();
    await vi.advanceTimersByTimeAsync(800);
    session.dispose();
    expect(saves()).toHaveLength(1);
  });

  it('should save the draft from the newer version on Keep mine', async () => {
    await conflicted();

    session.keepMine();
    await settle();

    expect(saves()[1]).toEqual({ text: 'my words', version: 5 });
    expect(session.getSnapshot()).toMatchObject({ text: 'my words', theirs: null, status: 'saved' });
  });

  it('should drop the draft for their text on Use theirs, saving nothing', async () => {
    await conflicted();

    session.takeTheirs();
    await vi.advanceTimersByTimeAsync(800);

    expect(session.getSnapshot()).toMatchObject({ text: 'their words', theirs: null });
    expect(saves()).toHaveLength(1);
  });

  it('should count it saved, with no conflict, when their newer text is the draft', async () => {
    await started('hello', 2);
    pads.saveScratchpad.mockRejectedValueOnce(problem('VERSION_CONFLICT', 409));
    pads.getScratchpad.mockResolvedValueOnce(pad('same words', 5));
    session.edit('same words');
    session.flush();
    await settle();

    expect(session.getSnapshot()).toMatchObject({ text: 'same words', theirs: null, status: 'saved' });

    session.edit('same words, more');
    session.flush();
    await settle();
    expect(saves()[1]).toEqual({ text: 'same words, more', version: 5 });
  });

  it('should go on from the newer version, with no conflict, when it holds the text sent and the draft moved on', async () => {
    await started('hello', 2);
    const refused = deferred<Scratchpad>();
    pads.saveScratchpad.mockReturnValueOnce(refused.promise);
    pads.getScratchpad.mockResolvedValueOnce(pad('sent words', 5));
    session.edit('sent words');
    session.flush();
    session.edit('sent words, more'); // typed while the save was in flight

    refused.reject(problem('VERSION_CONFLICT', 409));
    await settle();

    expect(session.getSnapshot()).toMatchObject({ text: 'sent words, more', theirs: null });
    expect(session.getSnapshot().status).not.toBe('saved');

    await vi.advanceTimersByTimeAsync(800);
    expect(saves()[1]).toEqual({ text: 'sent words, more', version: 5 });
  });
});

describe('a failed save', () => {
  it('should keep the text and retry on Retry and on the next edit', async () => {
    await started();
    pads.saveScratchpad
      .mockRejectedValueOnce(problem('SERVICE_UNAVAILABLE', 503))
      .mockRejectedValueOnce(new TypeError('Failed to fetch'));

    session.edit('keep me');
    session.flush();
    await settle();
    expect(session.getSnapshot()).toMatchObject({ text: 'keep me', status: 'failed' });

    session.retry();
    await settle();
    expect(session.getSnapshot().status).toBe('failed');

    session.edit('keep me too');
    await vi.advanceTimersByTimeAsync(800);
    expect(saves()).toEqual([
      { text: 'keep me', version: 2 },
      { text: 'keep me', version: 2 },
      { text: 'keep me too', version: 2 },
    ]);
    expect(session.getSnapshot().status).toBe('saved');
  });

  it('should call the plan unreachable on a 404 and keep the unsaved text', async () => {
    await started();
    pads.saveScratchpad.mockRejectedValueOnce(problem('NOT_FOUND', 404));

    session.edit('removed while typing');
    session.flush();
    await settle();

    expect(session.getSnapshot()).toMatchObject({ phase: 'unreachable', text: 'removed while typing' });
  });
});

describe('autosave', () => {
  it('should save once about 800ms after the last edit, from the version read', async () => {
    await started();

    session.edit('hello w');
    await vi.advanceTimersByTimeAsync(500);
    session.edit('hello world');
    await vi.advanceTimersByTimeAsync(799);
    expect(pads.saveScratchpad).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(saves()).toEqual([{ text: 'hello world', version: 2 }]);
    expect(session.getSnapshot().status).toBe('saved');
  });

  it('should keep one save in flight and save later edits after it, from the version it returned', async () => {
    await started();
    const first = deferred<Scratchpad>();
    pads.saveScratchpad.mockReturnValueOnce(first.promise);

    session.edit('one');
    await vi.advanceTimersByTimeAsync(800);
    expect(session.getSnapshot().status).toBe('saving');
    session.edit('one two');
    await vi.advanceTimersByTimeAsync(800);
    expect(saves()).toHaveLength(1);

    first.resolve(pad('one', 3));
    await settle();

    expect(saves()).toEqual([
      { text: 'one', version: 2 },
      { text: 'one two', version: 3 },
    ]);
    expect(session.getSnapshot()).toMatchObject({ text: 'one two', status: 'saved' });
  });

  it('should save at once on flush and on dispose with unsaved text, and not after', async () => {
    await started();

    session.edit('blurred');
    session.flush();
    expect(saves()).toEqual([{ text: 'blurred', version: 2 }]);
    await settle();

    session.edit('left behind');
    session.dispose();
    expect(saves()).toEqual([
      { text: 'blurred', version: 2 },
      { text: 'left behind', version: 3 },
    ]);

    await vi.advanceTimersByTimeAsync(800);
    expect(saves()).toHaveLength(2);
  });

  it('should save nothing on flush or dispose when nothing is unsaved', async () => {
    await started();
    session.flush();
    session.dispose();
    expect(pads.saveScratchpad).not.toHaveBeenCalled();
  });
});
