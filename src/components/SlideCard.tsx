import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  buildChartOption,
  chartCanSplit,
  chartCanTrim,
  chartCanvasHeight,
  chartHiddenCount,
  fallbackMarkColor,
  filterColumns,
  filterValues,
  splitColumns,
} from '../lib/charts.ts'
import { BAR_Y_WIDTH, HEAT_X_WIDTH, HEAT_Y_WIDTH } from '../lib/facts.ts'
import { applyFilters } from '../lib/rows.ts'
import { allowsMarkPaint, markKey, styleFrom } from '../lib/paint.ts'
import { EMPHASIS_GRAY, getPalette, slideFooterBand, slideTitleBand, slideTitleColor } from '../lib/palettes.ts'
import {
  chartLayout,
  clampRect,
  cloneShape,
  copyShape,
  DEFAULT_SHAPE_TEXT_SIZE,
  fitPixelSquare,
  chartIdUnderShape,
  hasShapeClipboard,
  moveChartLayer,
  nextShape,
  packedDelta,
  pasteShape,
  removeChart,
  resolveActiveChartId,
  rectFromPoints,
  rectsOverlap,
  shapeIsBold,
  shapeIsFilled,
  shapeLayoutRect,
  shapeLocksAspect,
  shapeOpacity,
  shapeStrokeWidth,
  type Slide,
  type SlideChart,
  type SlideRect,
  type SlideShape,
  type SlideShapeKind,
} from '../lib/slides.ts'
import type { BarLabelMode } from '../lib/paint.ts'
import type { ChartKind, SheetTable } from '../lib/types.ts'
import { sameCssColor } from '../lib/color.ts'
import { exportSlideChartJpg } from '../lib/exportJpg.ts'
import { ColorPicker } from './ColorPicker.tsx'
import { EChart, type MarkHit } from './EChart.tsx'
import { RichFooter, type RichFooterHandle } from './RichFooter.tsx'

const X_ANGLES = [0, 30, 45, 90] as const
const HEAT_KINDS = new Set<ChartKind>(['cooccurrence', 'correlation', 'crosstab', 'time-share'])
const CATEGORY_X_KINDS = new Set<ChartKind>([
  'cooccurrence',
  'correlation',
  'crosstab',
  'time-share',
  'histogram',
  'boxplot',
  'time-count',
  'time-avg',
])
const CATEGORY_Y_KINDS = new Set<ChartKind>([
  'cooccurrence',
  'correlation',
  'crosstab',
  'time-share',
  'bar-category',
  'bar-multi',
  'completeness',
])
const VALUE_LABEL_KINDS = new Set<ChartKind>(['histogram', 'time-count', 'time-avg'])
const BAR_LABEL_KINDS = new Set<ChartKind>(['bar-category', 'bar-multi'])

type SlideCardProps = {
  slide: Slide
  table: SheetTable
  paletteId: string
  typeId: string
  onChange: (slide: Slide) => void
  onMove: (direction: -1 | 1) => void
  onRemove: () => void
  visible: boolean
}

type Selection =
  | { kind: 'chart'; id: string }
  | { kind: 'shape'; id: string }
  | { kind: 'group'; charts: string[]; shapes: string[] }
  | { kind: 'mark'; chartId: string; series: string; name: string; x: number; y: number }

const CORNERS = ['nw', 'ne', 'sw', 'se'] as const
let lastShapeSlideId: string | null = null

