export type Grain = 'day' | 'month' | 'year'

export function periodGrain(dates: Date[]): Grain {
  if (dates.length === 0) return 'year'
  const years = new Set(dates.map((date) => periodKey(date, 'year')))
  const days = new Set(dates.map((date) => periodKey(date, 'day')))
  if (days.size === years.size) return 'year'
  const times = dates.map((date) => date.getTime())
  const span = (Math.max(...times) - Math.min(...times)) / 86_400_000
  if (span < 90) return 'day'
  if (span < 800) return 'month'
  return 'year'
}

export function grainFromKey(key: string): Grain {
  const parts = key.split('-').length
  if (parts >= 3) return 'day'
  if (parts === 2) return 'month'
  return 'year'
}

export function periodKey(date: Date, grain: Grain): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  if (grain === 'year') return String(year)
  if (grain === 'month') return `${year}-${month}`
  return `${year}-${month}-${day}`
}

export function groupByPeriod(pairs: [Date, number][]): { grain: Grain; buckets: Map<string, number[]>; keys: string[] } {
  if (pairs.length === 0) return { grain: 'year', buckets: new Map(), keys: [] }
  const grain = periodGrain(pairs.map(([date]) => date))
  const buckets = new Map<string, number[]>()
  for (const [date, value] of pairs) {
    const key = periodKey(date, grain)
    const list = buckets.get(key) ?? []
    list.push(value)
    buckets.set(key, list)
  }
  const present = [...buckets.keys()].sort((a, b) => a.localeCompare(b))
  const keys = fillPeriodKeys(present[0] ?? '', present[present.length - 1] ?? '', grain)
  return { grain, buckets, keys }
}

export function fillPeriodKeys(first: string, last: string, grain: Grain): string[] {
  if (!first || !last) return []
  const keys = [first]
  let current = first
  while (current !== last) {
    current = nextPeriod(current, grain)
    keys.push(current)
    if (keys.length > 4000) break
  }
  return keys
}

function nextPeriod(key: string, grain: Grain): string {
  if (grain === 'year') return String(Number(key) + 1)
  const parts = key.split('-').map(Number)
  const year = parts[0] ?? 0
  const month = parts[1] ?? 1
  const day = parts[2] ?? 1
  if (grain === 'month') {
    const date = new Date(year, month, 1)
    return periodKey(date, 'month')
  }
  const date = new Date(year, month - 1, day + 1)
  return periodKey(date, 'day')
}
