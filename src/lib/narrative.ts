import { rankCategory, rankMulti } from './facts.ts'
import { formatNumber, formatPercent, isEmpty, parseDate, parseNumber, splitMulti } from './parse.ts'
import { groupByPeriod, type Grain } from './periods.ts'
import {
  bestResidual,
  crossCounts,
  rankKeys,
  relevantPartners,
  scopedTable,
  visibleCrossAxes,
  type CrossCounts,
} from './rows.ts'
import { boxSummary, histogramBins, mean, pearson, quantile, spearman } from './stats.ts'
import type { Analysis, SheetTable } from './types.ts'

export type Narrative = { text: string }

export function buildNarrative(analysis: Analysis, table: SheetTable): Narrative {
  const data = scopedTable(table, analysis.filter)
  const core = coreNarrative(analysis, data)
  if (!analysis.filter || !core.text) return core
  return say(`En ${analysis.filter.column} = ${analysis.filter.value}. ${core.text}`)
}

function coreNarrative(analysis: Analysis, table: SheetTable): Narrative {
  switch (analysis.kind) {
    case 'bar-category':
      return narrativeCategory(analysis.columns[0], table)
    case 'bar-multi':
      return narrativeMulti(analysis.columns[0], table)
    case 'cooccurrence':
      return narrativeCooccurrence(analysis.columns[0], table)
    case 'histogram':
      return narrativeHistogram(analysis.columns[0], table)
    case 'boxplot':
      return narrativeBoxplot(analysis.columns[0], analysis.columns[1], table)
    case 'scatter':
      return narrativeScatter(analysis.columns[0], analysis.columns[1], table)
    case 'time-count':
      return narrativeTimeCount(analysis.columns[0], table)
    case 'time-avg':
      return narrativeTimeAvg(analysis.columns[0], analysis.columns[1], table)
    case 'time-share':
      return narrativeTimeShare(analysis.columns[0], analysis.columns[1], table)
    case 'correlation':
      return narrativeCorrelation(analysis.columns, table)
    case 'crosstab':
      return narrativeCrosstab(analysis.columns[0], analysis.columns[1], table)
    case 'completeness':
      return narrativeCompleteness(table)
  }
}

function narrativeCategory(column: string | undefined, table: SheetTable): Narrative {
  if (!column) return emptyText()
  const { ranked, total } = rankCategory(column, table)
  const top = ranked[0]
  if (!top || total === 0) return emptyText()
  const share = (100 * top.count) / total
  const even = 100 / ranked.length
  const vsEven = vsEvenShare(share, even, ranked.length, 'category')
  const second = ranked[1]
  const vsNext = second
    ? ` Le sigue ${second.value} (${formatNumber(second.count, 0)}, ${formatPercent((100 * second.count) / total)}).`
    : ''
  const rare = ranked.filter((item) => item.count <= 3).length
  const tail =
    rare > 0
      ? ` ${formatNumber(rare, 0)} de ${formatNumber(ranked.length, 0)} valores aparecen 3 veces o menos.`
      : ''
  return say(
    `${top.value} reúne ${formatNumber(top.count, 0)} de ${formatNumber(total, 0)} (${formatPercent(share)}).${vsEven}${vsNext}${tail}`,
  )
}

function narrativeMulti(column: string | undefined, table: SheetTable): Narrative {
  if (!column) return emptyText()
  const ranked = rankMulti(column, table)
  const top = ranked[0]
  const total = table.rows.length
  if (!top || total === 0) return emptyText()
  const share = (100 * top.count) / total
  const even = 100 / ranked.length
  const vsEven = vsEvenShare(share, even, ranked.length, 'multi')
  const second = ranked[1]
  const vsNext = second
    ? ` Le sigue ${second.value} (${formatPercent((100 * second.count) / total)}).`
    : ''
  const rare = ranked.filter((item) => item.count <= 3).length
  const tail =
    rare > 0
      ? ` ${formatNumber(rare, 0)} de ${formatNumber(ranked.length, 0)} opciones aparecen en 3 filas o menos.`
      : ''
  const covered = ranked.reduce((sum, item) => sum + item.count, 0)
  const overlap = covered > total ? ' La suma de porcentajes supera 100: una fila entra en más de una opción.' : ''
  return say(
    `${top.value} aparece en ${formatPercent(share)} de las filas.${vsEven}${vsNext}${tail}${overlap}`,
  )
}

