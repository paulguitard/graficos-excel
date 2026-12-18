import { describe, expect, it } from 'vitest'
import {
  formatHistoryOption,
  HISTORY_COALESCE_MS,
  HISTORY_LIMIT,
  historyFingerprint,
  mergeHistory,
  pushHistory,
  type WorkspaceSnapshot,
} from './history.ts'
import type { WorkspaceState } from './workspace.ts'

function state(partial: Partial<WorkspaceState> & { title?: string } = {}): WorkspaceState {
  const { title, ...rest } = partial
  return {
    id: 'w',
    name: 'datos.xlsx',
    updatedAt: 1,
    fileName: 'datos.xlsx',
    sheetName: 'hoja',
    groups: [],
    custom: [],
    suggested: [],
    paletteId: 'okabe-ito',
    slides: [
      {
        id: 's1',
        title: title ?? 'Sede',
        footer: '',
        sheetName: 'hoja',
        charts: [],
        shapes: [],
      },
    ],
    ...rest,
  }
}

function snap(partial: Partial<WorkspaceSnapshot> & { title?: string; savedAt?: number }): WorkspaceSnapshot {
  const previous = state({ title: partial.title, ...(partial.state ?? {}) })
  return {
    id: partial.id ?? crypto.randomUUID(),
    workspaceId: partial.workspaceId ?? 'w',
    savedAt: partial.savedAt ?? 1,
    state: previous,
  }
}

describe('historial de guardados', () => {
  it('ignora la hora al comparar dos estados iguales', () => {
    expect(historyFingerprint(state({ updatedAt: 1 }))).toBe(historyFingerprint(state({ updatedAt: 99 })))
  })

  it('guarda el estado que se está por pisar', () => {
    const next = pushHistory([], state({ title: 'Antes' }), 1000)
    expect(next).toHaveLength(1)
    expect(next[0]?.state.slides[0]?.title).toBe('Antes')
    expect(next[0]?.workspaceId).toBe('w')
  })

  it('no duplica el mismo contenido', () => {
    const first = pushHistory([], state({ title: 'Sede' }), 1000)
    const again = pushHistory(first, state({ title: 'Sede' }), 1000 + HISTORY_COALESCE_MS * 2)
    expect(again).toHaveLength(1)
    expect(again[0]?.id).toBe(first[0]?.id)
  })

  it('agrupa cambios seguidos y no llena el cupo', () => {
    const first = pushHistory([], state({ title: 'A' }), 1000)
    const burst = pushHistory(first, state({ title: 'B' }), 1000 + 200)
    expect(burst).toHaveLength(1)
    expect(burst[0]?.state.slides[0]?.title).toBe('A')
  })

  it('con force sí registra aunque el último sea reciente', () => {
    const first = pushHistory([], state({ title: 'A' }), 1000)
    const forced = pushHistory(first, state({ title: 'Ahora' }), 1200, { force: true })
    expect(forced).toHaveLength(2)
    expect(forced[0]?.state.slides[0]?.title).toBe('Ahora')
  })

  it('se queda con los 10 más nuevos', () => {
    let entries: WorkspaceSnapshot[] = []
    for (let i = 0; i < HISTORY_LIMIT + 3; i += 1) {
      entries = pushHistory(entries, state({ title: `v${i}` }), 1_000 + i * (HISTORY_COALESCE_MS + 1))
    }
    expect(entries).toHaveLength(HISTORY_LIMIT)
    expect(entries[0]?.state.slides[0]?.title).toBe(`v${HISTORY_LIMIT + 2}`)
    expect(entries.at(-1)?.state.slides[0]?.title).toBe('v3')
  })

  it('al juntar copias del navegador y de la base deja una por contenido', () => {
    const a = snap({ id: 'a', title: 'Sede', savedAt: 10 })
    const b = snap({ id: 'b', title: 'Sede', savedAt: 20 })
    const c = snap({ id: 'c', title: 'Otra', savedAt: 15 })
    const merged = mergeHistory([a], [b, c])
    expect(merged.map((item) => item.state.slides[0]?.title)).toEqual(['Sede', 'Otra'])
    expect(merged[0]?.id).toBe('b')
  })

  it('etiqueta el guardado con fecha y cantidad de diapositivas', () => {
    const savedAt = new Date(2026, 10, 6, 21, 39).getTime()
    const label = formatHistoryOption(snap({ savedAt, title: 'Sede' }), 'en-GB')
    expect(label).toContain('1 diapositiva')
    expect(label).toMatch(/21:39/)
  })
})
