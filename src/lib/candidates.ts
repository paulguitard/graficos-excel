import { columnByName } from './profile.ts'
import { bestResidual, crossCounts } from './rows.ts'
import type { Analysis, ChartFilter, ChartGroup, ChartKind, ChartPair, ColumnKind, ColumnProfile, SheetTable } from './types.ts'
import { CHART_KIND_LABELS } from './types.ts'

export { CHART_KIND_LABELS }

export function buildAnalyses(table: SheetTable): Analysis[] {
  return flattenGroups(buildGroups(table))
}

export function flattenGroups(groups: ChartGroup[]): Analysis[] {
  const analyses: Analysis[] = []
  for (const group of groups) {
    for (const row of group.rows) {
      analyses.push(row.left)
      if (row.right) analyses.push(row.right)
    }
  }
  return analyses
}

export function buildGroups(table: SheetTable): ChartGroup[] {
  const categories = table.columns.filter((column) => column.kind === 'category' && column.uniqueCount >= 2)
  const numbers = table.columns.filter((column) => column.kind === 'number' && column.nonEmpty >= 3)
  const dates = table.columns.filter((column) => column.kind === 'date' && column.nonEmpty >= 3)
  const multis = table.columns.filter((column) => column.kind === 'multi' && column.options.length >= 2)
  const mix = [...categories, ...multis]
  const groups: ChartGroup[] = []

  const composition = compositionRows(categories, multis)
  if (composition.length > 0) {
    groups.push({ id: 'composition', title: 'Composición', score: 0.96, rows: composition })
  }

  const time = timeRows(table, dates, mix, numbers)
  if (time.length > 0) {
    groups.push({ id: 'time', title: 'Tiempo', score: 0.88, rows: time })
  }

  const numeric = numberRows(numbers, categories)
  if (numeric.length > 0) {
    groups.push({ id: 'numbers', title: 'Números', score: 0.8, rows: numeric })
  }

  const crosses = crossRows(table, mix)
  if (crosses.length > 0) {
    groups.push({ id: 'crosses', title: 'Cruces', score: 0.66, rows: crosses })
  }

  const hasEmpty = table.columns.some((column) => column.emptyRate > 0.01)
  if (hasEmpty) {
    groups.push({
      id: 'gaps',
      title: 'Vacíos',
      score: 0.45,
      rows: [
        {
          left: makeAnalysis(
            'completeness',
            table.columns.map((column) => column.name),
            0.45,
            { title: 'Celdas vacías', subtitle: '% de filas sin dato' },
          ),
        },
      ],
    })
  }

  return groups.sort((a, b) => b.score - a.score)
}

function compositionRows(categories: ColumnProfile[], multis: ColumnProfile[]): ChartPair[] {
  const rows: ChartPair[] = []
  for (const column of categories) {
    rows.push({
      left: makeAnalysis('bar-category', [column.name], scoreCategory(column), {
        title: column.name,
        subtitle: 'cantidad de filas',
      }),
    })
  }
  for (const column of multis) {
    const left = makeAnalysis('bar-multi', [column.name], 0.96, {
      title: column.name,
      subtitle: '% de filas (una fila puede contar en varias opciones)',
    })
    const right =
      column.options.length >= 3
        ? makeAnalysis('cooccurrence', [column.name], 0.9, {
            title: `Co-ocurrencia en ${column.name}`,
            subtitle: 'filas donde ambas opciones aparecen juntas',
          })
        : undefined
    rows.push({ left, right })
  }
  return rows
}

function timeRows(
  _table: SheetTable,
  dates: ColumnProfile[],
  mix: ColumnProfile[],
  numbers: ColumnProfile[],
): ChartPair[] {
  const rows: ChartPair[] = []
  const mostVaried = [...mix].sort((a, b) => variety(b) - variety(a) || a.name.localeCompare(b.name, 'es'))[0]
  for (const date of dates) {
    rows.push({
      left: makeAnalysis('time-count', [date.name], 0.88, {
        title: `Filas en el tiempo (${date.name})`,
        subtitle: 'cantidad de filas',
      }),
      right: mostVaried
        ? makeAnalysis('time-share', [date.name, mostVaried.name], 0.86, {
            title: `${mostVaried.name} en el tiempo`,
            subtitle: 'cantidad de filas',
          })
        : undefined,
    })
    for (const column of mix) {
      rows.push({
        left: makeAnalysis('time-share', [date.name, column.name], 0.84, {
          title: `${column.name} en el tiempo`,
          subtitle: 'cantidad de filas',
        }),
      })
    }
    for (const num of numbers) {
      rows.push({
        left: makeAnalysis('time-avg', [date.name, num.name], 0.74, {
          title: `Promedio de ${num.name} en el tiempo`,
          subtitle: 'promedio por periodo',
        }),
      })
    }
  }
  return rows
}

