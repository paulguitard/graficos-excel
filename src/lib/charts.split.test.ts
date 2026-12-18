import { describe, expect, it } from 'vitest'
import { applyFilters } from './rows.ts'
import { buildChartOption, fallbackMarkColor, filterColumns, formatBarLabel, splitColumns } from './charts.ts'
import { markKey, SCATTER_MARK } from './paint.ts'
import { EMPHASIS_GRAY, getPalette } from './palettes.ts'
import { profileSheet } from './profile.ts'
import type { Analysis } from './types.ts'

const table = profileSheet(
  'datos',
  ['Sede', 'Año', 'Notas'],
  [
    { Sede: 'Online', Año: 2024, Notas: 'a' },
    { Sede: 'Online', Año: 2024, Notas: 'b' },
    { Sede: 'Online', Año: 2025, Notas: 'c' },
    { Sede: 'Bellavista', Año: 2025, Notas: 'd' },
  ],
)

const analysis: Analysis = {
  id: 'bar-category:Sede',
  kind: 'bar-category',
  title: 'Sede',
  subtitle: '',
  columns: ['Sede'],
  score: 1,
}

function seriesOf(option: ReturnType<typeof buildChartOption>) {
  return (option?.series ?? []) as Array<{
    name?: string
    stack?: string
    itemStyle?: { color?: string }
    label?: {
      show?: boolean
      position?: string
      align?: string
      verticalAlign?: string
      distance?: number
      fontSize?: number
      fontWeight?: string
      offset?: [number, number]
      formatter?: (params: { data?: { count?: number; rowTotal?: number } }) => string
    }
    labelLayout?: (params: { rect: { x: number; y: number; width: number; height: number } }) => {
      x?: number
      y: number
      align?: string
      verticalAlign: string
    }
    data?: Array<{
      value?: number
      mark?: string
      swatch?: string
      count?: number
      rowTotal?: number
      itemStyle?: { color?: string }
    }>
  }>
}

