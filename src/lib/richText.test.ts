import { describe, expect, it } from 'vitest'
import { htmlToMarkdown, markdownToHtml, parseMarkdownRuns, stripMarkdown, wrapMeasuredLines } from './richText.ts'

describe('texto con negrita', () => {
  it('parte el markdown en tramos normales y en negrita', () => {
    expect(parseMarkdownRuns('Hola **mundo** hoy')).toEqual([
      { text: 'Hola ', bold: false },
      { text: 'mundo', bold: true },
      { text: ' hoy', bold: false },
    ])
  })

  it('convierte html de edición a markdown y de vuelta', () => {
    const html = 'Sociedad Civil, <b>impulsada en mayor medida</b> por Inclusión'
    expect(htmlToMarkdown(html)).toBe('Sociedad Civil, **impulsada en mayor medida** por Inclusión')
    expect(markdownToHtml('ver **esto**')).toBe('ver <strong>esto</strong>')
  })

  it('entiende span con font-weight y saltos br', () => {
    const html = '<div>Uno <span style="font-weight:700">dos</span></div><div>tres</div>'
    expect(htmlToMarkdown(html)).toBe('Uno **dos**\ntres')
    expect(htmlToMarkdown('a<br>b')).toBe('a\nb')
  })

  it('saca los asteriscos al exportar texto plano', () => {
    expect(stripMarkdown('ver **esto** ya')).toBe('ver esto ya')
  })

  it('envuelve tramos respetando el ancho', () => {
    const lines = wrapMeasuredLines(
      (item) => item.text.length,
      parseMarkdownRuns('aa **bb** cc'),
      5,
    )
    expect(lines.map((line) => line.map((run) => (run.bold ? `*${run.text}*` : run.text)).join(''))).toEqual([
      'aa *bb*',
      'cc',
    ])
  })
})
