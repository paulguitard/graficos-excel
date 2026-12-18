export const EMPHASIS_GRAY = '#A39E97'

function hexToRgb(hex: string): [number, number, number] {
  const value = hex.replace('#', '')
  return [Number.parseInt(value.slice(0, 2), 16), Number.parseInt(value.slice(2, 4), 16), Number.parseInt(value.slice(4, 6), 16)]
}

function rgbToHex(r: number, g: number, b: number): string {
  const to = (n: number) => Math.round(Math.max(0, Math.min(255, n))).toString(16).padStart(2, '0')
  return `#${to(r)}${to(g)}${to(b)}`
}

export function mixHex(a: string, b: string, amount: number): string {
  const [ar, ag, ab] = hexToRgb(a)
  const [br, bg, bb] = hexToRgb(b)
  return rgbToHex(ar + (br - ar) * amount, ag + (bg - ag) * amount, ab + (bb - ab) * amount)
}

function surfaces(accent: string) {
  return {
    bg: mixHex('#FFFFFF', accent, 0.08),
    card: mixHex('#FFFFFF', accent, 0.03),
    ink: mixHex('#161616', accent, 0.18),
    muted: mixHex('#5C5C5C', accent, 0.28),
    line: mixHex('#E8E8E8', accent, 0.22),
  }
}

export type Palette = {
  id: string
  name: string
  bg: string
  card: string
  ink: string
  muted: string
  line: string
  accent: string
  accentPale: string
  clay: string
  series: string[]
  heat: string[]
  diverge: [string, string, string]
}

