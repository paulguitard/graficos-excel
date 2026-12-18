import { jsPDF } from 'jspdf'
import { buildChartOption } from './charts.ts'
import { applyFilters } from './rows.ts'
import { echarts } from '../echarts-setup.ts'
import { styleFrom } from './paint.ts'
import { getPalette, slideFooterBand, slideTitleBand, slideTitleColor } from './palettes.ts'
import { profileSheet } from './profile.ts'
import { parseMarkdownRuns, wrapMeasuredLines } from './richText.ts'
import {
  chartLayout,
  shapeIsBold,
  shapeIsFilled,
  shapeOpacity,
  shapeStrokeWidth,
  type Slide,
  type SlideChart,
  type SlideShape,
} from './slides.ts'
import { getTypePack, type TypePack } from './typepacks.ts'
import type { WorkbookData } from './types.ts'

const PAGE_W = 13.333
const PAGE_H = 7.5
const PX_W = 1920
const PX_H = 1080
const EXPORT_SCALE = 2
const JPEG_QUALITY = 0.86
const TITLE_RATIO = 0.075
const FOOTER_RATIO = 0.16
const INSET = PX_W * 0.08

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean)
  if (words.length === 0) return []
  const lines: string[] = []
  let current = ''
  for (const word of words) {
    const next = current ? `${current} ${word}` : word
    if (ctx.measureText(next).width <= maxWidth) {
      current = next
    } else {
      if (current) lines.push(current)
      current = word
    }
  }
  if (current) lines.push(current)
  return lines
}

function nextPaint(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  })
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('image'))
    img.src = src
  })
}

function mapRect(stageBox: DOMRect, el: Element, scale: number, ox: number, oy: number) {
  const box = el.getBoundingClientRect()
  return {
    x: ox + (box.left - stageBox.left) * scale,
    y: oy + (box.top - stageBox.top) * scale,
    w: box.width * scale,
    h: box.height * scale,
  }
}

function cssPx(style: CSSStyleDeclaration, name: string, percentOf = 0): number {
  const raw = style.getPropertyValue(name).trim()
  const value = Number.parseFloat(raw)
  if (!Number.isFinite(value)) return 0
  if (raw.endsWith('px')) return value
  if (raw.endsWith('%') || raw.endsWith('cqw') || raw.endsWith('cqh')) return (percentOf * value) / 100
  if (raw.endsWith('em')) return value * (Number.parseFloat(style.fontSize) || 16)
  return 0
}

function canvasFont(style: CSSStyleDeclaration, scale: number): string {
  const weight = style.fontWeight || '400'
  const size = (Number.parseFloat(style.fontSize) || 16) * scale
  return `${weight} ${size}px ${style.fontFamily}`
}

function lineHeightPx(style: CSSStyleDeclaration, scale: number): number {
  const raw = style.lineHeight
  const fontSize = Number.parseFloat(style.fontSize) || 16
  if (!raw || raw === 'normal') return fontSize * 1.2 * scale
  if (raw.endsWith('px')) return Number.parseFloat(raw) * scale
  const numeric = Number.parseFloat(raw)
  if (Number.isFinite(numeric) && numeric > 0 && numeric < 10) return fontSize * numeric * scale
  return fontSize * 1.2 * scale
}

function elementText(el: HTMLElement): string {
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) return el.value
  return el.textContent ?? ''
}

type PaintRun = { text: string; font: string; color: string }

function styleRunsFrom(el: HTMLElement, scale: number): PaintRun[] {
  const runs: PaintRun[] = []
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent ?? ''
      if (!text) return
      const parent = node.parentElement ?? el
      const style = getComputedStyle(parent)
      runs.push({ text, font: canvasFont(style, scale), color: style.color })
      return
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return
    if ((node as Element).tagName === 'BR') {
      const style = getComputedStyle(el)
      runs.push({ text: '\n', font: canvasFont(style, scale), color: style.color })
      return
    }
    node.childNodes.forEach(walk)
  }
  el.childNodes.forEach(walk)
  if (runs.length === 0) {
    const text = elementText(el)
    if (text) {
      const style = getComputedStyle(el)
      runs.push({ text, font: canvasFont(style, scale), color: style.color })
    }
  }
  return runs
}