function numberRows(numbers: ColumnProfile[], categories: ColumnProfile[]): ChartPair[] {
  const rows: ChartPair[] = []
  for (const column of numbers) {
    rows.push({
      left: makeAnalysis('histogram', [column.name], scoreNumber(column), {
        title: `Distribución de ${column.name}`,
        subtitle: 'cantidad de filas',
      }),
    })
  }
  for (const num of numbers) {
    for (const cat of categories) {
      rows.push({
        left: makeAnalysis('boxplot', [num.name, cat.name], scoreNumber(num) * 0.85, {
          title: `${num.name} según ${cat.name}`,
          subtitle: 'cuartiles por grupo',
        }),
      })
    }
  }
  for (const [x, y] of pairColumns(numbers)) {
    rows.push({
      left: makeAnalysis('scatter', [x.name, y.name], 0.72, {
        title: `${x.name} y ${y.name}`,
        subtitle: 'cada punto es una fila',
      }),
    })
  }
  if (numbers.length >= 3) {
    rows.push({
      left: makeAnalysis(
        'correlation',
        numbers.slice(0, 8).map((column) => column.name),
        0.7,
        {
          title: 'Correlación entre números',
          subtitle: 'coeficiente de Pearson',
        },
      ),
    })
  }
  return rows
}

function crossRows(table: SheetTable, mix: ColumnProfile[]): ChartPair[] {
  const rows: ChartPair[] = []
  for (const [a, b] of pairColumns(mix)) {
    const residual = bestResidual(crossCounts(table, a.name, b.name))
    let right: Analysis | undefined
    if (residual) {
      const openA = variety(a) >= variety(b)
      const column = openA ? a : b
      const filter: ChartFilter = openA
        ? { column: b.name, value: residual.b }
        : { column: a.name, value: residual.a }
      right = barForColumn(column, filter.value, filter.column)
    }
    rows.push({
      left: makeAnalysis('crosstab', [a.name, b.name], 0.66, {
        title: `${a.name} × ${b.name}`,
        subtitle: 'cantidad de filas',
      }),
      right,
    })
  }
  return rows
}

function barForColumn(column: ColumnProfile, value: string, filterColumn: string): Analysis {
  const kind: ChartKind = column.kind === 'multi' ? 'bar-multi' : 'bar-category'
  const subtitle =
    kind === 'bar-multi' ? '% de filas (una fila puede contar en varias opciones)' : 'cantidad de filas'
  return makeAnalysis(kind, [column.name], 0.5, {
    title: `${column.name} en ${value}`,
    subtitle,
    filter: { column: filterColumn, value },
  })
}

function variety(column: ColumnProfile): number {
  return column.kind === 'multi' ? column.options.length : column.uniqueCount
}

export function columnSlots(kind: ChartKind): { label: string; kinds: ColumnKind[] }[] {
  switch (kind) {
    case 'bar-category':
      return [{ label: 'Categoría', kinds: ['category'] }]
    case 'bar-multi':
    case 'cooccurrence':
      return [{ label: 'Múltiple opción', kinds: ['multi'] }]
    case 'histogram':
      return [{ label: 'Número', kinds: ['number'] }]
    case 'boxplot':
      return [
        { label: 'Número', kinds: ['number'] },
        { label: 'Grupo', kinds: ['category'] },
      ]
    case 'scatter':
      return [
        { label: 'Eje X', kinds: ['number'] },
        { label: 'Eje Y', kinds: ['number'] },
      ]
    case 'time-count':
      return [{ label: 'Fecha', kinds: ['date'] }]
    case 'time-avg':
      return [
        { label: 'Fecha', kinds: ['date'] },
        { label: 'Número', kinds: ['number'] },
      ]
    case 'time-share':
      return [
        { label: 'Fecha', kinds: ['date'] },
        { label: 'Valor', kinds: ['category', 'multi'] },
      ]
    case 'crosstab':
      return [
        { label: 'Filas', kinds: ['category', 'multi'] },
        { label: 'Columnas', kinds: ['category', 'multi'] },
      ]
    case 'correlation':
    case 'completeness':
      return []
  }
}

