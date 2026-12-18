import type { EChartsCoreOption } from 'echarts/core'
import { formatNumber, formatPercent, isEmpty, parseDate, parseNumber, splitMulti } from './parse.ts'
import {
  AXIS_LABEL_CHARS,
  BAR_Y_WIDTH,
  barChartHeight,
  CATEGORY_FULL_LIMIT,
  CATEGORY_HEAD_WHEN_MANY,
  compareNumericLabel,
  HEAT_AXIS_CHARS,
  HEAT_Y_WIDTH,
  labelsAreNumeric,
  MAP_AXIS_LIMIT,
  rankCategory,
  rankMulti,
  wrapAxisLabel,
  wrapCharsForWidth,
} from './facts.ts'
import { groupByPeriod } from './periods.ts'
import { columnByName } from './profile.ts'
import { crossCounts, rankKeys, scopedTable, valuesInRow, visibleCrossAxes } from './rows.ts'
import { boxSummary, histogramBins, pearson, quantile } from './stats.ts'
import {
  chartInk,
  markFill,
  SCATTER_MARK,
  SERIES_MAIN,
  type ChartInk,
  type BarLabelMode,
  type ChartLayout,
  type ChartStyle,
  type SplitMode,
} from './paint.ts'
import { seriesColor } from './palettes.ts'
import { SYSTEM_FONT } from './typepacks.ts'
import type { Analysis, ChartKind, SheetTable } from './types.ts'

const SCATTER_MAX = 800

export function fallbackMarkColor(
  analysis: Analysis,
  table: SheetTable,
  style: ChartStyle,
  series: string,
  name: string,
): string {
  const option = buildChartOption(analysis, table, { ...style, marks: {} })
  const pieces = Array.isArray(option?.series) ? option.series : option?.series ? [option.series] : []
  for (const piece of pieces) {
    if (!piece || typeof piece !== 'object') continue
    const row = piece as {
      name?: string
      itemStyle?: { color?: string }
      data?: unknown[]
    }
    const seriesName = String(row.name || SERIES_MAIN)
    if (series !== SERIES_MAIN && seriesName !== series) continue
    for (const point of row.data ?? []) {
      if (!point || typeof point !== 'object' || !('mark' in point)) continue
      if (String((point as { mark?: string }).mark ?? '') !== name) continue
      const color = (point as { itemStyle?: { color?: string } }).itemStyle?.color
      if (color) return color
    }
    if (name === SCATTER_MARK && row.itemStyle?.color) return row.itemStyle.color
  }
  return seriesColor(style.palette, 0)
}

const SPLIT_KINDS = new Set<ChartKind>(['bar-category', 'bar-multi'])
const SPLIT_SERIES_LIMIT = 12

export function chartCanSplit(kind: ChartKind): boolean {
  return SPLIT_KINDS.has(kind)
}

export function splitColumns(analysis: Analysis, table: SheetTable): string[] {
  if (!chartCanSplit(analysis.kind)) return []
  const axis = analysis.columns[0]
  return table.columns
    .filter((column) => {
      if (column.name === axis) return false
      if (column.uniqueCount < 2) return false
      if (column.kind === 'date') return true
      if (column.kind === 'number') return column.uniqueCount <= 16
      if (column.kind === 'category' || column.kind === 'multi') return column.uniqueCount <= 24
      return false
    })
    .map((column) => column.name)
}

export function filterColumns(table: SheetTable): string[] {
  return table.columns
    .filter((column) => {
      if (column.uniqueCount < 2) return false
      if (column.kind === 'date') return true
      if (column.kind === 'number') return column.uniqueCount <= 16
      if (column.kind === 'category' || column.kind === 'multi') return column.uniqueCount <= 40
      return false
    })
    .map((column) => column.name)
}

export function filterValues(table: SheetTable, column: string): string[] {
  const kind = columnByName(table, column)?.kind
  if (kind === 'date') {
    const keys = new Set<string>()
    for (const row of table.rows) {
      for (const value of valuesInRow(row, column, kind)) keys.add(value)
    }
    const list = [...keys]
    return labelsAreNumeric(list) ? list.sort(compareNumericLabel) : list.sort((a, b) => a.localeCompare(b, 'es'))
  }
  if (kind === 'multi') return rankMulti(column, table).map((item) => item.value)
  return rankCategory(column, table, { all: true }).ranked.map((item) => item.value)
}

function barLabelMode(style: ChartStyle | undefined, fallback: BarLabelMode): BarLabelMode {
  return style?.layout?.barLabel ?? fallback
}

const BAR_END_FONT = 12
const BAR_END_GAP = 5

function barEndGap(style: ChartStyle | undefined): number {
  const gap = style?.layout?.barEndGap
  return gap == null || Number.isNaN(gap) ? BAR_END_GAP : gap
}

function barEndText(style: ChartStyle | undefined, color: string) {
  const gap = barEndGap(style)
  return {
    color,
    fontSize: style?.layout?.barEndSize ?? BAR_END_FONT,
    fontWeight: style?.layout?.barEndBold ? ('bold' as const) : ('normal' as const),
    align: 'left' as const,
    verticalAlign: 'middle' as const,
    distance: BAR_END_GAP,
    offset: [gap - BAR_END_GAP, 0] as [number, number],
  }
}

function barEndMargin(base: number, style: ChartStyle | undefined): number {
  return base + Math.max(0, barEndGap(style) - BAR_END_GAP)
}

function pinLabelY(params: { rect: { x: number; y: number; width: number; height: number } }) {
  return {
    y: params.rect.y + params.rect.height / 2,
    verticalAlign: 'middle' as const,
  }
}

function pinInsideLabel(params: { rect: { x: number; y: number; width: number; height: number } }) {
  return {
    ...pinLabelY(params),
    x: params.rect.x + params.rect.width / 2,
    align: 'center' as const,
  }
}

export function formatBarLabel(count: number, total: number, mode: BarLabelMode): string {
  if (mode === 'none') return ''
  if (mode === 'count') return formatNumber(count, 0)
  const share = total === 0 ? 0 : (100 * count) / total
  if (mode === 'percent') return formatPercent(share)
  return `${formatNumber(count, 0)} (${formatPercent(share)})`
}

