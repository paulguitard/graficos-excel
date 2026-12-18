import { getPalette, type Palette } from './palettes.ts'
import { theme } from './theme.ts'
import { getTypePack } from './typepacks.ts'
import type { ChartKind } from './types.ts'

export const SERIES_MAIN = 'main'
export const SCATTER_MARK = '*'

export type ValueLabels = 'axis' | 'points'
export type SplitMode = 'stack' | 'group' | 'share'
export type BarLabelMode = 'none' | 'count' | 'percent' | 'both'
export type LegendOrient = 'horizontal' | 'vertical'

export type ChartLayout = {
  xRotate?: number
  xLabelWidth?: number
  yLabelWidth?: number
  axisFontSize?: number
  valueLabels?: ValueLabels
  showAll?: boolean
  splitBy?: string
  splitMode?: SplitMode
  barLabel?: BarLabelMode
  barEndSize?: number
  barEndBold?: boolean
  barEndGap?: number
  segmentLabels?: boolean
  legendOrient?: LegendOrient
  legendX?: number
  legendY?: number
  legendSize?: number
}

export type ChartStyle = {
  palette: Palette
  marks: Record<string, string>
  layout?: ChartLayout
  fontFamily?: string
}

export type ChartInk = {
  bg: string
  card: string
  ink: string
  muted: string
  line: string
  accent: string
  accentSoft: string
  accentPale: string
  clay: string
  series: string[]
  heat: string[]
  diverge: [string, string, string]
}

export function markKey(series: string, name: string): string {
  return `${series}::${name}`
}

export function resolveMarkColor(marks: Record<string, string> | undefined, series: string, name: string, fallback: string): string {
  if (!marks) return fallback
  return marks[markKey(series, name)] ?? fallback
}

export function chartInk(style?: ChartStyle): ChartInk {
  if (!style) {
    return {
      bg: theme.bg,
      card: theme.card,
      ink: theme.ink,
      muted: theme.muted,
      line: theme.line,
      accent: theme.accent,
      accentSoft: theme.accentSoft,
      accentPale: theme.accentPale,
      clay: theme.clay,
      series: theme.series,
      heat: theme.heat,
      diverge: [theme.clay, '#f4efe6', theme.accent],
    }
  }
  const palette = style.palette
  return {
    bg: palette.bg,
    card: palette.card,
    ink: palette.ink,
    muted: palette.muted,
    line: palette.line,
    accent: palette.accent,
    accentSoft: palette.accent,
    accentPale: palette.accentPale,
    clay: palette.clay,
    series: palette.series,
    heat: palette.heat,
    diverge: palette.diverge,
  }
}

export function markFill(style: ChartStyle | undefined, series: string, name: string, fallback: string): string {
  return resolveMarkColor(style?.marks, series, name, fallback)
}

export function styleFrom(
  paletteId: string,
  marks: Record<string, string>,
  layout?: ChartLayout,
  typeId?: string,
): ChartStyle {
  return { palette: getPalette(paletteId), marks, layout, fontFamily: getTypePack(typeId).textFamily }
}

const HEAT_KINDS = new Set<ChartKind>(['cooccurrence', 'correlation', 'crosstab', 'time-share'])

export function allowsMarkPaint(kind: ChartKind): boolean {
  return !HEAT_KINDS.has(kind)
}
