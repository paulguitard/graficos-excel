import type { EChartsCoreOption } from 'echarts/core'
import { echarts } from '../echarts-setup.ts'
import { buildChartOption } from './charts.ts'
import { styleFrom } from './paint.ts'
import { applyFilters } from './rows.ts'
import { chartLayout, type SlideChart } from './slides.ts'
import type { SheetTable } from './types.ts'

export const SVG_EXPORT_SCALE = 4

const SIZE_KEYS = new Set([
  'fontSize',
  'lineHeight',
  'itemWidth',
  'itemHeight',
  'itemGap',
  'symbolSize',
  'symbolOffset',
  'barWidth',
  'barMaxWidth',
  'barMinWidth',
  'barMinHeight',
  'borderWidth',
  'borderRadius',
  'shadowBlur',
  'shadowOffsetX',
  'shadowOffsetY',
  'width',
  'height',
  'distance',
  'length',
  'length2',
  'margin',
  'padding',
  'offset',
  'left',
  'right',
  'top',
  'bottom',
  'lineWidth',
])

export function svgExportSize(width: number, height: number): { width: number; height: number } {
  return { width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) }
}

export function svgPresentationSize(
  width: number,
  height: number,
  scale = SVG_EXPORT_SCALE,
): { width: number; height: number } {
  const size = svgExportSize(width, height)
  return { width: size.width * scale, height: size.height * scale }
}

export function svgFileName(title: string): string {
  const base =
    title
      .trim()
      .replace(/[<>:"/\\|?*]+/g, '-')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '') || 'grafico'
  return `${base}.svg`
}

export function scaleChartOption<T>(input: T, scale: number, key?: string): T {
  if (typeof input === 'number' && key && SIZE_KEYS.has(key) && Number.isFinite(input)) {
    return (input * scale) as T
  }
  if (Array.isArray(input)) {
    if (key && SIZE_KEYS.has(key) && input.every((item) => typeof item === 'number' || item == null)) {
      return input.map((item) => (typeof item === 'number' ? item * scale : item)) as T
    }
    return input.map((item) => scaleChartOption(item, scale)) as T
  }
  if (input && typeof input === 'object') {
    const out: Record<string, unknown> = {}
    for (const [name, value] of Object.entries(input)) {
      out[name] = scaleChartOption(value, scale, name)
    }
    return out as T
  }
  return input
}

export function inlineSvgCss(svg: string): string {
  const rules = new Map<string, string>()
  const next = svg.replace(/<style[^>]*>[\s\S]*?<\/style>/gi, (block) => {
    const body = block
      .replace(/<\/?style[^>]*>/gi, '')
      .replace(/<!\[CDATA\[|\]\]>/g, '')
    for (const match of body.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
      const selector = match[1].trim()
      if (selector.includes(':')) continue
      const classes = selector.match(/\.([A-Za-z0-9_-]+)/g) ?? []
      for (const cls of classes) rules.set(cls.slice(1), match[2])
    }
    return ''
  })
  return next.replace(/<([A-Za-z][\w:-]*)([^>]*?)\sclass="([^"]+)"([^>]*)>/g, (_all, tag, pre, classNames, post) => {
    const attrs = cssToAttrs(
      classNames
        .split(/\s+/)
        .map((name: string) => rules.get(name) ?? '')
        .join(';'),
    )
    return `<${tag}${mergeSvgAttrs(`${pre} ${post}`, attrs)}>`
  })
}

function cssToAttrs(css: string): Record<string, string> {
  const attrs: Record<string, string> = {}
  for (const part of css.split(';')) {
    const colon = part.indexOf(':')
    if (colon < 0) continue
    const name = part.slice(0, colon).trim().toLowerCase()
    let value = part.slice(colon + 1).trim()
    if (!name || !value || name === 'cursor') continue
    if ((name === 'font-size' || name === 'stroke-width' || name === 'letter-spacing') && value.endsWith('px')) {
      value = value.slice(0, -2)
    }
    attrs[name] = value
  }
  return attrs
}

function mergeSvgAttrs(existing: string, extra: Record<string, string>): string {
  const used = new Set<string>()
  const kept = existing.replace(/\s+([A-Za-z_:][\w:.-]*)="([^"]*)"/g, (chunk, name: string) => {
    const key = name.toLowerCase()
    if (extra[key] == null) return chunk
    used.add(key)
    return ` ${name}="${extra[key]}"`
  })
  const added = Object.entries(extra)
    .filter(([name]) => !used.has(name))
    .map(([name, value]) => ` ${name}="${value}"`)
    .join('')
  return `${kept.replace(/\s+$/, '')}${added}`
}

export function flattenSvgForOffice(svg: string): string {
  let out = svg.replace(/<([A-Za-z][\w:-]*)([^>]*?)\sstyle="([^"]+)"([^>]*)>/g, (_all, tag, pre, css, post) => {
    return `<${tag}${mergeSvgAttrs(`${pre} ${post}`, cssToAttrs(css))}>`
  })
  out = out.replace(/<text\b([^>]*)>/g, (_all, attrs: string) => `<text${flattenTextAttrs(attrs)}>`)
  out = out.replace(/transform="translate\(([^"]*)\)"/g, (_all, nums: string) => {
    const [tx, ty] = parseTranslate(nums)
    return `transform="matrix(1 0 0 1 ${tx} ${ty})"`
  })
  return out
}