describe('cruce de barras en diapositiva', () => {
  it('ofrece Año y no la propia sede ni un texto de alta cardinalidad', () => {
    expect(splitColumns(analysis, table)).toEqual(['Año'])
    expect(splitColumns({ ...analysis, kind: 'histogram' }, table)).toEqual([])
  })

  it('apila los años dentro de cada sede y el total de la barra no cambia', () => {
    const palette = getPalette('okabe-ito')
    const option = buildChartOption(analysis, table, {
      palette,
      marks: {},
      layout: { splitBy: 'Año', splitMode: 'stack' },
    })
    const series = seriesOf(option)
    expect(series.map((item) => item.name)).toEqual(['2024', '2025'])
    expect(series.every((item) => item.stack === 'split')).toBe(true)
    const online = series.map((item) => item.data?.find((point) => point.mark === 'Online')?.value ?? 0)
    expect(online.reduce((sum, n) => sum + n, 0)).toBe(3)
    const bella = series.map((item) => item.data?.find((point) => point.mark === 'Bellavista')?.value ?? 0)
    expect(bella.reduce((sum, n) => sum + n, 0)).toBe(1)
  })

  it('en % cada sede suma 100', () => {
    const palette = getPalette('okabe-ito')
    const option = buildChartOption(analysis, table, {
      palette,
      marks: {},
      layout: { splitBy: 'Año', splitMode: 'share' },
    })
    const series = seriesOf(option)
    const online = series.map((item) => item.data?.find((point) => point.mark === 'Online')?.value ?? 0)
    expect(online.reduce((sum, n) => sum + n, 0)).toBeCloseTo(100)
    expect(online[0]).toBeCloseTo(200 / 3)
  })

  it('el cruce en % de filas se escala al mayor total, no a 100', () => {
    const option = buildChartOption(
      { ...analysis, id: 'bar-multi:Sede', kind: 'bar-multi', columns: ['Sede'] },
      table,
      { palette: getPalette('okabe-ito'), marks: {}, layout: { splitBy: 'Año', splitMode: 'stack' } },
    )
    const xAxis = option?.xAxis as { max?: number }
    expect(xAxis.max).toBe(75)
  })

  it('agrupar no apila las series', () => {
    const palette = getPalette('okabe-ito')
    const option = buildChartOption(analysis, table, {
      palette,
      marks: {},
      layout: { splitBy: 'Año', splitMode: 'group' },
    })
    expect(seriesOf(option).every((item) => item.stack == null)).toBe(true)
  })

  it('sin cruce sigue siendo una sola serie', () => {
    const palette = getPalette('okabe-ito')
    const option = buildChartOption(analysis, table, { palette, marks: {} })
    expect(seriesOf(option)).toHaveLength(1)
    expect(seriesOf(option)[0]?.name).toBe('main')
  })

  it('un color pintado aplica a toda la serie de la leyenda, no a una sede', () => {
    const palette = getPalette('okabe-ito')
    const layout = { splitBy: 'Año', splitMode: 'stack' as const }
    const option = buildChartOption(analysis, table, {
      palette,
      marks: { [markKey('2024', SCATTER_MARK)]: EMPHASIS_GRAY },
      layout,
    })
    const series = seriesOf(option)
    const y2024 = series.find((item) => item.name === '2024')
    const y2025 = series.find((item) => item.name === '2025')
    expect(y2024?.itemStyle?.color).toBe(EMPHASIS_GRAY)
    expect(y2024?.data?.map((point) => point.itemStyle?.color)).toEqual([EMPHASIS_GRAY, EMPHASIS_GRAY])
    expect(y2024?.data?.every((point) => point.swatch === '2024')).toBe(true)
    expect(y2025?.data?.some((point) => point.itemStyle?.color === EMPHASIS_GRAY)).toBe(false)
    expect(
      fallbackMarkColor(analysis, table, { palette, marks: {}, layout }, '2024', SCATTER_MARK),
    ).toBe(palette.series[0])
  })

  it('el color original de un año es el de su serie, no el azul de la paleta', () => {
    const palette = getPalette('tableau-10')
    const style = { palette, marks: {}, layout: { splitBy: 'Año', splitMode: 'stack' as const } }
    expect(fallbackMarkColor(analysis, table, style, '2024', SCATTER_MARK)).toBe(palette.series[0])
    expect(fallbackMarkColor(analysis, table, style, '2025', SCATTER_MARK)).toBe(palette.series[1])
    expect(palette.series[0]).not.toBe(palette.series[1])
  })

  it('pintar una sola sede no cambia el color de la serie', () => {
    const palette = getPalette('okabe-ito')
    const option = buildChartOption(analysis, table, {
      palette,
      marks: { [markKey('2024', 'Online')]: EMPHASIS_GRAY },
      layout: { splitBy: 'Año', splitMode: 'stack' },
    })
    const y2024 = seriesOf(option).find((item) => item.name === '2024')
    expect(y2024?.data?.some((point) => point.itemStyle?.color === EMPHASIS_GRAY)).toBe(false)
    expect(y2024?.itemStyle?.color).toBe(palette.series[0])
  })

  it('puede ocultar la etiqueta o dejar solo el número', () => {
    const palette = getPalette('okabe-ito')
    const hidden = buildChartOption(analysis, table, {
      palette,
      marks: {},
      layout: { splitBy: 'Año', barLabel: 'none' },
    })
    const last = seriesOf(hidden).at(-1)
    expect(last?.label?.show).toBe(false)
    expect(formatBarLabel(86, 916, 'count')).toBe('86')
    expect(formatBarLabel(86, 916, 'percent')).toContain('%')
    expect(formatBarLabel(86, 916, 'both')).toContain('86')
    expect(formatBarLabel(86, 916, 'none')).toBe('')
  })

  it('puede poner el número dentro de cada tramo', () => {
    const palette = getPalette('okabe-ito')
    const option = buildChartOption(analysis, table, {
      palette,
      marks: {},
      layout: { splitBy: 'Año', splitMode: 'stack', segmentLabels: true },
    })
    const year = seriesOf(option).find((item) => item.name === '2024')
    expect(year?.label?.position).toBe('inside')
    expect(year?.label?.align).toBe('center')
    expect(year?.label?.verticalAlign).toBe('middle')
    expect(year?.label?.distance).toBe(0)
    expect(year?.labelLayout?.({ rect: { x: 10, y: 20, width: 40, height: 12 } })).toEqual({
      x: 30,
      y: 26,
      align: 'center',
      verticalAlign: 'middle',
    })
    expect(year?.label?.formatter?.({ data: { count: 2 } })).toBe('2')
    expect(year?.label?.formatter?.({ data: { count: 0 } })).toBe('')
  })

  it('el total al final de la barra cambia de tamaño, negrita y distancia', () => {
    const palette = getPalette('okabe-ito')
    const styled = buildChartOption(analysis, table, {
      palette,
      marks: {},
      layout: { splitBy: 'Año', barEndSize: 18, barEndBold: true, barEndGap: 28 },
    }) as { grid?: { right?: number } }
    expect(seriesOf(styled).at(-1)?.label).toMatchObject({ fontSize: 18, fontWeight: 'bold', distance: 5, offset: [23, 0] })
    expect(styled.grid?.right).toBe(111)
    const closer = buildChartOption(analysis, table, {
      palette,
      marks: {},
      layout: { splitBy: 'Año', barEndGap: -10 },
    }) as { grid?: { right?: number } }
    expect(seriesOf(closer).at(-1)?.label).toMatchObject({ distance: 5, offset: [-15, 0] })
    expect(closer.grid?.right).toBe(88)
    const inside = buildChartOption(analysis, table, {
      palette,
      marks: {},
      layout: { splitBy: 'Año', segmentLabels: true, barEndSize: 20, barEndBold: true, barEndGap: 0 },
    })
    expect(seriesOf(inside).find((item) => item.name === '2024')?.label?.fontSize).toBe(10)
    expect(seriesOf(inside).at(-1)?.label).toMatchObject({ fontSize: 20, fontWeight: 'bold', offset: [-5, 0] })
    const plain = buildChartOption(analysis, table, {
      palette,
      marks: {},
      layout: { splitBy: 'Año' },
    })
    expect(seriesOf(plain).at(-1)?.label).toMatchObject({
      fontSize: 12,
      fontWeight: 'normal',
      verticalAlign: 'middle',
      distance: 5,
      offset: [0, 0],
    })
    expect(seriesOf(inside).at(-1)?.labelLayout?.({ rect: { x: 10, y: 20, width: 0, height: 12 } })).toEqual({
      y: 26,
      verticalAlign: 'middle',
    })
    const single = buildChartOption(analysis, table, {
      palette,
      marks: {},
      layout: { barEndSize: 22, barEndBold: true, barEndGap: 0 },
    }) as { grid?: { right?: number } }
    expect(seriesOf(single)[0]?.label).toMatchObject({ fontSize: 22, fontWeight: 'bold', offset: [-5, 0] })
    expect(single.grid?.right).toBe(88)
  })

  it('filtra las filas que alimentan el gráfico', () => {
    expect(filterColumns(table)).toEqual(['Sede', 'Año'])
    const only2024 = applyFilters(table, [{ column: 'Año', values: ['2024'] }])
    expect(only2024.rows).toHaveLength(2)
    const palette = getPalette('okabe-ito')
    const option = buildChartOption(analysis, only2024, {
      palette,
      marks: {},
      layout: { splitBy: 'Año', splitMode: 'stack' },
    })
    expect(seriesOf(option).map((item) => item.name)).toEqual(['2024'])
  })

  it('la leyenda puede ir en vertical y en un punto del gráfico', () => {
    const palette = getPalette('okabe-ito')
    const stacked = buildChartOption(analysis, table, {
      palette,
      marks: {},
      layout: { splitBy: 'Año', splitMode: 'stack' },
    }) as { legend?: { orient?: string; left?: string; top?: number | string }; grid?: { top?: number } }
    expect(stacked.legend?.orient).toBe('horizontal')
    expect(stacked.legend?.top).toBe(0)
    expect(stacked.grid?.top).toBe(36)
    const moved = buildChartOption(analysis, table, {
      palette,
      marks: {},
      layout: { splitBy: 'Año', legendOrient: 'vertical', legendX: 62, legendY: 18 },
    }) as { legend?: { orient?: string; left?: string; top?: string }; grid?: { top?: number } }
    expect(moved.legend?.orient).toBe('vertical')
    expect(moved.legend?.left).toBe('62%')
    expect(moved.legend?.top).toBe('18%')
    expect(moved.grid?.top).toBe(12)
  })

  it('puede agrandar el texto y el recuadro de la leyenda', () => {
    const palette = getPalette('okabe-ito')
    const option = buildChartOption(analysis, table, {
      palette,
      marks: {},
      layout: { splitBy: 'Año', legendSize: 20 },
    }) as {
      legend?: { itemWidth?: number; itemHeight?: number; textStyle?: { fontSize?: number } }
      grid?: { top?: number }
    }
    expect(option.legend?.textStyle?.fontSize).toBe(20)
    expect(option.legend?.itemWidth).toBe(18)
    expect(option.legend?.itemHeight).toBe(18)
    expect(option.grid?.top).toBe(54)
  })
})
