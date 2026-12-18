import { buildNarrative } from './narrative.ts'
import type { BarLabelMode, ChartLayout, SplitMode } from './paint.ts'
import type { Analysis, SheetTable, SlideFilter } from './types.ts'

export type SlideShapeKind = 'circle' | 'square' | 'rect' | 'triangle' | 'text'

export type SlideRect = {
  x: number
  y: number
  w: number
  h: number
}

export const DEFAULT_SHAPE_TEXT_SIZE = 18
export const DEFAULT_STROKE_WIDTH = 3
export const DEFAULT_SHAPE_OPACITY = 100
export const SHAPE_COPY_SHIFT = 4

export type SlideShape = SlideRect & {
  id: string
  kind: SlideShapeKind
  fill: string | null
  filled?: boolean
  strokeWidth?: number
  opacity?: number
  text?: string
  fontSize?: number
  fontWeight?: number
  z: number
}

export type SlideChart = {
  id: string
  analysis: Analysis
  frame: SlideRect
  marks: Record<string, string>
  xRotate?: number
  xLabelWidth?: number
  yLabelWidth?: number
  axisFontSize?: number
  valueLabels?: 'axis' | 'points'
  showAll?: boolean
  splitBy?: string
  splitMode?: SplitMode
  barLabel?: BarLabelMode
  barEndSize?: number
  barEndBold?: boolean
  barEndGap?: number
  segmentLabels?: boolean
  legendOrient?: 'horizontal' | 'vertical'
  legendX?: number
  legendY?: number
  legendSize?: number
  filters?: SlideFilter[]
}

export type Slide = {
  id: string
  title: string
  footer: string
  sheetName: string
  charts: SlideChart[]
  shapes: SlideShape[]
}

export type StoredSlide = Slide & {
  analysis?: Analysis
  chart?: SlideRect
  marks?: Record<string, string>
  xRotate?: number
  xLabelWidth?: number
  yLabelWidth?: number
  axisFontSize?: number
  valueLabels?: 'axis' | 'points'
}

export const DEFAULT_CHART_FRAME: SlideRect = { x: 8, y: 6, w: 84, h: 88 }

export function chartLayout(chart: SlideChart): ChartLayout {
  return {
    xRotate: chart.xRotate,
    xLabelWidth: chart.xLabelWidth,
    yLabelWidth: chart.yLabelWidth,
    axisFontSize: chart.axisFontSize,
    valueLabels: chart.valueLabels,
    showAll: chart.showAll,
    splitBy: chart.splitBy,
    splitMode: chart.splitMode,
    barLabel: chart.barLabel,
    barEndSize: chart.barEndSize,
    barEndBold: chart.barEndBold,
    barEndGap: chart.barEndGap,
    segmentLabels: chart.segmentLabels,
    legendOrient: chart.legendOrient,
    legendX: chart.legendX,
    legendY: chart.legendY,
    legendSize: chart.legendSize,
  }
}

export function makeSlideChart(analysis: Analysis, frame: SlideRect = DEFAULT_CHART_FRAME): SlideChart {
  return {
    id: crypto.randomUUID(),
    analysis,
    frame: { ...frame },
    marks: {},
  }
}

export function nextChartFrame(existing: Pick<SlideChart, 'frame'>[]): SlideRect {
  if (existing.length === 0) return { ...DEFAULT_CHART_FRAME }
  const offset = Math.min(18, (existing.length - 1) * 8)
  return clampRect({ x: 52, y: 8 + offset, w: 44, h: 50 }, 18)
}

export function createSlide(analysis: Analysis, table: SheetTable): Slide {
  return {
    id: crypto.randomUUID(),
    title: analysis.title,
    footer: buildNarrative(analysis, table).text,
    sheetName: table.sheetName,
    charts: [makeSlideChart(analysis)],
    shapes: [],
  }
}

export function appendChart(slide: Slide, analysis: Analysis): Slide {
  if (slide.charts.some((chart) => chart.analysis.id === analysis.id)) return slide
  const chart = makeSlideChart(analysis, nextChartFrame(slide.charts))
  return { ...slide, charts: [...slide.charts, chart] }
}

export function removeChart(slide: Slide, chartId: string): Slide {
  if (slide.charts.length <= 1) return slide
  const charts = slide.charts.filter((item) => item.id !== chartId)
  return charts.length === slide.charts.length ? slide : { ...slide, charts }
}

export type ChartFocusSelection =
  | { kind: 'chart'; id: string }
  | { kind: 'mark'; chartId: string }
  | { kind: 'group'; charts: string[] }
  | { kind: 'shape'; id: string }
  | { kind: string; id?: string; chartId?: string; charts?: string[] }
  | null

