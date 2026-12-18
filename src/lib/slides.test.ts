import { describe, expect, it } from 'vitest'
import { profileSheet } from './profile.ts'
import {
  DEFAULT_CHART_FRAME,
  DEFAULT_SHAPE_OPACITY,
  DEFAULT_SHAPE_TEXT_SIZE,
  DEFAULT_STROKE_WIDTH,
  appendChart,
  moveChartLayer,
  removeChart,
  resolveActiveChartId,
  chartLayout,
  cloneShape,
  copyShape,
  createSlide,
  fitPixelSquare,
  nextShape,
  normalizeSlide,
  packedDelta,
  pasteShape,
  rectFromPoints,
  rectsOverlap,
  shapeIsBold,
  shapeLayoutRect,
  shapeOpacity,
  type StoredSlide,
} from './slides.ts'
import type { Analysis } from './types.ts'

const table = profileSheet('datos', ['region'], [{ region: 'Norte' }, { region: 'Sur' }])

function analysis(id: string, title: string): Analysis {
  return {
    id,
    kind: 'bar-category',
    title,
    subtitle: '',
    columns: ['region'],
    score: 1,
  }
}

describe('formas de diapositiva', () => {
  it('el bloque de texto nace con tamaño de letra propio', () => {
    const shape = nextShape('text', 1)
    expect(shape.kind).toBe('text')
    expect(shape.fontSize).toBe(DEFAULT_SHAPE_TEXT_SIZE)
    expect(shape.text).toBe('Texto')
  })

  it('un círculo puede nacer solo con borde', () => {
    const ring = nextShape('circle', 1, { filled: false })
    expect(ring.kind).toBe('circle')
    expect(ring.filled).toBe(false)
    expect(ring.strokeWidth).toBe(DEFAULT_STROKE_WIDTH)
    expect(nextShape('circle', 2).filled).toBe(true)
  })

  it('el texto puede ir en negrita', () => {
    expect(shapeIsBold(nextShape('text', 1))).toBe(false)
    expect(shapeIsBold({ fontWeight: 700 })).toBe(true)
  })

  it('el recuadro de un círculo se achica al cuadrado en píxeles', () => {
    const box = fitPixelSquare({ x: 10, y: 10, w: 16, h: 16 }, 16 / 9)
    expect(box.w).toBeCloseTo(9)
    expect(box.h).toBeCloseTo(16)
    expect(box.x).toBeCloseTo(13.5)
    expect(box.y).toBeCloseTo(10)
    expect(box.w * (16 / 9)).toBeCloseTo(box.h)
  })

  it('un rectángulo no se recorta al cuadrado', () => {
    const rect = nextShape('rect', 1)
    expect(shapeLayoutRect(rect, 2)).toEqual(rect)
  })

  it('una copia conserva tamaño, color y estilo, con otro id y un desplazamiento', () => {
    const original = {
      ...nextShape('circle', 2, { filled: false }),
      fill: '#2f5d56',
      strokeWidth: 5,
      opacity: 40,
      w: 18,
      h: 18,
    }
    const copy = cloneShape(original, 9)
    expect(copy.id).not.toBe(original.id)
    expect(copy.z).toBe(9)
    expect(copy.kind).toBe('circle')
    expect(copy.fill).toBe('#2f5d56')
    expect(copy.filled).toBe(false)
    expect(copy.strokeWidth).toBe(5)
    expect(copy.opacity).toBe(40)
    expect(copy.w).toBe(18)
    expect(copy.h).toBe(18)
    expect(copy.x).toBeGreaterThan(original.x)
    expect(copy.y).toBeGreaterThan(original.y)
  })

  it('pegar usa el portapapeles y vuelve a desplazar', () => {
    const original = nextShape('rect', 1)
    original.fill = '#111'
    copyShape(original)
    const first = pasteShape(2)
    const second = pasteShape(3)
    expect(first?.fill).toBe('#111')
    expect(first?.id).not.toBe(original.id)
    expect(second?.id).not.toBe(first?.id)
    expect(second?.x).toBeGreaterThan(first?.x ?? 0)
  })

  it('la opacidad por defecto es opaca y se limita entre 10 y 100', () => {
    expect(shapeOpacity({})).toBe(DEFAULT_SHAPE_OPACITY)
    expect(shapeOpacity({ opacity: 40 })).toBe(40)
    expect(shapeOpacity({ opacity: 0 })).toBe(10)
    expect(shapeOpacity({ opacity: 200 })).toBe(100)
  })
})