export function SlideCard({ slide, table, paletteId, typeId, onChange, onMove, onRemove, visible }: SlideCardProps) {
  const palette = getPalette(paletteId)
  const [selected, setSelected] = useState<Selection | null>(null)
  const [focusedChartId, setFocusedChartId] = useState<string | null>(null)
  const [menu, setMenu] = useState<'formas' | 'capa' | 'ejes' | 'datos' | 'cruce' | 'diapo' | null>(null)
  const [filterCol, setFilterCol] = useState<string | null>(null)
  const selectedChartId = resolveActiveChartId(slide.charts, selected, focusedChartId)
  const activeChart = slide.charts.find((item) => item.id === selectedChartId)
  const kind = activeChart?.analysis.kind ?? 'bar-category'
  const defaultYWidth = HEAT_KINDS.has(kind) ? HEAT_Y_WIDTH : BAR_Y_WIDTH
  const yWidth = activeChart?.yLabelWidth ?? defaultYWidth
  const xWidth = activeChart?.xLabelWidth ?? HEAT_X_WIDTH
  const axisFont = activeChart?.axisFontSize ?? 11
  const valuesOnPoints = activeChart?.valueLabels === 'points' || (activeChart?.valueLabels == null && kind === 'histogram')
  const viewTable = activeChart ? applyFilters(table, activeChart.filters) : table
  const hiddenCount = activeChart ? chartHiddenCount(activeChart.analysis, viewTable) : 0
  const canTrim = Boolean(activeChart && chartCanTrim(kind))
  const showingAll = Boolean(activeChart?.showAll)
  const canSplit = Boolean(activeChart && chartCanSplit(kind))
  const splitFields = activeChart ? splitColumns(activeChart.analysis, viewTable) : []
  const splitBy = activeChart?.splitBy
  const legendOrient = activeChart?.legendOrient === 'vertical' ? 'vertical' : 'horizontal'
  const legendSize = activeChart?.legendSize ?? 11
  const splitMode = activeChart?.splitMode ?? 'stack'
  const canBarLabel = Boolean(activeChart && BAR_LABEL_KINDS.has(kind))
  const barLabel: BarLabelMode = activeChart?.barLabel ?? (kind === 'bar-multi' ? 'percent' : 'both')
  const barEndSize = activeChart?.barEndSize ?? 12
  const barEndBold = Boolean(activeChart?.barEndBold)
  const barEndGap = activeChart?.barEndGap ?? 5
  const filterFields = filterColumns(table)
  const activeFilters = activeChart?.filters ?? []
  const filterPicks = filterCol ? filterValues(table, filterCol) : []
  const selectedFilterValues = filterCol ? (activeFilters.find((item) => item.column === filterCol)?.values ?? []) : []

  const canvasRef = useRef<HTMLDivElement>(null)
  const cardRef = useRef<HTMLElement>(null)
  const footerRef = useRef<RichFooterHandle>(null)
  const [footerBold, setFooterBold] = useState(false)
  const [canvasAspect, setCanvasAspect] = useState(16 / 9)
  const [canPaste, setCanPaste] = useState(() => hasShapeClipboard())
  const [marquee, setMarquee] = useState<SlideRect | null>(null)
  const chartPicked = selected?.kind === 'chart' || selected?.kind === 'mark'
  const selectedShape = selected?.kind === 'shape' ? slide.shapes.find((item) => item.id === selected.id) : undefined
  const capaEnabled = Boolean(selectedShape || chartPicked || canPaste)
  const selectedRef = useRef(selected)
  selectedRef.current = selected
  const canvasAspectRef = useRef(canvasAspect)
  canvasAspectRef.current = canvasAspect
  const selectedShapeRef = useRef(selectedShape)
  selectedShapeRef.current = selectedShape
  const slideRef = useRef(slide)
  slideRef.current = slide
  const patch = (partial: Partial<Slide>) => onChange({ ...slideRef.current, ...partial })
  const patchChart = (id: string, next: Partial<SlideChart>) => {
    patch({
      charts: slideRef.current.charts.map((item) => (item.id === id ? { ...item, ...next } : item)),
    })
  }
  const toggleFilterValue = (column: string, value: string) => {
    if (!activeChart) return
    const current = activeChart.filters ?? []
    const row = current.find((item) => item.column === column)
    if (!row) {
      patchChart(activeChart.id, { filters: [...current, { column, values: [value] }] })
      return
    }
    const values = row.values.includes(value) ? row.values.filter((item) => item !== value) : [...row.values, value]
    const next = values.length === 0
      ? current.filter((item) => item.column !== column)
      : current.map((item) => (item.column === column ? { ...item, values } : item))
    patchChart(activeChart.id, { filters: next.length ? next : undefined })
  }

  useEffect(() => {
    setFilterCol(null)
  }, [activeChart?.id])

  const chartIsOn = (id: string) =>
    (selected?.kind === 'chart' && selected.id === id) || (selected?.kind === 'group' && selected.charts.includes(id))
  const shapeIsOn = (id: string) =>
    (selected?.kind === 'shape' && selected.id === id) || (selected?.kind === 'group' && selected.shapes.includes(id))
  const groupPicked = selected?.kind === 'group'

  const pickChart = (id: string) => {
    const sel = selectedRef.current
    if (sel?.kind === 'group' && sel.charts.includes(id)) {
      setFocusedChartId(id)
      return
    }
    setFocusedChartId(id)
    setSelected({ kind: 'chart', id })
  }

  const pickShape = (id: string) => {
    const sel = selectedRef.current
    if (sel?.kind === 'group' && sel.shapes.includes(id)) return
    setSelected({ kind: 'shape', id })
    const shape = slideRef.current.shapes.find((item) => item.id === id)
    if (!shape) return
    const chartId = chartIdUnderShape(slideRef.current.charts, shape, canvasAspectRef.current)
    if (chartId) setFocusedChartId(chartId)
  }

  const startGroupDrag = (event: React.PointerEvent) => {
    event.preventDefault()
    event.stopPropagation()
    const canvas = event.currentTarget.closest('.slide-canvas')
    if (!canvas) return
    const sel = selectedRef.current
    if (sel?.kind !== 'group') return
    const box = canvas.getBoundingClientRect()
    const startX = event.clientX
    const startY = event.clientY
    const current = slideRef.current
    const charts = current.charts
      .filter((item) => sel.charts.includes(item.id))
      .map((item) => ({ id: item.id, ...item.frame }))
    const shapes = current.shapes.filter((item) => sel.shapes.includes(item.id))
    const visuals = [
      ...charts.map((item) => ({ x: item.x, y: item.y, w: item.w, h: item.h })),
      ...shapes.map((item) => shapeLayoutRect(item, canvasAspectRef.current)),
    ]
    const move = (next: PointerEvent) => {
      const dx = ((next.clientX - startX) / box.width) * 100
      const dy = ((next.clientY - startY) / box.height) * 100
      const delta = packedDelta(visuals, dx, dy)
      const live = slideRef.current
      patch({
        charts: live.charts.map((item) => {
          const origin = charts.find((chart) => chart.id === item.id)
          return origin ? { ...item, frame: { ...item.frame, x: origin.x + delta.dx, y: origin.y + delta.dy } } : item
        }),
        shapes: live.shapes.map((item) => {
          const origin = shapes.find((shape) => shape.id === item.id)
          return origin ? { ...item, x: origin.x + delta.dx, y: origin.y + delta.dy } : item
        }),
      })
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  const dragChart = (id: string, event: React.PointerEvent) => {
    const sel = selectedRef.current
    if (sel?.kind === 'group' && sel.charts.includes(id)) {
      startGroupDrag(event)
      return
    }
    pickChart(id)
    const chart = slideRef.current.charts.find((item) => item.id === id)
    if (!chart) return
    startRectDrag(event, chart.frame, (rect) => patchChart(id, { frame: rect }), 'move')
  }

  const startMarquee = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return
    event.preventDefault()
    const canvas = event.currentTarget
    const box = canvas.getBoundingClientRect()
    const startX = ((event.clientX - box.left) / box.width) * 100
    const startY = ((event.clientY - box.top) / box.height) * 100
    let dragged = false
    const move = (next: PointerEvent) => {
      if (!dragged && Math.hypot(next.clientX - event.clientX, next.clientY - event.clientY) < 4) return
      dragged = true
      const x = ((next.clientX - box.left) / box.width) * 100
      const y = ((next.clientY - box.top) / box.height) * 100
      setMarquee(rectFromPoints(startX, startY, x, y))
    }
    const up = (next: PointerEvent) => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      setMarquee(null)
      if (!dragged) {
        setSelected(null)
        setFocusedChartId(null)
        return
      }
      const x = ((next.clientX - box.left) / box.width) * 100
      const y = ((next.clientY - box.top) / box.height) * 100
      const area = rectFromPoints(startX, startY, x, y)
      if (area.w < 1 && area.h < 1) {
        setSelected(null)
        setFocusedChartId(null)
        return
      }
      const live = slideRef.current
      const charts = live.charts.filter((item) => rectsOverlap(item.frame, area)).map((item) => item.id)
      const shapes = live.shapes
        .filter((item) => rectsOverlap(shapeLayoutRect(item, canvasAspectRef.current), area))
        .map((item) => item.id)
      if (charts.length === 0 && shapes.length === 0) {
        setSelected(null)
        setFocusedChartId(null)
        return
      }
      if (charts.length === 1 && shapes.length === 0) {
        setFocusedChartId(charts[0] ?? null)
        setSelected({ kind: 'chart', id: charts[0]! })
        return
      }
      if (charts.length === 0 && shapes.length === 1) {
        setSelected({ kind: 'shape', id: shapes[0]! })
        return
      }
      if (charts[0]) setFocusedChartId(charts[0])
      setSelected({ kind: 'group', charts, shapes })
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  useEffect(() => {
    const sync = () => setCanPaste(hasShapeClipboard())
    window.addEventListener('shape-clipboard', sync)
    return () => window.removeEventListener('shape-clipboard', sync)
  }, [])

  useEffect(() => {
    if (selected?.kind === 'chart') setFocusedChartId(selected.id)
    if (selected?.kind === 'mark') setFocusedChartId(selected.chartId)
  }, [selected])

  useEffect(() => {
    if (focusedChartId && !slide.charts.some((item) => item.id === focusedChartId)) setFocusedChartId(null)
  }, [focusedChartId, slide.charts])

  useEffect(() => {
    const el = canvasRef.current
    if (!el) return
    const measure = () => {
      const height = el.clientHeight
      if (height < 1) return
      setCanvasAspect(el.clientWidth / height)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  const originalMark = useMemo(() => {
    if (selected?.kind !== 'mark') return palette.accent
    const chart = slide.charts.find((item) => item.id === selected.chartId)
    if (!chart) return palette.accent
    return fallbackMarkColor(
      chart.analysis,
      table,
      styleFrom(paletteId, {}, chartLayout(chart), typeId),
      selected.series,
      selected.name,
    )
  }, [palette.accent, paletteId, selected, slide.charts, table, typeId])
  const paintColors = useMemo(() => {
    const seen = new Set<string>()
    const colors: string[] = []
    for (const color of [originalMark, EMPHASIS_GRAY, ...palette.series]) {
      const key = color.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      colors.push(color)
    }
    return colors
  }, [originalMark, palette.series])

  const addShape = (kind: SlideShapeKind, filled = true) => {
    const z = slide.shapes.reduce((max, item) => Math.max(max, item.z), 0) + 1
    const shape = nextShape(kind, z, { filled })
    patch({ shapes: [...slide.shapes, shape] })
    setSelected({ kind: 'shape', id: shape.id })
  }

  const updateShape = (id: string, next: Partial<SlideShape>) => {
    patch({
      shapes: slide.shapes.map((item) => (item.id === id ? { ...item, ...next } : item)),
    })
  }

  const placeShape = (shape: SlideShape) => {
    const current = slideRef.current
    patch({ shapes: [...current.shapes, shape] })
    setSelected({ kind: 'shape', id: shape.id })
    lastShapeSlideId = current.id
  }

  const copySelected = () => {
    const current = selectedShapeRef.current
    if (!current) return false
    copyShape(current)
    setCanPaste(true)
    lastShapeSlideId = slideRef.current.id
    window.dispatchEvent(new Event('shape-clipboard'))
    return true
  }

  const pasteCopied = () => {
    const current = slideRef.current
    const z = current.shapes.reduce((max, item) => Math.max(max, item.z), 0) + 1
    const clone = pasteShape(z)
    if (!clone) return false
    placeShape(clone)
    return true
  }

  const duplicateSelected = () => {
    const current = selectedShapeRef.current
    if (!current) return
    const z = slideRef.current.shapes.reduce((max, item) => Math.max(max, item.z), 0) + 1
    copyShape(current)
    setCanPaste(true)
    window.dispatchEvent(new Event('shape-clipboard'))
    placeShape(cloneShape(current, z))
  }

  const dropSelectedChart = () => {
    const current = slideRef.current
    const id = selectedRef.current?.kind === 'chart' ? selectedRef.current.id : selectedRef.current?.kind === 'mark' ? selectedRef.current.chartId : activeChart?.id
    if (!id || current.charts.length <= 1) return
    patch(removeChart(current, id))
    setSelected(null)
    setFocusedChartId(null)
    setMenu(null)
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target
      if (target instanceof HTMLElement && target.closest('textarea, input')) return
      if (event.key === 'Delete' || event.key === 'Backspace') {
        if (selectedRef.current?.kind === 'chart' || selectedRef.current?.kind === 'mark') {
          if (slideRef.current.charts.length > 1) {
            event.preventDefault()
            dropSelectedChart()
          }
          return
        }
        if (selectedShapeRef.current) {
          event.preventDefault()
          patch({ shapes: slideRef.current.shapes.filter((item) => item.id !== selectedShapeRef.current?.id) })
          setSelected(null)
        }
        return
      }
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return
      const key = event.key.toLowerCase()
      if (key !== 'c' && key !== 'v' && key !== 'd') return
      if (lastShapeSlideId ? lastShapeSlideId !== slide.id : !selectedShapeRef.current) return
      if (key === 'c') {
        if (!copySelected()) return
        event.preventDefault()
        return
      }
      if (key === 'v') {
        if (!pasteCopied()) return
        event.preventDefault()
        return
      }
      if (!selectedShapeRef.current) return
      event.preventDefault()
      duplicateSelected()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [slide.id])

  const moveZ = (id: string, direction: 1 | -1) => {
    const ordered = [...slide.shapes].sort((a, b) => a.z - b.z)
    const index = ordered.findIndex((item) => item.id === id)
    const swap = ordered[index + direction]
    if (index < 0 || !swap) return
    const current = ordered[index]
    if (!current) return
    patch({
      shapes: slide.shapes.map((item) => {
        if (item.id === current.id) return { ...item, z: swap.z }
        if (item.id === swap.id) return { ...item, z: current.z }
        return item
      }),
    })
  }

  return (
    <article
      ref={cardRef}
      className="slide-card"
      onPointerDown={() => {
        lastShapeSlideId = slide.id
      }}
    >
      <div className="slide-toolbar">
        <SlideMenu label="Formas" open={menu === 'formas'} onToggle={() => setMenu(menu === 'formas' ? null : 'formas')}>
          <button type="button" className="ghost" onClick={() => { addShape('circle'); setMenu(null) }}>Círculo</button>
          <button type="button" className="ghost" onClick={() => { addShape('circle', false); setMenu(null) }}>Círculo (borde)</button>
          <button type="button" className="ghost" onClick={() => { addShape('square'); setMenu(null) }}>Cuadrado</button>
          <button type="button" className="ghost" onClick={() => { addShape('rect'); setMenu(null) }}>Rectángulo</button>
          <button type="button" className="ghost" onClick={() => { addShape('triangle'); setMenu(null) }}>Triángulo</button>
          <button type="button" className="ghost" onClick={() => { addShape('text'); setMenu(null) }}>Texto</button>
        </SlideMenu>
        <SlideMenu
          label="Capa"
          open={menu === 'capa'}
          disabled={!capaEnabled}
          onToggle={() => setMenu(menu === 'capa' ? null : 'capa')}
        >
          {chartPicked && activeChart ? (
            <>
              <button
                type="button"
                className="ghost"
                onClick={() => {
                  patch(moveChartLayer(slide, activeChart.id, 1))
                }}
              >
                Traer al frente
              </button>
              <button
                type="button"
                className="ghost"
                onClick={() => {
                  patch(moveChartLayer(slide, activeChart.id, -1))
                }}
              >
                Enviar atrás
              </button>
              <button
                type="button"
                className="ghost"
                disabled={slide.charts.length <= 1}
                onClick={dropSelectedChart}
              >
                Quitar gráfico
              </button>
            </>
          ) : null}
          {selectedShape ? (
            <>
              <button type="button" className="ghost" onClick={() => selectedShape && moveZ(selectedShape.id, 1)}>
                Traer al frente
              </button>
              <button type="button" className="ghost" onClick={() => selectedShape && moveZ(selectedShape.id, -1)}>
                Enviar atrás
              </button>
              <button
                type="button"
                className="ghost"
                onClick={() => {
                  copySelected()
                  setMenu(null)
                }}
              >
                Copiar
              </button>
              <button
                type="button"
                className="ghost"
                disabled={!canPaste}
                onClick={() => {
                  pasteCopied()
                  setMenu(null)
                }}
              >
                Pegar
              </button>
              <button
                type="button"
                className="ghost"
                onClick={() => {
                  duplicateSelected()
                  setMenu(null)
                }}
              >
                Duplicar
              </button>
              <button
                type="button"
                className="ghost"
                onClick={() => {
                  if (!selectedShape) return
                  patch({ shapes: slide.shapes.filter((item) => item.id !== selectedShape.id) })
                  setSelected(null)
                  setMenu(null)
                }}
              >
                Borrar
              </button>
            </>
          ) : null}
          {!selectedShape ? (
            <button
              type="button"
              className="ghost"
              disabled={!canPaste}
              onClick={() => {
                pasteCopied()
                setMenu(null)
              }}
            >
              Pegar forma
            </button>
          ) : null}
        </SlideMenu>
        <SlideMenu
          label="Ejes"
          open={menu === 'ejes'}
          wide
          onToggle={() => setMenu(menu === 'ejes' ? null : 'ejes')}
        >
          <div className="slide-axis-row">
            <span>Orientación eje X</span>
            <div className="slide-axis-picks">
              <button
                type="button"
                className={activeChart?.xRotate == null ? 'ghost is-on' : 'ghost'}
                disabled={!activeChart}
                onClick={() => activeChart && patchChart(activeChart.id, { xRotate: undefined })}
              >
                Auto
              </button>
              {X_ANGLES.map((angle) => (
                <button
                  key={angle}
                  type="button"
                  className={activeChart?.xRotate === angle ? 'ghost is-on' : 'ghost'}
                  disabled={!activeChart || !CATEGORY_X_KINDS.has(kind)}
                  onClick={() => activeChart && patchChart(activeChart.id, { xRotate: angle })}
                >
                  {angle}°
                </button>
              ))}
            </div>
          </div>
          <label className="slide-axis-row">
            <span>Ancho eje X ({xWidth} px)</span>
            <input
              type="range"
              min={40}
              max={240}
              step={4}
              value={xWidth}
              disabled={!activeChart || !CATEGORY_X_KINDS.has(kind)}
              onChange={(event) => activeChart && patchChart(activeChart.id, { xLabelWidth: Number(event.target.value) })}
            />
            <button
              type="button"
              className="link"
              disabled={!activeChart || activeChart.xLabelWidth == null}
              onClick={() => activeChart && patchChart(activeChart.id, { xLabelWidth: undefined })}
            >
              Auto
            </button>
          </label>
          <label className="slide-axis-row">
            <span>Ancho eje Y ({yWidth} px)</span>
            <input
              type="range"
              min={80}
              max={360}
              step={4}
              value={yWidth}
              disabled={!activeChart || !CATEGORY_Y_KINDS.has(kind)}
              onChange={(event) => activeChart && patchChart(activeChart.id, { yLabelWidth: Number(event.target.value) })}
            />
            <button
              type="button"
              className="link"
              disabled={!activeChart || activeChart.yLabelWidth == null}
              onClick={() => activeChart && patchChart(activeChart.id, { yLabelWidth: undefined })}
            >
              Auto
            </button>
          </label>
          <div className="slide-axis-row">
            <span>Números</span>
            <div className="slide-axis-picks">
              <button
                type="button"
                className={!valuesOnPoints ? 'ghost is-on' : 'ghost'}
                disabled={!activeChart || !VALUE_LABEL_KINDS.has(kind)}
                onClick={() => activeChart && patchChart(activeChart.id, { valueLabels: 'axis' })}
              >
                Eje Y
              </button>
              <button
                type="button"
                className={valuesOnPoints ? 'ghost is-on' : 'ghost'}
                disabled={!activeChart || !VALUE_LABEL_KINDS.has(kind)}
                onClick={() => activeChart && patchChart(activeChart.id, { valueLabels: 'points' })}
              >
                Sobre puntos
              </button>
            </div>
          </div>
          <label className="slide-axis-row">
            <span>Tamaño texto ejes ({axisFont} px)</span>
            <input
              type="range"
              min={8}
              max={24}
              step={1}
              value={axisFont}
              disabled={!activeChart}
              onChange={(event) => activeChart && patchChart(activeChart.id, { axisFontSize: Number(event.target.value) })}
            />
            <button
              type="button"
              className="link"
              disabled={!activeChart || activeChart.axisFontSize == null}
              onClick={() => activeChart && patchChart(activeChart.id, { axisFontSize: undefined })}
            >
              Auto
            </button>
          </label>
        </SlideMenu>
        <SlideMenu
          label="Datos"
          open={menu === 'datos'}
          wide
          disabled={!activeChart}
          onToggle={() => setMenu(menu === 'datos' ? null : 'datos')}
        >
          <p className="slide-axis-row">
            {!canTrim
              ? 'Este gráfico no resume categorías.'
              : hiddenCount <= 0
                ? 'Ya se muestran todos los valores.'
                : showingAll
                  ? hiddenCount === 1
                    ? 'Se muestra el valor que el resumen oculta.'
                    : `Se muestran los ${hiddenCount} valores que el resumen oculta.`
                  : hiddenCount === 1
                    ? 'Queda fuera 1 valor de menor total.'
                    : `Quedan fuera ${hiddenCount} valores de menor total.`}
          </p>
          <div className="slide-axis-picks">
            <button
              type="button"
              className={!showingAll ? 'ghost is-on' : 'ghost'}
              disabled={!activeChart || !canTrim || (hiddenCount <= 0 && !showingAll)}
              onClick={() => activeChart && patchChart(activeChart.id, { showAll: undefined })}
            >
              Resumen
            </button>
            <button
              type="button"
              className={showingAll ? 'ghost is-on' : 'ghost'}
              disabled={!activeChart || !canTrim || (hiddenCount <= 0 && !showingAll)}
              onClick={() => activeChart && patchChart(activeChart.id, { showAll: true })}
            >
              Mostrar todos
            </button>
          </div>
          {canBarLabel ? (
            <>
              <p className="slide-axis-row">Al final de la barra</p>
              <div className="slide-axis-picks">
                {(
                  [
                    ['none', 'Ocultar'],
                    ['count', 'Número'],
                    ['percent', '%'],
                    ['both', 'Ambos'],
                  ] as const
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    className={barLabel === mode ? 'ghost is-on' : 'ghost'}
                    onClick={() => activeChart && patchChart(activeChart.id, { barLabel: mode })}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <label className="slide-axis-row">
                <span>Tamaño del total ({barEndSize} px)</span>
                <input
                  type="range"
                  min={8}
                  max={32}
                  step={1}
                  value={barEndSize}
                  disabled={!activeChart}
                  onChange={(event) => activeChart && patchChart(activeChart.id, { barEndSize: Number(event.target.value) })}
                />
                <button
                  type="button"
                  className="link"
                  disabled={!activeChart || activeChart.barEndSize == null}
                  onClick={() => activeChart && patchChart(activeChart.id, { barEndSize: undefined })}
                >
                  Auto
                </button>
              </label>
              <div className="slide-axis-picks">
                <button
                  type="button"
                  className={!barEndBold ? 'ghost is-on' : 'ghost'}
                  disabled={!activeChart}
                  onClick={() => activeChart && patchChart(activeChart.id, { barEndBold: undefined })}
                >
                  Normal
                </button>
                <button
                  type="button"
                  className={barEndBold ? 'ghost is-on' : 'ghost'}
                  disabled={!activeChart}
                  onClick={() => activeChart && patchChart(activeChart.id, { barEndBold: true })}
                >
                  Negrita
                </button>
              </div>
              <label className="slide-axis-row">
                <span>Separación del total ({barEndGap} px)</span>
                <input
                  type="range"
                  min={-40}
                  max={80}
                  step={1}
                  value={barEndGap}
                  disabled={!activeChart}
                  onChange={(event) => activeChart && patchChart(activeChart.id, { barEndGap: Number(event.target.value) })}
                />
                <button
                  type="button"
                  className="link"
                  disabled={!activeChart || activeChart.barEndGap == null}
                  onClick={() => activeChart && patchChart(activeChart.id, { barEndGap: undefined })}
                >
                  Auto
                </button>
              </label>
              <p className="slide-axis-row">En cada tramo</p>
              <div className="slide-axis-picks">
                <button
                  type="button"
                  className={!activeChart?.segmentLabels ? 'ghost is-on' : 'ghost'}
                  disabled={!splitBy}
                  onClick={() => activeChart && patchChart(activeChart.id, { segmentLabels: undefined })}
                >
                  Ocultar
                </button>
                <button
                  type="button"
                  className={activeChart?.segmentLabels ? 'ghost is-on' : 'ghost'}
                  disabled={!splitBy}
                  onClick={() => activeChart && patchChart(activeChart.id, { segmentLabels: true })}
                >
                  Número
                </button>
              </div>
            </>
          ) : null}
          <p className="slide-axis-row">
            {filterFields.length === 0
              ? 'No hay columnas con pocos valores para filtrar.'
              : 'Filtra las filas que alimentan este gráfico.'}
          </p>
          {filterFields.length > 0 ? (
            <>
              <div className="slide-axis-picks">
                <button
                  type="button"
                  className={activeFilters.length === 0 ? 'ghost is-on' : 'ghost'}
                  onClick={() => activeChart && patchChart(activeChart.id, { filters: undefined })}
                >
                  Todos
                </button>
                {filterFields.map((field) => (
                  <button
                    key={field}
                    type="button"
                    className={filterCol === field || activeFilters.some((item) => item.column === field) ? 'ghost is-on' : 'ghost'}
                    onClick={() => setFilterCol(filterCol === field ? null : field)}
                  >
                    {field}
                  </button>
                ))}
              </div>
              {filterCol ? (
                <div className="slide-axis-picks">
                  {filterPicks.map((value) => (
                    <button
                      key={value}
                      type="button"
                      className={selectedFilterValues.includes(value) ? 'ghost is-on' : 'ghost'}
                      onClick={() => toggleFilterValue(filterCol, value)}
                    >
                      {value}
                    </button>
                  ))}
                </div>
              ) : null}
            </>
          ) : null}
        </SlideMenu>
        <SlideMenu
          label="Cruce"
          open={menu === 'cruce'}
          wide
          disabled={!activeChart}
          onToggle={() => setMenu(menu === 'cruce' ? null : 'cruce')}
        >
          <p className="slide-axis-row">
            {!canSplit
              ? 'Este gráfico no admite descomponer las barras.'
              : splitFields.length === 0
                ? 'No hay otro campo con pocos valores para cruzar.'
                : 'Elige un campo para ver de qué se compone cada barra.'}
          </p>
          {canSplit && splitFields.length > 0 ? (
            <>
              <div className="slide-axis-picks">
                <button
                  type="button"
                  className={!splitBy ? 'ghost is-on' : 'ghost'}
                  onClick={() => activeChart && patchChart(activeChart.id, { splitBy: undefined, splitMode: undefined })}
                >
                  Ninguno
                </button>
                {splitFields.map((field) => (
                  <button
                    key={field}
                    type="button"
                    className={splitBy === field ? 'ghost is-on' : 'ghost'}
                    onClick={() =>
                      activeChart &&
                      patchChart(activeChart.id, { splitBy: field, splitMode: splitBy ? splitMode : 'stack' })
                    }
                  >
                    {field}
                  </button>
                ))}
              </div>
              <p className="slide-axis-row">Cómo mostrarlo</p>
              <div className="slide-axis-picks">
                <button
                  type="button"
                  className={splitBy && splitMode === 'stack' ? 'ghost is-on' : 'ghost'}
                  disabled={!splitBy}
                  onClick={() => activeChart && patchChart(activeChart.id, { splitMode: 'stack' })}
                >
                  Apilar
                </button>
                <button
                  type="button"
                  className={splitBy && splitMode === 'group' ? 'ghost is-on' : 'ghost'}
                  disabled={!splitBy}
                  onClick={() => activeChart && patchChart(activeChart.id, { splitMode: 'group' })}
                >
                  Agrupar
                </button>
                <button
                  type="button"
                  className={splitBy && splitMode === 'share' ? 'ghost is-on' : 'ghost'}
                  disabled={!splitBy}
                  onClick={() => activeChart && patchChart(activeChart.id, { splitMode: 'share' })}
                >
                  % de la barra
                </button>
              </div>
              <p className="slide-axis-row">Leyenda</p>
              <div className="slide-axis-picks">
                <button
                  type="button"
                  className={splitBy && legendOrient === 'horizontal' ? 'ghost is-on' : 'ghost'}
                  disabled={!splitBy}
                  onClick={() => activeChart && patchChart(activeChart.id, { legendOrient: 'horizontal' })}
                >
                  Horizontal
                </button>
                <button
                  type="button"
                  className={splitBy && legendOrient === 'vertical' ? 'ghost is-on' : 'ghost'}
                  disabled={!splitBy}
                  onClick={() => activeChart && patchChart(activeChart.id, { legendOrient: 'vertical' })}
                >
                  Vertical
                </button>
                <button
                  type="button"
                  className="ghost"
                  disabled={!splitBy || (activeChart?.legendX == null && activeChart?.legendY == null)}
                  onClick={() =>
                    activeChart && patchChart(activeChart.id, { legendX: undefined, legendY: undefined })
                  }
                >
                  Restablecer
                </button>
              </div>
              <label className="slide-axis-row">
                <span>Tamaño leyenda ({legendSize} px)</span>
                <input
                  type="range"
                  min={8}
                  max={32}
                  step={1}
                  value={legendSize}
                  disabled={!splitBy}
                  onChange={(event) =>
                    activeChart && patchChart(activeChart.id, { legendSize: Number(event.target.value) })
                  }
                />
                <button
                  type="button"
                  className="link"
                  disabled={!splitBy || activeChart?.legendSize == null}
                  onClick={() => activeChart && patchChart(activeChart.id, { legendSize: undefined })}
                >
                  Auto
                </button>
              </label>
              <p className="slide-axis-row">Arrastra la leyenda sobre el gráfico para moverla.</p>
            </>
          ) : null}
        </SlideMenu>
        <SlideMenu label="Diapositiva" open={menu === 'diapo'} onToggle={() => setMenu(menu === 'diapo' ? null : 'diapo')}>
          <button type="button" className="ghost" onClick={() => onMove(-1)}>Subir</button>
          <button type="button" className="ghost" onClick={() => onMove(1)}>Bajar</button>
          {slide.charts.length > 1 && (chartPicked || activeChart) ? (
            <button type="button" className="ghost" onClick={dropSelectedChart}>
              Quitar gráfico
            </button>
          ) : null}
          <button type="button" className="ghost" onClick={onRemove}>Quitar diapositiva</button>
        </SlideMenu>
        <button
          type="button"
          className="ghost"
          disabled={!activeChart}
          onClick={() => {
            if (!activeChart) return
            void exportSlideChartJpg(activeChart, table, paletteId, typeId, canvasRef.current)
          }}
        >
          Exportar JPG
        </button>
      </div>

      <div
        className="slide-stage"
        data-slide-id={slide.id}
        style={{
          background: palette.card,
          color: palette.ink,
          borderColor: palette.line,
          ['--slide-accent' as string]: palette.accent,
          ['--slide-muted' as string]: palette.muted,
          ['--slide-title-band' as string]: slideTitleBand(palette),
          ['--slide-footer-band' as string]: slideFooterBand(palette),
        }}
      >
        <textarea
          className="slide-title"
          value={slide.title}
          rows={1}
          onChange={(event) => patch({ title: event.target.value })}
          style={{ color: slideTitleColor(palette), background: slideTitleBand(palette) }}
        />
        <div
          ref={canvasRef}
          className="slide-canvas"
          onPointerDown={startMarquee}
        >
          {slide.charts.length === 0 ? (
            <p className="muted empty-chart">No hay datos suficientes para este gráfico.</p>
          ) : (
            slide.charts.map((chart) => (
              <SlideChartFrame
                key={chart.id}
                chart={chart}
                table={table}
                paletteId={paletteId}
                typeId={typeId}
                selected={chartIsOn(chart.id)}
                showHandles={!groupPicked}
                visible={visible}
                onSelect={() => pickChart(chart.id)}
                onFrame={(frame) => patchChart(chart.id, { frame })}
                onDrag={(event) => dragChart(chart.id, event)}
                onMarkClick={
                  allowsMarkPaint(chart.analysis.kind)
                    ? (hit: MarkHit) => {
                        setFocusedChartId(chart.id)
                        setSelected({
                          kind: 'mark',
                          chartId: chart.id,
                          series: hit.series,
                          name: hit.name,
                          x: hit.clientX,
                          y: hit.clientY,
                        })
                      }
                    : undefined
                }
                onLegendMove={
                  chart.splitBy
                    ? (x, y) => patchChart(chart.id, { legendX: x, legendY: y })
                    : undefined
                }
              />
            ))
          )}
          {[...slide.shapes]
            .sort((a, b) => a.z - b.z)
            .map((shape) => (
              <ShapeNode
                key={shape.id}
                shape={shape}
                aspect={canvasAspect}
                selected={shapeIsOn(shape.id)}
                showHandles={!groupPicked}
                fallback={shape.kind === 'text' ? palette.ink : palette.accent}
                onSelect={() => pickShape(shape.id)}
                onChange={(next) => updateShape(shape.id, next)}
                onMoveStart={(event) => {
                  const sel = selectedRef.current
                  if (sel?.kind !== 'group' || !sel.shapes.includes(shape.id)) return false
                  startGroupDrag(event)
                  return true
                }}
              />
            ))}
          {marquee ? (
            <div
              className="slide-marquee"
              style={{
                left: `${marquee.x}%`,
                top: `${marquee.y}%`,
                width: `${marquee.w}%`,
                height: `${marquee.h}%`,
              }}
            />
          ) : null}
        </div>
        <div className="slide-foot" style={{ background: slideFooterBand(palette) }}>
          <RichFooter
            ref={footerRef}
            value={slide.footer}
            onChange={(footer) => patch({ footer })}
            onBoldChange={setFooterBold}
            style={{ color: palette.ink }}
          />
        </div>
      </div>
      <div className="slide-bold-tools">
        <button
          type="button"
          className={footerBold ? 'ghost is-on' : 'ghost'}
          title="Negrita (Ctrl+B)"
          onMouseDown={(event) => {
            event.preventDefault()
            footerRef.current?.toggleBold()
          }}
        >
          Negrita
        </button>
      </div>

      {selected?.kind === 'mark' ? (
        <ColorPop
          x={selected.x}
          y={selected.y}
          colors={paintColors}
          labels={['Original', 'Gris']}
          value={slide.charts.find((item) => item.id === selected.chartId)?.marks[markKey(selected.series, selected.name)] ?? originalMark}
          onPick={(color, close) => {
            const chart = slide.charts.find((item) => item.id === selected.chartId)
            if (!chart) return
            const key = markKey(selected.series, selected.name)
            const marks = { ...chart.marks }
            if (sameCssColor(color, originalMark)) delete marks[key]
            else marks[key] = color
            patchChart(chart.id, { marks })
            if (close) setSelected(null)
          }}
          onClose={() => setSelected(null)}
        />
      ) : null}

      {selectedShape ? (
        <div className="shape-color">
          <span>{selectedShape.kind === 'text' ? 'Color del texto' : 'Color de la forma'}</span>
          <button type="button" className="link" onClick={() => updateShape(selectedShape.id, { fill: null })}>
            Paleta
          </button>
          <ColorRow
            colors={[selectedShape.kind === 'text' ? palette.ink : palette.accent, EMPHASIS_GRAY, ...palette.series]}
            onPick={(color) => updateShape(selectedShape.id, { fill: color })}
          />
          <input
            type="color"
            value={selectedShape.fill ?? (selectedShape.kind === 'text' ? palette.ink : palette.accent)}
            onChange={(event) => updateShape(selectedShape.id, { fill: event.target.value })}
            aria-label="Color libre"
          />
          {selectedShape.kind !== 'text' ? (
            <div className="slide-axis-picks">
              <button
                type="button"
                className={shapeIsFilled(selectedShape) ? 'ghost is-on' : 'ghost'}
                onClick={() => updateShape(selectedShape.id, { filled: true })}
              >
                Relleno
              </button>
              <button
                type="button"
                className={!shapeIsFilled(selectedShape) ? 'ghost is-on' : 'ghost'}
                onClick={() => updateShape(selectedShape.id, { filled: false })}
              >
                Solo borde
              </button>
            </div>
          ) : null}
          {selectedShape.kind !== 'text' && !shapeIsFilled(selectedShape) ? (
            <label className="shape-text-size">
              <span>Grosor del borde ({shapeStrokeWidth(selectedShape)} px)</span>
              <input
                type="range"
                min={1}
                max={16}
                step={1}
                value={shapeStrokeWidth(selectedShape)}
                onChange={(event) => updateShape(selectedShape.id, { strokeWidth: Number(event.target.value) })}
              />
            </label>
          ) : null}
          <label className="shape-text-size">
            <span>Opacidad ({shapeOpacity(selectedShape)} %)</span>
            <input
              type="range"
              min={10}
              max={100}
              step={5}
              value={shapeOpacity(selectedShape)}
              onChange={(event) => updateShape(selectedShape.id, { opacity: Number(event.target.value) })}
            />
          </label>
          {selectedShape.kind === 'text' ? (
            <>
              <button
                type="button"
                className={shapeIsBold(selectedShape) ? 'ghost is-on' : 'ghost'}
                onClick={() => updateShape(selectedShape.id, { fontWeight: shapeIsBold(selectedShape) ? 400 : 700 })}
              >
                Negrita
              </button>
              <label className="shape-text-size">
                <span>Tamaño del texto ({selectedShape.fontSize ?? DEFAULT_SHAPE_TEXT_SIZE} px)</span>
                <input
                  type="range"
                  min={12}
                  max={72}
                  step={1}
                  value={selectedShape.fontSize ?? DEFAULT_SHAPE_TEXT_SIZE}
                  onChange={(event) => updateShape(selectedShape.id, { fontSize: Number(event.target.value) })}
                />
              </label>
            </>
          ) : null}
        </div>
      ) : null}
    </article>
  )
}

function SlideChartFrame({
  chart,
  table,
  paletteId,
  typeId,
  selected,
  showHandles,
  visible,
  onSelect,
  onFrame,
  onDrag,
  onMarkClick,
  onLegendMove,
}: {
  chart: SlideChart
  table: SheetTable
  paletteId: string
  typeId: string
  selected: boolean
  showHandles: boolean
  visible: boolean
  onSelect: () => void
  onFrame: (frame: SlideRect) => void
  onDrag: (event: React.PointerEvent) => void
  onMarkClick?: (hit: MarkHit) => void
  onLegendMove?: (x: number, y: number) => void
}) {
  const palette = getPalette(paletteId)
  const layout = useMemo(() => chartLayout(chart), [chart])
  const data = useMemo(() => applyFilters(table, chart.filters), [table, chart.filters])
  const style = useMemo(() => styleFrom(paletteId, chart.marks, layout, typeId), [paletteId, chart.marks, layout, typeId])
  const option = useMemo(() => buildChartOption(chart.analysis, data, style), [chart.analysis, data, style])
  const natural = useMemo(
    () => chartCanvasHeight(chart.analysis, data, layout),
    [chart.analysis, data, layout],
  )
  if (!option) {
    return (
      <p
        className="muted empty-chart"
        style={{
          position: 'absolute',
          left: `${chart.frame.x}%`,
          top: `${chart.frame.y}%`,
          width: `${chart.frame.w}%`,
        }}
      >
        No hay datos suficientes para este gráfico.
      </p>
    )
  }
  return (
    <div
      className={selected ? 'chart-frame is-on' : 'chart-frame'}
      data-chart-id={chart.id}
      style={{
        left: `${chart.frame.x}%`,
        top: `${chart.frame.y}%`,
        width: `${chart.frame.w}%`,
        height: `${chart.frame.h}%`,
      }}
      onPointerDown={onSelect}
    >
      <div
        className="chart-drag"
        style={{ color: palette.muted }}
        onPointerDown={onDrag}
      >
        Mover gráfico
      </div>
      <div className="chart-canvas" onPointerDown={onSelect}>
        <EChart
          option={option}
          height={natural}
          fill
          visible={visible}
          onMarkClick={onMarkClick}
          onLegendMove={onLegendMove}
        />
      </div>
      {selected && showHandles
        ? CORNERS.map((corner) => (
            <button
              key={corner}
              type="button"
              className={`handle handle-${corner}`}
              aria-label={corner}
              onPointerDown={(event) => {
                onSelect()
                startRectDrag(event, chart.frame, (rect) => onFrame(clampRect(rect, 18)), corner)
              }}
            />
          ))
        : null}
    </div>
  )
}

function SlideMenu({
  label,
  open,
  disabled,
  wide,
  onToggle,
  children,
}: {
  label: string
  open: boolean
  disabled?: boolean
  wide?: boolean
  onToggle: () => void
  children: ReactNode
}) {
  return (
    <div className="slide-menu">
      <button type="button" className={open ? 'ghost is-on' : 'ghost'} disabled={disabled} onClick={onToggle}>
        {label}
      </button>
      {open ? (
        <>
          <div className="slide-menu-back" onPointerDown={onToggle} />
          <div className={wide ? 'slide-menu-panel is-wide' : 'slide-menu-panel'}>{children}</div>
        </>
      ) : null}
    </div>
  )
}

function shapeSvgPaint(color: string, filled: boolean, strokeWidth: number) {
  if (filled) return { fill: color, stroke: 'none' }
  return {
    fill: 'none',
    stroke: color,
    strokeWidth,
    vectorEffect: 'non-scaling-stroke' as const,
    strokeLinejoin: 'miter' as const,
    pointerEvents: 'stroke' as const,
  }
}

function shapeHitPaint(strokeWidth: number) {
  return {
    fill: 'none',
    stroke: 'transparent',
    strokeWidth: Math.max(16, strokeWidth + 10),
    vectorEffect: 'non-scaling-stroke' as const,
    pointerEvents: 'stroke' as const,
  }
}

function ShapeNode({
  shape,
  aspect,
  selected,
  showHandles,
  fallback,
  onSelect,
  onChange,
  onMoveStart,
}: {
  shape: SlideShape
  aspect: number
  selected: boolean
  showHandles: boolean
  fallback: string
  onSelect: () => void
  onChange: (next: Partial<SlideShape>) => void
  onMoveStart?: (event: React.PointerEvent) => boolean
}) {
  const fill = shape.fill ?? fallback
  const lock = shapeLocksAspect(shape.kind)
  const filled = shapeIsFilled(shape)
  const stroke = shapeStrokeWidth(shape)
  const box = shapeLayoutRect(shape, aspect)
  const [editing, setEditing] = useState(false)
  const textRef = useRef<HTMLTextAreaElement>(null)
  const selectedRef = useRef(selected)
  const started = useRef(false)
  selectedRef.current = selected

  useEffect(() => {
    if (started.current) return
    started.current = true
    if (shape.kind !== 'text' || !selected) return
    setEditing(true)
    queueMicrotask(() => textRef.current?.select())
  }, [selected, shape.kind])

  useEffect(() => {
    if (!selected) setEditing(false)
  }, [selected])

  useEffect(() => {
    if (editing) textRef.current?.focus()
  }, [editing])

  const persist = (rect: SlideRect) => {
    onChange(lock ? fitPixelSquare(rect, aspect, 'max') : clampRect(rect, 4))
  }

  return (
    <div
      className={[
        selected ? 'shape-node is-on' : 'shape-node',
        editing ? 'is-editing' : '',
        !filled && shape.kind !== 'text' ? 'is-stroke' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      style={{
        left: `${box.x}%`,
        top: `${box.y}%`,
        width: `${box.w}%`,
        height: `${box.h}%`,
        zIndex: shape.z + 2,
        ['--shape-opacity' as string]: String(shapeOpacity(shape) / 100),
      }}
      onPointerDown={(event) => {
        const wasSelected = selectedRef.current
        onSelect()
        if (editing && event.target !== event.currentTarget) return
        if (onMoveStart?.(event)) return
        startRectDrag(event, box, persist, 'move', () => {
          if (shape.kind === 'text' && wasSelected) setEditing(true)
        })
      }}
      onDoubleClick={() => {
        if (shape.kind !== 'text') return
        setEditing(true)
      }}
    >
      {shape.kind === 'text' ? (
        <textarea
          ref={textRef}
          className="shape-text"
          value={shape.text ?? ''}
          readOnly={!editing}
          style={{
            color: fill,
            fontSize: `${shape.fontSize ?? DEFAULT_SHAPE_TEXT_SIZE}px`,
            fontWeight: shape.fontWeight ?? 400,
          }}
          onPointerDown={(event) => {
            if (editing) event.stopPropagation()
          }}
          onChange={(event) => onChange({ text: event.target.value })}
          onBlur={() => setEditing(false)}
          onKeyDown={(event) => {
            if (event.key !== 'Escape') return
            event.currentTarget.blur()
            setEditing(false)
          }}
        />
      ) : (
        <svg viewBox="0 0 100 100" preserveAspectRatio={lock ? 'xMidYMid meet' : 'none'} className="shape-svg">
          {shape.kind === 'circle' ? (
            <>
              {!filled ? <ellipse cx="50" cy="50" rx="50" ry="50" {...shapeHitPaint(stroke)} /> : null}
              <ellipse cx="50" cy="50" rx="50" ry="50" {...shapeSvgPaint(fill, filled, stroke)} />
            </>
          ) : null}
          {shape.kind === 'square' || shape.kind === 'rect' ? (
            <>
              {!filled ? <rect x="0" y="0" width="100" height="100" {...shapeHitPaint(stroke)} /> : null}
              <rect x="0" y="0" width="100" height="100" {...shapeSvgPaint(fill, filled, stroke)} />
            </>
          ) : null}
          {shape.kind === 'triangle' ? (
            <>
              {!filled ? <polygon points="50,0 100,100 0,100" {...shapeHitPaint(stroke)} /> : null}
              <polygon points="50,0 100,100 0,100" {...shapeSvgPaint(fill, filled, stroke)} />
            </>
          ) : null}
        </svg>
      )}
      {selected && showHandles && shape.kind === 'text' ? (
        <button
          type="button"
          className="shape-drag"
          onPointerDown={(event) => {
            event.stopPropagation()
            onSelect()
            if (onMoveStart?.(event)) return
            startRectDrag(event, box, persist, 'move')
          }}
        >
          Mover
        </button>
      ) : null}
      {selected && showHandles
        ? CORNERS.map((corner) => (
            <button
              key={corner}
              type="button"
              className={`handle handle-${corner}`}
              aria-label={corner}
              onPointerDown={(event) => {
                event.stopPropagation()
                startRectDrag(event, box, persist, corner)
              }}
            />
          ))
        : null}
    </div>
  )
}

function startRectDrag(
  event: React.PointerEvent,
  origin: SlideRect,
  onMove: (rect: SlideRect) => void,
  mode: 'move' | (typeof CORNERS)[number],
  onTap?: () => void,
) {
  event.preventDefault()
  event.stopPropagation()
  const canvas = event.currentTarget.closest('.slide-canvas')
  if (!canvas) return
  const box = canvas.getBoundingClientRect()
  const startX = event.clientX
  const startY = event.clientY
  let dragged = false
  const move = (next: PointerEvent) => {
    const dx = ((next.clientX - startX) / box.width) * 100
    const dy = ((next.clientY - startY) / box.height) * 100
    if (!dragged && Math.hypot(next.clientX - startX, next.clientY - startY) < 4) return
    dragged = true
    if (mode === 'move') {
      onMove({ ...origin, x: origin.x + dx, y: origin.y + dy })
      return
    }
    let { x, y, w, h } = origin
    if (mode.includes('e')) w = origin.w + dx
    if (mode.includes('s')) h = origin.h + dy
    if (mode.includes('w')) {
      x = origin.x + dx
      w = origin.w - dx
    }
    if (mode.includes('n')) {
      y = origin.y + dy
      h = origin.h - dy
    }
    onMove({ x, y, w, h })
  }
  const up = () => {
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    if (!dragged) onTap?.()
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
}

function ColorPop({
  x,
  y,
  colors,
  labels,
  value,
  onPick,
  onClose,
}: {
  x: number
  y: number
  colors: string[]
  labels: string[]
  value: string
  onPick: (color: string, close: boolean) => void
  onClose: () => void
}) {
  return (
    <div className="color-pop-back" onPointerDown={onClose}>
      <div
        className="color-pop"
        style={{ left: Math.min(x, window.innerWidth - 220), top: Math.min(y, window.innerHeight - 320) }}
        onPointerDown={(event) => event.stopPropagation()}
      >
        <div className="color-named">
          {labels.map((label, index) => (
            <button
              key={label}
              type="button"
              className="ghost"
              onClick={() => onPick(colors[index]!, true)}
            >
              {label}
            </button>
          ))}
        </div>
        <ColorRow colors={colors.slice(labels.length)} onPick={(color) => onPick(color, true)} />
        <ColorPicker value={value} onChange={(color) => onPick(color, false)} />
      </div>
    </div>
  )
}

function ColorRow({
  colors,
  labels = [],
  onPick,
}: {
  colors: string[]
  labels?: string[]
  onPick: (color: string) => void
}) {
  return (
    <div className="color-row">
      {colors.map((color, index) => (
        <button
          key={`${color}-${index}`}
          type="button"
          className="swatch"
          title={labels[index] ?? color}
          style={{ background: color }}
          onClick={() => onPick(color)}
        >
          {labels[index] ? <span>{labels[index]}</span> : null}
        </button>
      ))}
    </div>
  )
}