function narrativeCooccurrence(column: string | undefined, table: SheetTable): Narrative {
  if (!column) return emptyText()
  const optionCounts = new Map<string, number>()
  const pairCounts = new Map<string, number>()
  let n = 0
  for (const row of table.rows) {
    const tokens = [...new Set(splitMulti(row[column]))].sort((a, b) => a.localeCompare(b, 'es'))
    if (tokens.length === 0) continue
    n += 1
    for (const token of tokens) optionCounts.set(token, (optionCounts.get(token) ?? 0) + 1)
    for (let i = 0; i < tokens.length; i += 1) {
      for (let j = i + 1; j < tokens.length; j += 1) {
        const key = `${tokens[i]}||${tokens[j]}`
        pairCounts.set(key, (pairCounts.get(key) ?? 0) + 1)
      }
    }
  }
  let best: { a: string; b: string; obs: number; expected: number } | null = null
  for (const [key, obs] of pairCounts) {
    const [a, b] = key.split('||')
    if (!a || !b || n === 0) continue
    const expected = ((optionCounts.get(a) ?? 0) * (optionCounts.get(b) ?? 0)) / n
    if (!best || obs > best.obs) best = { a, b, obs, expected }
  }
  if (!best) return emptyText()
  const gap = best.obs - best.expected
  const vsExpected =
    Math.abs(gap) < 0.5
      ? `cerca de las ${formatNumber(best.expected, 1)} que cabrían si cada opción se combinara al azar`
      : `${gap > 0 ? 'más' : 'menos'} que las ${formatNumber(best.expected, 1)} que cabrían si cada opción se combinara al azar`
  return say(
    `${best.a} y ${best.b} coinciden en ${formatNumber(best.obs, 0)} filas, ${vsExpected}.`,
  )
}

function narrativeHistogram(column: string | undefined, table: SheetTable): Narrative {
  if (!column) return emptyText()
  const values: number[] = []
  for (const row of table.rows) {
    const n = parseNumber(row[column])
    if (n != null) values.push(n)
  }
  if (values.length === 0) return emptyText()
  const sorted = [...values].sort((a, b) => a - b)
  const median = quantile(sorted, 0.5)
  const average = mean(values)
  const q1 = quantile(sorted, 0.25)
  const q3 = quantile(sorted, 0.75)
  const iqr = q3 - q1
  const { labels, counts } = histogramBins(values)
  let peak = 0
  let peakLabel = labels[0] ?? ''
  counts.forEach((count, index) => {
    if (count > peak) {
      peak = count
      peakLabel = labels[index] ?? peakLabel
    }
  })
  const gap = average - median
  const stretched =
    iqr > 0 && Math.abs(gap) > 0.2 * iqr
      ? gap > 0
        ? ' La media queda por encima de la mediana: unos valores altos estiran el lote.'
        : ' La media queda por debajo de la mediana: unos valores bajos estiran el lote.'
      : ''
  return say(
    `La mediana de ${column} es ${formatNumber(median)} y la media ${formatNumber(average)}. La mitad central va de ${formatNumber(q1)} a ${formatNumber(q3)} (IQR ${formatNumber(iqr)}).${stretched} El tramo más poblado es ${peakLabel} (${formatNumber(peak, 0)} de ${formatNumber(values.length, 0)} valores).`,
  )
}

