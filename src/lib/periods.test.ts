import { describe, expect, it } from 'vitest'
import { groupByPeriod, periodGrain } from './periods.ts'

describe('periodGrain', () => {
  it('usa año cuando los valores son solo años, aunque el tramo dure menos de 800 días', () => {
    const dates = [2024, 2025, 2026].map((year) => new Date(year, 0, 1))
    expect(periodGrain(dates)).toBe('year')
    expect(groupByPeriod(dates.map((date) => [date, 1])).keys).toEqual(['2024', '2025', '2026'])
  })

  it('sigue usando mes cuando hay más de un mes en el mismo año', () => {
    const dates = [new Date(2024, 0, 1), new Date(2024, 2, 31)]
    expect(periodGrain(dates)).toBe('month')
  })
})
