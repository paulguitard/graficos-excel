import { describe, expect, it } from 'vitest'
import { buildChartOption, chartCanvasHeight } from './charts.ts'
import { wrapAxisLabel } from './facts.ts'
import { buildNarrative } from './narrative.ts'
import { profileSheet } from './profile.ts'

describe('comparación con un reparto igual', () => {
  it('dice qué tocaría a cada valor si las filas se partieran en partes iguales', () => {
    const rows = [
      ...Array.from({ length: 37 }, () => ({ tipo: 'Desarrollo de metodología' })),
      ...Array.from({ length: 12 }, () => ({ tipo: 'Producto' })),
      ...Array.from({ length: 7 }, () => ({ tipo: 'Curso' })),
      ...Array.from({ length: 5 }, () => ({ tipo: 'Asesoría' })),
    ]
    const table = profileSheet('datos', ['tipo'], rows)
    const narrative = buildNarrative(
      {
        id: 'bar-category:tipo',
        kind: 'bar-category',
        title: 'tipo',
        subtitle: '',
        columns: ['tipo'],
        score: 0.9,
      },
      table,
    )
    expect(narrative.text).toMatch(/37 de 61/)
    expect(narrative.text).toMatch(/Si las filas se repartieran por igual entre los 4 valores, cada uno tendría el 25 %/)
    expect(narrative.text).toMatch(/este valor queda por encima/)
    expect(narrative.text).not.toMatch(/reparto parejo/)
  })
})

describe('categoría con muchas sedes', () => {
  it('nombra la sede real más frecuente y no inventa Otras', () => {
    const sedes = [
      'Valparaíso',
      'Maipú',
      'San Antonio',
      'Bellavista',
      'Calama',
      'San Joaquín',
      'Puerto Montt',
      'Temuco',
      'San Felipe',
      'Concepción',
      'Barrio Universitario',
      'Santiago Norte',
      'Viña del Mar',
      'Rancagua',
      'Talca',
      'Chillán',
      'Osorno',
      'Valdivia',
      'Iquique',
      'Antofagasta',
      'Copiapó',
    ]
    const rows = Array.from({ length: 61 }, (_, i) => ({
      Sede: i < 9 ? 'Valparaíso' : sedes[(i % (sedes.length - 1)) + 1],
    }))
    const table = profileSheet('datos', ['Sede'], rows)
    const analysis = {
      id: 'bar-category:Sede',
      kind: 'bar-category' as const,
      title: 'Sede',
      subtitle: 'cantidad de filas',
      columns: ['Sede'],
      score: 0.92,
    }
    const narrative = buildNarrative(analysis, table)
    const option = buildChartOption(analysis, table)
    const axis = option?.yAxis as { data?: string[] } | { data?: string[] }[] | undefined
    const labels = (Array.isArray(axis) ? axis[0]?.data : axis?.data) ?? []
    expect(narrative.text).toContain('Valparaíso')
    expect(narrative.text).toMatch(/aparecen 3 veces o menos/)
    expect(narrative.text).toMatch(/Si las filas se repartieran por igual/)
    expect(narrative.text).toMatch(/queda por encima/)
    expect(narrative.text).not.toMatch(/reparto parejo/)
    expect(narrative.text).not.toContain('Otras')
    expect(labels).not.toContain('Otras')
    expect(labels).toContain('Valparaíso')
    expect(labels.length).toBeGreaterThan(10)
  })

  it('en un cruce nombra el residuo, no solo la celda más llena', () => {
    const rows = [
      ...Array.from({ length: 40 }, () => ({ tipo: 'A', sede: 'Norte' })),
      ...Array.from({ length: 10 }, () => ({ tipo: 'A', sede: 'Sur' })),
      ...Array.from({ length: 10 }, () => ({ tipo: 'B', sede: 'Norte' })),
      ...Array.from({ length: 40 }, () => ({ tipo: 'B', sede: 'Sur' })),
    ]
    const table = profileSheet('datos', ['tipo', 'sede'], rows)
    const narrative = buildNarrative(
      {
        id: 'crosstab:tipo|sede',
        kind: 'crosstab',
        title: 'tipo × sede',
        subtitle: '',
        columns: ['tipo', 'sede'],
        score: 0.66,
      },
      table,
    )
    expect(narrative.text).toMatch(/esperable/)
    expect(narrative.text).not.toMatch(/La celda más frecuente/)
    expect(narrative.text).not.toMatch(/El mapa muestra/)
  })
})