function narrativeBoxplot(numCol: string | undefined, catCol: string | undefined, table: SheetTable): Narrative {
  if (!numCol || !catCol) return emptyText()
  const groups = new Map<string, number[]>()
  for (const row of table.rows) {
    const n = parseNumber(row[numCol])
    if (n == null || isEmpty(row[catCol])) continue
    const key = String(row[catCol])
    const list = groups.get(key) ?? []
    list.push(n)
    groups.set(key, list)
  }
  const items: { label: string; median: number; q1: number; q3: number }[] = []
  for (const [label, values] of groups) {
    const box = boxSummary(values)
    if (!box) continue
    items.push({ label, median: box[2], q1: box[1], q3: box[3] })
  }
  if (items.length === 0) return emptyText()
  items.sort((a, b) => b.median - a.median)
  const high = items[0]
  const low = items[items.length - 1]
  if (!high || !low) return emptyText()
  if (items.length === 1) {
    return say(`La mediana de ${numCol} en ${high.label} es ${formatNumber(high.median)}.`)
  }
  const overlap = high.q1 <= low.q3 && low.q1 <= high.q3
  const span =
    high.label === low.label
      ? `Las medianas de ${numCol} coinciden en ${formatNumber(high.median)}.`
      : `La mediana de ${numCol} en ${high.label} (${formatNumber(high.median)}) queda por encima de ${low.label} (${formatNumber(low.median)}).`
  const middle = overlap
    ? ' Los tramos centrales se solapan.'
    : ' Los tramos centrales no se solapan.'
  return say(`${span}${middle}`)
}

function narrativeScatter(xCol: string | undefined, yCol: string | undefined, table: SheetTable): Narrative {
  if (!xCol || !yCol) return emptyText()
  const xs: number[] = []
  const ys: number[] = []
  for (const row of table.rows) {
    const x = parseNumber(row[xCol])
    const y = parseNumber(row[yCol])
    if (x == null || y == null) continue
    xs.push(x)
    ys.push(y)
  }
  const r = pearson(xs, ys)
  if (r == null) return emptyText()
  const tone = Math.abs(r) < 0.2 ? 'casi no se mueven juntas' : r > 0 ? 'suben juntas' : 'cuando una sube, la otra baja'
  return say(
    `${xCol} y ${yCol} ${tone} (Pearson ${formatNumber(r, 2)}), con ${formatNumber(xs.length, 0)} filas.${overlapNote(xs, ys)}${rankNote(xs, ys, r)}`,
  )
}

function narrativeTimeCount(column: string | undefined, table: SheetTable): Narrative {
  if (!column) return emptyText()
  const { grain, series } = timeCounts(column, table)
  if (series.length === 0) return emptyText()
  const first = series[0]
  const last = series[series.length - 1]
  if (!first || !last) return emptyText()
  const trend = endToEndTrend(first.value, last.value, 0.25)
  const peak = series.reduce((best, item) => (item.value > best.value ? item : best))
  const peakPlace = peakPosition(series, peak.label)
  const empty = series.filter((item) => item.value === 0).length
  return say(
    `El conteo ${trend} entre ${first.label} (${formatNumber(first.value, 0)}) y ${last.label} (${formatNumber(last.value, 0)}). El mayor está ${peakPlace} (${peak.label}, ${formatNumber(peak.value, 0)}).${emptySpan(empty, grain)}`,
  )
}

function narrativeTimeAvg(dateCol: string | undefined, numCol: string | undefined, table: SheetTable): Narrative {
  if (!dateCol || !numCol) return emptyText()
  const pairs: [Date, number][] = []
  for (const row of table.rows) {
    const date = parseDate(row[dateCol])
    const n = parseNumber(row[numCol])
    if (!date || n == null) continue
    pairs.push([date, n])
  }
  const { grain, buckets, keys } = groupByPeriod(pairs)
  const grouped = keys
    .map((label) => {
      const values = buckets.get(label)
      if (!values || values.length === 0) return null
      return { label, value: values.reduce((sum, item) => sum + item, 0) / values.length }
    })
    .filter((item): item is { label: string; value: number } => item != null)
  if (grouped.length === 0) return emptyText()
  const first = grouped[0]
  const last = grouped[grouped.length - 1]
  if (!first || !last) return emptyText()
  const trend = endToEndTrend(first.value, last.value, 0.1)
  const peak = grouped.reduce((best, item) => (item.value > best.value ? item : best))
  const peakPlace = peakPosition(grouped, peak.label)
  const empty = keys.length - grouped.length
  const gap =
    empty > 0 ? `${emptySpan(empty, grain)} En esos periodos no hay promedio porque no hay filas.` : ''
  return say(
    `El promedio de ${numCol} ${trend} entre ${first.label} (${formatNumber(first.value)}) y ${last.label} (${formatNumber(last.value)}). El mayor está ${peakPlace} (${peak.label}, ${formatNumber(peak.value)}).${gap}`,
  )
}