export function makeCustomAnalysis(
  kind: ChartKind,
  columns: string[],
  table: SheetTable,
): Analysis | null {
  const slots = columnSlots(kind)
  if (slots.length !== columns.length) return null
  for (let i = 0; i < slots.length; i += 1) {
    const profile = columnByName(table, columns[i] ?? '')
    if (!profile || !slots[i]?.kinds.includes(profile.kind)) return null
  }
  if (kind === 'scatter' && columns[0] === columns[1]) return null
  if ((kind === 'crosstab' || kind === 'time-share') && columns[0] === columns[1]) return null
  if (kind === 'correlation') {
    const nums = table.columns.filter((column) => column.kind === 'number').slice(0, 8)
    if (nums.length < 3) return null
    return makeAnalysis(
      kind,
      nums.map((column) => column.name),
      0.5,
      {
        title: 'Correlación entre números',
        subtitle: 'coeficiente de Pearson',
        custom: true,
      },
    )
  }
  if (kind === 'completeness') {
    return makeAnalysis(
      kind,
      table.columns.map((column) => column.name),
      0.4,
      {
        title: 'Celdas vacías',
        subtitle: '% de filas sin dato',
        custom: true,
      },
    )
  }

  const labels = describe(kind, columns)
  return makeAnalysis(kind, columns, 0.5, { ...labels, custom: true })
}

function describe(kind: ChartKind, columns: string[]): { title: string; subtitle: string } {
  const [a, b] = columns
  switch (kind) {
    case 'bar-category':
      return { title: a ?? '', subtitle: 'cantidad de filas' }
    case 'bar-multi':
      return { title: a ?? '', subtitle: '% de filas (una fila puede contar en varias opciones)' }
    case 'cooccurrence':
      return { title: `Co-ocurrencia en ${a}`, subtitle: 'filas donde ambas opciones aparecen juntas' }
    case 'histogram':
      return { title: `Distribución de ${a}`, subtitle: 'cantidad de filas' }
    case 'boxplot':
      return { title: `${a} según ${b}`, subtitle: 'cuartiles por grupo' }
    case 'scatter':
      return { title: `${a} y ${b}`, subtitle: 'cada punto es una fila' }
    case 'time-count':
      return { title: `Filas en el tiempo (${a})`, subtitle: 'cantidad de filas' }
    case 'time-avg':
      return { title: `Promedio de ${b} en el tiempo`, subtitle: 'promedio por periodo' }
    case 'time-share':
      return { title: `${b} en el tiempo`, subtitle: 'cantidad de filas' }
    case 'crosstab':
      return { title: `${a} × ${b}`, subtitle: 'cantidad de filas' }
    default:
      return { title: CHART_KIND_LABELS[kind], subtitle: '' }
  }
}

function makeAnalysis(
  kind: ChartKind,
  columns: string[],
  score: number,
  extra: { title: string; subtitle: string; custom?: boolean; filter?: ChartFilter },
): Analysis {
  const filterKey = extra.filter ? `:${extra.filter.column}=${extra.filter.value}` : ''
  return {
    id: `${kind}:${columns.join('|')}${filterKey}`,
    kind,
    columns,
    score,
    title: extra.title,
    subtitle: extra.subtitle,
    custom: extra.custom,
    filter: extra.filter,
  }
}

function scoreCategory(column: ColumnProfile): number {
  const unique = column.uniqueCount
  if (unique < 2) return 0.1
  if (unique <= 12) return 0.92
  if (unique <= 25) return 0.75
  if (unique <= 50) return 0.55
  return 0.35
}

function scoreNumber(column: ColumnProfile): number {
  if (column.min === column.max) return 0.18
  return 0.8
}

function pairColumns<T>(items: T[]): [T, T][] {
  const pairs: [T, T][] = []
  for (let i = 0; i < items.length; i += 1) {
    for (let j = i + 1; j < items.length; j += 1) {
      const left = items[i]
      const right = items[j]
      if (left !== undefined && right !== undefined) pairs.push([left, right])
    }
  }
  return pairs
}
