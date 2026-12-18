import * as XLSX from 'xlsx'

export function sampleWorkbook(): { name: string; buffer: ArrayBuffer } {
  const regiones = ['Norte', 'Centro', 'Sur', 'Austral']
  const colores = ['azul', 'rojo', 'verde', 'amarillo']
  const canales = ['web', 'tienda', 'feria']
  const rows: unknown[][] = [
    ['id', 'region', 'colores', 'edad', 'ingreso', 'fecha', 'activo', 'score', 'canal', 'comentario'],
  ]

  for (let i = 0; i < 80; i += 1) {
    const picked = colores.filter((_, index) => (i + index) % 3 !== 0).slice(0, 1 + (i % 3))
    const colors = picked.length === 0 ? ['azul'] : picked
    rows.push([
      `F-${String(i + 1).padStart(3, '0')}`,
      regiones[i % regiones.length],
      colors.join('|'),
      18 + (i % 40),
      i % 7 === 0 ? null : 350 + i * 11,
      new Date(2024, i % 12, (i % 27) + 1),
      i % 3 === 0 ? 'no' : 'sí',
      40 + ((i * 7) % 55),
      canales[i % canales.length],
      i % 6 === 0 ? '' : 'ok',
    ])
  }

  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), 'Respuestas')
  const bytes = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' }) as ArrayLike<number>
  return { name: 'muestra.xlsx', buffer: new Uint8Array(bytes).buffer }
}