describe('ubicación y rangos (Bruce)', () => {
  it('en un lote sesgado a la derecha dice que la media supera a la mediana', () => {
    const rows = [
      ...Array.from({ length: 18 }, () => ({ ingreso: 20 })),
      ...Array.from({ length: 6 }, () => ({ ingreso: 22 })),
      { ingreso: 80 },
      { ingreso: 120 },
    ]
    const table = profileSheet('datos', ['ingreso'], rows)
    const narrative = buildNarrative(
      {
        id: 'histogram:ingreso',
        kind: 'histogram',
        title: 'ingreso',
        subtitle: '',
        columns: ['ingreso'],
        score: 0.7,
      },
      table,
    )
    expect(narrative.text).toMatch(/mediana/)
    expect(narrative.text).toMatch(/media/)
    expect(narrative.text).toMatch(/IQR/)
    expect(narrative.text).toMatch(/media queda por encima de la mediana/)
    expect(narrative.text).not.toMatch(/El gráfico reparte/)
    const option = buildChartOption(
      {
        id: 'histogram:ingreso',
        kind: 'histogram',
        title: 'ingreso',
        subtitle: '',
        columns: ['ingreso'],
        score: 0.7,
      },
      table,
    )
    const series = option?.series as Array<{ markLine?: { data?: Array<{ xAxis?: string }>; label?: { formatter?: string } } }>
    expect(series?.[0]?.markLine?.label?.formatter).toBe('mediana')
    expect(series?.[0]?.markLine?.data?.length).toBeGreaterThan(0)
  })

  it('en un par con un punto extremo dice que Pearson y Spearman no coinciden', () => {
    const rows = Array.from({ length: 10 }, (_, i) => {
      const x = i + 1
      return { x, y: i === 9 ? 100 : x }
    })
    const table = profileSheet('datos', ['x', 'y'], rows)
    const scatter = buildNarrative(
      {
        id: 'scatter:x|y',
        kind: 'scatter',
        title: 'x × y',
        subtitle: '',
        columns: ['x', 'y'],
        score: 0.8,
      },
      table,
    )
    expect(scatter.text).toMatch(/Spearman/)
    expect(scatter.text).toMatch(/no coinciden/)
    expect(scatter.text).not.toMatch(/Cada punto es una fila/)
    const matrix = buildNarrative(
      {
        id: 'correlation:x|y',
        kind: 'correlation',
        title: 'correlación',
        subtitle: '',
        columns: ['x', 'y'],
        score: 0.8,
      },
      table,
    )
    expect(matrix.text).toMatch(/Spearman/)
    expect(matrix.text).toMatch(/no coinciden/)
    expect(matrix.text).not.toMatch(/Verde petróleo/)
  })
})

describe('tinta y escala (Tufte)', () => {
  it('una barra de porcentaje se escala al mayor valor, no a 100', () => {
    const rows = [
      ...Array.from({ length: 7 }, () => ({ colores: 'rojo' })),
      ...Array.from({ length: 3 }, () => ({ colores: 'azul' })),
    ]
    const table = profileSheet('datos', ['colores'], rows)
    const option = buildChartOption(
      {
        id: 'bar-multi:colores',
        kind: 'bar-multi',
        title: 'colores',
        subtitle: '',
        columns: ['colores'],
        score: 0.7,
      },
      table,
    )
    const xAxis = option?.xAxis as { min?: number; max?: number }
    expect(xAxis.min).toBe(0)
    expect(xAxis.max).toBe(70)
  })

  it('una serie de tiempo no lleva área ni curva suavizada', () => {
    const rows = Array.from({ length: 12 }, (_, i) => ({
      fecha: new Date(2024, i, 2),
    }))
    const table = profileSheet('datos', ['fecha'], rows)
    const analysis = {
      id: 'time-count:fecha',
      kind: 'time-count' as const,
      title: 'fecha',
      subtitle: '',
      columns: ['fecha'],
      score: 0.7,
    }
    const option = buildChartOption(analysis, table)
    const series = option?.series as Array<{ areaStyle?: unknown; smooth?: boolean }>
    expect(series?.[0]?.areaStyle).toBeUndefined()
    expect(series?.[0]?.smooth).toBeFalsy()
    const yAxis = option?.yAxis as { scale?: boolean }
    expect(yAxis.scale).toBe(true)
    const narrative = buildNarrative(analysis, table)
    expect(narrative.text).not.toMatch(/no parte de cero/)
    expect(narrative.text).toMatch(/se mantiene/)
  })
})

