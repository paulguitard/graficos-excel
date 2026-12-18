import { describe, expect, it } from 'vitest'
import { buildChartOption, chartHiddenCount, fallbackMarkColor } from './charts.ts'
import { markKey } from './paint.ts'
import { EMPHASIS_GRAY, getPalette } from './palettes.ts'
import { profileSheet } from './profile.ts'
import { theme } from './theme.ts'
import { getTypePack, SYSTEM_FONT } from './typepacks.ts'
import type { Analysis } from './types.ts'

const table = profileSheet('datos', ['region'], [
  { region: 'Norte' },
  { region: 'Norte' },
  { region: 'Sur' },
])

const analysis: Analysis = {
  id: 'bar-category:region',
  kind: 'bar-category',
  title: 'Región',
  subtitle: '',
  columns: ['region'],
  score: 1,
}

function barColors(option: ReturnType<typeof buildChartOption>) {
  const series = option?.series as Array<{ data: Array<{ mark?: string; itemStyle?: { color?: string } }> }> | undefined
  return (series?.[0]?.data ?? []).map((item) => [item.mark, item.itemStyle?.color] as const)
}

describe('colores de gráfico', () => {
  it('el panel sin estilo sigue usando el verde de Papel', () => {
    const colors = barColors(buildChartOption(analysis, table))
    expect(colors.length).toBeGreaterThan(0)
    expect(colors.every(([, color]) => color === theme.accent)).toBe(true)
  })

  it('con paleta las marcas recorren la serie, y el gris manual se conserva', () => {
    const palette = getPalette('okabe-ito')
    const plain = barColors(buildChartOption(analysis, table, { palette, marks: {} }))
    expect(plain.find(([name]) => name === 'Norte')?.[1]).toBe(palette.series[0])
    expect(plain.find(([name]) => name === 'Sur')?.[1]).toBe(palette.series[1])
    const painted = barColors(
      buildChartOption(analysis, table, { palette, marks: { [markKey('main', 'Norte')]: EMPHASIS_GRAY } }),
    )
    expect(painted.find(([name]) => name === 'Norte')?.[1]).toBe(EMPHASIS_GRAY)
    expect(painted.find(([name]) => name === 'Sur')?.[1]).toBe(palette.series[1])
  })

  it('el color original de una barra es el de su índice, no el acento de la paleta', () => {
    const palette = getPalette('okabe-ito')
    const style = { palette, marks: {} }
    expect(fallbackMarkColor(analysis, table, style, 'main', 'Norte')).toBe(palette.series[0])
    expect(fallbackMarkColor(analysis, table, style, 'main', 'Sur')).toBe(palette.series[1])
    expect(palette.accent).not.toBe(palette.series[0])
  })

  it('respeta la rotación del eje X y el ancho del eje Y de la diapositiva', () => {
    const tags = ['Desarrollo Social y Educación', 'Ingeniería, Energía y Tecnología']
    const table = profileSheet(
      'datos',
      ['escuelas'],
      tags.map((tag, i) => ({ escuelas: `${tag}|${tags[(i + 1) % tags.length]}` })),
    )
    const analysis: Analysis = {
      id: 'cooccurrence:escuelas',
      kind: 'cooccurrence',
      title: 'co-ocurrencia',
      subtitle: '',
      columns: ['escuelas'],
      score: 0.7,
    }
    const palette = getPalette('okabe-ito')
    const option = buildChartOption(analysis, table, {
      palette,
      marks: {},
      layout: { xRotate: 0, xLabelWidth: 80, yLabelWidth: 280, axisFontSize: 16 },
    })
    const xAxis = option?.xAxis as {
      data?: string[]
      axisLabel?: { rotate?: number; width?: number; fontSize?: number }
    }
    const yAxis = option?.yAxis as { data?: string[]; axisLabel?: { width?: number; fontSize?: number } }
    expect(xAxis.axisLabel?.rotate).toBe(0)
    expect(xAxis.axisLabel?.width).toBe(80)
    expect(xAxis.axisLabel?.fontSize).toBe(16)
    expect(yAxis.axisLabel?.width).toBe(280)
    expect(yAxis.axisLabel?.fontSize).toBe(16)
    expect(yAxis.data?.every((label) => !label.includes('\n'))).toBe(true)
    expect(xAxis.data?.some((label) => label.includes('\n'))).toBe(true)
  })

  it('el panel sin estilo conserva la tipografía del sistema', () => {
    const option = buildChartOption(analysis, table)
    expect(option?.textStyle).toEqual({ fontFamily: SYSTEM_FONT })
  })

  it('puede poner los valores sobre cada punto y ocultar el eje Y', () => {
    const table = profileSheet('datos', ['fecha'], [
      { fecha: '2018-01-01' },
      { fecha: '2018-06-01' },
      { fecha: '2019-01-01' },
    ])
    const analysis: Analysis = {
      id: 'time-count:fecha',
      kind: 'time-count',
      title: 'filas',
      subtitle: '',
      columns: ['fecha'],
      score: 1,
    }
    const palette = getPalette('okabe-ito')
    const option = buildChartOption(analysis, table, {
      palette,
      marks: {},
      layout: { valueLabels: 'points' },
    })
    const yAxis = option?.yAxis as { axisLabel?: { show?: boolean } }
    const series = option?.series as Array<{ label?: { show?: boolean; position?: string } }>
    expect(yAxis.axisLabel?.show).toBe(false)
    expect(series[0]?.label?.show).toBe(true)
    expect(series[0]?.label?.position).toBe('top')
  })

  it('con pack de diapositiva el gráfico usa la sans del pack', () => {
    const palette = getPalette('okabe-ito')
    const pack = getTypePack('source')
    const option = buildChartOption(analysis, table, { palette, marks: {}, fontFamily: pack.textFamily })
    expect(option?.textStyle).toEqual({ fontFamily: pack.textFamily })
    expect(pack.textFamily).toContain('Source Sans 3')
  })

  it('en la diapositiva se pueden mostrar las categorías que el resumen oculta', () => {
    const rows: Record<string, unknown>[] = []
    for (let i = 0; i < 40; i += 1) rows.push({ tipo: 'A', sede: 'Popular' })
    for (let i = 1; i <= 15; i += 1) rows.push({ tipo: 'B', sede: `A${String(i).padStart(2, '0')}` })
    const table = profileSheet('datos', ['tipo', 'sede'], rows)
    const analysis: Analysis = {
      id: 'crosstab:tipo|sede',
      kind: 'crosstab',
      title: 'cruce',
      subtitle: '',
      columns: ['tipo', 'sede'],
      score: 0.7,
    }
    const palette = getPalette('okabe-ito')
    expect(chartHiddenCount(analysis, table)).toBeGreaterThan(0)
    const trimmed = buildChartOption(analysis, table, { palette, marks: {} })
    const full = buildChartOption(analysis, table, { palette, marks: {}, layout: { showAll: true } })
    const trimmedX = (trimmed?.xAxis as { data?: string[] }).data ?? []
    const fullX = (full?.xAxis as { data?: string[] }).data ?? []
    expect(trimmedX).not.toContain('A15')
    expect(fullX).toContain('A15')
    expect(fullX.length).toBeGreaterThan(trimmedX.length)
  })
})
