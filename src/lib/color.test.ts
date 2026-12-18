import { describe, expect, it } from 'vitest'
import { formatCssColor, parseCssColor, rgbToHsv, hsvToRgb, sameCssColor } from './color.ts'

describe('parseCssColor', () => {
  it('lee hex de 6 dígitos', () => {
    expect(parseCssColor('#2f5d56')).toEqual({ r: 47, g: 93, b: 86, a: 1 })
  })

  it('lee hex de 3 dígitos', () => {
    expect(parseCssColor('#0af')).toEqual({ r: 0, g: 170, b: 255, a: 1 })
  })

  it('lee rgba', () => {
    expect(parseCssColor('rgba(47, 93, 86, 0.4)')).toEqual({ r: 47, g: 93, b: 86, a: 0.4 })
  })
})

describe('formatCssColor', () => {
  it('guarda hex cuando es opaco', () => {
    expect(formatCssColor({ r: 47, g: 93, b: 86, a: 1 })).toBe('#2f5d56')
  })

  it('guarda rgba cuando hay transparencia', () => {
    expect(formatCssColor({ r: 47, g: 93, b: 86, a: 0.4 })).toBe('rgba(47, 93, 86, 0.4)')
  })
})

describe('sameCssColor', () => {
  it('trata el mismo color hex y rgb como iguales', () => {
    expect(sameCssColor('#2f5d56', 'rgb(47, 93, 86)')).toBe(true)
  })

  it('distingue la opacidad', () => {
    expect(sameCssColor('#2f5d56', 'rgba(47, 93, 86, 0.5)')).toBe(false)
  })
})

describe('hsv', () => {
  it('redondea un rgb al volver de hsv', () => {
    const rgb = { r: 230, g: 159, b: 0 }
    const hsv = rgbToHsv(rgb.r, rgb.g, rgb.b)
    expect(hsvToRgb(hsv.h, hsv.s, hsv.v)).toEqual(rgb)
  })
})
