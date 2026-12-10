/**
 * jsdom has no PointerEvent, so fireEvent.pointer* would drop pointerId, isPrimary, button and
 * clientX. Importing this stands in a MouseEvent subclass carrying the pointer fields the canvas
 * reads, for the drawing tests that drive pointers. A real PointerEvent, where one exists, is kept.
 */
if (typeof window.PointerEvent === 'undefined') {
  class PointerEventPolyfill extends MouseEvent {
    readonly pointerId: number
    readonly isPrimary: boolean
    readonly pointerType: string

    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init)
      this.pointerId = init.pointerId ?? 0
      this.isPrimary = init.isPrimary ?? false
      this.pointerType = init.pointerType ?? ''
    }
  }
  window.PointerEvent = PointerEventPolyfill as unknown as typeof PointerEvent
}

export {}
