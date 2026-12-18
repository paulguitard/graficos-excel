import { describe, expect, it } from 'vitest'
import { parseBooleanLabel, parseDate, parseNumber, splitMulti } from './parse.ts'

describe('parseNumber', () => {
  it('lee decimales con coma y punto', () => {
    expect(parseNumber('12,5')).toBe(12.5)
    expect(parseNumber('12.5')).toBe(12.5)
    expect(parseNumber('1.234,56')).toBe(1234.56)
    expect(parseNumber(42)).toBe(42)
  })

  it('no trata sí/no como número', () => {
    expect(parseNumber('sí')).toBeNull()
    expect(parseBooleanLabel('TRUE')).toBe('sí')
    expect(parseBooleanLabel('no')).toBe('no')
  })
})

describe('parseDate', () => {
  it('acepta ISO y día-mes-año', () => {
    const iso = parseDate('2024-03-09')
    expect(iso?.getFullYear()).toBe(2024)
    expect(iso?.getMonth()).toBe(2)
    expect(iso?.getDate()).toBe(9)
    const dmy = parseDate('09-03-2024')
    expect(dmy?.getFullYear()).toBe(2024)
    expect(dmy?.getMonth()).toBe(2)
    expect(dmy?.getDate()).toBe(9)
  })

  it('lee un año calendario como 1 de enero', () => {
    const year = parseDate(2020)
    expect(year?.getFullYear()).toBe(2020)
    expect(year?.getMonth()).toBe(0)
    expect(year?.getDate()).toBe(1)
  })
})

describe('splitMulti', () => {
  it('separa opciones por |', () => {
    expect(splitMulti('azul|rojo')).toEqual(['azul', 'rojo'])
    expect(splitMulti(' azul | rojo | ')).toEqual(['azul', 'rojo'])
  })
})
