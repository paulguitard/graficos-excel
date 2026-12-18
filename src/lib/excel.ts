import * as XLSX from 'xlsx'
import type { WorkbookData } from './types.ts'

export function parseWorkbook(buffer: ArrayBuffer, fileName: string): WorkbookData {
  const workbook = XLSX.read(buffer, { type: 'array', cellDates: true, raw: true })
  const sheets: WorkbookData['sheets'] = {}

  for (const name of workbook.SheetNames) {
    const worksheet = workbook.Sheets[name]
    const matrix = XLSX.utils.sheet_to_json<(unknown | undefined)[]>(worksheet, {
      header: 1,
      defval: null,
      raw: true,
      blankrows: false,
    })

    if (matrix.length === 0) {
      sheets[name] = { headers: [], rows: [] }
      continue
    }

    const width = Math.max(1, ...matrix.map((row) => row?.length ?? 0))
    const headers = uniquifyHeaders(
      Array.from({ length: width }, (_, index) => {
        const header = matrix[0]?.[index]
        if (header == null || String(header).trim() === '') return `Columna ${index + 1}`
        return String(header).trim()
      }),
    )

    const rows = matrix
      .slice(1)
      .filter((row) => (row ?? []).some((cell) => cell != null && String(cell).trim() !== ''))
      .map((row) => {
        const object: Record<string, unknown> = {}
        headers.forEach((header, index) => {
          object[header] = row?.[index] ?? null
        })
        return object
      })

    sheets[name] = { headers, rows }
  }

  return { fileName, sheetNames: workbook.SheetNames, sheets }
}

function uniquifyHeaders(headers: string[]): string[] {
  const seen = new Map<string, number>()
  return headers.map((header) => {
    const count = seen.get(header) ?? 0
    seen.set(header, count + 1)
    return count === 0 ? header : `${header}_${count + 1}`
  })
}
