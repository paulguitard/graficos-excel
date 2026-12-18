import { describe, expect, it } from 'vitest'
import { DEFAULT_TYPE_ID, getTypePack, TYPE_PACKS } from './typepacks.ts'

describe('packs tipográficos', () => {
  it('un id desconocido vuelve a Sistema', () => {
    expect(getTypePack('no-existe').id).toBe(DEFAULT_TYPE_ID)
    expect(getTypePack(undefined).id).toBe(DEFAULT_TYPE_ID)
  })

  it('cada pack tiene pareja de fuentes y peso real de título', () => {
    expect(TYPE_PACKS.map((pack) => pack.id)).toEqual(['sistema', 'source', 'plex', 'dm', 'libre', 'atkinson'])
    for (const pack of TYPE_PACKS) {
      expect(pack.titleFamily.length).toBeGreaterThan(0)
      expect(pack.textFamily.length).toBeGreaterThan(0)
      expect([400, 600, 700]).toContain(pack.titleWeight)
    }
    expect(getTypePack('dm').titleWeight).toBe(400)
  })
})
