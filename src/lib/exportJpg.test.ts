import { describe, expect, it } from 'vitest'
import { JPG_DPI, jpgFileName, patchJpegDpi } from './exportJpg.ts'

describe('exportación JPG del gráfico', () => {
  it('nombra el archivo con el título del gráfico', () => {
    expect(jpgFileName('Sede')).toBe('Sede.jpg')
    expect(jpgFileName('  Foo / Bar  ')).toBe('Foo-Bar.jpg')
    expect(jpgFileName('')).toBe('grafico.jpg')
  })

  it('marca 300 ppp en el encabezado JFIF', () => {
    const jpeg = Uint8Array.from([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00,
      0x00, 0xff, 0xd9,
    ])
    const patched = patchJpegDpi(jpeg, JPG_DPI)
    expect(patched[13]).toBe(1)
    expect((patched[14] << 8) | patched[15]).toBe(300)
    expect((patched[16] << 8) | patched[17]).toBe(300)
  })
})
