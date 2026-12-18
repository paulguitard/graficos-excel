import { describe, expect, it } from 'vitest'
import {
  BACKUP_KEY,
  LAST_ID_KEY,
  backupState,
  chooseRestoredState,
  formatWorkspaceOption,
  parseBackup,
  readBackup,
  readLastId,
  resolveLoadIntent,
  resolveOpenWorkspace,
  restoreCandidateIds,
  workspaceSessionSource,
  type StorageLike,
  type WorkspaceMeta,
  type WorkspaceState,
} from './workspace.ts'

function memory(): StorageLike {
  const data = new Map<string, string>()
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value)
    },
    removeItem: (key) => {
      data.delete(key)
    },
  }
}

function state(partial: Partial<WorkspaceState> & Pick<WorkspaceState, 'id' | 'updatedAt'>): WorkspaceState {
  return {
    name: 'datos.xlsx',
    fileName: 'datos.xlsx',
    sheetName: 'Hoja1',
    groups: [],
    custom: [],
    suggested: [],
    paletteId: 'okabe',
    slides: [],
    ...partial,
  }
}

describe('respaldo del espacio de trabajo', () => {
  it('guarda y lee el último estado en storage', () => {
    const storage = memory()
    const snapshot = state({ id: 'a', updatedAt: 10, name: 'con-diapos' })
    backupState(snapshot, storage)
    expect(readLastId(storage)).toBe('a')
    expect(readBackup(storage)?.name).toBe('con-diapos')
    expect(storage.getItem(BACKUP_KEY)).toContain('con-diapos')
    expect(storage.getItem(LAST_ID_KEY)).toBe('a')
  })

  it('ignora JSON roto', () => {
    expect(parseBackup('{no')).toBeNull()
    expect(parseBackup('{"id":1}')).toBeNull()
  })

  it('prefiere el respaldo más nuevo del mismo id', () => {
    const stored = state({ id: 'a', updatedAt: 1, name: 'viejo' })
    const backup = state({ id: 'a', updatedAt: 2, name: 'nuevo' })
    expect(chooseRestoredState(stored, backup).name).toBe('nuevo')
    expect(chooseRestoredState(stored, state({ id: 'b', updatedAt: 9 })).name).toBe('viejo')
    expect(chooseRestoredState(backup, stored).name).toBe('nuevo')
  })

  it('prioriza respaldo y último id al restaurar', () => {
    const list: WorkspaceMeta[] = [
      { id: 'c', name: 'c', updatedAt: 3, fileName: 'c.xlsx', slideCount: 0 },
      { id: 'b', name: 'b', updatedAt: 2, fileName: 'b.xlsx', slideCount: 2 },
    ]
    expect(restoreCandidateIds(list, state({ id: 'b', updatedAt: 9 }), 'a')).toEqual(['b', 'a', 'c'])
  })

  it('reutiliza el espacio abierto o el del mismo archivo', () => {
    const list: WorkspaceMeta[] = [{ id: 'old', name: 'datos.xlsx', updatedAt: 1, fileName: 'datos.xlsx', slideCount: 4 }]
    expect(resolveOpenWorkspace('datos.xlsx', 'old', list, 'datos.xlsx')).toEqual({ id: 'old', reuse: true })
    expect(resolveOpenWorkspace('datos.xlsx', null, list)).toEqual({ id: 'old', reuse: true })
    expect(resolveOpenWorkspace('datos.xlsx', 'current', list, 'otro.xlsx')).toEqual({ id: 'old', reuse: true })
    const created = resolveOpenWorkspace('otro.xlsx', 'current', list, 'datos.xlsx')
    expect(created.reuse).toBe(false)
    expect(created.id).not.toBe('current')
    expect(created.id).toMatch(/-/)
    const unnamed = resolveOpenWorkspace('nuevo.xlsx', null, list)
    expect(unnamed.reuse).toBe(false)
    expect(unnamed.id).toMatch(/-/)
  })

  it('carga diapositivas de memoria, de la sesión guardada o vacías', () => {
    expect(workspaceSessionSource({ id: 'a', reuse: false }, 'a')).toBe('empty')
    expect(workspaceSessionSource({ id: 'a', reuse: true }, 'a')).toBe('memory')
    expect(workspaceSessionSource({ id: 'b', reuse: true }, 'a')).toBe('stored')
    expect(workspaceSessionSource({ id: 'b', reuse: true }, null)).toBe('stored')
  })

  it('al actualizar datos conserva la sesión abierta aunque el archivo tenga otro nombre', () => {
    const list: WorkspaceMeta[] = [
      { id: 'old', name: 'datos.xlsx', updatedAt: 1, fileName: 'datos.xlsx', slideCount: 4 },
      { id: 'other', name: 'nuevo.xlsx', updatedAt: 2, fileName: 'nuevo.xlsx', slideCount: 1 },
    ]
    const refresh = resolveLoadIntent('refresh', 'nuevo.xlsx', 'old', list, 'datos.xlsx')
    expect(refresh).toEqual({
      target: { id: 'old', reuse: true },
      source: 'memory',
      keepView: true,
    })
    const openSame = resolveLoadIntent('open', 'datos.xlsx', 'old', list, 'datos.xlsx')
    expect(openSame.source).toBe('memory')
    expect(openSame.keepView).toBe(false)
    const openOther = resolveLoadIntent('open', 'nuevo.xlsx', 'old', list, 'datos.xlsx')
    expect(openOther.target.id).toBe('other')
    expect(openOther.source).toBe('stored')
    expect(openOther.keepView).toBe(false)
  })

  it('etiqueta copias del mismo archivo con diapositivas y fecha', () => {
    const label = formatWorkspaceOption({
      id: 'old',
      name: 'datos.xlsx',
      updatedAt: 1,
      fileName: 'datos.xlsx',
      slideCount: 4,
    })
    expect(label.startsWith('datos.xlsx · 4 diapositivas ·')).toBe(true)
  })
})
