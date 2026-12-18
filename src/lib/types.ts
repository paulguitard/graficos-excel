export type ColumnKind = 'number' | 'date' | 'multi' | 'category' | 'text'

export type ChartKind =
  | 'bar-category'
  | 'bar-multi'
  | 'cooccurrence'
  | 'histogram'
  | 'boxplot'
  | 'scatter'
  | 'time-count'
  | 'time-avg'
  | 'time-share'
  | 'correlation'
  | 'crosstab'
  | 'completeness'

export type ChartFilter = { column: string; value: string }
export type SlideFilter = { column: string; values: string[] }

export type ValueCount = { value: string; count: number }

export type ColumnProfile = {
  name: string
  kind: ColumnKind
  emptyRate: number
  uniqueCount: number
  nonEmpty: number
  min?: number
  max?: number
  topValues: ValueCount[]
  options: string[]
}

export type SheetTable = {
  sheetName: string
  headers: string[]
  rows: Record<string, unknown>[]
  columns: ColumnProfile[]
}

export type WorkbookData = {
  fileName: string
  sheetNames: string[]
  sheets: Record<string, { headers: string[]; rows: Record<string, unknown>[] }>
}

export type Analysis = {
  id: string
  kind: ChartKind
  title: string
  subtitle: string
  columns: string[]
  score: number
  custom?: boolean
  filter?: ChartFilter
}

export type ChartPair = { left: Analysis; right?: Analysis }

export type ChartGroup = {
  id: string
  title: string
  score: number
  rows: ChartPair[]
}

export const CHART_KIND_LABELS: Record<ChartKind, string> = {
  'bar-category': 'Barras de categoría',
  'bar-multi': 'Barras de múltiple opción',
  cooccurrence: 'Co-ocurrencia',
  histogram: 'Histograma',
  boxplot: 'Cajas',
  scatter: 'Dispersión',
  'time-count': 'Conteo en el tiempo',
  'time-avg': 'Promedio en el tiempo',
  'time-share': 'Participación en el tiempo',
  correlation: 'Correlación',
  crosstab: 'Cruce de categorías',
  completeness: 'Completitud',
}
