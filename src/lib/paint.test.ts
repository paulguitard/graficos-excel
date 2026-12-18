import { describe, expect, it } from 'vitest'
import { markKey, resolveMarkColor } from './paint.ts'
import { EMPHASIS_GRAY, getPalette } from './palettes.ts'

describe('resolveMarkColor', () => {
  it('usa el color de la paleta cuando no hay reemplazo', () => {
    const palette = getPalette('okabe-ito')
    expect(resolveMarkColor({}, 'main', 'Norte', palette.accent)).toBe(palette.accent)
  })

  it('conserva el gris manual al cambiar de paleta', () => {
    const marks = { [markKey('main', 'Norte')]: EMPHASIS_GRAY }
    const next = getPalette('nord')
    expect(resolveMarkColor(marks, 'main', 'Norte', next.accent)).toBe(EMPHASIS_GRAY)
    expect(resolveMarkColor(marks, 'main', 'Sur', next.accent)).toBe(next.accent)
  })
})
