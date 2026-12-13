import { describe, expect, it } from 'vitest'
import { sanitizeDecimalInput, sanitizeIntInput } from './number-input'

describe('number-input sanitizers', () => {
  it('sanitizeIntInput allows clearing and strips leading zeros cleanly', () => {
    expect(sanitizeIntInput('')).toBe('')
    expect(sanitizeIntInput('0')).toBe('0')
    expect(sanitizeIntInput('00')).toBe('0')
    expect(sanitizeIntInput('05')).toBe('5')
    expect(sanitizeIntInput('005')).toBe('5')
    expect(sanitizeIntInput('25')).toBe('25')
    expect(sanitizeIntInput('99', { max: 40 })).toBe('40')
  })

  it('sanitizeDecimalInput handles empty strings, trailing dots, decimals, and max clamping', () => {
    expect(sanitizeDecimalInput('')).toBe('')
    expect(sanitizeDecimalInput('0')).toBe('0')
    expect(sanitizeDecimalInput('08')).toBe('8')
    expect(sanitizeDecimalInput('08.5')).toBe('8.5')
    expect(sanitizeDecimalInput('0.5')).toBe('0.5')
    expect(sanitizeDecimalInput('00.25')).toBe('0.25')
    expect(sanitizeDecimalInput('8.')).toBe('8.')
    expect(sanitizeDecimalInput('105', { max: 100 })).toBe('100')
  })
})
