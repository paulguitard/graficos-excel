const BOOLEAN_YES = new Set(['sí', 'si', 'yes', 'true', 'verdadero'])
const BOOLEAN_NO = new Set(['no', 'false', 'falso'])

export function isEmpty(value: unknown): boolean {
  if (value == null) return true
  if (typeof value === 'string' && value.trim() === '') return true
  return false
}

export function cellString(value: unknown): string | null {
  if (isEmpty(value)) return null
  if (typeof value === 'string') return value.trim()
  if (typeof value === 'boolean') return value ? 'sí' : 'no'
  if (value instanceof Date) return null
  return String(value).trim()
}

export function parseBooleanLabel(value: unknown): string | null {
  if (typeof value === 'boolean') return value ? 'sí' : 'no'
  const text = cellString(value)
  if (!text) return null
  const key = text.toLowerCase()
  if (BOOLEAN_YES.has(key)) return 'sí'
  if (BOOLEAN_NO.has(key)) return 'no'
  return null
}

export function parseNumber(value: unknown): number | null {
  if (typeof value === 'boolean') return null
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null
    return value
  }
  if (typeof value !== 'string') return null
  const text = value.trim()
  if (!text) return null

  if (/^-?\d{1,3}(\.\d{3})+,\d+$/.test(text)) {
    return Number(text.replace(/\./g, '').replace(',', '.'))
  }
  if (/^-?\d{1,3}(,\d{3})+\.\d+$/.test(text)) {
    return Number(text.replace(/,/g, ''))
  }
  if (/^-?\d+,\d+$/.test(text)) {
    return Number(text.replace(',', '.'))
  }
  if (/^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(text)) {
    const n = Number(text)
    return Number.isFinite(n) ? n : null
  }
  if (/^-?\d{1,3}(\.\d{3})+$/.test(text)) {
    return Number(text.replace(/\./g, ''))
  }
  if (/^-?\d{1,3}(,\d{3})+$/.test(text)) {
    return Number(text.replace(/,/g, ''))
  }
  return null
}

export function isCalendarYear(value: number): boolean {
  return Number.isInteger(value) && value >= 1900 && value <= 2100
}

export function isPlainYearValue(value: unknown): boolean {
  if (value instanceof Date) return false
  const n = typeof value === 'number' ? value : parseNumber(value)
  if (n == null || !isCalendarYear(n)) return false
  if (typeof value === 'number') return true
  return typeof value === 'string' && /^\d{4}$/.test(value.trim())
}

export function parseDate(value: unknown): Date | null {
  const asNumber = typeof value === 'number' ? value : parseNumber(value)
  if (asNumber != null && isCalendarYear(asNumber) && !(value instanceof Date)) {
    return new Date(asNumber, 0, 1)
  }
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    if (value.getUTCHours() === 0 && value.getUTCMinutes() === 0 && value.getUTCSeconds() === 0) {
      return new Date(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate())
    }
    return new Date(value.getFullYear(), value.getMonth(), value.getDate())
  }
  const text = cellString(value)
  if (!text) return null

  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text)
  if (iso) {
    return makeDate(Number(iso[1]), Number(iso[2]), Number(iso[3]))
  }
  const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(text)
  if (dmy) {
    return makeDate(Number(dmy[3]), Number(dmy[2]), Number(dmy[1]))
  }
  return null
}

function makeDate(year: number, month: number, day: number): Date | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  const date = new Date(year, month - 1, day)
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return null
  }
  return date
}

export function splitMulti(value: unknown): string[] {
  const text = cellString(value)
  if (!text) return []
  return text
    .split('|')
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
}

export function looksBooleanColumn(values: unknown[]): boolean {
  let hits = 0
  let n = 0
  for (const value of values) {
    if (isEmpty(value)) continue
    n += 1
    if (parseBooleanLabel(value)) hits += 1
  }
  return n > 0 && hits / n >= 0.8
}

export function formatNumber(n: number, digits = 1): string {
  return new Intl.NumberFormat('es-CL', { maximumFractionDigits: digits }).format(n)
}

export function formatPercent(n: number): string {
  return `${formatNumber(n, 1)} %`
}
