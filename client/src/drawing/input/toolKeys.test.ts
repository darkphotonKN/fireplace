import { describe, expect, it } from 'vitest'
import { classifyToolKey, TOOL_ORDER, toolKey, type ToolKeyInput, type ToolKeyOutcome } from './toolKeys'

/** A plain 2 on the canvas with no gesture: the Rectangle case. */
const base: ToolKeyInput = {
  key: '2',
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  targetKind: 'other',
  gestureInProgress: false,
}

describe('classifyToolKey', () => {
  const cases: { name: string; input: Partial<ToolKeyInput>; want: ToolKeyOutcome }[] = [
    { name: '1 chooses Select', input: { key: '1' }, want: { tool: 'select' } },
    { name: '2 chooses Rectangle', input: {}, want: { tool: 'rectangle' } },
    { name: '3 chooses Ellipse', input: { key: '3' }, want: { tool: 'ellipse' } },
    { name: '4 chooses Line', input: { key: '4' }, want: { tool: 'line' } },
    { name: '5 chooses Arrow', input: { key: '5' }, want: { tool: 'arrow' } },
    { name: '6 chooses Text', input: { key: '6' }, want: { tool: 'text' } },
    // The typed character decides, so a layout that types digits with Shift works too.
    { name: '7 is not ours', input: { key: '7' }, want: 'ignore' },
    { name: '0 is not ours', input: { key: '0' }, want: 'ignore' },
    { name: 'a letter is not ours', input: { key: 'r' }, want: 'ignore' },
    { name: 'Shift+2 on a US layout types @, not ours', input: { key: '@' }, want: 'ignore' },
    { name: 'Ctrl+2 is the browser’s', input: { ctrlKey: true }, want: 'ignore' },
    { name: '⌘+2 is the browser’s (tab switch)', input: { metaKey: true }, want: 'ignore' },
    { name: 'Alt+2 is the OS’s', input: { altKey: true }, want: 'ignore' },
    { name: 'a text input types the digit', input: { targetKind: 'text-input' }, want: 'ignore' },
    { name: 'mid-gesture is ignored, so the gesture is never cut short', input: { gestureInProgress: true }, want: 'ignore' },
  ]

  it.each(cases)('$name', ({ input, want }) => {
    expect(classifyToolKey({ ...base, ...input })).toEqual(want)
  })
})

describe('toolKey', () => {
  it('should number the tools 1–6 in toolbar order', () => {
    expect(TOOL_ORDER.map(toolKey)).toEqual(['1', '2', '3', '4', '5', '6'])
  })
})