function drawTextBox(
  ctx: CanvasRenderingContext2D,
  el: HTMLElement,
  stageBox: DOMRect,
  scale: number,
  ox: number,
  oy: number,
  maxLines: number,
) {
  const style = getComputedStyle(el)
  const rect = mapRect(stageBox, el, scale, ox, oy)
  const band = style.backgroundColor
  if (band && band !== 'transparent' && !/^rgba\(\s*0,\s*0,\s*0,\s*0\s*\)$/.test(band)) {
    ctx.fillStyle = band
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h)
  }
  const padL = cssPx(style, 'padding-left', rect.w / scale) * scale
  const padR = cssPx(style, 'padding-right', rect.w / scale) * scale
  const padT = cssPx(style, 'padding-top', rect.w / scale) * scale
  const borderL = cssPx(style, 'border-left-width') * scale
  const borderB = cssPx(style, 'border-bottom-width') * scale
  if (borderL > 0) {
    ctx.fillStyle = style.borderLeftColor
    ctx.fillRect(rect.x, rect.y, borderL, rect.h)
  }
  if (borderB > 0) {
    ctx.fillStyle = style.borderBottomColor
    ctx.fillRect(rect.x, rect.y + rect.h - borderB, rect.w, borderB)
  }
  ctx.textBaseline = 'alphabetic'
  if ('letterSpacing' in ctx) {
    const spacing = cssPx(style, 'letter-spacing')
    ;(ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${spacing * scale}px`
  }
  const maxWidth = Math.max(20, rect.w - borderL - padL - padR)
  const runs =
    el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement
      ? [{ text: elementText(el), font: canvasFont(style, scale), color: style.color }]
      : styleRunsFrom(el, scale)
  const lines = wrapMeasuredLines((run) => {
    ctx.font = run.font
    return ctx.measureText(run.text).width
  }, runs, maxWidth).slice(0, maxLines)
  const height = lineHeightPx(style, scale)
  ctx.font = canvasFont(style, scale)
  const sample = ctx.measureText(lines[0]?.[0]?.text || 'Hg')
  const ascent = sample.fontBoundingBoxAscent || (Number.parseFloat(style.fontSize) || 16) * scale * 0.8
  const descent = sample.fontBoundingBoxDescent || 0
  const lead = Math.max(0, (height - ascent - descent) / 2)
  const y0 = rect.y + padT + lead + ascent
  lines.forEach((line, index) => {
    let x = rect.x + borderL + padL
    const y = y0 + index * height
    for (const run of line) {
      ctx.font = run.font
      ctx.fillStyle = run.color
      ctx.fillText(run.text, x, y)
      x += ctx.measureText(run.text).width
    }
  })
}

async function drawLiveChart(
  ctx: CanvasRenderingContext2D,
  host: HTMLElement,
  stageBox: DOMRect,
  scale: number,
  ox: number,
  oy: number,
) {
  const dest = mapRect(stageBox, host, scale, ox, oy)
  if (dest.w < 4 || dest.h < 4) return
  const chart = echarts.getInstanceByDom(host)
  if (!chart) return
  chart.resize({ width: host.clientWidth, height: host.clientHeight })
  const destPxW = dest.w * EXPORT_SCALE
  const destPxH = dest.h * EXPORT_SCALE
  const ratioW = host.clientWidth > 0 ? destPxW / host.clientWidth : EXPORT_SCALE
  const ratioH = host.clientHeight > 0 ? destPxH / host.clientHeight : EXPORT_SCALE
  const pixelRatio = Math.min(4, Math.max(1, ratioW, ratioH))
  const url = chart.getDataURL({ type: 'png', pixelRatio, backgroundColor: 'rgba(0,0,0,0)' })
  const img = await loadImage(url)
  ctx.drawImage(img, dest.x, dest.y, dest.w, dest.h)
}

async function drawLiveShape(
  ctx: CanvasRenderingContext2D,
  node: HTMLElement,
  stageBox: DOMRect,
  scale: number,
  ox: number,
  oy: number,
) {
  const dest = mapRect(stageBox, node, scale, ox, oy)
  const alpha = Number.parseFloat(getComputedStyle(node).getPropertyValue('--shape-opacity')) || 1
  ctx.save()
  ctx.globalAlpha *= Number.isFinite(alpha) ? alpha : 1
  const text = node.querySelector('textarea')
  if (text instanceof HTMLTextAreaElement) {
    drawTextBox(ctx, text, stageBox, scale, ox, oy, 8)
    ctx.restore()
    return
  }
  const svg = node.querySelector('svg')
  if (!svg) {
    ctx.restore()
    return
  }
  const clone = svg.cloneNode(true) as SVGElement
  clone.setAttribute('width', String(Math.max(1, dest.w)))
  clone.setAttribute('height', String(Math.max(1, dest.h)))
  const xml = new XMLSerializer().serializeToString(clone)
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`
  const img = await loadImage(url)
  ctx.drawImage(img, dest.x, dest.y, dest.w, dest.h)
  ctx.restore()
}

async function paintLiveStage(ctx: CanvasRenderingContext2D, stage: HTMLElement, fill: string) {
  const box = stage.getBoundingClientRect()
  ctx.fillStyle = fill
  ctx.fillRect(0, 0, PX_W, PX_H)
  if (box.width < 8 || box.height < 8) return false
  const scale = Math.min(PX_W / box.width, PX_H / box.height)
  const ox = (PX_W - box.width * scale) / 2
  const oy = (PX_H - box.height * scale) / 2
  ctx.fillStyle = getComputedStyle(stage).backgroundColor || fill
  ctx.fillRect(ox, oy, box.width * scale, box.height * scale)

  const title = stage.querySelector('.slide-title')
  if (title instanceof HTMLElement) {
    drawTextBox(ctx, title, box, scale, ox, oy, 2)
  }

  const hosts = [...stage.querySelectorAll('.chart-canvas')]
  if (hosts.length > 0) {
    for (const host of hosts) {
      if (host instanceof HTMLElement) await drawLiveChart(ctx, host, box, scale, ox, oy)
    }
  } else {
    const empty = stage.querySelector('.empty-chart')
    if (empty instanceof HTMLElement) {
      const style = getComputedStyle(empty)
      const rect = mapRect(box, empty, scale, ox, oy)
      ctx.fillStyle = style.color
      ctx.font = canvasFont(style, scale)
      ctx.textBaseline = 'top'
      ctx.fillText(empty.textContent ?? '', rect.x, rect.y)
    }
  }

  const shapes = [...stage.querySelectorAll('.shape-node')].sort((a, b) => {
    const z = (el: Element) => Number.parseFloat(getComputedStyle(el).zIndex) || 0
    return z(a) - z(b)
  })
  for (const node of shapes) {
    if (node instanceof HTMLElement) await drawLiveShape(ctx, node, box, scale, ox, oy)
  }

  const foot = stage.querySelector('.slide-foot')
  if (foot instanceof HTMLElement) {
    const style = getComputedStyle(foot)
    const rect = mapRect(box, foot, scale, ox, oy)
    const band = style.backgroundColor
    if (band && band !== 'transparent' && !/^rgba\(\s*0,\s*0,\s*0,\s*0\s*\)$/.test(band)) {
      ctx.fillStyle = band
      ctx.fillRect(rect.x, rect.y, rect.w, rect.h)
    }
  }
  const footer = stage.querySelector('.slide-footer')
  if (footer instanceof HTMLElement) {
    drawTextBox(ctx, footer, box, scale, ox, oy, 4)
  }
  return true
}

function chartImage(
  chart: SlideChart,
  table: ReturnType<typeof profileSheet>,
  paletteId: string,
  typeId: string,
  width: number,
  height: number,
): string | null {
  const option = buildChartOption(
    chart.analysis,
    applyFilters(table, chart.filters),
    styleFrom(paletteId, chart.marks, chartLayout(chart), typeId),
  )
  if (!option) return null
  const host = document.createElement('div')
  host.style.width = `${width}px`
  host.style.height = `${height}px`
  host.style.position = 'fixed'
  host.style.left = '-4000px'
  host.style.top = '0'
  document.body.appendChild(host)
  const instance = echarts.init(host, undefined, { renderer: 'canvas', width, height })
  instance.setOption(option, true)
  const url = instance.getDataURL({ type: 'png', pixelRatio: EXPORT_SCALE, backgroundColor: 'rgba(0,0,0,0)' })
  instance.dispose()
  host.remove()
  return url
}

function drawShape(
  ctx: CanvasRenderingContext2D,
  shape: SlideShape,
  left: number,
  top: number,
  width: number,
  height: number,
  fallback: string,
  typePack: TypePack,
) {
  const x = left + (shape.x / 100) * width
  const y = top + (shape.y / 100) * height
  const w = (shape.w / 100) * width
  const h = (shape.h / 100) * height
  const fill = shape.fill ?? fallback
  const filled = shapeIsFilled(shape)
  ctx.save()
  ctx.globalAlpha *= shapeOpacity(shape) / 100
  ctx.fillStyle = fill
  ctx.strokeStyle = fill
  ctx.lineWidth = Math.max(1, shapeStrokeWidth(shape) * (width / 960))
  ctx.lineJoin = 'miter'
  try {
    if (shape.kind === 'circle' || shape.kind === 'square') {
      const side = Math.min(w, h)
      const ox = x + (w - side) / 2
      const oy = y + (h - side) / 2
      const inset = filled ? 0 : ctx.lineWidth / 2
      if (shape.kind === 'circle') {
        ctx.beginPath()
        ctx.ellipse(ox + side / 2, oy + side / 2, Math.max(1, side / 2 - inset), Math.max(1, side / 2 - inset), 0, 0, Math.PI * 2)
        if (filled) ctx.fill()
        else ctx.stroke()
        return
      }
      if (filled) ctx.fillRect(ox, oy, side, side)
      else ctx.strokeRect(ox + inset, oy + inset, Math.max(1, side - ctx.lineWidth), Math.max(1, side - ctx.lineWidth))
      return
    }
    if (shape.kind === 'rect') {
      if (filled) ctx.fillRect(x, y, w, h)
      else ctx.strokeRect(x + ctx.lineWidth / 2, y + ctx.lineWidth / 2, Math.max(1, w - ctx.lineWidth), Math.max(1, h - ctx.lineWidth))
      return
    }
    if (shape.kind === 'triangle') {
      ctx.beginPath()
      ctx.moveTo(x + w / 2, y)
      ctx.lineTo(x + w, y + h)
      ctx.lineTo(x, y + h)
      ctx.closePath()
      if (filled) ctx.fill()
      else ctx.stroke()
      return
    }
    const size = shape.fontSize ?? Math.max(18, h * 0.38)
    const weight = shapeIsBold(shape) ? '700' : '400'
    ctx.font = `${weight} ${size}px ${typePack.textFamily}`
    ctx.textBaseline = 'top'
    const lines = wrapText(ctx, shape.text ?? '', w)
    const lineH = size * 1.25
    lines.forEach((line, index) => {
      ctx.fillText(line, x, y + index * lineH, w)
    })
  } finally {
    ctx.restore()
  }
}

async function paintFallback(
  ctx: CanvasRenderingContext2D,
  slide: Slide,
  workbook: WorkbookData,
  paletteId: string,
  typeId: string,
) {
  const palette = getPalette(paletteId)
  const typePack = getTypePack(typeId)
  ctx.fillStyle = palette.card
  ctx.fillRect(0, 0, PX_W, PX_H)

  const titleH = PX_H * TITLE_RATIO
  const footerH = PX_H * FOOTER_RATIO
  const canvasTop = titleH
  const canvasH = PX_H - canvasTop - footerH
  ctx.fillStyle = slideTitleBand(palette)
  ctx.fillRect(0, 0, PX_W, titleH)
  ctx.fillStyle = slideTitleColor(palette)
  ctx.font = `${typePack.titleWeight} 44px ${typePack.titleFamily}`
  ctx.textBaseline = 'alphabetic'
  const titleSize = 44
  const titlePad = titleSize * 0.32
  const titleLine = titleSize * 1.15
  const titleLines = wrapText(ctx, slide.title, PX_W - INSET * 2).slice(0, 1)
  titleLines.forEach((line, lineIndex) => {
    ctx.fillText(line, INSET, titlePad + titleSize * 0.8 + lineIndex * titleLine)
  })

  const sheet = workbook.sheets[slide.sheetName]
  const table = profileSheet(slide.sheetName, sheet?.headers ?? [], sheet?.rows ?? [])
  for (const chart of slide.charts) {
    const chartX = (chart.frame.x / 100) * PX_W
    const chartY = canvasTop + (chart.frame.y / 100) * canvasH
    const chartW = Math.max(80, (chart.frame.w / 100) * PX_W)
    const chartH = Math.max(80, (chart.frame.h / 100) * canvasH)
    const image = chartImage(chart, table, paletteId, typeId, Math.round(chartW), Math.round(chartH))
    if (image) {
      const img = await loadImage(image)
      ctx.drawImage(img, chartX, chartY, chartW, chartH)
    }
  }

  const ordered = [...slide.shapes].sort((a, b) => a.z - b.z)
  for (const shape of ordered) {
    drawShape(ctx, shape, 0, canvasTop, PX_W, canvasH, shape.kind === 'text' ? palette.ink : palette.accent, typePack)
  }

  ctx.fillStyle = slideFooterBand(palette)
  ctx.fillRect(0, PX_H - footerH, PX_W, footerH)
  ctx.fillStyle = palette.ink
  ctx.textBaseline = 'alphabetic'
  const footerRuns = parseMarkdownRuns(slide.footer)
  const measureFooter = (run: { text: string; bold: boolean }) => {
    ctx.font = `${run.bold ? 700 : 400} 22px ${typePack.textFamily}`
    return ctx.measureText(run.text).width
  }
  const footerLines = wrapMeasuredLines(measureFooter, footerRuns, PX_W - INSET * 2).slice(0, 4)
  footerLines.forEach((line, lineIndex) => {
    let x = INSET
    const y = PX_H - 22 - (footerLines.length - 1 - lineIndex) * 32
    for (const run of line) {
      ctx.font = `${run.bold ? 700 : 400} 22px ${typePack.textFamily}`
      ctx.fillText(run.text, x, y)
      x += ctx.measureText(run.text).width
    }
  })
}

export async function exportSlidesPdf(
  slides: Slide[],
  workbook: WorkbookData,
  paletteId: string,
  typeId: string,
  fileName: string,
): Promise<void> {
  if (slides.length === 0) return
  const palette = getPalette(paletteId)
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'in', format: [PAGE_W, PAGE_H] })
  const canvas = document.createElement('canvas')
  canvas.width = PX_W * EXPORT_SCALE
  canvas.height = PX_H * EXPORT_SCALE
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.setTransform(EXPORT_SCALE, 0, 0, EXPORT_SCALE, 0, 0)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'

  document.body.classList.add('is-pdf-export')
  await document.fonts.ready.catch(() => undefined)
  await nextPaint()

  try {
    for (let i = 0; i < slides.length; i += 1) {
      const slide = slides[i]
      if (!slide) continue
      ctx.fillStyle = palette.card
      ctx.fillRect(0, 0, PX_W, PX_H)
      const stage = document.querySelector(`[data-slide-id="${slide.id}"]`)
      if (stage instanceof HTMLElement) stage.scrollIntoView({ block: 'center', inline: 'nearest' })
      await nextPaint()
      const painted =
        stage instanceof HTMLElement ? await paintLiveStage(ctx, stage, palette.card).catch(() => false) : false
      if (!painted) await paintFallback(ctx, slide, workbook, paletteId, typeId)

      const page = canvas.toDataURL('image/jpeg', JPEG_QUALITY)
      if (i > 0) pdf.addPage([PAGE_W, PAGE_H], 'landscape')
      pdf.addImage(page, 'JPEG', 0, 0, PAGE_W, PAGE_H)
    }
  } finally {
    document.body.classList.remove('is-pdf-export')
  }

  const base = fileName.replace(/\.[^.]+$/, '') || 'diapositivas'
  pdf.save(`${base}.pdf`)
}