const TRIM_KINDS = new Set<ChartKind>([
  'bar-category',
  'bar-multi',
  'cooccurrence',
  'crosstab',
  'time-share',
  'completeness',
  'correlation',
])
const SHOW_ALL_LIMIT = 10_000

export function chartCanTrim(kind: ChartKind): boolean {
  return TRIM_KINDS.has(kind)
}

export function chartHiddenCount(analysis: Analysis, table: SheetTable): number {
  const data = scopedTable(table, analysis.filter)
  if (analysis.kind === 'bar-category' && analysis.columns[0]) {
    return rankCategory(analysis.columns[0], data).hidden.length
  }
  if ((analysis.kind === 'bar-multi' || analysis.kind === 'cooccurrence') && analysis.columns[0]) {
    const ranked = rankMulti(analysis.columns[0], data)
    return ranked.length <= CATEGORY_FULL_LIMIT ? 0 : ranked.length - CATEGORY_HEAD_WHEN_MANY
  }
  if (analysis.kind === 'completeness') {
    return Math.max(0, data.columns.filter((column) => column.emptyRate > 0).length - 12)
  }
  if (analysis.kind === 'time-share' && analysis.columns[0] && analysis.columns[1]) {
    const dates = dateColumn(data, analysis.columns[0])
    const { grain } = groupByPeriod(dates.map((date) => [date, 1] as [Date, number]))
    return rankKeys(crossCounts(data, analysis.columns[0], analysis.columns[1], grain).colTot).hidden.length
  }
  if (analysis.kind === 'crosstab' && analysis.columns[0] && analysis.columns[1]) {
    const axes = visibleCrossAxes(crossCounts(data, analysis.columns[0], analysis.columns[1]))
    return axes.hiddenRows + axes.hiddenCols
  }
  if (analysis.kind === 'correlation') {
    return Math.max(0, analysis.columns.length - 8)
  }
  return 0
}

function wantsAll(style?: ChartStyle, layout?: ChartLayout): boolean {
  return Boolean(style?.layout?.showAll || layout?.showAll)
}

function mapLimit(style?: ChartStyle, layout?: ChartLayout): number {
  return wantsAll(style, layout) ? SHOW_ALL_LIMIT : MAP_AXIS_LIMIT
}

export function chartCanvasHeight(analysis: Analysis, table: SheetTable, layout?: ChartLayout): number {
  const data = scopedTable(table, analysis.filter)
  const all = wantsAll(undefined, layout)
  const barChars = wrapCharsForWidth(layout?.yLabelWidth, AXIS_LABEL_CHARS, 8)
  const heatChars = wrapCharsForWidth(layout?.yLabelWidth, HEAT_AXIS_CHARS, 6.5)
  const xChars = layout?.xLabelWidth == null ? undefined : wrapCharsForWidth(layout.xLabelWidth, HEAT_AXIS_CHARS, 6.5)
  if (analysis.kind === 'bar-category' && analysis.columns[0]) {
    return barChartHeight(rankCategory(analysis.columns[0], data, { all }).shown.map((item) => item.value), barChars)
  }
  if (analysis.kind === 'bar-multi' && analysis.columns[0]) {
    return barChartHeight(shownMulti(analysis.columns[0], data, all).map((item) => item.value), barChars)
  }
  if (analysis.kind === 'completeness') {
    const names = data.columns
      .filter((column) => column.emptyRate > 0)
      .slice(0, all ? SHOW_ALL_LIMIT : 12)
      .map((column) => column.name)
    return barChartHeight(names.length === 0 ? [' '] : names, barChars)
  }
  if (analysis.kind === 'time-share' && analysis.columns[0] && analysis.columns[1]) {
    const dates = dateColumn(data, analysis.columns[0])
    const { grain, keys } = groupByPeriod(dates.map((date) => [date, 1] as [Date, number]))
    const labels = rankKeys(
      crossCounts(data, analysis.columns[0], analysis.columns[1], grain).colTot,
      mapLimit(undefined, layout),
    ).shown
    return heatHeight(labels, heatChars, keys, xChars)
  }
  if (analysis.kind === 'crosstab' && analysis.columns[0] && analysis.columns[1]) {
    const cross = crossCounts(data, analysis.columns[0], analysis.columns[1])
    const axes = visibleCrossAxes(cross, mapLimit(undefined, layout))
    return heatHeight(axes.rows, heatChars, axes.cols, xChars)
  }
  if (analysis.kind === 'cooccurrence' && analysis.columns[0]) {
    const labels = shownMulti(analysis.columns[0], data, all).map((item) => item.value)
    return heatHeight(labels, heatChars, labels, xChars)
  }
  if (analysis.kind === 'correlation') {
    const names = analysis.columns.slice(0, all ? SHOW_ALL_LIMIT : 8)
    return heatHeight(names, heatChars, names, xChars)
  }
  return 480
}

function wrapExtraLines(labels: string[], maxChars: number): number {
  return labels.reduce((sum, label) => {
    const lines = wrapAxisLabel(label, maxChars).split('\n').length
    return sum + Math.max(0, lines - 1)
  }, 0)
}

function heatHeight(yLabels: string[], yChars = HEAT_AXIS_CHARS, xLabels?: string[], xChars?: number): number {
  const rows = Math.max(1, yLabels.length)
  const extraY = wrapExtraLines(yLabels, yChars)
  const extraX = xLabels && xChars != null ? Math.max(0, ...xLabels.map((label) => wrapAxisLabel(label, xChars).split('\n').length - 1), 0) : 0
  return Math.max(280, 88 + rows * 40 + extraY * 14 + extraX * 14)
}

function axisRotate(style: ChartStyle | undefined, fallback: number): number {
  return style?.layout?.xRotate ?? fallback
}

function axisFont(style: ChartStyle | undefined, fallback: number): number {
  return style?.layout?.axisFontSize ?? fallback
}

