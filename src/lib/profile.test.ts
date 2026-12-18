import { describe, expect, it } from 'vitest'
import { isMultiValueColumn, profileColumn } from './profile.ts'

describe('profileColumn', () => {
  it('clasifica una columna de años como fecha', () => {
    expect(profileColumn('Año', [2018, 2019, 2020, 2021, 2022, 2023, 2024]).kind).toBe('date')
  })

  it('clasifica 0/1 como número', () => {
    expect(profileColumn('flag', [0, 1, 1, 0, 1]).kind).toBe('number')
  })

  it('clasifica sí/no como categoría', () => {
    const profile = profileColumn('activo', ['sí', 'no', 'sí', 'NO', 'true'])
    expect(profile.kind).toBe('category')
    expect(profile.uniqueCount).toBe(2)
  })

  it('detecta múltiple opción cuando el | se reutiliza', () => {
    const values = ['azul|rojo', 'rojo', 'verde|azul', 'azul', 'rojo|verde', 'azul|rojo']
    expect(isMultiValueColumn(values)).toBe(true)
    expect(profileColumn('colores', values).kind).toBe('multi')
    expect(profileColumn('colores', values).options).toEqual(expect.arrayContaining(['azul', 'rojo', 'verde']))
  })

  it('no trata un texto libre con una barra como múltiple opción', () => {
    const values = ['nota larga', 'otra nota', 'ver informe a|b único', 'comentario']
    expect(isMultiValueColumn(values)).toBe(false)
    expect(profileColumn('notas', values).kind).not.toBe('multi')
  })
})