function narrativeCorrelation(columns: string[], table: SheetTable): Narrative {
  const names = columns.slice(0, 8)
  let best: { a: string; b: string; r: number; xs: number[]; ys: number[] } | null = null
  for (let i = 0; i < names.length; i += 1) {
    for (let j = i + 1; j < names.length; j += 1) {
      const a = names[i]
      const b = names[j]
      if (!a || !b) continue
      const xs: number[] = []
      const ys: number[] = []
      for (const row of table.rows) {
        const x = parseNumber(row[a])
        const y = parseNumber(row[b])
        if (x == null || y == null) continue
        xs.push(x)
        ys.push(y)
      }
      const r = pearson(xs, ys)
      if (r == null) continue
      if (!best || Math.abs(r) > Math.abs(best.r)) best = { a, b, r, xs, ys }
    }
  }
  if (!best) return emptyText()
  const tone =
    Math.abs(best.r) < 0.2 ? 'casi no se mueven juntas' : best.r > 0 ? 'suben juntas' : 'cuando una sube, la otra baja'
  return say(
    `${best.a} y ${best.b} son el par más ligado: ${tone} (Pearson ${formatNumber(best.r, 2)}).${rankNote(best.xs, best.ys, best.r)}`,
  )
}

function narrativeTimeShare(dateCol: string | undefined, valueCol: string | undefined, table: SheetTable): Narrative {
  if (!dateCol || !valueCol) return emptyText()
  const pairs: [Date, number][] = []
  for (const row of table.rows) {
    const date = parseDate(row[dateCol])
    if (date) pairs.push([date, 1])
  }
  const { grain } = groupByPeriod(pairs)
  const cross = crossCounts(table, dateCol, valueCol, grain)
  const best = bestResidual(cross)
  if (!best) return emptyText()
  const trimmed = hiddenNote(rankKeys(cross.colTot).hidden.length)
  if (Math.abs(best.residual) < 0.5) {
    return say(
      `${best.b} en ${best.a} está cerca de lo esperable si la participación no cambiara con el tiempo (${formatNumber(best.obs, 0)} filas; esperado ${formatNumber(best.expected, 1)}).${trimmed}`,
    )
  }
  return say(
    `${best.b} en ${best.a} aparece ${best.residual > 0 ? 'más' : 'menos'} de lo esperable si la participación no cambiara con el tiempo: ${formatNumber(best.obs, 0)} filas frente a ${formatNumber(best.expected, 1)}.${trimmed}`,
  )
}

function narrativeCrosstab(aCol: string | undefined, bCol: string | undefined, table: SheetTable): Narrative {
  if (!aCol || !bCol) return emptyText()
  const cross = crossCounts(table, aCol, bCol)
  const best = bestResidual(cross)
  if (!best) return emptyText()
  const axes = visibleCrossAxes(cross)
  const trimmed = hiddenNote(axes.hiddenRows + axes.hiddenCols)
  const kept = evidenceNote(cross, aCol, bCol, axes)
  if (Math.abs(best.residual) < 0.5) {
    return say(
      `${best.a} × ${best.b} está cerca de lo esperable si ${aCol} y ${bCol} fueran independientes (${formatNumber(best.obs, 0)} filas; esperado ${formatNumber(best.expected, 1)}).${trimmed}${kept}`,
    )
  }
  return say(
    `${best.a} × ${best.b} aparece ${best.residual > 0 ? 'más' : 'menos'} de lo esperable si ${aCol} y ${bCol} fueran independientes: ${formatNumber(best.obs, 0)} filas frente a ${formatNumber(best.expected, 1)}.${trimmed}${kept}`,
  )
}