function valuesOnPoints(style: ChartStyle | undefined, fallback: boolean): boolean {
  const mode = style?.layout?.valueLabels
  if (mode === 'points') return true
  if (mode === 'axis') return false
  return fallback
}

function axisLineHeight(fontSize: number, fallback: number): number {
  return Math.max(fallback, Math.round(fontSize * 1.3))
}

function yWidth(style: ChartStyle | undefined, fallback: number): number {
  return style?.layout?.yLabelWidth ?? fallback
}

function yWrap(style: ChartStyle | undefined, fallback: number, pxPerChar: number): number {
  return wrapCharsForWidth(style?.layout?.yLabelWidth, fallback, pxPerChar)
}

function xWidth(style: ChartStyle | undefined): number | undefined {
  return style?.layout?.xLabelWidth
}

function wrapXLabels(labels: string[], style: ChartStyle | undefined): string[] {
  const width = xWidth(style)
  if (width == null) return labels
  const chars = wrapCharsForWidth(width, HEAT_AXIS_CHARS, 6.5)
  return labels.map((label) => wrapAxisLabel(label, chars))
}

function xLabelBox(style: ChartStyle | undefined, fontSize = 10) {
  const width = xWidth(style)
  if (width == null) return {}
  return { width, overflow: 'break' as const, lineHeight: axisLineHeight(fontSize, 13) }
}

export function buildChartOption(
  analysis: Analysis,
  table: SheetTable,
  style?: ChartStyle,
): EChartsCoreOption | null {
  const data = scopedTable(table, analysis.filter)
  switch (analysis.kind) {
    case 'bar-category':
      return barCategory(analysis.columns[0], data, style)
    case 'bar-multi':
      return barMulti(analysis.columns[0], data, style)
    case 'cooccurrence':
      return cooccurrence(analysis.columns[0], data, style)
    case 'histogram':
      return histogram(analysis.columns[0], data, style)
    case 'boxplot':
      return boxplot(analysis.columns[0], analysis.columns[1], data, style)
    case 'scatter':
      return scatter(analysis.columns[0], analysis.columns[1], data, style)
    case 'time-count':
      return timeCount(analysis.columns[0], data, style)
    case 'time-avg':
      return timeAvg(analysis.columns[0], analysis.columns[1], data, style)
    case 'time-share':
      return timeShare(analysis.columns[0], analysis.columns[1], data, style)
    case 'correlation':
      return correlation(analysis.columns, data, style)
    case 'crosstab':
      return crosstab(analysis.columns[0], analysis.columns[1], data, style)
    case 'completeness':
      return completeness(data, style)
  }
}

function seriesFill(style: ChartStyle | undefined, index: number, fallback: string): string {
  if (!style) return fallback
  return seriesColor(style.palette, index)
}

function barCategory(column: string | undefined, table: SheetTable, style?: ChartStyle): EChartsCoreOption | null {
  if (!column) return null
  const { shown, total } = rankCategory(column, table, { all: wantsAll(style) })
  if (shown.length === 0 || total === 0) return null
  const split = resolveSplit(column, table, style)
  if (split) return splitBars(column, shown, total, table, style, split, 'count')
  const c = chartInk(style)
  const mode = barLabelMode(style, 'both')
  const labels = shown.map((item) => item.value).reverse()
  const data = shown
    .map((item, index) => ({
      value: item.count,
      count: item.count,
      total,
      mark: item.value,
      itemStyle: { color: markFill(style, SERIES_MAIN, item.value, seriesFill(style, index, c.accent)) },
    }))
    .reverse()
  return horizontalBars(
    labels,
    data,
    c,
    (value) => `${formatNumber(Number(value), 0)} filas`,
    (value) => formatBarLabel(Number(value), total, mode),
    undefined,
    style,
    mode !== 'none',
  )
}

function barMulti(column: string | undefined, table: SheetTable, style?: ChartStyle): EChartsCoreOption | null {
  if (!column) return null
  const total = table.rows.length
  if (total === 0) return null
  const shown = shownMulti(column, table, wantsAll(style))
  if (shown.length === 0) return null
  const split = resolveSplit(column, table, style)
  if (split) return splitBars(column, shown, total, table, style, split, 'rows')
  const c = chartInk(style)
  const mode = barLabelMode(style, 'percent')
  const labels = shown.map((item) => item.value).reverse()
  const data = shown
    .map((item, index) => ({
      value: (100 * item.count) / total,
      count: item.count,
      total,
      mark: item.value,
      itemStyle: { color: markFill(style, SERIES_MAIN, item.value, seriesFill(style, index, c.accent)) },
    }))
    .reverse()
  return horizontalBars(
    labels,
    data,
    c,
    (value) => formatPercent(Number(value)),
    (value) => formatPercent(Number(value)),
    { max: Math.max(...data.map((item) => item.value), 0) },
    style,
    mode !== 'none',
  )
}

function resolveSplit(
  axis: string,
  table: SheetTable,
  style: ChartStyle | undefined,
): { by: string; mode: SplitMode } | null {
  const by = style?.layout?.splitBy
  if (!by || by === axis || !columnByName(table, by)) return null
  return { by, mode: style?.layout?.splitMode ?? 'stack' }
}

function legendFont(style: ChartStyle | undefined) {
  const size = style?.layout?.legendSize
  return typeof size === 'number' && Number.isFinite(size) ? Math.min(32, Math.max(8, size)) : 11
}

function splitLegend(style: ChartStyle | undefined, seriesKeys: string[], ink: string) {
  const orient = style?.layout?.legendOrient === 'vertical' ? 'vertical' : 'horizontal'
  const x = style?.layout?.legendX
  const y = style?.layout?.legendY
  const placed = typeof x === 'number' && Number.isFinite(x) && typeof y === 'number' && Number.isFinite(y)
  const fontSize = legendFont(style)
  const scale = fontSize / 11
  const swatch = Math.max(8, Math.round(10 * scale))
  return {
    type: 'scroll' as const,
    orient,
    ...(placed
      ? { left: `${x}%`, top: `${y}%`, right: 'auto' as const, bottom: 'auto' as const }
      : orient === 'vertical'
        ? { left: 'auto' as const, right: 8, top: 0, bottom: 'auto' as const }
        : { left: 'center' as const, right: 'auto' as const, top: 0, bottom: 'auto' as const }),
    selectedMode: false as const,
    triggerEvent: true,
    data: seriesKeys,
    itemWidth: swatch,
    itemHeight: swatch,
    itemGap: Math.max(6, Math.round(8 * scale)),
    textStyle: { color: ink, fontSize },
  }
}

