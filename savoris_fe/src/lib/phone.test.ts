import { describe, expect, it } from 'vitest'
import { isValidVnPhone, normalizeVnPhone } from './phone'

describe('Vietnamese phone validation and normalization', () => {
  it('normalizes +84, 84, spaces, dashes, dots, and parentheses to 10 digits starting with 0', () => {
    expect(normalizeVnPhone('0912 345 678')).toBe('0912345678')
    expect(normalizeVnPhone('(0912)-345.678')).toBe('0912345678')
    expect(normalizeVnPhone('+84 912 345 678')).toBe('0912345678')
    expect(normalizeVnPhone('84912345678')).toBe('0912345678')
  })

  it('accepts strictly 10-digit numbers starting with 0 after normalization', () => {
    expect(isValidVnPhone('0912345678')).toBe(true)
    expect(isValidVnPhone('0912 345 678')).toBe(true)
    expect(isValidVnPhone('+84912345678')).toBe(true)
    expect(isValidVnPhone('84912345678')).toBe(true)
  })

  it('rejects malformed, padded-space, non-leading-zero, too-short, and 11-digit phones', () => {
    expect(isValidVnPhone('')).toBe(false)
    expect(isValidVnPhone('0         ')).toBe(false)
    expect(isValidVnPhone('---')).toBe(false)
    expect(isValidVnPhone('abc')).toBe(false)
    expect(isValidVnPhone('1234567890')).toBe(false)
    expect(isValidVnPhone('091234567')).toBe(false)
    expect(isValidVnPhone('09123456789')).toBe(false)
    expect(isValidVnPhone('+8412345678')).toBe(false)
  })
})