function flattenTextAttrs(attrs: string): string {
  const transform = attrs.match(/\stransform="translate\(([^"]*)\)"/)
  const [tx, ty] = transform ? parseTranslate(transform[1]) : [0, 0]
  const fontSize = Number.parseFloat(attrValue(attrs, 'font-size') || '0') || 0
  const baseline = attrValue(attrs, 'dominant-baseline')
  const x0 = Number.parseFloat(attrValue(attrs, 'x') || '0') || 0
  const y0 = Number.parseFloat(attrValue(attrs, 'y') || '0') || 0
  let y = y0 + ty
  if (baseline === 'central' || baseline === 'middle') y += fontSize * 0.35
  let next = attrs
  next = next.replace(/\stransform="[^"]*"/, '')
  next = next.replace(/\sdominant-baseline="[^"]*"/, '')
  next = replaceAttr(next, 'x', String(roundSvg(x0 + tx)))
  next = replaceAttr(next, 'y', String(roundSvg(y)))
  return next
}

function attrValue(attrs: string, name: string): string | null {
  const match = attrs.match(new RegExp(`\\s${name}="([^"]*)"`, 'i'))
  return match ? match[1] : null
}

function parseTranslate(value: string): [number, number] {
  const parts = value.trim().split(/[\s,]+/).map(Number)
  return [parts[0] || 0, parts[1] || 0]
}

function roundSvg(value: number): number {
  return Math.round(value * 1000) / 1000
}

export function polishChartSvg(svg: string, width: number, height: number): string {
  let out = flattenSvgForOffice(inlineSvgCss(svg)).trim()
  if (!out.includes('xmlns=')) {
    out = out.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"')
  }
  out = out.replace(/<svg\b([^>]*)>/, (_all, attrs: string) => {
    let next = attrs
    next = replaceAttr(next, 'width', String(width))
    next = replaceAttr(next, 'height', String(height))
    next = replaceAttr(next, 'viewBox', `0 0 ${width} ${height}`)
    next = replaceAttr(next, 'preserveAspectRatio', 'xMidYMid meet')
    return `<svg${next}>`
  })
  return `<?xml version="1.0" encoding="UTF-8" standalone="no"?>\n${out}`
}

function replaceAttr(attrs: string, name: string, value: string): string {
  const pattern = new RegExp(`\\s${name}="[^"]*"`, 'i')
  if (pattern.test(attrs)) return attrs.replace(pattern, ` ${name}="${value}"`)
  return `${attrs} ${name}="${value}"`
}

export function liveChartHost(root: ParentNode | null, chartId: string): HTMLElement | null {
  if (!root) return null
  const frame = root.querySelector(`[data-chart-id="${cssEscape(chartId)}"]`)
  if (!(frame instanceof HTMLElement)) return null
  for (const node of frame.querySelectorAll('.chart-canvas')) {
    if (node instanceof HTMLElement && echarts.getInstanceByDom(node)) return node
  }
  return null
}

function cssEscape(value: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') return CSS.escape(value)
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
}

export function renderChartOptionSvg(option: EChartsCoreOption, width: number, height: number, background?: string): string {
  const host = document.createElement('div')
  host.style.cssText = `position:fixed;left:-99999px;top:0;width:${width}px;height:${height}px;`
  document.body.appendChild(host)
  const chart = echarts.init(host, undefined, { renderer: 'svg', width, height })
  try {
    chart.setOption(
      {
        ...option,
        animation: false,
        silent: true,
        backgroundColor: background ?? (option.backgroundColor as string | undefined) ?? 'transparent',
      },
      true,
    )
    chart.resize({ width, height })
    return polishChartSvg(chart.renderToSVGString({ useViewBox: true }), width, height)
  } finally {
    chart.dispose()
    host.remove()
  }
}

export function downloadSvgFile(filename: string, svg: string) {
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

export function exportSlideChartSvg(
  chart: SlideChart,
  table: SheetTable,
  paletteId: string,
  typeId: string,
  root: ParentNode | null,
): boolean {
  const layout = chartLayout(chart)
  const style = styleFrom(paletteId, chart.marks, layout, typeId)
  const data = applyFilters(table, chart.filters)
  const option = buildChartOption(chart.analysis, data, style)
  if (!option) return false
  const host = liveChartHost(root, chart.id)
  const live = host ? echarts.getInstanceByDom(host) : undefined
  const rawW = live?.getWidth() || host?.clientWidth || 0
  const rawH = live?.getHeight() || host?.clientHeight || 0
  const size = svgExportSize(rawW || 1280, rawH || 720)
  const presentation = svgPresentationSize(size.width, size.height)
  const scaled = scaleChartOption(option, SVG_EXPORT_SCALE)
  const svg = renderChartOptionSvg(scaled, presentation.width, presentation.height, style.palette.card)
  downloadSvgFile(svgFileName(chart.analysis.title), svg)
  return true
}