function splitGridTop(style: ChartStyle | undefined) {
  const y = style?.layout?.legendY
  if (typeof y === 'number' && y > 8) return 12
  if (style?.layout?.legendOrient === 'vertical' && typeof y !== 'number') return 16
  return Math.round(14 + legendFont(style) * 2)
}

function splitBars(
  axis: string,
  shown: { value: string; count: number }[],
  grandTotal: number,
  table: SheetTable,
  style: ChartStyle | undefined,
  split: { by: string; mode: SplitMode },
  unit: 'count' | 'rows',
): EChartsCoreOption | null {
  const cross = crossCounts(table, axis, split.by)
  const ranked = rankKeys(cross.colTot, wantsAll(style) ? SHOW_ALL_LIMIT : SPLIT_SERIES_LIMIT).shown
  const seriesKeys = labelsAreNumeric(ranked) ? [...ranked].sort(compareNumericLabel) : ranked
  if (seriesKeys.length === 0) return null
  const c = chartInk(style)
  const labels = shown.map((item) => item.value).reverse()
  const last = seriesKeys.length - 1
  const share = split.mode === 'share'
  const grouped = split.mode === 'group'
  const rowN = table.rows.length || 1
  const mode = barLabelMode(style, unit === 'rows' ? 'percent' : 'both')
  const inside = Boolean(style?.layout?.segmentLabels)
  const showEnd = !grouped && !share && mode !== 'none'
  const series = seriesKeys.map((key, index) => {
    const fill = markFill(style, key, SCATTER_MARK, seriesFill(style, index, c.accent))
    const endHere = showEnd && !inside && index === last
    return {
    type: 'bar' as const,
    name: key,
    stack: grouped ? undefined : 'split',
    silent: false,
    barMaxWidth: grouped ? 10 : 18,
    itemStyle: { color: fill },
    data: labels.map((name) => {
      const count = cross.counts.get(name)?.get(key) ?? 0
      const visibleTotal = seriesKeys.reduce((sum, seriesKey) => sum + (cross.counts.get(name)?.get(seriesKey) ?? 0), 0)
      const value = share
        ? visibleTotal === 0
          ? 0
          : (100 * count) / visibleTotal
        : unit === 'rows'
          ? (100 * count) / rowN
          : count
      return {
        value,
        mark: name,
        swatch: key,
        count,
        rowTotal: visibleTotal,
        itemStyle: { color: fill },
      }
    }),
    label: inside
      ? {
          show: true,
          position: 'inside' as const,
          align: 'center' as const,
          verticalAlign: 'middle' as const,
          distance: 0,
          color: '#fff',
          fontSize: 10,
          textBorderColor: 'rgba(28,25,23,0.4)',
          textBorderWidth: 2,
          formatter: (params: { data?: { count?: number } }) => {
            const n = Number(params.data?.count ?? 0)
            return n > 0 ? formatNumber(n, 0) : ''
          },
        }
      : {
          show: endHere,
          position: 'right' as const,
          ...barEndText(style, c.ink),
          formatter: (params: { data?: { rowTotal?: number } }) =>
            formatBarLabel(Number(params.data?.rowTotal ?? 0), unit === 'rows' ? rowN : grandTotal, mode),
        },
    labelLayout: inside ? pinInsideLabel : endHere ? pinLabelY : undefined,
  }
  })
  if (inside && showEnd) {
    series.push({
      type: 'bar' as const,
      name: '',
      stack: 'split',
      silent: true,
      barMaxWidth: 18,
      itemStyle: { color: 'transparent' },
      data: labels.map((name) => {
        const visibleTotal = seriesKeys.reduce((sum, seriesKey) => sum + (cross.counts.get(name)?.get(seriesKey) ?? 0), 0)
        return {
          value: 0,
          mark: name,
          swatch: '',
          count: 0,
          rowTotal: visibleTotal,
          itemStyle: { color: 'transparent' },
        }
      }),
      label: {
        show: true,
        position: 'right' as const,
        ...barEndText(style, c.ink),
        formatter: (params: { data?: { rowTotal?: number } }) =>
          formatBarLabel(Number(params.data?.rowTotal ?? 0), unit === 'rows' ? rowN : grandTotal, mode),
      },
      labelLayout: pinLabelY,
    })
  }
  const width = yWidth(style, BAR_Y_WIDTH)
  const chars = yWrap(style, AXIS_LABEL_CHARS, 8)
  const fontSize = axisFont(style, 12)
  return {
    ...baseGrid({ left: 8, right: barEndMargin(88, style), top: splitGridTop(style), bottom: 8 }, style),
    legend: splitLegend(style, seriesKeys, c.ink),
    tooltip: tooltip(c, (params) => {
      const point = Array.isArray(params) ? params[0] : params
      const row = point as {
        name?: string
        seriesName?: string
        data?: { count?: number; rowTotal?: number; value?: number }
      }
      const name = String(row?.name ?? '').replace(/\n/g, ' ')
      const seriesName = String(row?.seriesName ?? '')
      const count = Number(row?.data?.count ?? 0)
      const barTotal = Number(row?.data?.rowTotal ?? 0)
      if (share) return `${name}<br/>${seriesName}: ${formatPercent(Number(row?.data?.value ?? 0))}`
      if (unit === 'rows') return `${name}<br/>${seriesName}: ${formatPercent((100 * count) / rowN)}`
      const piece = barTotal === 0 ? formatNumber(count, 0) : `${formatNumber(count, 0)} (${formatPercent((100 * count) / barTotal)})`
      return `${name}<br/>${seriesName}: ${piece}`
    }),
    xAxis: {
      type: 'value',
      min: 0,
      max: share
        ? 100
        : unit === 'rows'
          ? Math.max(
              ...labels.map((name) =>
                (100 *
                  seriesKeys.reduce((sum, key) => sum + (cross.counts.get(name)?.get(key) ?? 0), 0)) /
                rowN,
              ),
              0,
            )
          : undefined,
      axisLabel: { show: false },
      splitLine: { show: false },
      axisTick: { show: false },
      axisLine: { show: false },
    },
    yAxis: {
      type: 'category',
      data: labels.map((label) => wrapAxisLabel(label, chars)),
      axisLabel: {
        color: c.ink,
        fontSize,
        lineHeight: axisLineHeight(fontSize, 16),
        width,
        overflow: 'break',
        interval: 0,
      },
      axisLine: { lineStyle: { color: c.line } },
      splitLine: { show: false },
    },
    series,
  }
}

