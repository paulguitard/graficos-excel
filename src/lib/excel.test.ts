import { describe, expect, it } from 'vitest'
import * as XLSX from 'xlsx'
import { parseWorkbook } from './excel.ts'

describe('parseWorkbook', () => {
  it('lee encabezados y filas', () => {
    const sheet = XLSX.utils.aoa_to_sheet([
      ['region', 'colores'],
      ['Norte', 'azul|rojo'],
      ['Sur', 'verde'],
    ])
    const workbook = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(workbook, sheet, 'Datos')
    const bytes = new Uint8Array(XLSX.write(workbook, { type: 'array', bookType: 'xlsx' }) as ArrayLike<number>)
    const parsed = parseWorkbook(bytes.buffer, 'muestra.xlsx')
    expect(parsed.sheetNames).toEqual(['Datos'])
    expect(parsed.sheets.Datos?.rows).toHaveLength(2)
    expect(parsed.sheets.Datos?.rows[0]?.colores).toBe('azul|rojo')
  })
})
