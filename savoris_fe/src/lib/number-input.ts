import type { ChangeEvent } from 'react'

/**
 * Sanitizes integer input text:
 * - Allows empty string "" so Backspace clears cleanly without snapping to 0.
 * - Strips non-digits and collapses leading zeros ("005" -> "5", "00" -> "0", keeping single "0").
 * - Optional `max` clamps numeric values above `max`.
 */
export function sanitizeIntInput(raw: string, opts?: { max?: number }): string {
  const digits = raw.replace(/[^\d]/g, '')
  if (!digits) return ''
  const stripped = digits.replace(/^0+(?=\d)/, '')
  const n = Number(stripped)
  if (!Number.isFinite(n)) return ''
  if (opts?.max != null && n > opts.max) return String(opts.max)
  return stripped
}

/**
 * Sanitizes decimal input text (e.g. VAT / service charge / stock quantities):
 * - Allows empty string "" and trailing dot "8." while typing.
 * - Collapses leading zeros ("08.5" -> "8.5", "00.5" -> "0.5").
 */
export function sanitizeDecimalInput(raw: string, opts?: { max?: number }): string {
  const cleaned = raw.replace(/[^\d.]/g, '')
  if (!cleaned) return ''
  const parts = cleaned.split('.')
  const intPart = parts[0].replace(/^0+(?=\d)/, '')
  const normalized = parts.length > 1 ? `${intPart || '0'}.${parts.slice(1).join('')}` : intPart
  if (opts?.max != null && normalized !== '' && !normalized.endsWith('.')) {
    const n = Number(normalized)
    if (Number.isFinite(n) && n > opts.max) return String(opts.max)
  }
  return normalized
}

/**
 * Reads and normalizes an integer `<input>` change event, syncing `e.target.value` directly
 * so Chromium never leaves visual leading zeros ("005") when React state stays equal.
 */
export function readIntInput(e: ChangeEvent<HTMLInputElement>, opts?: { max?: number }): string {
  const cleaned = sanitizeIntInput(e.target.value, opts)
  if (e.target.value !== cleaned) {
    e.target.value = cleaned
  }
  return cleaned
}

export function readDecimalInput(e: ChangeEvent<HTMLInputElement>, opts?: { max?: number }): string {
  const cleaned = sanitizeDecimalInput(e.target.value, opts)
  if (e.target.value !== cleaned) {
    e.target.value = cleaned
  }
  return cleaned
}
