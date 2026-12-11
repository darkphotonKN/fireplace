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
    { name: '7 chooses Pen (FS-KP5R3 R184)', input: { key: '7' }, want: { tool: 'pen' } },
    // The typed character decides, so a layout that types digits with Shift works too.
    { name: '8 is not ours', input: { key: '8' }, want: 'ignore' },
    { name: '9 is not ours', input: { key: '9' }, want: 'ignore' },
    { name: '0 is not ours', input: { key: '0' }, want: 'ignore' },
    { name: 'Ctrl+7 is the browser’s', input: { key: '7', ctrlKey: true }, want: 'ignore' },
    { name: '7 in a text input types the digit', input: { key: '7', targetKind: 'text-input' }, want: 'ignore' },
    { name: '7 mid-gesture is ignored', input: { key: '7', gestureInProgress: true }, want: 'ignore' },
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
  it('should number the tools 1–7 in toolbar order, Pen last', () => {
    expect(TOOL_ORDER.map(toolKey)).toEqual(['1', '2', '3', '4', '5', '6', '7'])
    expect(TOOL_ORDER.at(-1)).toBe('pen')
  })
})
