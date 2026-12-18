export type Rgba = { r: number; g: number; b: number; a: number }
export type Hsv = { h: number; s: number; v: number }

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n))
}

function byte(n: number): number {
  return Math.round(clamp(n, 0, 255))
}

function hexByte(n: number): string {
  return byte(n).toString(16).padStart(2, '0')
}

export function parseCssColor(input: string): Rgba | null {
  const value = input.trim().toLowerCase()
  const hex = value.match(/^#([0-9a-f]{3,8})$/)
  if (hex) {
    const raw = hex[1]!
    if (raw.length === 3 || raw.length === 4) {
      const r = Number.parseInt(raw[0]! + raw[0]!, 16)
      const g = Number.parseInt(raw[1]! + raw[1]!, 16)
      const b = Number.parseInt(raw[2]! + raw[2]!, 16)
      const a = raw.length === 4 ? Number.parseInt(raw[3]! + raw[3]!, 16) / 255 : 1
      return { r, g, b, a }
    }
    if (raw.length === 6 || raw.length === 8) {
      const r = Number.parseInt(raw.slice(0, 2), 16)
      const g = Number.parseInt(raw.slice(2, 4), 16)
      const b = Number.parseInt(raw.slice(4, 6), 16)
      const a = raw.length === 8 ? Number.parseInt(raw.slice(6, 8), 16) / 255 : 1
      return { r, g, b, a }
    }
    return null
  }
  const rgb = value.match(/^rgba?\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)(?:\s*,\s*([0-9.]+))?\s*\)$/)
  if (!rgb) return null
  return {
    r: byte(Number(rgb[1])),
    g: byte(Number(rgb[2])),
    b: byte(Number(rgb[3])),
    a: rgb[4] == null ? 1 : clamp(Number(rgb[4]), 0, 1),
  }
}

export function formatCssColor({ r, g, b, a }: Rgba): string {
  const alpha = clamp(a, 0, 1)
  if (alpha >= 0.995) return `#${hexByte(r)}${hexByte(g)}${hexByte(b)}`
  const rounded = Math.round(alpha * 1000) / 1000
  return `rgba(${byte(r)}, ${byte(g)}, ${byte(b)}, ${rounded})`
}

export function sameCssColor(a: string, b: string): boolean {
  const left = parseCssColor(a)
  const right = parseCssColor(b)
  if (!left || !right) return a.trim().toLowerCase() === b.trim().toLowerCase()
  return left.r === right.r && left.g === right.g && left.b === right.b && Math.abs(left.a - right.a) < 0.005
}

export function rgbToHsv(r: number, g: number, b: number): Hsv {
  const rr = r / 255
  const gg = g / 255
  const bb = b / 255
  const max = Math.max(rr, gg, bb)
  const min = Math.min(rr, gg, bb)
  const delta = max - min
  let h = 0
  if (delta !== 0) {
    if (max === rr) h = 60 * (((gg - bb) / delta) % 6)
    else if (max === gg) h = 60 * ((bb - rr) / delta + 2)
    else h = 60 * ((rr - gg) / delta + 4)
  }
  if (h < 0) h += 360
  return { h, s: max === 0 ? 0 : delta / max, v: max }
}

export function hsvToRgb(h: number, s: number, v: number): { r: number; g: number; b: number } {
  const sat = clamp(s, 0, 1)
  const val = clamp(v, 0, 1)
  const hue = ((h % 360) + 360) % 360
  const c = val * sat
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1))
  const m = val - c
  let rr = 0
  let gg = 0
  let bb = 0
  if (hue < 60) [rr, gg, bb] = [c, x, 0]
  else if (hue < 120) [rr, gg, bb] = [x, c, 0]
  else if (hue < 180) [rr, gg, bb] = [0, c, x]
  else if (hue < 240) [rr, gg, bb] = [0, x, c]
  else if (hue < 300) [rr, gg, bb] = [x, 0, c]
  else [rr, gg, bb] = [c, 0, x]
  return { r: byte((rr + m) * 255), g: byte((gg + m) * 255), b: byte((bb + m) * 255) }
}
