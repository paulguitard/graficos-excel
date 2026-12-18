import { cellString, isEmpty, parseBooleanLabel, splitMulti } from './parse.ts'
import type { SheetTable } from './types.ts'

export const CATEGORY_FULL_LIMIT = 30
export const CATEGORY_HEAD_WHEN_MANY = 20
export const MAP_AXIS_LIMIT = 12

export type RankedCount = { value: string; count: number }

export function rankCategory(
  column: string,
  table: SheetTable,
  opts?: { all?: boolean },
): {
  ranked: RankedCount[]
  shown: RankedCount[]
  hidden: RankedCount[]
  total: number
} {
  const counts = new Map<string, number>()
  for (const row of table.rows) {
    const value = row[column]
    if (isEmpty(value)) continue
    const key = parseBooleanLabel(value) ?? cellString(value)
    if (!key) continue
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  const ranked = [...counts.entries()]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value, 'es'))
  const total = ranked.reduce((sum, item) => sum + item.count, 0)
  if (opts?.all || ranked.length <= CATEGORY_FULL_LIMIT) {
    return { ranked, shown: ranked, hidden: [], total }
  }
  return {
    ranked,
    shown: ranked.slice(0, CATEGORY_HEAD_WHEN_MANY),
    hidden: ranked.slice(CATEGORY_HEAD_WHEN_MANY),
    total,
  }
}

export function rankMulti(column: string, table: SheetTable): RankedCount[] {
  const counts = new Map<string, number>()
  for (const row of table.rows) {
    for (const token of new Set(splitMulti(row[column]))) {
      counts.set(token, (counts.get(token) ?? 0) + 1)
    }
  }
  return [...counts.entries()]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value, 'es'))
}

export const AXIS_LABEL_CHARS = 26
export const HEAT_AXIS_CHARS = 14
export const HEAT_Y_WIDTH = 96
export const HEAT_X_WIDTH = 96
export const BAR_Y_WIDTH = 208

export function wrapCharsForWidth(widthPx: number | undefined, fallback: number, pxPerChar: number): number {
  if (widthPx == null) return fallback
  return Math.max(6, Math.round(widthPx / pxPerChar))
}

export function wrapAxisLabel(text: string, maxChars = AXIS_LABEL_CHARS): string {
  const words = text.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return text
  const lines: string[] = []
  let current = ''
  for (const word of words) {
    if (word.length > maxChars) {
      if (current) {
        lines.push(current)
        current = ''
      }
      for (let i = 0; i < word.length; i += maxChars) {
        const chunk = word.slice(i, i + maxChars)
        if (i + maxChars < word.length) lines.push(chunk)
        else current = chunk
      }
      continue
    }
    const next = current ? `${current} ${word}` : word
    if (next.length > maxChars && current) {
      lines.push(current)
      current = word
    } else {
      current = next
    }
  }
  if (current) lines.push(current)
  return lines.join('\n')
}

export function barChartHeight(labels: string[], maxChars = AXIS_LABEL_CHARS): number {
  const rows = labels.reduce((sum, label) => {
    const lines = Math.max(1, wrapAxisLabel(label, maxChars).split('\n').length)
    return sum + Math.max(32, lines * 18 + 12)
  }, 0)
  return Math.max(160, 56 + rows)
}

export function labelsAreNumeric(labels: string[]): boolean {
  return labels.length > 0 && labels.every((label) => Number.isFinite(Number(label.replace(',', '.').trim())))
}

export function compareNumericLabel(a: string, b: string): number {
  return Number(a.replace(',', '.').trim()) - Number(b.replace(',', '.').trim())
}