describe('posición y orden (Wilke)', () => {
  it('un conteo de enero y marzo incluye febrero en 0', () => {
    const rows = [{ fecha: new Date(2024, 0, 1) }, { fecha: new Date(2024, 2, 31) }]
    const table = profileSheet('datos', ['fecha'], rows)
    const analysis = {
      id: 'time-count:fecha',
      kind: 'time-count' as const,
      title: 'fecha',
      subtitle: '',
      columns: ['fecha'],
      score: 0.7,
    }
    const option = buildChartOption(analysis, table)
    const xAxis = option?.xAxis as { data?: string[] }
    const series = option?.series as Array<{ data?: Array<number | { value?: number | null }> }>
    expect(xAxis.data).toEqual(['2024-01', '2024-02', '2024-03'])
    expect(series?.[0]?.data?.map((item) => (typeof item === 'object' && item ? item.value : item))).toEqual([1, 0, 1])
    const narrative = buildNarrative(analysis, table)
    expect(narrative.text).toMatch(/Hay un mes sin filas/)
    expect(narrative.text).not.toMatch(/eje vertical/)
  })

  it('una columna de años no se abre en meses vacíos', () => {
    const rows = [
      ...Array.from({ length: 19 }, () => ({ año: 2024 })),
      ...Array.from({ length: 23 }, () => ({ año: 2025 })),
      ...Array.from({ length: 11 }, () => ({ año: 2026 })),
    ]
    const table = profileSheet('datos', ['año'], rows)
    const analysis = {
      id: 'time-count:año',
      kind: 'time-count' as const,
      title: 'Filas en el tiempo (año)',
      subtitle: '',
      columns: ['año'],
      score: 0.7,
    }
    const option = buildChartOption(analysis, table)
    const xAxis = option?.xAxis as { data?: string[] }
    expect(xAxis.data).toEqual(['2024', '2025', '2026'])
    const narrative = buildNarrative(analysis, table)
    expect(narrative.text).not.toMatch(/mes/)
  })

  it('las cajas no salen en orden alfabético cuando la mediana dice otra cosa', () => {
    const rows = [
      ...Array.from({ length: 5 }, () => ({ grupo: 'Alfa', valor: 2 })),
      ...Array.from({ length: 5 }, () => ({ grupo: 'Zeta', valor: 20 })),
    ]
    const table = profileSheet('datos', ['grupo', 'valor'], rows)
    const option = buildChartOption(
      {
        id: 'boxplot:valor|grupo',
        kind: 'boxplot',
        title: 'cajas',
        subtitle: '',
        columns: ['valor', 'grupo'],
        score: 0.7,
      },
      table,
    )
    const xAxis = option?.xAxis as { data?: string[] }
    expect(xAxis.data?.[0]).toBe('Zeta')
    expect(xAxis.data?.[1]).toBe('Alfa')
  })

  it('un cruce con más de 10 categorías se queda con las de mayor total', () => {
    const rows: Record<string, unknown>[] = []
    for (let i = 0; i < 40; i += 1) rows.push({ tipo: 'A', sede: 'Popular' })
    for (let i = 1; i <= 15; i += 1) {
      const sede = `A${String(i).padStart(2, '0')}`
      rows.push({ tipo: 'B', sede })
    }
    const table = profileSheet('datos', ['tipo', 'sede'], rows)
    const option = buildChartOption(
      {
        id: 'crosstab:tipo|sede',
        kind: 'crosstab',
        title: 'cruce',
        subtitle: '',
        columns: ['tipo', 'sede'],
        score: 0.7,
      },
      table,
    )
    const xAxis = option?.xAxis as { data?: string[] }
    expect(xAxis.data).toContain('Popular')
    expect(xAxis.data?.length).toBeLessThanOrEqual(12)
    expect(xAxis.data).not.toContain('A15')
  })

  it('mantiene la sede chica si al ocultarla una escuela queda en cero', () => {
    const rows = [
      ...Array.from({ length: 12 }, (_, i) =>
        Array.from({ length: 4 }, () => ({ Sede: `Grande ${i + 1}`, Escuela: 'Arte' })),
      ).flat(),
      { Sede: 'Mini', Escuela: 'Arte' },
      { Sede: 'Norte', Escuela: 'Arte' },
      { Sede: 'Sur', Escuela: 'Arte' },
      { Sede: 'Este', Escuela: 'Arte' },
      { Sede: 'Chica', Escuela: 'Gastronomía, Hotelería y Turismo' },
      { Sede: 'Chica', Escuela: 'Gastronomía, Hotelería y Turismo' },
    ]
    const table = profileSheet('datos', ['Sede', 'Escuela'], rows)
    const analysis = {
      id: 'crosstab:Sede|Escuela',
      kind: 'crosstab' as const,
      title: 'Sede × Escuela',
      subtitle: '',
      columns: ['Sede', 'Escuela'],
      score: 0.7,
    }
    const option = buildChartOption(analysis, table)
    const xAxis = option?.xAxis as { data?: string[] }
    const yAxis = option?.yAxis as { data?: string[] }
    expect(xAxis.data).toContain('Gastronomía, Hotelería y Turismo')
    expect(yAxis.data).toContain('Chica')
    expect(yAxis.data).not.toContain('Mini')
    const xi = xAxis.data?.indexOf('Gastronomía, Hotelería y Turismo') ?? -1
    const yi = yAxis.data?.indexOf('Chica') ?? -1
    const series = option?.series as Array<{ data?: Array<{ value: [number, number, number] }> }>
    const cell = series?.[0]?.data?.find((item) => item.value[0] === xi && item.value[1] === yi)
    expect(cell?.value[2]).toBe(2)
    const narrative = buildNarrative(analysis, table)
    expect(narrative.text).toMatch(/Gastronomía, Hotelería y Turismo no entra por total de Sede/)
    expect(narrative.text).toMatch(/Chica \(2 filas\)/)
    expect(narrative.text).toMatch(/Quedan fuera 4 valores de menor total/)
    expect(narrative.text).not.toContain('Mini')
  })

  it('mantiene la sede que va segunda en una actividad aunque su total sea bajo', () => {
    const rows = [
      ...Array.from({ length: 12 }, (_, i) =>
        Array.from({ length: 6 }, () => ({ Tipo: 'Metodología', Sede: `Grande ${i + 1}` })),
      ).flat(),
      ...Array.from({ length: 3 }, () => ({ Tipo: 'Producto', Sede: 'Grande 1' })),
      ...Array.from({ length: 2 }, () => ({ Tipo: 'Producto', Sede: 'San Bernardo' })),
      { Tipo: 'Producto', Sede: 'Antofagasta' },
      { Tipo: 'Producto', Sede: 'Curicó' },
    ]
    const table = profileSheet('datos', ['Tipo', 'Sede'], rows)
    const analysis = {
      id: 'crosstab:Tipo|Sede',
      kind: 'crosstab' as const,
      title: 'Tipo × Sede',
      subtitle: '',
      columns: ['Tipo', 'Sede'],
      score: 0.7,
    }
    const option = buildChartOption(analysis, table)
    const xAxis = option?.xAxis as { data?: string[] }
    expect(xAxis.data).toContain('San Bernardo')
    expect(xAxis.data).not.toContain('Antofagasta')
    expect(xAxis.data).not.toContain('Curicó')
    const xi = xAxis.data?.indexOf('San Bernardo') ?? -1
    const yAxis = option?.yAxis as { data?: string[] }
    const yi = yAxis.data?.indexOf('Producto') ?? -1
    const series = option?.series as Array<{ data?: Array<{ value: [number, number, number] }> }>
    const cell = series?.[0]?.data?.find((item) => item.value[0] === xi && item.value[1] === yi)
    expect(cell?.value[2]).toBe(2)
    const narrative = buildNarrative(analysis, table)
    expect(narrative.text).toMatch(/San Bernardo no está entre las Sede de mayor total/)
    expect(narrative.text).toMatch(/destaca en Producto \(2 filas\)/)
    expect(narrative.text).toMatch(/Quedan fuera 2 valores de menor total/)
  })

  it('en dispersión nombra cuando varias filas caen en el mismo punto', () => {
    const rows = [
      ...Array.from({ length: 5 }, () => ({ x: 1, y: 1 })),
      { x: 2, y: 3 },
      { x: 3, y: 2 },
      { x: 4, y: 5 },
    ]
    const table = profileSheet('datos', ['x', 'y'], rows)
    const narrative = buildNarrative(
      {
        id: 'scatter:x|y',
        kind: 'scatter',
        title: 'x × y',
        subtitle: '',
        columns: ['x', 'y'],
        score: 0.8,
      },
      table,
    )
    expect(narrative.text).toMatch(/coinciden 5 filas/)
  })
})

