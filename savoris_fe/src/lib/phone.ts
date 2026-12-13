export const VN_PHONE_REGEX = /^0\d{9}$/
export const VN_PHONE_ERROR = 'Số điện thoại phải gồm đúng 10 chữ số và bắt đầu bằng số 0 (VD: 0912345678).'

/**
 * Strips spaces, dashes, dots, and parentheses, and converts leading +84 or 84 (11 digits) to 0.
 */
export function normalizeVnPhone(raw: string): string {
  const compact = raw.replace(/[\s\-.()]+/g, '').trim()
  if (compact.startsWith('+84') && compact.length === 12) {
    return '0' + compact.slice(3)
  }
  if (compact.startsWith('84') && compact.length === 11) {
    return '0' + compact.slice(2)
  }
  return compact
}

export function isValidVnPhone(raw: string): boolean {
  return VN_PHONE_REGEX.test(normalizeVnPhone(raw))
}
