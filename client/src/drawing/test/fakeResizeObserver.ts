import { act } from '@testing-library/react'
import { vi } from 'vitest'

/**
 * jsdom lays nothing out and has no ResizeObserver, so the canvas's container is always 0 x 0.
 * This stands one in, with every element reporting the size the test sets: `resize` changes it
 * and tells every observer, as the browser does when the container's size changes. Undo with
 * `vi.restoreAllMocks()` and `vi.unstubAllGlobals()`.
 */
export function installFakeResizeObserver(width: number, height: number) {
  let size = { width, height }
  const observers = new Set<FakeResizeObserver>()

  class FakeResizeObserver {
    constructor(private readonly callback: ResizeObserverCallback) {}
    observe() {
      observers.add(this)
    }
    unobserve() {}
    disconnect() {
      observers.delete(this)
    }
    notify() {
      this.callback([], this as unknown as ResizeObserver)
    }
  }

  vi.stubGlobal('ResizeObserver', FakeResizeObserver)
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => size.width)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => size.height)

  return {
    resize(nextWidth: number, nextHeight: number) {
      size = { width: nextWidth, height: nextHeight }
      act(() => {
        for (const observer of [...observers]) observer.notify()
      })
    },
    get observing() {
      return observers.size
    },
  }
}

/** Sets `window.devicePixelRatio`, which jsdom fixes at 1. */
export function setPixelRatio(ratio: number) {
  Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: ratio })
}