describe('etiquetas de categoría', () => {
  it('parte un nombre largo en varias líneas y no lo recorta', () => {
    const wrapped = wrapAxisLabel('Desarrollo Social y Educación')
    expect(wrapped).toMatch(/\n/)
    expect(wrapped.replace(/\n/g, ' ')).toBe('Desarrollo Social y Educación')
    const rows = [
      { escuelas: 'Desarrollo Social y Educación' },
      { escuelas: 'Ingeniería, Energía y Tecnología' },
    ]
    const table = profileSheet('datos', ['escuelas'], rows)
    const option = buildChartOption(
      {
        id: 'bar-multi:escuelas',
        kind: 'bar-multi',
        title: 'escuelas',
        subtitle: '',
        columns: ['escuelas'],
        score: 0.7,
      },
      table,
    )
    const yAxis = option?.yAxis as { data?: string[]; axisLabel?: { overflow?: string } }
    expect(yAxis.data?.some((label) => label.includes('\n'))).toBe(true)
    expect(yAxis.data?.join(' ')).toMatch(/Educación/)
    expect(yAxis.axisLabel?.overflow).not.toBe('truncate')
  })
})

describe('altura del lienzo', () => {
  it('una barra filtrada no se estira a la altura de todos los valores ni del mapa de al lado', () => {
    const rows = [
      ...Array.from({ length: 20 }, (_, i) => ({ fecha: new Date(2018, 0, 2), sede: `Sede ${i + 1}` })),
      ...Array.from({ length: 3 }, () => ({ fecha: new Date(2023, 0, 2), sede: 'Valparaíso' })),
      ...Array.from({ length: 2 }, () => ({ fecha: new Date(2023, 0, 2), sede: 'Calama' })),
    ]
    const table = profileSheet('datos', ['fecha', 'sede'], rows)
    const bars = {
      id: 'bar-category:sede:fecha=2023',
      kind: 'bar-category' as const,
      title: 'Sede en 2023',
      subtitle: '',
      columns: ['sede'],
      score: 0.5,
      filter: { column: 'fecha', value: '2023' },
    }
    const map = {
      id: 'time-share:fecha|sede',
      kind: 'time-share' as const,
      title: 'Sede en el tiempo',
      subtitle: '',
      columns: ['fecha', 'sede'],
      score: 0.8,
    }
    expect(chartCanvasHeight(bars, table)).toBeLessThan(chartCanvasHeight(map, table))
    expect(chartCanvasHeight(bars, table)).toBeLessThan(480)
  })
})

