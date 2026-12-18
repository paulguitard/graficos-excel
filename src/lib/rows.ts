import { compareNumericLabel, labelsAreNumeric, MAP_AXIS_LIMIT } from './facts.ts'
import { isEmpty, parseDate, splitMulti } from './parse.ts'
import { grainFromKey, groupByPeriod, periodKey, type Grain } from './periods.ts'
import { columnByName } from './profile.ts'
import type { ChartFilter, ColumnKind, SheetTable, SlideFilter } from './types.ts'

export function scopedTable(table: SheetTable, filter?: ChartFilter): SheetTable {
  if (!filter) return table
  return { ...table, rows: matchingRows(table, filter) }
}

export function applyFilters(table: SheetTable, filters?: SlideFilter[]): SheetTable {
  const active = filters?.filter((item) => item.values.length > 0) ?? []
  if (active.length === 0) return table
  return {
    ...table,
    rows: table.rows.filter((row) =>
      active.every((item) => {
        const kind = columnByName(table, item.column)?.kind
        const present = valuesInRow(row, item.column, kind)
        return item.values.some((value) => present.includes(value))
      }),
    ),
  }
}

export function matchingRows(table: SheetTable, filter: ChartFilter): Record<string, unknown>[] {
  const kind = columnByName(table, filter.column)?.kind
  return table.rows.filter((row) => rowHasValue(row, filter.column, filter.value, kind))
}

export function rowHasValue(
  row: Record<string, unknown>,
  column: string,
  value: string,
  kind: ColumnKind | undefined,
): boolean {
  return valuesInRow(row, column, kind, grainFromKey(value)).includes(value)
}

export function valuesInRow(
  row: Record<string, unknown>,
  column: string,
  kind: ColumnKind | undefined,
  grain: Grain = 'year',
): string[] {
  const raw = row[column]
  if (kind === 'multi') return [...new Set(splitMulti(raw))]
  if (kind === 'date') {
    const date = parseDate(raw)
    return date ? [periodKey(date, grain)] : []
  }
  if (isEmpty(raw)) return []
  return [String(raw)]
}

export function peakPeriod(table: SheetTable, dateColumn: string): string | null {
  const pairs: [Date, number][] = []
  for (const row of table.rows) {
    const date = parseDate(row[dateColumn])
    if (date) pairs.push([date, 1])
  }
  if (pairs.length === 0) return null
  const { buckets, keys } = groupByPeriod(pairs)
  let best: { key: string; n: number } | null = null
  for (const key of keys) {
    const n = buckets.get(key)?.length ?? 0
    if (!best || n > best.n) best = { key, n }
  }
  return best?.key ?? null
}

export type CrossCounts = {
  counts: Map<string, Map<string, number>>
  rowTot: Map<string, number>
  colTot: Map<string, number>
  n: number
}

export function crossCounts(
  table: SheetTable,
  aCol: string,
  bCol: string,
  aGrain: Grain = 'year',
): CrossCounts {
  const aKind = columnByName(table, aCol)?.kind
  const bKind = columnByName(table, bCol)?.kind
  const counts = new Map<string, Map<string, number>>()
  const rowTot = new Map<string, number>()
  const colTot = new Map<string, number>()
  let n = 0
  for (const row of table.rows) {
    const av = valuesInRow(row, aCol, aKind, aGrain)
    const bv = valuesInRow(row, bCol, bKind)
    if (av.length === 0 || bv.length === 0) continue
    n += 1
    for (const a of av) rowTot.set(a, (rowTot.get(a) ?? 0) + 1)
    for (const b of bv) colTot.set(b, (colTot.get(b) ?? 0) + 1)
    for (const a of av) {
      const inner = counts.get(a) ?? new Map<string, number>()
      for (const b of bv) inner.set(b, (inner.get(b) ?? 0) + 1)
      counts.set(a, inner)
    }
  }
  return { counts, rowTot, colTot, n }
}

export function rankKeys(totals: Map<string, number>, limit = MAP_AXIS_LIMIT): { shown: string[]; hidden: string[] } {
  const ranked = rankAll(totals)
  const shown = orderShown(ranked.slice(0, limit), totals)
  return { shown, hidden: ranked.slice(limit) }
}

const STANDOUT_TIE = 3

