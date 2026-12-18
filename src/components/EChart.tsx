import { useEffect, useLayoutEffect, useRef } from 'react'
import type { EChartsCoreOption } from 'echarts/core'
import { echarts } from '../echarts-setup.ts'
import { SCATTER_MARK, SERIES_MAIN } from '../lib/paint.ts'

export type MarkHit = {
  series: string
  name: string
  clientX: number
  clientY: number
}

type EChartProps = {
  option: EChartsCoreOption
  height: number
  fill?: boolean
  visible?: boolean
  onMarkClick?: (hit: MarkHit) => void
  onLegendMove?: (x: number, y: number) => void
}

type ChartInstance = ReturnType<typeof echarts.init>

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

type LegendInternals = {
  getModel: () => { getComponent: (name: string) => unknown }
  getViewOfComponentModel: (model: unknown) => {
    group?: { getBoundingRect: () => { x: number; y: number; width: number; height: number }; transform?: number[] }
  }
}

function legendBox(chart: ChartInstance): { x: number; y: number; width: number; height: number } | null {
  try {
    const internals = chart as unknown as LegendInternals
    const model = internals.getModel().getComponent('legend')
    if (!model) return null
    const view = internals.getViewOfComponentModel(model)
    const group = view?.group
    if (!group) return null
    const rect = group.getBoundingRect()
    const t = group.transform
    if (t && t.length >= 6) {
      return {
        x: rect.x * t[0] + rect.y * t[2] + t[4],
        y: rect.x * t[1] + rect.y * t[3] + t[5],
        width: Math.abs(rect.width * t[0] + rect.height * t[2]),
        height: Math.abs(rect.width * t[1] + rect.height * t[3]),
      }
    }
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
  } catch {
    return null
  }
}

function insideLegend(chart: ChartInstance, offsetX: number, offsetY: number) {
  const box = legendBox(chart)
  if (!box) return false
  const pad = 6
  return (
    offsetX >= box.x - pad &&
    offsetX <= box.x + box.width + pad &&
    offsetY >= box.y - pad &&
    offsetY <= box.y + box.height + pad
  )
}

export function EChart({ option, height, fill, visible = true, onMarkClick, onLegendMove }: EChartProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const chartRef = useRef<ChartInstance | null>(null)
  const clickRef = useRef(onMarkClick)
  const moveRef = useRef(onLegendMove)
  const skipClickRef = useRef(false)
  useEffect(() => {
    clickRef.current = onMarkClick
    moveRef.current = onLegendMove
  }, [onMarkClick, onLegendMove])

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const chart = echarts.init(host, undefined, { renderer: 'canvas' })
    chartRef.current = chart
    chart.on('click', (params) => {
      if (skipClickRef.current) {
        skipClickRef.current = false
        return
      }
      const handler = clickRef.current
      if (!handler) return
      const event = params.event?.event as MouseEvent | undefined
      if (params.componentType === 'legend') {
        handler({
          series: String(params.name ?? params.seriesName ?? ''),
          name: SCATTER_MARK,
          clientX: event?.clientX ?? 0,
          clientY: event?.clientY ?? 0,
        })
        return
      }
      if (params.componentType !== 'series' || params.seriesType === 'heatmap') return
      const data = params.data
      const named =
        data && typeof data === 'object' && 'mark' in data ? String((data as { mark?: string }).mark ?? '') : ''
      const seriesName = String(params.seriesName || SERIES_MAIN)
      const splitSeries = seriesName !== SERIES_MAIN
      const name =
        params.seriesType === 'scatter' || splitSeries ? SCATTER_MARK : named || String(params.name ?? '')
      handler({
        series: seriesName,
        name,
        clientX: event?.clientX ?? 0,
        clientY: event?.clientY ?? 0,
      })
    })
    const startLegendDrag = (event: { clientX: number; clientY: number; preventDefault?: () => void }) => {
      if (!moveRef.current) return
      event.preventDefault?.()
      const box = legendBox(chart)
      const width = host.clientWidth || 1
      const heightPx = host.clientHeight || 1
      const origin = box ?? { x: width * 0.5, y: 0 }
      const startX = (origin.x / width) * 100
      const startY = (origin.y / heightPx) * 100
      const originClientX = event.clientX
      const originClientY = event.clientY
      let moved = false
      const onMove = (next: PointerEvent) => {
        const dx = ((next.clientX - originClientX) / width) * 100
        const dy = ((next.clientY - originClientY) / heightPx) * 100
        if (!moved && Math.hypot(next.clientX - originClientX, next.clientY - originClientY) < 5) return
        moved = true
        skipClickRef.current = true
        const x = clamp(startX + dx, 0, 88)
        const y = clamp(startY + dy, 0, 88)
        chart.setOption({ legend: { left: `${x}%`, top: `${y}%`, right: 'auto', bottom: 'auto' } })
        host.dataset.legendX = String(x)
        host.dataset.legendY = String(y)
      }
      const onUp = () => {
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', onUp)
        if (!moved) return
        const x = Number(host.dataset.legendX)
        const y = Number(host.dataset.legendY)
        if (Number.isFinite(x) && Number.isFinite(y)) moveRef.current?.(x, y)
      }
      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onUp)
    }
    chart.getZr().on('mousedown', (zrEvent: { offsetX: number; offsetY: number; event?: MouseEvent }) => {
      if (!insideLegend(chart, zrEvent.offsetX, zrEvent.offsetY)) return
      const native = zrEvent.event
      if (!native) return
      startLegendDrag(native)
    })
    let lastWidth = 0
    let lastHeight = 0
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width ?? 0
      const nextHeight = entries[0]?.contentRect.height ?? 0
      if (Math.abs(width - lastWidth) < 0.5 && Math.abs(nextHeight - lastHeight) < 0.5) return
      lastWidth = width
      lastHeight = nextHeight
      chart.resize({ width: host.clientWidth, height: host.clientHeight })
    })
    observer.observe(host)
    return () => {
      observer.disconnect()
      chart.dispose()
      chartRef.current = null
    }
  }, [])

  useEffect(() => {
    chartRef.current?.setOption(option, true)
    void document.fonts.ready.then(() => {
      chartRef.current?.setOption(option, true)
    })
  }, [option])

  useLayoutEffect(() => {
    if (!visible) return
    const host = hostRef.current
    const chart = chartRef.current
    if (!host || !chart) return
    chart.resize({ width: host.clientWidth, height: fill ? host.clientHeight : height })
  }, [fill, height, visible])

  return <div className="chart-canvas" ref={hostRef} style={{ height: fill ? '100%' : height }} />
}