function evidenceNote(
  cross: CrossCounts,
  rowAxis: string,
  colAxis: string,
  axes: { rows: string[]; cols: string[] },
): string {
  const topRows = new Set(rankKeys(cross.rowTot).shown)
  const topCols = new Set(rankKeys(cross.colTot).shown)
  const notes: string[] = []
  for (const col of axes.cols) {
    if (axes.rows.some((row) => topRows.has(row) && (cross.counts.get(row)?.get(col) ?? 0) > 0)) continue
    const places = axes.rows
      .map((row) => ({ name: row, n: cross.counts.get(row)?.get(col) ?? 0 }))
      .filter((item) => item.n > 0)
    if (places.length === 0) continue
    notes.push(keptSentence(col, rowAxis, places))
  }
  for (const row of axes.rows) {
    if (axes.cols.some((col) => topCols.has(col) && (cross.counts.get(row)?.get(col) ?? 0) > 0)) continue
    const places = axes.cols
      .map((col) => ({ name: col, n: cross.counts.get(row)?.get(col) ?? 0 }))
      .filter((item) => item.n > 0)
    if (places.length === 0) continue
    notes.push(keptSentence(row, colAxis, places))
  }
  notes.push(...axisStandouts(cross, axes.cols, axes.rows, topCols, topRows, colAxis, 'col'))
  notes.push(...axisStandouts(cross, axes.rows, axes.cols, topRows, topCols, rowAxis, 'row'))
  return notes.length === 0 ? '' : ` ${notes.join(' ')}`
}

function axisStandouts(
  cross: CrossCounts,
  partners: string[],
  anchors: string[],
  topPartners: Set<string>,
  topAnchors: Set<string>,
  partnerAxis: string,
  partnerSide: 'row' | 'col',
): string[] {
  const notes: string[] = []
  for (const partner of partners) {
    if (topPartners.has(partner)) continue
    const seenOnTop = anchors.some((anchor) => topAnchors.has(anchor) && crossCell(cross, anchor, partner, partnerSide) > 0)
    if (!seenOnTop) continue
    const highlights = anchors.flatMap((anchor) => {
      const counts = new Map<string, number>()
      for (const key of partnersOf(cross, partnerSide)) {
        const n = crossCell(cross, anchor, key, partnerSide)
        if (n > 0) counts.set(key, n)
      }
      if (!relevantPartners(counts, topPartners).includes(partner)) return []
      const n = crossCell(cross, anchor, partner, partnerSide)
      if (n <= 0) return []
      return [`${anchor} (${formatNumber(n, 0)} ${n === 1 ? 'fila' : 'filas'})`]
    })
    if (highlights.length === 0) continue
    notes.push(`${partner} no está entre las ${partnerAxis} de mayor total; destaca en ${highlights.join(', ')}.`)
  }
  return notes
}

function partnersOf(cross: CrossCounts, partnerSide: 'row' | 'col'): string[] {
  return [...(partnerSide === 'col' ? cross.colTot.keys() : cross.rowTot.keys())]
}

function crossCell(cross: CrossCounts, anchor: string, partner: string, partnerSide: 'row' | 'col'): number {
  return partnerSide === 'col'
    ? (cross.counts.get(anchor)?.get(partner) ?? 0)
    : (cross.counts.get(partner)?.get(anchor) ?? 0)
}

function keptSentence(category: string, axisName: string, places: { name: string; n: number }[]): string {
  const list = places
    .map((item) => `${item.name} (${formatNumber(item.n, 0)} ${item.n === 1 ? 'fila' : 'filas'})`)
    .join(', ')
  return `${category} no entra por total de ${axisName}; sus filas están en ${list}.`
}

function hiddenNote(hidden: number): string {
  if (hidden <= 0) return ''
  return hidden === 1
    ? ' Queda fuera 1 valor de menor total.'
    : ` Quedan fuera ${formatNumber(hidden, 0)} valores de menor total.`
}