/**
 * Top del eje, más quien evita un cero y quien va primero o segundo dentro de una categoría visible.
 * Un segundo puesto compartido por muchas categorías sigue fuera.
 */
export function visibleCrossAxes(
  cross: CrossCounts,
  limit = MAP_AXIS_LIMIT,
): { rows: string[]; cols: string[]; hiddenRows: number; hiddenCols: number } {
  const rankedRows = rankAll(cross.rowTot)
  const rankedCols = rankAll(cross.colTot)
  const shownRows = new Set(rankedRows.slice(0, limit))
  const shownCols = new Set(rankedCols.slice(0, limit))
  const cell = (row: string, col: string) => cross.counts.get(row)?.get(col) ?? 0
  const rowCounts = (col: string) => partnerCounts(rankedRows, (row) => cell(row, col))
  const colCounts = (row: string) => partnerCounts(rankedCols, (col) => cell(row, col))
  const limitPasses = rankedRows.length + rankedCols.length + 1
  for (let pass = 0; pass < limitPasses; pass += 1) {
    let grew = false
    const addRow = (row: string) => {
      if (shownRows.has(row)) return
      shownRows.add(row)
      grew = true
    }
    const addCol = (col: string) => {
      if (shownCols.has(col)) return
      shownCols.add(col)
      grew = true
    }
    for (const col of [...shownCols]) {
      for (const row of relevantPartners(rowCounts(col), shownRows)) addRow(row)
    }
    for (const row of [...shownRows]) {
      for (const col of relevantPartners(colCounts(row), shownCols)) addCol(col)
    }
    if (!grew) break
  }
  const rows = orderShown(rankedRows.filter((key) => shownRows.has(key)), cross.rowTot)
  const cols = orderShown(rankedCols.filter((key) => shownCols.has(key)), cross.colTot)
  return {
    rows,
    cols,
    hiddenRows: rankedRows.length - rows.length,
    hiddenCols: rankedCols.length - cols.length,
  }
}

export function relevantPartners(counts: Map<string, number>, shown: Set<string>): string[] {
  const positive = [...counts.entries()]
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es'))
  if (positive.length === 0) return []
  const shownMax = Math.max(0, ...positive.filter(([key]) => shown.has(key)).map(([, n]) => n))
  const leader = positive[0][1]
  const keep = new Set<string>()
  if (shownMax < leader) {
    for (const [key, n] of positive) if (n === leader) keep.add(key)
  }
  const second = positive.find(([, n]) => n < leader)?.[1]
  if (second != null) {
    const runners = positive.filter(([, n]) => n === second)
    if (runners.length <= STANDOUT_TIE) {
      for (const [key] of runners) keep.add(key)
    }
  }
  if (shownMax === 0) {
    for (const [key] of positive) keep.add(key)
  }
  return [...keep]
}

function partnerCounts(keys: string[], countOf: (key: string) => number): Map<string, number> {
  const counts = new Map<string, number>()
  for (const key of keys) {
    const n = countOf(key)
    if (n > 0) counts.set(key, n)
  }
  return counts
}

function rankAll(totals: Map<string, number>): string[] {
  return [...totals.keys()].sort(
    (a, b) => (totals.get(b) ?? 0) - (totals.get(a) ?? 0) || a.localeCompare(b, 'es'),
  )
}

function orderShown(shown: string[], totals: Map<string, number>): string[] {
  const list = [...shown]
  if (labelsAreNumeric(list)) list.sort(compareNumericLabel)
  else list.sort((a, b) => (totals.get(b) ?? 0) - (totals.get(a) ?? 0) || a.localeCompare(b, 'es'))
  return list
}

export function bestResidual(cross: CrossCounts): {
  a: string
  b: string
  obs: number
  expected: number
  residual: number
} | null {
  if (cross.n === 0) return null
  let best: { a: string; b: string; obs: number; expected: number; residual: number } | null = null
  for (const a of cross.rowTot.keys()) {
    for (const b of cross.colTot.keys()) {
      const obs = cross.counts.get(a)?.get(b) ?? 0
      const expected = ((cross.rowTot.get(a) ?? 0) * (cross.colTot.get(b) ?? 0)) / cross.n
      const residual = obs - expected
      if (!best || Math.abs(residual) >= Math.abs(best.residual)) {
        best = { a, b, obs, expected, residual }
      }
    }
  }
  return best
}
