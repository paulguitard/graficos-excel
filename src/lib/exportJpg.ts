import { echarts } from '../echarts-setup.ts'
import { buildChartOption } from './charts.ts'
import { liveChartHost } from './exportSvg.ts'
import { styleFrom } from './paint.ts'
import { applyFilters } from './rows.ts'
import { chartLayout, type SlideChart } from './slides.ts'
import type { SheetTable } from './types.ts'

export const JPG_DPI = 300
export const JPG_PIXEL_RATIO = JPG_DPI / 96
export const JPG_QUALITY = 0.95

export function jpgFileName(title: string): string {
  const base =
    title
      .trim()
      .replace(/[<>:"/\\|?*]+/g, '-')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '') || 'grafico'
  return `${base}.jpg`
}

export function patchJpegDpi(bytes: Uint8Array, dpi: number): Uint8Array {
  const out = new Uint8Array(bytes)
  for (let i = 0; i < out.length - 11; i++) {
    if (out[i] !== 0x4a || out[i + 1] !== 0x46 || out[i + 2] !== 0x49 || out[i + 3] !== 0x46 || out[i + 4] !== 0) continue
    out[i + 7] = 1
    out[i + 8] = (dpi >> 8) & 0xff
    out[i + 9] = dpi & 0xff
    out[i + 10] = (dpi >> 8) & 0xff
    out[i + 11] = dpi & 0xff
    break
  }
  return out
}

function downloadJpeg(filename: string, bytes: Uint8Array) {
  const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
    type: 'image/jpeg',
  })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

function jpegFromCanvas(canvas: HTMLCanvasElement): Uint8Array {
  const url = canvas.toDataURL('image/jpeg', JPG_QUALITY)
  const raw = url.split(',')[1] ?? ''
  const binary = atob(raw)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return patchJpegDpi(bytes, JPG_DPI)
}

export async function exportSlideChartJpg(
  chart: SlideChart,
  table: SheetTable,
  paletteId: string,
  typeId: string,
  root: ParentNode | null,
): Promise<boolean> {
  const layout = chartLayout(chart)
  const style = styleFrom(paletteId, chart.marks, layout, typeId)
  const host = liveChartHost(root, chart.id)
  let live = host ? echarts.getInstanceByDom(host) : undefined
  let scratch: HTMLDivElement | null = null
  if (!live) {
    const data = applyFilters(table, chart.filters)
    const option = buildChartOption(chart.analysis, data, style)
    if (!option) return false
    scratch = document.createElement('div')
    scratch.style.cssText = 'position:fixed;left:-99999px;top:0;width:1280px;height:720px;'
    document.body.appendChild(scratch)
    live = echarts.init(scratch, undefined, { renderer: 'canvas', width: 1280, height: 720 })
    live.setOption({ ...option, animation: false, backgroundColor: style.palette.card }, true)
  } else if (host) {
    live.resize({ width: host.clientWidth, height: host.clientHeight })
  }
  try {
    const canvas = live.renderToCanvas({
      pixelRatio: JPG_PIXEL_RATIO,
      backgroundColor: style.palette.card,
    })
    downloadJpeg(jpgFileName(chart.analysis.title), jpegFromCanvas(canvas))
    return true
  } finally {
    if (scratch && live) {
      live.dispose()
      scratch.remove()
    }
  }
}
