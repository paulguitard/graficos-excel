import { describe, expect, it } from 'vitest'
import { flattenSvgForOffice, inlineSvgCss, scaleChartOption, svgExportSize, svgFileName, svgPresentationSize } from './exportSvg.ts'

describe('exportación SVG del gráfico', () => {
  it('mide el layout en el tamaño de pantalla', () => {
    expect(svgExportSize(800, 450)).toEqual({ width: 800, height: 450 })
    expect(svgExportSize(400.4, 800.6)).toEqual({ width: 400, height: 801 })
  })

  it('presenta el SVG a 4x para que PowerPoint no rasterice a 11px', () => {
    expect(svgPresentationSize(800, 450)).toEqual({ width: 3200, height: 1800 })
  })

  it('escala tipografía y márgenes, no los valores de datos', () => {
    const out = scaleChartOption(
      {
        textStyle: { fontSize: 11 },
        grid: { left: 8, top: '10%' },
        series: [{ type: 'bar', data: [86, 70], label: { fontSize: 10 }, itemStyle: { color: '#c44' } }],
      },
      4,
    ) as {
      textStyle: { fontSize: number }
      grid: { left: number; top: string }
      series: [{ data: number[]; label: { fontSize: number }; itemStyle: { color: string } }]
    }
    expect(out.textStyle.fontSize).toBe(44)
    expect(out.grid.left).toBe(32)
    expect(out.grid.top).toBe('10%')
    expect(out.series[0].data).toEqual([86, 70])
    expect(out.series[0].label.fontSize).toBe(40)
    expect(out.series[0].itemStyle.color).toBe('#c44')
  })

  it('incrusta reglas CSS como atributos para PowerPoint', () => {
    const svg = `<svg><style><![CDATA[
.zr-cls-1 { fill:#c44; font-size:11px; }
.zr-cls-1:hover { fill:#fff; }
]]></style><text class="zr-cls-1">Online</text></svg>`
    const out = inlineSvgCss(svg)
    expect(out).toContain('fill="#c44"')
    expect(out).toContain('font-size="11"')
    expect(out).not.toContain('<style')
    expect(out).not.toContain('#fff')
  })

  it('convierte texto de ECharts a x/y y font-size que PowerPoint sí lee', () => {
    const out = flattenSvgForOffice(
      `<text transform="translate(10 20)" dominant-baseline="central" style="font-size:40px;font-family:Arial;" fill="#202830">Online</text>`,
    )
    expect(out).toContain('x="10"')
    expect(out).toContain('font-size="40"')
    expect(out).toContain('font-family="Arial"')
    expect(out).not.toContain('transform=')
    expect(out).not.toContain('dominant-baseline')
    expect(out).not.toContain('style=')
    expect(out).toMatch(/y="34"/)
  })

  it('nombra el archivo con el título del gráfico', () => {
    expect(svgFileName('Sede')).toBe('Sede.svg')
    expect(svgFileName('  Foo / Bar  ')).toBe('Foo-Bar.svg')
    expect(svgFileName('')).toBe('grafico.svg')
  })
})