export function resolveActiveChartId(
  charts: { id: string }[],
  selected: ChartFocusSelection,
  focusedChartId: string | null,
): string | null {
  if (charts.length === 0) return null
  if (charts.length === 1) return charts[0]!.id
  if (selected?.kind === 'chart' && selected.id && charts.some((item) => item.id === selected.id)) return selected.id
  if (selected?.kind === 'mark' && selected.chartId && charts.some((item) => item.id === selected.chartId)) {
    return selected.chartId
  }
  if (selected?.kind === 'group' && selected.charts?.length) {
    if (focusedChartId && selected.charts.includes(focusedChartId)) return focusedChartId
    return selected.charts.find((id) => charts.some((item) => item.id === id)) ?? null
  }
  if (focusedChartId && charts.some((item) => item.id === focusedChartId)) return focusedChartId
  return null
}

export function chartIdUnderShape(charts: SlideChart[], shape: SlideShape, aspect: number): string | null {
  const box = shapeLayoutRect(shape, aspect)
  const hit = [...charts].reverse().find((chart) => rectsOverlap(chart.frame, box))
  return hit?.id ?? null
}

export function moveChartLayer(slide: Slide, chartId: string, direction: 1 | -1): Slide {
  const index = slide.charts.findIndex((item) => item.id === chartId)
  const next = index + direction
  if (index < 0 || next < 0 || next >= slide.charts.length) return slide
  const charts = [...slide.charts]
  const [item] = charts.splice(index, 1)
  if (!item) return slide
  charts.splice(next, 0, item)
  return { ...slide, charts }
}

export function normalizeSlide(raw: StoredSlide): Slide {
  if (raw.charts?.length) {
    return {
      id: raw.id,
      title: raw.title,
      footer: raw.footer,
      sheetName: raw.sheetName,
      charts: raw.charts,
      shapes: raw.shapes ?? [],
    }
  }
  if (raw.analysis) {
    return {
      id: raw.id,
      title: raw.title,
      footer: raw.footer,
      sheetName: raw.sheetName,
      shapes: raw.shapes ?? [],
      charts: [
        {
          id: `${raw.id}-chart`,
          analysis: raw.analysis,
          frame: raw.chart ? { ...raw.chart } : { ...DEFAULT_CHART_FRAME },
          marks: raw.marks ?? {},
          xRotate: raw.xRotate,
          xLabelWidth: raw.xLabelWidth,
          yLabelWidth: raw.yLabelWidth,
          axisFontSize: raw.axisFontSize,
          valueLabels: raw.valueLabels,
        },
      ],
    }
  }
  return {
    id: raw.id,
    title: raw.title,
    footer: raw.footer,
    sheetName: raw.sheetName,
    charts: [],
    shapes: raw.shapes ?? [],
  }
}

export function slideAnalysisIds(slides: Slide[]): Set<string> {
  return new Set(slides.flatMap((slide) => slide.charts.map((chart) => chart.analysis.id)))
}

export function nextShape(kind: SlideShapeKind, z: number, options?: { filled?: boolean }): SlideShape {
  const base =
    kind === 'rect'
      ? { x: 12, y: 14, w: 22, h: 14 }
      : kind === 'text'
        ? { x: 14, y: 16, w: 28, h: 12 }
        : { x: 14, y: 16, w: 16, h: 16 }
  return {
    id: crypto.randomUUID(),
    kind,
    fill: null,
    filled: kind === 'text' ? undefined : options?.filled !== false,
    strokeWidth: kind === 'text' ? undefined : DEFAULT_STROKE_WIDTH,
    text: kind === 'text' ? 'Texto' : undefined,
    fontSize: kind === 'text' ? DEFAULT_SHAPE_TEXT_SIZE : undefined,
    fontWeight: kind === 'text' ? 400 : undefined,
    z,
    ...base,
  }
}

export function shapeIsFilled(shape: Pick<SlideShape, 'kind' | 'filled'>): boolean {
  return shape.kind === 'text' || shape.filled !== false
}

export function shapeStrokeWidth(shape: Pick<SlideShape, 'strokeWidth'>): number {
  return shape.strokeWidth ?? DEFAULT_STROKE_WIDTH
}

export function shapeIsBold(shape: Pick<SlideShape, 'fontWeight'>): boolean {
  return (shape.fontWeight ?? 400) >= 600
}

export function shapeOpacity(shape: Pick<SlideShape, 'opacity'>): number {
  const value = shape.opacity ?? DEFAULT_SHAPE_OPACITY
  return Math.min(100, Math.max(10, Math.round(value)))
}

export function nudgeRect(rect: SlideRect, shift = SHAPE_COPY_SHIFT): SlideRect {
  let x = rect.x + shift
  let y = rect.y + shift
  if (x + rect.w > 100) x = Math.max(0, rect.x - shift)
  if (y + rect.h > 100) y = Math.max(0, rect.y - shift)
  x = Math.min(100 - rect.w, Math.max(0, x))
  y = Math.min(100 - rect.h, Math.max(0, y))
  return { ...rect, x, y }
}

