import {
  cellString,
  isEmpty,
  isCalendarYear,
  isPlainYearValue,
  looksBooleanColumn,
  parseBooleanLabel,
  parseDate,
  parseNumber,
  splitMulti,
} from './parse.ts'
import type { ColumnKind, ColumnProfile, SheetTable, ValueCount } from './types.ts'

const TYPE_THRESHOLD = 0.7

export function profileSheet(
  sheetName: string,
  headers: string[],
  rows: Record<string, unknown>[],
): SheetTable {
  const columns = headers.map((name) => profileColumn(name, rows.map((row) => row[name])))
  return { sheetName, headers, rows, columns }
}

export function profileColumn(name: string, values: unknown[]): ColumnProfile {
  const nonEmptyValues = values.filter((value) => !isEmpty(value))
  const nonEmpty = nonEmptyValues.length
  const emptyRate = values.length === 0 ? 0 : (values.length - nonEmpty) / values.length

  if (nonEmpty === 0) {
    return {
      name,
      kind: 'text',
      emptyRate,
      uniqueCount: 0,
      nonEmpty: 0,
      topValues: [],
      options: [],
    }
  }

  if (looksBooleanColumn(nonEmptyValues)) {
    const labels = nonEmptyValues.map((value) => parseBooleanLabel(value) ?? 'sí')
    return {
      name,
      kind: 'category',
      emptyRate,
      uniqueCount: new Set(labels).size,
      nonEmpty,
      topValues: countValues(labels),
      options: [],
    }
  }

  const dateHits = nonEmptyValues.filter((value) => !isPlainYearValue(value) && parseDate(value)).length
  if (dateHits / nonEmpty >= TYPE_THRESHOLD) {
    return {
      name,
      kind: 'date',
      emptyRate,
      uniqueCount: new Set(
        nonEmptyValues.map((value) => {
          const date = parseDate(value)
          return date ? `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}` : null
        }).filter(Boolean),
      ).size,
      nonEmpty,
      topValues: [],
      options: [],
    }
  }

  const numbers = nonEmptyValues.map((value) => parseNumber(value)).filter((n): n is number => n != null)
  if (numbers.length / nonEmpty >= TYPE_THRESHOLD && looksYearColumn(numbers)) {
    return {
      name,
      kind: 'date',
      emptyRate,
      uniqueCount: new Set(numbers).size,
      nonEmpty,
      topValues: [],
      options: [],
    }
  }
  if (numbers.length / nonEmpty >= TYPE_THRESHOLD) {
    return {
      name,
      kind: 'number',
      emptyRate,
      uniqueCount: new Set(numbers).size,
      nonEmpty,
      min: Math.min(...numbers),
      max: Math.max(...numbers),
      topValues: [],
      options: [],
    }
  }

  const texts = nonEmptyValues.map((value) => cellString(value)).filter((v): v is string => v != null)

  if (isMultiValueColumn(texts)) {
    const tokenCounts = countTokens(texts)
    return {
      name,
      kind: 'multi',
      emptyRate,
      uniqueCount: tokenCounts.length,
      nonEmpty,
      topValues: tokenCounts.slice(0, 20),
      options: tokenCounts.map((item) => item.value),
    }
  }

  const unique = new Set(texts)
  const avgLen = texts.reduce((sum, text) => sum + text.length, 0) / texts.length
  const uniqueRatio = unique.size / texts.length
  const kind: ColumnKind =
    unique.size <= 1
      ? 'category'
      : uniqueRatio > 0.85 || avgLen > 40
        ? 'text'
        : unique.size > 80 && uniqueRatio > 0.6
          ? 'text'
          : 'category'

  return {
    name,
    kind,
    emptyRate,
    uniqueCount: unique.size,
    nonEmpty,
    topValues: countValues(texts).slice(0, 20),
    options: [],
  }
}

function looksYearColumn(numbers: number[]): boolean {
  if (numbers.length === 0) return false
  const years = numbers.filter((value) => isCalendarYear(value))
  if (years.length / numbers.length < TYPE_THRESHOLD) return false
  return new Set(years).size >= 3
}

export function isMultiValueColumn(texts: string[]): boolean {
  if (texts.length < 2) return false
  const withPipe = texts.filter((text) => text.includes('|'))
  if (withPipe.length < 2) return false
  if (withPipe.length / texts.length < 0.08 && withPipe.length < 3) return false

  const tokenCounts = new Map<string, number>()
  for (const text of texts) {
    const tokens = new Set(splitMulti(text))
    for (const token of tokens) {
      tokenCounts.set(token, (tokenCounts.get(token) ?? 0) + 1)
    }
  }
  const reused = [...tokenCounts.values()].filter((count) => count >= 2).length
  return reused >= 2 && tokenCounts.size < texts.length * 0.8
}

function countValues(values: string[]): ValueCount[] {
  const counts = new Map<string, number>()
  for (const value of values) {
    counts.set(value, (counts.get(value) ?? 0) + 1)
  }
  return [...counts.entries()]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value, 'es'))
}

function countTokens(texts: string[]): ValueCount[] {
  const counts = new Map<string, number>()
  for (const text of texts) {
    for (const token of new Set(splitMulti(text))) {
      counts.set(token, (counts.get(token) ?? 0) + 1)
    }
  }
  return [...counts.entries()]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value, 'es'))
}

export function columnByName(table: SheetTable, name: string): ColumnProfile | undefined {
  return table.columns.find((column) => column.name === name)
}