function shownMulti(column: string, table: SheetTable, all = false) {
  const ranked = rankMulti(column, table)
  if (all || ranked.length <= CATEGORY_FULL_LIMIT) return ranked
  return ranked.slice(0, CATEGORY_HEAD_WHEN_MANY)
}

function cooccurrence(column: string | undefined, table: SheetTable, style?: ChartStyle): EChartsCoreOption | null {
  if (!column) return null
  const options = shownMulti(column, table, wantsAll(style)).map((item) => item.value)
  if (options.length < 2) return null
  const sets: string[][] = []
  for (const row of table.rows) {
    const tokens = [...new Set(splitMulti(row[column]))]
    if (tokens.length === 0) continue
    sets.push(tokens)
  }
  const index = new Map(options.map((name, i) => [name, i]))
  const matrix = options.map(() => options.map(() => 0))
  for (const tokens of sets) {
    const present = tokens.filter((token) => index.has(token))
    for (let i = 0; i < present.length; i += 1) {
      for (let j = i; j < present.length; j += 1) {
        const a = index.get(present[i] ?? '')
        const b = index.get(present[j] ?? '')
        if (a == null || b == null) continue
        const rowA = matrix[a]
        const rowB = matrix[b]
        if (rowA) rowA[b] = (rowA[b] ?? 0) + 1
        if (a !== b && rowB) rowB[a] = (rowB[a] ?? 0) + 1
      }
    }
  }
  const data: [number, number, number][] = []
  let max = 0
  for (let i = 0; i < options.length; i += 1) {
    for (let j = 0; j < options.length; j += 1) {
      const value = matrix[i]?.[j] ?? 0
      data.push([j, i, value])
      if (value > max) max = value
    }
  }
  return heatOption(options, options, data, max, (value) => `${formatNumber(Number(value), 0)} filas`, style, false, true)
}

function histogram(column: string | undefined, table: SheetTable, style?: ChartStyle): EChartsCoreOption | null {
  if (!column) return null
  const values = numericColumn(table, column)
  if (values.length === 0) return null
  const { labels, counts } = histogramBins(values)
  const c = chartInk(style)
  const sorted = [...values].sort((a, b) => a - b)
  const median = quantile(sorted, 0.5)
  const min = Math.min(...values)
  const max = Math.max(...values)
  const bins = labels.length
  const width = bins > 0 && max !== min ? (max - min) / bins : 1
  let medianBin = 0
  if (max !== min) {
    medianBin = Math.floor((median - min) / width)
    if (medianBin >= bins) medianBin = bins - 1
    if (medianBin < 0) medianBin = 0
  }
  const medianLabel = labels[medianBin] ?? labels[0]
  const bars = labels.map((label, index) => ({
    value: counts[index] ?? 0,
    mark: label,
    itemStyle: { color: markFill(style, SERIES_MAIN, label, seriesFill(style, index, c.accent)) },
  }))
  const onPoints = valuesOnPoints(style, true)
  return {
    ...baseGrid({ top: onPoints ? 36 : 12 }, style),
    tooltip: tooltip(c, (params) => {
      const point = Array.isArray(params) ? params[0] : params
      return `${point?.name}<br/>${formatNumber(Number(point?.value), 0)} filas`
    }),
    xAxis: {
      type: 'category',
      data: labels,
      axisLabel: {
        color: c.muted,
        fontSize: axisFont(style, 10),
        rotate: axisRotate(style, 30),
        ...xLabelBox(style, axisFont(style, 10)),
      },
      axisLine: { lineStyle: { color: c.line } },
      splitLine: { show: false },
    },
    yAxis: {
      type: 'value',
      min: 0,
      axisLabel: onPoints ? { show: false } : { color: c.muted, fontSize: axisFont(style, 11) },
      splitLine: { show: false },
      axisLine: onPoints ? { show: false } : { lineStyle: { color: c.line } },
      axisTick: { show: false },
    },
    series: [
      {
        type: 'bar',
        name: SERIES_MAIN,
        data: bars,
        itemStyle: { color: c.accent },
        barMaxWidth: 28,
        label: {
          show: onPoints,
          position: 'top',
          color: c.ink,
          fontSize: axisFont(style, 11),
          formatter: (params: { value?: unknown }) => formatNumber(Number(params.value), 0),
        },
        markLine: {
          silent: true,
          symbol: 'none',
          label: {
            formatter: 'mediana',
            color: c.accent,
            fontSize: 11,
            position: 'end',
          },
          lineStyle: { color: c.accent, width: 1.5, type: 'solid' },
          data: medianLabel ? [{ xAxis: medianLabel }] : [],
        },
      },
    ],
  }
}

