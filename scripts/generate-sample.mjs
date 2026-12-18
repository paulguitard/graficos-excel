import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as XLSX from 'xlsx'

const regiones = ['Norte', 'Centro', 'Sur', 'Austral']
const colores = ['azul', 'rojo', 'verde', 'amarillo']
const canales = ['web', 'tienda', 'feria']

const rows = [['id', 'region', 'colores', 'edad', 'ingreso', 'fecha', 'activo', 'score', 'canal', 'comentario']]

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
const extra = XLSX.utils.aoa_to_sheet([
  ['mes', 'ventas'],
  ['2024-01', 12],
  ['2024-02', 18],
])
XLSX.utils.book_append_sheet(workbook, extra, 'Resumen')

const root = dirname(fileURLToPath(import.meta.url))
const dir = join(root, '..', 'public')
mkdirSync(dir, { recursive: true })
writeFileSync(join(dir, 'muestra.xlsx'), XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }))
console.log('public/muestra.xlsx')
