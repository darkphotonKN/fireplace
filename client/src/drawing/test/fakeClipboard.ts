import { vi } from 'vitest'
import type { Clipboard } from '../clipboard/clipboard'
import { inMemoryClipboard } from '../clipboard/inMemoryClipboard'

/**
 * Test Clipboard: the real in-memory one, wrapped in spies so a test can assert what
 * was stored and how often a paste was asked for. A fresh one per render is a fresh page load.
 */
export function fakeClipboard() {
  const real = inMemoryClipboard()
  const clipboard = {
    store: vi.fn<Clipboard['store']>((shapes) => real.store(shapes)),
    nextPaste: vi.fn<Clipboard['nextPaste']>(() => real.nextPaste()),
  }
  return clipboard satisfies Clipboard
}