function boxplot(
  numCol: string | undefined,
  catCol: string | undefined,
  table: SheetTable,
  style?: ChartStyle,
): EChartsCoreOption | null {
  if (!numCol || !catCol) return null
  const groups = new Map<string, number[]>()
  for (const row of table.rows) {
    const n = parseNumber(row[numCol])
    if (n == null || isEmpty(row[catCol])) continue
    const key = String(row[catCol])
    const list = groups.get(key) ?? []
    list.push(n)
    groups.set(key, list)
  }
  const items: { label: string; box: [number, number, number, number, number] }[] = []
  for (const [label, values] of groups) {
    const box = boxSummary(values)
    if (!box) continue
    items.push({ label, box })
  }
  if (items.length === 0) return null
  const names = items.map((item) => item.label)
  if (labelsAreNumeric(names)) {
    items.sort((a, b) => compareNumericLabel(a.label, b.label))
  } else {
    items.sort((a, b) => b.box[2] - a.box[2] || a.label.localeCompare(b.label, 'es'))
  }
  const labels = items.map((item) => item.label)
  const c = chartInk(style)
  const data = items.map((item, index) => {
    const tone = seriesFill(style, index, c.accent)
    const fill = markFill(style, SERIES_MAIN, item.label, style ? tone : c.accentPale)
    const border = markFill(style, SERIES_MAIN, item.label, tone)
    return {
      value: item.box,
      mark: item.label,
      itemStyle: { color: fill, borderColor: border },
    }
  })
  return {
    ...baseGrid({ bottom: 48 }, style),
    tooltip: tooltip(c, (params) => {
      const point = Array.isArray(params) ? params[0] : params
      const values = point?.value as number[] | undefined
      if (!values) return ''
      return [
        point?.name,
        `mín ${formatNumber(values[1] ?? 0)}`,
        `Q1 ${formatNumber(values[2] ?? 0)}`,
        `mediana ${formatNumber(values[3] ?? 0)}`,
        `Q3 ${formatNumber(values[4] ?? 0)}`,
        `máx ${formatNumber(values[5] ?? 0)}`,
      ].join('<br/>')
    }),
    xAxis: {
      type: 'category',
      data: wrapXLabels(labels, style),
      axisLabel: {
        color: c.muted,
        fontSize: axisFont(style, 11),
        rotate: axisRotate(style, labels.length > 5 ? 30 : 0),
        ...xLabelBox(style, axisFont(style, 11)),
      },
      axisLine: { lineStyle: { color: c.line } },
      splitLine: { show: false },
    },
    yAxis: {
      type: 'value',
      scale: true,
      axisLabel: { color: c.muted, fontSize: axisFont(style, 11) },
      splitLine: { show: false },
    },
    series: [{ type: 'boxplot', name: SERIES_MAIN, data, itemStyle: { color: c.accentPale, borderColor: c.accent } }],
  }
}

function scatter(
  xCol: string | undefined,
  yCol: string | undefined,
  table: SheetTable,
  style?: ChartStyle,
): EChartsCoreOption | null {
  if (!xCol || !yCol) return null
  const points: [number, number][] = []
  for (const row of table.rows) {
    const x = parseNumber(row[xCol])
    const y = parseNumber(row[yCol])
    if (x == null || y == null) continue
    points.push([x, y])
  }
  if (points.length === 0) return null
  const sampled =
    points.length > SCATTER_MAX
      ? points.filter((_, index) => index % Math.ceil(points.length / SCATTER_MAX) === 0)
      : points
  const c = chartInk(style)
  const fill = markFill(style, SERIES_MAIN, SCATTER_MARK, seriesFill(style, 0, c.accent))
  return {
    ...baseGrid(undefined, style),
    tooltip: tooltip(c, (params) => {
      const point = Array.isArray(params) ? params[0] : params
      const value = point?.value as [number, number] | undefined
      if (!value) return ''
      return `${xCol}: ${formatNumber(value[0])}<br/>${yCol}: ${formatNumber(value[1])}`
    }),
    xAxis: {
      type: 'value',
      name: xCol,
      nameLocation: 'middle',
      nameGap: 24,
      nameTextStyle: { color: c.muted, fontSize: axisFont(style, 11) },
      axisLabel: { color: c.muted, fontSize: axisFont(style, 11) },
      splitLine: { show: false },
    },
    yAxis: {
      type: 'value',
      name: yCol,
      nameLocation: 'middle',
      nameGap: 36,
      nameTextStyle: { color: c.muted, fontSize: axisFont(style, 11) },
      axisLabel: { color: c.muted, fontSize: axisFont(style, 11) },
      splitLine: { show: false },
    },
    series: [
      {
        type: 'scatter',
        name: SERIES_MAIN,
        data: sampled.map((point) => ({ value: point, mark: SCATTER_MARK })),
        symbolSize: 8,
        itemStyle: { color: fill, opacity: 0.4 },
      },
    ],
  }
}

function timeCount(column: string | undefined, table: SheetTable, style?: ChartStyle): EChartsCoreOption | null {
  if (!column) return null
  const dates = dateColumn(table, column)
  return timeSeries(dates.map((date) => [date, 1] as const), (value) => formatNumber(Number(value), 0), style)
}

function timeAvg(
  dateCol: string | undefined,
  numCol: string | undefined,
  table: SheetTable,
  style?: ChartStyle,
): EChartsCoreOption | null {
  if (!dateCol || !numCol) return null
  const pairs: [Date, number][] = []
  for (const row of table.rows) {
    const date = parseDate(row[dateCol])
    const n = parseNumber(row[numCol])
    if (!date || n == null) continue
    pairs.push([date, n])
  }
  const { buckets, keys } = groupByPeriod(pairs)
  if (keys.length === 0) return null
  const values = keys.map((key) => {
    const nums = buckets.get(key)
    if (!nums || nums.length === 0) return null
    return nums.reduce((sum, value) => sum + value, 0) / nums.length
  })
  return lineOption(keys, values, (value) => (value == null ? 'sin filas' : formatNumber(Number(value))), style)
}

function timeSeries(
  pairs: readonly (readonly [Date, number])[],
  format: (value: unknown) => string,
  style?: ChartStyle,
): EChartsCoreOption | null {
  const { buckets, keys } = groupByPeriod(pairs.map(([date, value]) => [date, value] as [Date, number]))
  if (keys.length === 0) return null
  const values = keys.map((key) => {
    const nums = buckets.get(key)
    if (!nums || nums.length === 0) return 0
    return nums.reduce((sum, value) => sum + value, 0)
  })
  return lineOption(keys, values, format, style)
}

