import { afterEach, describe, expect, it, vi } from 'vitest'
import { readRememberedFont, rememberFont } from './rememberedFont'

describe('the remembered font', () => {
  afterEach(() => {
    window.localStorage.clear()
    vi.restoreAllMocks()
  })

  it('should read back the last font picked, per account', () => {
    rememberFont('u1', 'hand')
    rememberFont('u1', 'code')
    rememberFont('u2', 'fireplace')

    expect(readRememberedFont('u1')).toBe('code')
    expect(readRememberedFont('u2')).toBe('fireplace')
    expect(window.localStorage.getItem('drawingFont:u1')).toBe('code')
  })

  it('should share one record when no user is known', () => {
    rememberFont(undefined, 'hand')

    expect(readRememberedFont(undefined)).toBe('hand')
    expect(readRememberedFont('u1')).toBeNull()
  })

  it('should read nothing for a missing or unknown record, or when storage throws', () => {
    expect(readRememberedFont('u1')).toBeNull()
    window.localStorage.setItem('drawingFont:u1', 'comic-sans')
    expect(readRememberedFont('u1')).toBeNull()

    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied')
    })
    expect(readRememberedFont('u1')).toBeNull()
  })

  it('should not throw when storage can\'t be written', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota')
    })

    expect(() => rememberFont('u1', 'hand')).not.toThrow()
  })
})
