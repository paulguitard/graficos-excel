export function quantile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0
  const index = (sorted.length - 1) * p
  const low = Math.floor(index)
  const high = Math.ceil(index)
  const lowValue = sorted[low] ?? 0
  if (low === high) return lowValue
  const highValue = sorted[high] ?? lowValue
  return lowValue * (high - index) + highValue * (index - low)
}

export function boxSummary(values: number[]): [number, number, number, number, number] | null {
  if (values.length < 3) return null
  const sorted = [...values].sort((a, b) => a - b)
  const q1 = quantile(sorted, 0.25)
  const median = quantile(sorted, 0.5)
  const q3 = quantile(sorted, 0.75)
  const iqr = q3 - q1
  const lowFence = q1 - 1.5 * iqr
  const highFence = q3 + 1.5 * iqr
  const inside = sorted.filter((value) => value >= lowFence && value <= highFence)
  const min = inside[0] ?? sorted[0] ?? 0
  const max = inside[inside.length - 1] ?? sorted[sorted.length - 1] ?? 0
  return [min, q1, median, q3, max]
}

export function mean(values: number[]): number {
  if (values.length === 0) return 0
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

export function ranks(values: number[]): number[] {
  const indexed = values.map((value, index) => ({ value, index })).sort((a, b) => a.value - b.value)
  const out = Array.from({ length: values.length }, () => 0)
  let i = 0
  while (i < indexed.length) {
    let j = i
    while (j + 1 < indexed.length && indexed[j + 1]?.value === indexed[i]?.value) j += 1
    const average = (i + j) / 2 + 1
    for (let k = i; k <= j; k += 1) {
      const slot = indexed[k]?.index
      if (slot != null) out[slot] = average
    }
    i = j + 1
  }
  return out
}

export function spearman(xs: number[], ys: number[]): number | null {
  const n = Math.min(xs.length, ys.length)
  if (n < 3) return null
  return pearson(ranks(xs.slice(0, n)), ranks(ys.slice(0, n)))
}

export function pearson(xs: number[], ys: number[]): number | null {
  const n = Math.min(xs.length, ys.length)
  if (n < 3) return null
  let meanX = 0
  let meanY = 0
  for (let i = 0; i < n; i += 1) {
    meanX += xs[i] ?? 0
    meanY += ys[i] ?? 0
  }
  meanX /= n
  meanY /= n
  let num = 0
  let dx = 0
  let dy = 0
  for (let i = 0; i < n; i += 1) {
    const x = (xs[i] ?? 0) - meanX
    const y = (ys[i] ?? 0) - meanY
    num += x * y
    dx += x * x
    dy += y * y
  }
  const den = Math.sqrt(dx * dy)
  if (den === 0) return null
  return num / den
}

export function histogramBins(values: number[]): { labels: string[]; counts: number[] } {
  if (values.length === 0) return { labels: [], counts: [] }
  const min = Math.min(...values)
  const max = Math.max(...values)
  if (min === max) {
    return { labels: [String(min)], counts: [values.length] }
  }
  const bins = Math.min(16, Math.max(6, Math.ceil(1 + Math.log2(values.length))))
  const width = (max - min) / bins
  const counts = Array.from({ length: bins }, () => 0)
  const labels: string[] = []
  for (let i = 0; i < bins; i += 1) {
    const from = min + i * width
    const to = i === bins - 1 ? max : min + (i + 1) * width
    labels.push(`${formatShort(from)}–${formatShort(to)}`)
  }
  for (const value of values) {
    let index = Math.floor((value - min) / width)
    if (index >= bins) index = bins - 1
    if (index < 0) index = 0
    counts[index] = (counts[index] ?? 0) + 1
  }
  return { labels, counts }
}

function formatShort(n: number): string {
  if (Math.abs(n) >= 100) return n.toFixed(0)
  if (Math.abs(n) >= 10) return n.toFixed(1)
  return n.toFixed(2)
}