function correlation(columns: string[], table: SheetTable, style?: ChartStyle): EChartsCoreOption | null {
  const names = columns.slice(0, wantsAll(style) ? SHOW_ALL_LIMIT : 8)
  if (names.length < 3) return null
  const data: [number, number, number][] = []
  for (let i = 0; i < names.length; i += 1) {
    for (let j = 0; j < names.length; j += 1) {
      const alignedX: number[] = []
      const alignedY: number[] = []
      const xi = names[i]
      const yj = names[j]
      if (!xi || !yj) continue
      for (const row of table.rows) {
        const x = parseNumber(row[xi])
        const y = parseNumber(row[yj])
        if (x == null || y == null) continue
        alignedX.push(x)
        alignedY.push(y)
      }
      const r = i === j ? 1 : pearson(alignedX, alignedY) ?? 0
      data.push([j, i, Number(r.toFixed(2))])
    }
  }
  return heatOption(names, names, data, 1, (value) => formatNumber(Number(value), 2), style, true)
}

function timeShare(
  dateCol: string | undefined,
  valueCol: string | undefined,
  table: SheetTable,
  style?: ChartStyle,
): EChartsCoreOption | null {
  if (!dateCol || !valueCol) return null
  const dates = dateColumn(table, dateCol)
  if (dates.length === 0) return null
  const { grain, keys } = groupByPeriod(dates.map((date) => [date, 1] as [Date, number]))
  const cross = crossCounts(table, dateCol, valueCol, grain)
  const values = rankKeys(cross.colTot, mapLimit(style))
  if (keys.length === 0 || values.shown.length === 0) return null
  const data: [number, number, number][] = []
  let max = 0
  values.shown.forEach((value, i) => {
    keys.forEach((period, j) => {
      const count = cross.counts.get(period)?.get(value) ?? 0
      data.push([j, i, count])
      if (count > max) max = count
    })
  })
  return heatOption(keys, values.shown, data, max, (value) => `${formatNumber(Number(value), 0)} filas`, style)
}

function crosstab(
  aCol: string | undefined,
  bCol: string | undefined,
  table: SheetTable,
  style?: ChartStyle,
): EChartsCoreOption | null {
  if (!aCol || !bCol) return null
  const cross = crossCounts(table, aCol, bCol)
  const axes = visibleCrossAxes(cross, mapLimit(style))
  if (axes.rows.length === 0 || axes.cols.length === 0) return null
  const data: [number, number, number][] = []
  let max = 0
  axes.rows.forEach((row, i) => {
    axes.cols.forEach((col, j) => {
      const value = cross.counts.get(row)?.get(col) ?? 0
      data.push([j, i, value])
      if (value > max) max = value
    })
  })
  return heatOption(axes.cols, axes.rows, data, max, (value) => `${formatNumber(Number(value), 0)} filas`, style)
}

function completeness(table: SheetTable, style?: ChartStyle): EChartsCoreOption | null {
  const items = table.columns
    .map((column) => [column.name, 100 * column.emptyRate] as const)
    .filter(([, rate]) => rate > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, wantsAll(style) ? SHOW_ALL_LIMIT : 12)
  if (items.length === 0) return null
  const labels = items.map(([label]) => label).reverse()
  const c = chartInk(style)
  const fallback = style ? c.accent : c.clay
  const data = items
    .map(([label, value], index) => ({
      value,
      mark: label,
      itemStyle: { color: markFill(style, SERIES_MAIN, label, seriesFill(style, index, fallback)) },
    }))
    .reverse()
  return horizontalBars(labels, data, c, (value) => formatPercent(Number(value)), undefined, { max: 100 }, style)
}

function numericColumn(table: SheetTable, column: string): number[] {
  const values: number[] = []
  for (const row of table.rows) {
    const n = parseNumber(row[column])
    if (n != null) values.push(n)
  }
  return values
}

function dateColumn(table: SheetTable, column: string): Date[] {
  const values: Date[] = []
  for (const row of table.rows) {
    const date = parseDate(row[column])
    if (date) values.push(date)
  }
  return values
}

function horizontalBars(
  labels: string[],
  data: { value: number; mark?: string; count?: number; total?: number; itemStyle: { color: string } }[],
  c: ChartInk,
  format: (value: unknown) => string,
  labelFormat: (value: unknown) => string = format,
  scale?: { max?: number },
  style?: ChartStyle,
  showLabel = true,
): EChartsCoreOption {
  const width = yWidth(style, BAR_Y_WIDTH)
  const chars = yWrap(style, AXIS_LABEL_CHARS, 8)
  const fontSize = axisFont(style, 12)
  const mode = barLabelMode(style, scale?.max === 100 ? 'percent' : 'both')
  return {
    ...baseGrid({ left: 8, right: showLabel ? barEndMargin(88, style) : 16, bottom: 8 }, style),
    tooltip: tooltip(c, (params) => {
      const point = Array.isArray(params) ? params[0] : params
      const name = String(point?.name ?? '').replace(/\n/g, ' ')
      return `${name}<br/>${format(point?.value)}`
    }),
    xAxis: {
      type: 'value',
      min: 0,
      max: scale?.max,
      axisLabel: { show: false },
      splitLine: { show: false },
      axisTick: { show: false },
      axisLine: { show: false },
    },
    yAxis: {
      type: 'category',
      data: labels.map((label) => wrapAxisLabel(label, chars)),
      axisLabel: {
        color: c.ink,
        fontSize,
        lineHeight: axisLineHeight(fontSize, 16),
        width,
        overflow: 'break',
        interval: 0,
      },
      axisLine: { lineStyle: { color: c.line } },
      splitLine: { show: false },
    },
    series: [
      {
        type: 'bar',
        name: SERIES_MAIN,
        data,
        barMaxWidth: 18,
        label: {
          show: showLabel,
          position: 'right',
          ...barEndText(style, c.ink),
          formatter: (params: { value?: unknown; data?: { count?: number; total?: number } }) => {
            const count = params.data?.count
            const total = params.data?.total
            if (typeof count === 'number' && typeof total === 'number') return formatBarLabel(count, total, mode)
            return labelFormat(params.value)
          },
        },
        labelLayout: pinLabelY,
      },
    ],
  }
}

