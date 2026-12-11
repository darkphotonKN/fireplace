import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import { FinishHint } from './FinishHint'

describe('FinishHint (FS-KP5R3 R147, R148, R150)', () => {
  const hint = (container: HTMLElement) => container.querySelector('#hint') as HTMLElement

  it('should be 11px, muted and take no pointer events', () => {
    const { container } = render(<FinishHint id="hint" top={0} left={0} />)

    expect(hint(container)).toHaveClass('text-[0.6875rem]', 'text-muted-foreground', 'pointer-events-none')
  })

  it('should fade out over 0.5 s when fading', () => {
    const { container } = render(<FinishHint id="hint" top={0} left={0} fading />)

    expect(hint(container)).toHaveClass('opacity-0', 'transition-opacity', 'duration-500')
  })

  it('should come back at full visibility at once when shown again during the fade, not fade back in', () => {
    const { container, rerender } = render(<FinishHint id="hint" top={0} left={0} fading />)
    rerender(<FinishHint id="hint" top={0} left={0} />)

    expect(hint(container)).not.toHaveClass('opacity-0')
    expect(hint(container)).not.toHaveClass('transition-opacity')
  })
})
