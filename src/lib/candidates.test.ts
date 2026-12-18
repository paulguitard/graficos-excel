import { describe, expect, it } from 'vitest'
import { buildGroups, flattenGroups } from './candidates.ts'
import { profileSheet } from './profile.ts'

describe('buildGroups', () => {
  it('arma participación en el tiempo y cruces sin tope de 18, agrupados por tema', () => {
    const rows = Array.from({ length: 40 }, (_, i) => ({
      region: ['Norte', 'Sur', 'Centro'][i % 3],
      colores: i % 2 === 0 ? 'azul|rojo' : 'verde|azul',
      edad: 20 + (i % 15),
      ingreso: 400 + i * 12,
      fecha: `2024-01-${String((i % 28) + 1).padStart(2, '0')}`,
      activo: i % 2 === 0 ? 'sí' : 'no',
      score: 50 + (i % 10),
      vacio: i % 5 === 0 ? null : 'ok',
    }))
    const table = profileSheet('datos', Object.keys(rows[0] ?? {}), rows)
    const groups = buildGroups(table)
    expect(groups[0]?.id).toBe('composition')
    expect(groups.map((group) => group.id)).toContain('time')
    expect(groups.map((group) => group.id)).toContain('crosses')
    expect(groups.at(-1)?.id).toBe('gaps')
    const analyses = flattenGroups(groups)
    expect(analyses.length).toBeGreaterThan(18)
    expect(analyses.some((item) => item.kind === 'time-share')).toBe(true)
    expect(analyses.some((item) => item.kind === 'crosstab' && item.columns.includes('region'))).toBe(true)
    const time = groups.find((group) => group.id === 'time')
    expect(time?.rows[0]?.left.kind).toBe('time-count')
    expect(time?.rows[0]?.right?.kind).toBe('time-share')
    const mixShare = time?.rows.find((row) => row.left.kind === 'time-share' && row.left.columns[1] === 'colores')
    expect(mixShare?.right).toBeUndefined()
    expect(analyses.some((item) => item.filter?.column === 'fecha' && item.title.includes('en '))).toBe(false)
  })

  it('incluye sedes en el tiempo y cruces aunque tengan más de 8 valores', () => {
    const sedes = Array.from({ length: 21 }, (_, i) => `Sede ${i + 1}`)
    const rows = Array.from({ length: 61 }, (_, i) => ({
      Año: new Date(2018 + (i % 8), 0, 15),
      Sede: sedes[i % sedes.length],
      Escuelas: i % 2 === 0 ? 'A|B' : 'C|A',
      Tipo: ['Taller', 'Curso'][i % 2],
    }))
    const table = profileSheet('datos', ['Año', 'Sede', 'Escuelas', 'Tipo'], rows)
    const groups = buildGroups(table)
    const analyses = flattenGroups(groups)
    expect(analyses.some((item) => item.kind === 'time-share' && item.columns.includes('Sede'))).toBe(true)
    expect(analyses.some((item) => item.kind === 'time-share' && item.columns.includes('Escuelas'))).toBe(true)
    expect(
      analyses.some(
        (item) => item.kind === 'crosstab' && item.columns.includes('Sede') && item.columns.includes('Escuelas'),
      ),
    ).toBe(true)
    const composition = groups.find((group) => group.id === 'composition')
    expect(composition?.rows.every((row) => row.left.kind === 'bar-category' || row.left.kind === 'bar-multi')).toBe(
      true,
    )
  })
})