function lineOption(
  labels: string[],
  values: Array<number | null>,
  format: (value: unknown) => string,
  style?: ChartStyle,
): EChartsCoreOption {
  const c = chartInk(style)
  const onPoints = valuesOnPoints(style, false)
  return {
    ...baseGrid({ top: onPoints ? 28 : 12 }, style),
    tooltip: tooltip(c, (params) => {
      const point = Array.isArray(params) ? params[0] : params
      return `${point?.name}<br/>${format(point?.value)}`
    }),
    xAxis: {
      type: 'category',
      data: labels,
      axisLabel: {
        color: c.muted,
        fontSize: axisFont(style, 10),
        rotate: axisRotate(style, labels.length > 8 ? 30 : 0),
        ...xLabelBox(style, axisFont(style, 10)),
      },
      axisLine: { lineStyle: { color: c.line } },
      splitLine: { show: false },
    },
    yAxis: {
      type: 'value',
      scale: true,
      axisLabel: onPoints ? { show: false } : { color: c.muted, fontSize: axisFont(style, 11) },
      splitLine: { show: false },
      axisTick: onPoints ? { show: false } : undefined,
    },
    series: [
      {
        type: 'line',
        name: SERIES_MAIN,
        data: labels.map((label, index) => ({
          value: values[index],
          mark: label,
          itemStyle: { color: markFill(style, SERIES_MAIN, label, seriesFill(style, index, c.accent)) },
        })),
        connectNulls: false,
        symbol: 'circle',
        symbolSize: 6,
        itemStyle: { color: c.accent },
        lineStyle: { color: c.accent, width: 2 },
        label: {
          show: onPoints,
          position: 'top',
          color: c.ink,
          fontSize: axisFont(style, 11),
          formatter: (params: { value?: unknown }) => (params.value == null ? '' : format(params.value)),
        },
      },
    ],
  }
}

function heatOption(
  xLabels: string[],
  yLabels: string[],
  data: [number, number, number][],
  max: number,
  format: (value: unknown) => string,
  style?: ChartStyle,
  diverging = false,
  blankDiagonal = false,
): EChartsCoreOption {
  const c = chartInk(style)
  const chars = yWrap(style, HEAT_AXIS_CHARS, 6.5)
  const width = yWidth(style, HEAT_Y_WIDTH)
  const fontSize = axisFont(style, 10)
  const pairMax = blankDiagonal
    ? Math.max(1, ...data.filter(([x, y]) => x !== y).map(([, , value]) => value))
    : max
  const ceiling = Math.max(pairMax, 1)
  return {
    ...baseGrid({ left: 0, bottom: 4, right: 8, top: 8 }, style),
    tooltip: tooltip(c, (params) => {
      const point = Array.isArray(params) ? params[0] : params
      const value = point?.value as [number, number, number] | undefined
      if (!value) return ''
      if (blankDiagonal && value[0] === value[1]) {
        return `${yLabels[value[1]]}<br/>${format(value[2])} (solo esa opción)`
      }
      return `${yLabels[value[1]]} · ${xLabels[value[0]]}<br/>${format(value[2])}`
    }),
    xAxis: {
      type: 'category',
      data: wrapXLabels(xLabels, style),
      axisLabel: {
        color: c.muted,
        fontSize,
        lineHeight: axisLineHeight(fontSize, 13),
        interval: 0,
        hideOverlap: false,
        rotate: axisRotate(style, 45),
        ...xLabelBox(style, fontSize),
      },
      splitArea: { show: false },
      splitLine: { show: false },
    },
    yAxis: {
      type: 'category',
      data: yLabels.map((label) => wrapAxisLabel(label, chars)),
      axisLabel: {
        color: c.muted,
        fontSize,
        lineHeight: axisLineHeight(fontSize, 13),
        width,
        interval: 0,
        hideOverlap: false,
        overflow: 'break',
      },
      splitArea: { show: false },
      splitLine: { show: false },
    },
    visualMap: {
      show: false,
      min: diverging ? -1 : 0,
      max: diverging ? 1 : ceiling,
      inRange: { color: diverging ? c.diverge : c.heat },
    },
    series: [
      {
        type: 'heatmap',
        data: data.map(([x, y, value]) => {
          const diagonal = blankDiagonal && x === y
          return {
            value: [x, y, value],
            visualMap: diagonal ? false : undefined,
            itemStyle: diagonal ? { color: c.card, borderColor: c.line, borderWidth: 1 } : undefined,
            label: {
              show: !diagonal,
              color:
                (!diverging && value > ceiling * 0.55) || (diverging && Math.abs(value) > 0.45)
                  ? c.card
                  : c.ink,
            },
          }
        }),
        itemStyle: { borderColor: c.card, borderWidth: 1 },
        label: {
          show: true,
          fontSize: xLabels.length > 12 ? 9 : 11,
          formatter: (params: { value?: [number, number, number] }) => {
            const raw = params.value?.[2]
            const x = params.value?.[0]
            const y = params.value?.[1]
            if (blankDiagonal && x === y) return ''
            if (raw == null || (!diverging && raw === 0)) return ''
            return diverging ? formatNumber(raw, 2) : formatNumber(raw, 0)
          },
        },
      },
    ],
  }
}

function baseGrid(padding?: { left?: number; right?: number; top?: number; bottom?: number }, style?: ChartStyle) {
  return {
    animation: false,
    backgroundColor: 'transparent',
    grid: {
      left: padding?.left ?? 12,
      right: padding?.right ?? 16,
      top: padding?.top ?? 12,
      bottom: padding?.bottom ?? 12,
      containLabel: true,
    },
    textStyle: { fontFamily: style?.fontFamily ?? SYSTEM_FONT },
  }
}

function tooltip(c: ChartInk, formatter: (params: unknown) => string) {
  return {
    trigger: 'item' as const,
    backgroundColor: c.card,
    borderColor: c.line,
    textStyle: { color: c.ink, fontSize: 12 },
    formatter,
  }
}