describe('varios gráficos en una diapositiva', () => {
  it('al agregar un gráfico conserva título, texto y el marco anterior', () => {
    const first = analysis('a', 'Sede')
    const slide = createSlide(first, table)
    slide.title = 'Título editado'
    slide.footer = 'Texto inferior editado'
    const frame = { ...slide.charts[0]!.frame }
    const next = appendChart(slide, analysis('b', 'Tipo'))
    expect(next.title).toBe('Título editado')
    expect(next.footer).toBe('Texto inferior editado')
    expect(next.charts).toHaveLength(2)
    expect(next.charts[0]?.frame).toEqual(frame)
    expect(next.charts[1]?.analysis.id).toBe('b')
    expect(next.charts[1]?.frame.x).toBeGreaterThan(frame.x)
  })

  it('quita un gráfico y deja el otro', () => {
    const slide = appendChart(createSlide(analysis('a', 'Sede'), table), analysis('b', 'Tipo'))
    const kept = slide.charts[0]?.id
    const gone = slide.charts[1]?.id
    const next = removeChart(slide, gone ?? '')
    expect(next.charts).toHaveLength(1)
    expect(next.charts[0]?.id).toBe(kept)
    expect(removeChart(next, kept ?? '').charts).toHaveLength(1)
  })

  it('con varios gráficos los ejes no caen al primero', () => {
    const slide = appendChart(createSlide(analysis('a', 'Sede'), table), analysis('b', 'Tipo'))
    const first = slide.charts[0]!.id
    const second = slide.charts[1]!.id
    expect(resolveActiveChartId(slide.charts, { kind: 'chart', id: second }, first)).toBe(second)
    expect(resolveActiveChartId(slide.charts, { kind: 'shape', id: 's' }, second)).toBe(second)
    expect(resolveActiveChartId(slide.charts, { kind: 'shape', id: 's' }, null)).toBeNull()
    expect(resolveActiveChartId(slide.charts, null, null)).toBeNull()
    expect(resolveActiveChartId(slide.charts.slice(0, 1), null, null)).toBe(first)
  })

  it('reordena la capa del gráfico', () => {
    const slide = appendChart(createSlide(analysis('a', 'Sede'), table), analysis('b', 'Tipo'))
    const first = slide.charts[0]?.id
    const second = slide.charts[1]?.id
    const up = moveChartLayer(slide, first ?? '', 1)
    expect(up.charts.map((item) => item.id)).toEqual([second, first])
  })

  it('una diapositiva antigua se normaliza con un solo gráfico', () => {
    const first = analysis('a', 'Sede')
    const raw: StoredSlide = {
      id: 'slide-1',
      title: 'Sede',
      footer: 'Hallazgo',
      sheetName: 'datos',
      analysis: first,
      chart: { ...DEFAULT_CHART_FRAME },
      marks: { k: '#111' },
      shapes: [],
      xRotate: 45,
      charts: [],
    }
    const slide = normalizeSlide(raw)
    expect(slide.charts).toHaveLength(1)
    expect(slide.charts[0]?.analysis.id).toBe('a')
    expect(slide.charts[0]?.frame).toEqual(DEFAULT_CHART_FRAME)
    expect(slide.charts[0]?.marks).toEqual({ k: '#111' })
    expect(slide.charts[0]?.xRotate).toBe(45)
    expect(slide).not.toHaveProperty('analysis')
  })

  it('el layout conserva el cruce para pintar el color original de cada año', () => {
    const slide = createSlide(analysis('a', 'Sede'), table)
    slide.charts[0]!.splitBy = 'Año'
    slide.charts[0]!.splitMode = 'stack'
    slide.charts[0]!.legendOrient = 'vertical'
    slide.charts[0]!.legendX = 70
    slide.charts[0]!.legendY = 12
    slide.charts[0]!.legendSize = 18
    slide.charts[0]!.barEndSize = 20
    slide.charts[0]!.barEndBold = true
    slide.charts[0]!.barEndGap = 24
    expect(chartLayout(slide.charts[0]!)).toMatchObject({
      splitBy: 'Año',
      splitMode: 'stack',
      legendOrient: 'vertical',
      legendX: 70,
      legendY: 12,
      legendSize: 18,
      barEndSize: 20,
      barEndBold: true,
      barEndGap: 24,
    })
  })
})

describe('selección por recuadro', () => {
  it('dos marcos se tocan si el recuadro los cubre', () => {
    const box = rectFromPoints(10, 10, 60, 60)
    expect(rectsOverlap(box, { x: 8, y: 6, w: 40, h: 40 })).toBe(true)
    expect(rectsOverlap(box, { x: 80, y: 80, w: 10, h: 10 })).toBe(false)
  })

  it('el grupo se mueve junto y no sale del lienzo', () => {
    const delta = packedDelta(
      [
        { x: 10, y: 10, w: 20, h: 20 },
        { x: 40, y: 15, w: 20, h: 20 },
      ],
      80,
      -20,
    )
    expect(delta.dx).toBe(40)
    expect(delta.dy).toBe(-10)
  })
})