export function cloneShape(shape: SlideShape, z: number, shift = SHAPE_COPY_SHIFT): SlideShape {
  const placed = nudgeRect(shape, shift)
  return { ...shape, id: crypto.randomUUID(), z, x: placed.x, y: placed.y }
}

let shapeClipboard: SlideShape | null = null

export function copyShape(shape: SlideShape): void {
  shapeClipboard = { ...shape }
}

export function hasShapeClipboard(): boolean {
  return shapeClipboard != null
}

export function pasteShape(z: number): SlideShape | null {
  if (!shapeClipboard) return null
  const clone = cloneShape(shapeClipboard, z)
  shapeClipboard = { ...clone }
  return clone
}

export function shapeLocksAspect(kind: SlideShapeKind): boolean {
  return kind === 'circle' || kind === 'square'
}

function safeAspect(aspect: number): number {
  return aspect > 0.05 && Number.isFinite(aspect) ? aspect : 1
}

export function clampRect(rect: SlideRect, min = 16): SlideRect {
  const w = Math.min(100, Math.max(min, rect.w))
  const h = Math.min(100, Math.max(min, rect.h))
  const x = Math.min(100 - w, Math.max(0, rect.x))
  const y = Math.min(100 - h, Math.max(0, rect.y))
  return { x, y, w, h }
}

export function normalizeRect(rect: SlideRect): SlideRect {
  return {
    x: rect.w < 0 ? rect.x + rect.w : rect.x,
    y: rect.h < 0 ? rect.y + rect.h : rect.y,
    w: Math.abs(rect.w),
    h: Math.abs(rect.h),
  }
}

export function rectFromPoints(x0: number, y0: number, x1: number, y1: number): SlideRect {
  return normalizeRect({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 })
}

export function rectsOverlap(a: SlideRect, b: SlideRect): boolean {
  const left = normalizeRect(a)
  const right = normalizeRect(b)
  return left.x < right.x + right.w && left.x + left.w > right.x && left.y < right.y + right.h && left.y + left.h > right.y
}

export function packedDelta(rects: SlideRect[], dx: number, dy: number): { dx: number; dy: number } {
  if (rects.length === 0) return { dx: 0, dy: 0 }
  const minX = Math.min(...rects.map((rect) => rect.x))
  const minY = Math.min(...rects.map((rect) => rect.y))
  const maxX = Math.max(...rects.map((rect) => rect.x + rect.w))
  const maxY = Math.max(...rects.map((rect) => rect.y + rect.h))
  return {
    dx: Math.min(100 - maxX, Math.max(-minX, dx)),
    dy: Math.min(100 - maxY, Math.max(-minY, dy)),
  }
}

/** Recuadro cuadrado en píxeles: `aspect` es ancho/alto del lienzo. */
export function fitPixelSquare(rect: SlideRect, aspect: number, mode: 'min' | 'max' = 'min'): SlideRect {
  const a = safeAspect(aspect)
  const heightFromWidth = rect.w * a
  const sizeH = mode === 'min' ? Math.min(rect.h, heightFromWidth) : Math.max(rect.h, heightFromWidth)
  const sizeW = sizeH / a
  const x = mode === 'min' ? rect.x + (rect.w - sizeW) / 2 : rect.x
  const y = mode === 'min' ? rect.y + (rect.h - sizeH) / 2 : rect.y
  return clampSquare({ x, y, w: sizeW, h: sizeH }, a)
}

export function clampSquare(rect: SlideRect, aspect: number, min = 4): SlideRect {
  const a = safeAspect(aspect)
  let w = rect.w
  let h = w * a
  if (h > 100) {
    h = 100
    w = h / a
  }
  if (w > 100) {
    w = 100
    h = w * a
  }
  if (w < min) {
    w = min
    h = w * a
  }
  if (h < min) {
    h = min
    w = h / a
  }
  w = Math.min(100, w)
  h = Math.min(100, h)
  const x = Math.min(100 - w, Math.max(0, rect.x))
  const y = Math.min(100 - h, Math.max(0, rect.y))
  return { x, y, w, h }
}

export function shapeLayoutRect(shape: SlideShape, aspect: number): SlideRect {
  if (!shapeLocksAspect(shape.kind)) return shape
  return fitPixelSquare(shape, aspect, 'min')
}

export function moveSlides(slides: Slide[], id: string, direction: -1 | 1): Slide[] {
  const index = slides.findIndex((slide) => slide.id === id)
  if (index < 0) return slides
  const next = index + direction
  if (next < 0 || next >= slides.length) return slides
  const copy = [...slides]
  const [item] = copy.splice(index, 1)
  if (!item) return slides
  copy.splice(next, 0, item)
  return copy
}
