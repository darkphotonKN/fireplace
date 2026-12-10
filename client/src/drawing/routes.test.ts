import { describe, expect, it } from 'vitest'
import { isPlanDrawingPath } from './routes'

describe('isPlanDrawingPath (FS-KP5R3 R51)', () => {
  it.each([
    ['/plan/p1/d/i1', true],
    ['/plan/p1/d/i1/', true],
    ['/plan/p1', false],
    ['/plan/p1/d', false],
    ['/plan/p1/d/', false],
    ['/plan/p1/d/i1/more', false],
    ['/plan/p1/m/i1', false],
    ['/plan/p1/n/i1', false],
    ['/board', false],
  ])('should read %s as a plan drawing: %s', (pathname, expected) => {
    expect(isPlanDrawingPath(pathname)).toBe(expected)
  })
})