function narrativeCompleteness(table: SheetTable): Narrative {
  const items = table.columns
    .map((column) => ({ name: column.name, rate: column.emptyRate }))
    .filter((item) => item.rate > 0)
    .sort((a, b) => b.rate - a.rate)
  const top = items[0]
  if (!top) {
    return say('No hay celdas vacías en las columnas perfiladas.')
  }
  const next = items[1]
  const vsNext = next
    ? ` Le sigue ${next.name} (${formatPercent(100 * next.rate)}).`
    : ' El resto de columnas está completo.'
  return say(`${top.name} es la columna más incompleta: ${formatPercent(100 * top.rate)} de las filas sin dato.${vsNext}`)
}

function vsEvenShare(share: number, even: number, n: number, kind: 'category' | 'multi'): string {
  if (n < 2) return ''
  const evenText = formatPercent(even)
  const count = formatNumber(n, 0)
  const baseline =
    kind === 'multi'
      ? `Si las ${count} opciones aparecieran por igual, cada una estaría en el ${evenText} de las filas`
      : `Si las filas se repartieran por igual entre los ${count} valores, cada uno tendría el ${evenText}`
  const subject = kind === 'multi' ? 'esta opción' : 'este valor'
  const tone =
    share > even * 1.15
      ? `${subject} queda por encima`
      : share < even * 0.85
        ? `${subject} queda por debajo`
        : `${subject} queda cerca`
  return ` ${baseline}: ${tone}.`
}

function endToEndTrend(first: number, last: number, threshold: number): string {
  if (first === 0 && last === 0) return 'se mantiene en cero'
  if (first === 0) return last > 0 ? 'pasa de cero a un valor positivo' : 'se mantiene'
  const ratio = last / first
  if (ratio > 1 + threshold) return 'sube'
  if (ratio < 1 - threshold) return 'baja'
  return 'se mantiene'
}

function peakPosition(series: { label: string }[], peakLabel: string): string {
  const index = series.findIndex((item) => item.label === peakLabel)
  if (index <= 0) return 'al inicio'
  if (index >= series.length - 1) return 'al final'
  return 'en el medio del tramo'
}

function emptySpan(empty: number, grain: Grain): string {
  if (empty <= 0) return ''
  if (grain === 'month') {
    return empty === 1 ? ' Hay un mes sin filas.' : ` Hay ${formatNumber(empty, 0)} meses sin filas.`
  }
  if (grain === 'year') {
    return empty === 1 ? ' Hay un año sin filas.' : ` Hay ${formatNumber(empty, 0)} años sin filas.`
  }
  return empty === 1 ? ' Hay un día sin filas.' : ` Hay ${formatNumber(empty, 0)} días sin filas.`
}

function rankNote(xs: number[], ys: number[], pearsonR: number): string {
  const rho = spearman(xs, ys)
  if (rho == null || Math.abs(pearsonR - rho) <= 0.2) return ''
  return ` Pearson y Spearman (${formatNumber(rho, 2)}) no coinciden: los rangos cuentan otra relación, típico de un valor extremo o de una curva.`
}

function timeCounts(column: string, table: SheetTable): { grain: Grain; series: { label: string; value: number }[] } {
  const pairs: [Date, number][] = []
  for (const row of table.rows) {
    const date = parseDate(row[column])
    if (date) pairs.push([date, 1])
  }
  const { grain, buckets, keys } = groupByPeriod(pairs)
  return {
    grain,
    series: keys.map((label) => ({
      label,
      value: buckets.get(label)?.reduce((sum, item) => sum + item, 0) ?? 0,
    })),
  }
}

function overlapNote(xs: number[], ys: number[]): string {
  const counts = new Map<string, number>()
  for (let i = 0; i < xs.length; i += 1) {
    const key = `${xs[i]}\0${ys[i]}`
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  let max = 0
  for (const count of counts.values()) {
    if (count > max) max = count
  }
  if (max < 3) return ''
  return ` En el punto más repetido coinciden ${formatNumber(max, 0)} filas.`
}

function say(text: string): Narrative {
  return { text }
}

function emptyText(): Narrative {
  return { text: 'No hay datos suficientes para este gráfico.' }
}