describe('participación en el tiempo', () => {
  it('dibuja un mapa año × valor y nombra el periodo que más se aparta', () => {
    const rows = [
      ...Array.from({ length: 20 }, () => ({ fecha: new Date(2018, 0, 2), sede: 'Norte' })),
      ...Array.from({ length: 2 }, () => ({ fecha: new Date(2024, 0, 2), sede: 'Norte' })),
      ...Array.from({ length: 18 }, () => ({ fecha: new Date(2024, 0, 2), sede: 'Sur' })),
    ]
    const table = profileSheet('datos', ['fecha', 'sede'], rows)
    const analysis = {
      id: 'time-share:fecha|sede',
      kind: 'time-share' as const,
      title: 'sede en el tiempo',
      subtitle: '',
      columns: ['fecha', 'sede'],
      score: 0.8,
    }
    const option = buildChartOption(analysis, table)
    const xAxis = option?.xAxis as { data?: string[] }
    const yAxis = option?.yAxis as { data?: string[] }
    expect(xAxis.data).toContain('2018')
    expect(xAxis.data).toContain('2024')
    expect(yAxis.data).toEqual(expect.arrayContaining(['Norte', 'Sur']))
    const narrative = buildNarrative(analysis, table)
    expect(narrative.text).toMatch(/esperable/)
    expect(narrative.text).not.toMatch(/El mapa muestra/)
  })
})