export const PALETTES: Palette[] = [
  {
    id: 'papel',
    name: 'Papel',
    bg: '#f3eee4',
    card: '#fbf7f0',
    ink: '#1c1917',
    muted: '#6b645c',
    line: '#e4d9c8',
    accent: '#2f5d56',
    accentPale: '#8bbfb4',
    clay: '#c47a5a',
    series: ['#2f5d56', '#3d7a70', '#4f8f84', '#6aa79c', '#8bbfb4', '#a8d0c8'],
    heat: ['#e7eeea', '#c5d6d1', '#8bbfb4', '#4f8f84', '#2f5d56'],
    diverge: ['#c47a5a', '#f4efe6', '#2f5d56'],
  },
  {
    id: 'okabe-ito',
    name: 'Okabe–Ito',
    ...surfaces('#0072B2'),
    accent: '#0072B2',
    accentPale: '#56B4E9',
    clay: '#D55E00',
    series: ['#E69F00', '#56B4E9', '#009E73', '#F5C710', '#0072B2', '#D55E00', '#CC79A7'],
    heat: ['#f3efe4', '#cde4f2', '#56B4E9', '#0072B2', '#004c77'],
    diverge: ['#D55E00', '#f7f3ea', '#0072B2'],
  },
  {
    id: 'tableau-10',
    name: 'Tableau 10',
    ...surfaces('#4E79A7'),
    accent: '#4E79A7',
    accentPale: '#76B7B2',
    clay: '#E15759',
    series: ['#4E79A7', '#F28E2B', '#E15759', '#76B7B2', '#59A14F', '#EDC948', '#B07AA1', '#FF9DA7', '#9C755F', '#BAB0AC'],
    heat: ['#f1eee6', '#c5d4e4', '#7fa0c2', '#4E79A7', '#2f5578'],
    diverge: ['#E15759', '#f7f3ea', '#4E79A7'],
  },
  {
    id: 'tol-bright',
    name: 'Tol Bright',
    ...surfaces('#4477AA'),
    accent: '#4477AA',
    accentPale: '#66CCEE',
    clay: '#EE6677',
    series: ['#4477AA', '#EE6677', '#228833', '#CCBB44', '#66CCEE', '#AA3377'],
    heat: ['#f0eee8', '#c5d6ea', '#7aa0c5', '#4477AA', '#2b5278'],
    diverge: ['#EE6677', '#f6f3ea', '#4477AA'],
  },
  {
    id: 'tol-vibrant',
    name: 'Tol Vibrant',
    ...surfaces('#0077BB'),
    accent: '#0077BB',
    accentPale: '#33BBEE',
    clay: '#CC3311',
    series: ['#EE7733', '#0077BB', '#33BBEE', '#EE3377', '#CC3311', '#009988'],
    heat: ['#f2eee6', '#c4e0ef', '#66b5d6', '#0077BB', '#005077'],
    diverge: ['#CC3311', '#f7f3ea', '#0077BB'],
  },
  {
    id: 'colorbrewer-dark2',
    name: 'ColorBrewer Dark2',
    ...surfaces('#1B9E77'),
    accent: '#1B9E77',
    accentPale: '#66A61E',
    clay: '#D95F02',
    series: ['#1B9E77', '#D95F02', '#7570B3', '#E7298A', '#66A61E', '#E6AB02', '#A6761D', '#666666'],
    heat: ['#eef3ef', '#b7d9cc', '#5fb89a', '#1B9E77', '#0f6b50'],
    diverge: ['#D95F02', '#f6f3ea', '#1B9E77'],
  },
  {
    id: 'colorbrewer-set2',
    name: 'ColorBrewer Set2',
    ...surfaces('#66C2A5'),
    accent: '#66C2A5',
    accentPale: '#8DA0CB',
    clay: '#FC8D62',
    series: ['#66C2A5', '#FC8D62', '#8DA0CB', '#E78AC3', '#A6D854', '#FFD92F', '#E5C494', '#B3B3B3'],
    heat: ['#eef4f1', '#c5e4d8', '#8ecfb8', '#66C2A5', '#3d8f76'],
    diverge: ['#FC8D62', '#f7f3ea', '#66C2A5'],
  },
  {
    id: 'category-10',
    name: 'Categoría 10',
    ...surfaces('#1F77B4'),
    accent: '#1F77B4',
    accentPale: '#AEC7E8',
    clay: '#D62728',
    series: ['#1F77B4', '#FF7F0E', '#2CA02C', '#D62728', '#9467BD', '#8C564B', '#E377C2', '#7F7F7F', '#BCBD22', '#17BECF'],
    heat: ['#eef2f6', '#b9d0e6', '#6fa3cc', '#1F77B4', '#14527c'],
    diverge: ['#D62728', '#f7f3ea', '#1F77B4'],
  },
  {
    id: 'ibm-carbon',
    name: 'IBM Carbon',
    bg: '#f4f4f4',
    card: '#ffffff',
    ink: '#161616',
    muted: '#525252',
    line: '#e0e0e0',
    accent: '#6929C4',
    accentPale: '#A56EFF',
    clay: '#FA4D56',
    series: ['#6929C4', '#1192E8', '#005D5D', '#9F1853', '#FA4D56', '#570408', '#198038', '#002D9C', '#EE538B', '#B28600'],
    heat: ['#f1eef8', '#cbb8ea', '#9573d6', '#6929C4', '#491d8b'],
    diverge: ['#FA4D56', '#f4f4f4', '#6929C4'],
  },
  {
    id: 'nord',
    name: 'Nord',
    bg: '#ECEFF4',
    card: '#E5E9F0',
    ink: '#2E3440',
    muted: '#4C566A',
    line: '#D8DEE9',
    accent: '#5E81AC',
    accentPale: '#88C0D0',
    clay: '#BF616A',
    series: ['#5E81AC', '#BF616A', '#A3BE8C', '#EBCB8B', '#B48EAD', '#D08770', '#88C0D0'],
    heat: ['#ECEFF4', '#c5d4e4', '#8aa3c2', '#5E81AC', '#3b5173'],
    diverge: ['#BF616A', '#ECEFF4', '#5E81AC'],
  },
]

export const DEFAULT_PALETTE_ID = 'papel'

export function getPalette(id: string | undefined): Palette {
  return PALETTES.find((item) => item.id === id) ?? PALETTES[0]!
}

export function slideTitleColor(palette: Palette): string {
  return mixHex(palette.ink, palette.accent, 0.42)
}

export function slideTitleBand(palette: Palette): string {
  return mixHex(palette.card, palette.accent, 0.14)
}

export function slideFooterBand(palette: Palette): string {
  return mixHex(palette.card, '#8A8680', 0.07)
}

export function seriesColor(palette: Palette, index: number): string {
  const colors = palette.series
  return colors[index % colors.length] ?? palette.accent
}
