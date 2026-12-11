import type { BoxShape, LineShape, Shape } from '../model/shape'
import { DEFAULT_STYLE } from '../model/style'

/**
 * A line bound at its start to a 100×100 box's centre (FS-KP5R3 R173): the box has a 2 px stroke,
 * so its grown outline is 1 px out and the line paints from x = 101 to its free end at (300, 50).
 */
export function boundFixture() {
  const box: BoxShape = { id: 'b', type: 'rectangle', x: 0, y: 0, width: 100, height: 100, ...DEFAULT_STYLE, strokeWidth: 2 }
  const line: LineShape = { id: 'l', type: 'line', x1: 50, y1: 50, x2: 300, y2: 50, startArrow: false, endArrow: true, startBind: 'b', ...DEFAULT_STYLE }
  return { box, line, drawing: [box, line] as Shape[] }
}
