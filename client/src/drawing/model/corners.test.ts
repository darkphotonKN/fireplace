import { describe, expect, it } from 'vitest'
import { cornerRadius, cornersOf, isCorners, withCorners, type Corners } from './corners'

const box = { x: 0, y: 0, width: 200, height: 100 }

describe('cornerRadius (FS-KP5R3 R135)', () => {
  it.each<[string, Corners | undefined, { width: number; height: number }, number]>([
    ['Sharp on a large box', 'sharp', box, 0],
    ['Round on a large box', 'round', box, 8],
    ['Rounder on a large box', 'rounder', box, 20],
    ['no corners (an existing box) on a large box: Round', undefined, box, 8],
    ['Rounder on a 24×100 box: half the shorter side', 'rounder', { width: 24, height: 100 }, 12],
    ['Round on a 100×10 box: half the shorter side', 'round', { width: 100, height: 10 }, 5],
    ['Rounder at exactly twice the radius: uncapped', 'rounder', { width: 40, height: 40 }, 20],
  ])('should be %s', (_, corners, size, want) => {
    expect(cornerRadius({ ...box, ...size, corners })).toBe(want)
  })
})

describe('corners on a shape (FS-KP5R3 R134)', () => {
  it('should read no corners as Round', () => {
    expect(cornersOf({})).toBe('round')
    expect(cornersOf({ corners: 'sharp' })).toBe('sharp')
  })

  it('should set Sharp and Rounder, and leave Round as no key', () => {
    expect(withCorners({ id: 'a' }, 'sharp')).toEqual({ id: 'a', corners: 'sharp' })
    expect(withCorners({ id: 'a' }, 'rounder')).toEqual({ id: 'a', corners: 'rounder' })
    expect(withCorners({ id: 'a', corners: 'sharp' as Corners }, 'round')).not.toHaveProperty('corners')
    expect(withCorners({ id: 'a', corners: 'sharp' as Corners }, undefined)).not.toHaveProperty('corners')
  })

  it.each([['sharp', true], ['round', true], ['rounder', true], ['oval', false], ['Sharp', false], ['', false], [null, false], [8, false]])(
    'should take %j as a corners value: %s',
    (value, want) => {
      expect(isCorners(value)).toBe(want)
    },
  )
})