describe('mapas de calor', () => {
  it('oculta la franja de color y pone el número en la celda', () => {
    const rows = [
      { colores: 'rojo|azul' },
      { colores: 'rojo|azul' },
      { colores: 'rojo' },
      { colores: 'verde|azul' },
    ]
    const table = profileSheet('datos', ['colores'], rows)
    const option = buildChartOption(
      {
        id: 'cooccurrence:colores',
        kind: 'cooccurrence',
        title: 'co-ocurrencia',
        subtitle: '',
        columns: ['colores'],
        score: 0.7,
      },
      table,
    )
    const visualMap = option?.visualMap as { show?: boolean }
    const series = option?.series as Array<{
      label?: { show?: boolean }
      data?: Array<{ value: [number, number, number]; visualMap?: boolean }>
    }>
    const grid = option?.grid as { containLabel?: boolean; left?: number; bottom?: number }
    expect(grid.containLabel).toBe(true)
    expect(Number(grid.left)).toBeLessThanOrEqual(16)
    expect(Number(grid.bottom)).toBeLessThanOrEqual(16)
    expect(visualMap.show).toBe(false)
    expect(series?.[0]?.label?.show).toBe(true)
    const cells = series?.[0]?.data as Array<{ value: [number, number, number]; visualMap?: boolean }>
    const diagonal = cells?.filter((cell) => cell.value[0] === cell.value[1])
    expect(diagonal?.length).toBeGreaterThan(0)
    expect(diagonal?.every((cell) => cell.visualMap === false)).toBe(true)
    const xAxis = option?.xAxis as { axisLabel?: { rotate?: number } }
    expect(xAxis.axisLabel?.rotate).toBe(45)
  })

  it('en co-ocurrencia usa las mismas opciones que las barras y pone el eje X siempre en diagonal', () => {
    const tags = Array.from({ length: 12 }, (_, i) => `Etiqueta larga número ${i + 1}`)
    const rows = tags.map((tag, i) => ({ etiquetas: `${tag}|${tags[(i + 1) % tags.length]}` }))
    const table = profileSheet('datos', ['etiquetas'], rows)
    const cooc = buildChartOption(
      {
        id: 'cooccurrence:etiquetas',
        kind: 'cooccurrence',
        title: 'co-ocurrencia',
        subtitle: '',
        columns: ['etiquetas'],
        score: 0.7,
      },
      table,
    )
    const bars = buildChartOption(
      {
        id: 'bar-multi:etiquetas',
        kind: 'bar-multi',
        title: 'etiquetas',
        subtitle: '',
        columns: ['etiquetas'],
        score: 0.9,
      },
      table,
    )
    const yAxis = cooc?.yAxis as { data?: string[] }
    const xAxis = cooc?.xAxis as { data?: string[]; axisLabel?: { rotate?: number; hideOverlap?: boolean } }
    const barAxis = bars?.yAxis as { data?: string[] }
    expect(yAxis.data?.length).toBe(12)
    expect(xAxis.data?.length).toBe(12)
    expect(barAxis.data?.length).toBe(12)
    expect(xAxis.axisLabel?.rotate).toBe(45)
    expect(xAxis.axisLabel?.hideOverlap).toBe(false)
    expect(yAxis.data?.some((label) => label.includes('\n'))).toBe(true)
    expect(yAxis.data?.every((label) => label.replace(/\n/g, ' ').startsWith('Etiqueta larga'))).toBe(true)
  })
})
