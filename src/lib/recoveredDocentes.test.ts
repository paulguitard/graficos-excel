import { describe, expect, it } from 'vitest'
import { missingRecoveredSlides, restoreRecoveredSlides } from './recoveredDocentes.ts'
import { profileSheet } from './profile.ts'
import type { Analysis } from './types.ts'

const table = profileSheet('Sheet1', ['Año', 'Sede'], [{ Año: 2021, Sede: 'Valparaíso' }])

function analysis(partial: Partial<Analysis> & Pick<Analysis, 'id' | 'kind' | 'title' | 'columns'>): Analysis {
  return { subtitle: '', score: 1, ...partial }
}

describe('recuperación de diapositivas de Proyectos docentes', () => {
  it('detecta las que faltan por título', () => {
    const missing = missingRecoveredSlides('Proyectos docentes.xlsx', [
      { id: '1', title: '61 proyectos históricos', footer: '', sheetName: 'Sheet1', charts: [], shapes: [] },
    ])
    expect(missing.map((item) => item.title)).toContain('Valparaíso como foco geográfico-técnico')
    expect(missing).toHaveLength(4)
  })

  it('no ofrece recuperación en otro archivo', () => {
    expect(missingRecoveredSlides('otro.xlsx', [])).toEqual([])
  })

  it('agrega diapositivas faltantes con el gráfico correspondiente', () => {
    const all = [
      analysis({ id: 't', kind: 'time-count', title: 'Filas', columns: ['Año'] }),
      analysis({ id: 's', kind: 'bar-category', title: 'Sede', columns: ['Sede'] }),
    ]
    const restored = restoreRecoveredSlides([], all, table)
    expect(restored.some((slide) => slide.title.startsWith('61 proyectos'))).toBe(true)
    expect(restored.some((slide) => slide.title.startsWith('Valparaíso'))).toBe(true)
  })
})
