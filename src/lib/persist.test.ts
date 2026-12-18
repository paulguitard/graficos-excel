import { describe, expect, it } from 'vitest'
import {
  archiveCurrentState,
  listAllHistory,
  listAllWorkspaces,
  loadAnyWorkspace,
  mergeWorkspaceList,
  persistWorkspace,
  persistentStorageEnabled,
  restoreLatestWorkspace,
} from './persist.ts'
import type { WorkspaceMeta, WorkspaceState } from './workspace.ts'

const sample: WorkspaceState = {
  id: 'ws-1',
  name: 'datos.xlsx',
  updatedAt: 1,
  fileName: 'datos.xlsx',
  sheetName: 'Hoja1',
  groups: [],
  custom: [],
  suggested: [],
  paletteId: 'okabe',
  slides: [],
}

describe('lista de espacios', () => {
  it('se queda con la copia más nueva de cada id', () => {
    const a: WorkspaceMeta[] = [{ id: '1', name: 'a', updatedAt: 1, fileName: 'a.xlsx', slideCount: 1 }]
    const b: WorkspaceMeta[] = [
      { id: '1', name: 'a', updatedAt: 3, fileName: 'a.xlsx', slideCount: 4 },
      { id: '2', name: 'b', updatedAt: 2, fileName: 'b.xlsx', slideCount: 0 },
    ]
    expect(mergeWorkspaceList(a, b).map((item) => item.id)).toEqual(['1', '2'])
    expect(mergeWorkspaceList(a, b)[0]?.slideCount).toBe(4)
  })
})

describe('persistencia de producción', () => {
  it('desactiva el almacenamiento cuando no es modo desarrollo', () => {
    expect(persistentStorageEnabled(false)).toBe(false)
    expect(persistentStorageEnabled(true)).toBe(true)
  })

  it('no lee ni escribe memoria cuando está desactivada', async () => {
    const file = new ArrayBuffer(8)
    await expect(persistWorkspace(sample, file, false)).resolves.toBe('session')
    await expect(listAllWorkspaces(false)).resolves.toEqual([])
    await expect(loadAnyWorkspace('ws-1', false)).resolves.toBeNull()
    await expect(listAllHistory('ws-1', false)).resolves.toEqual([])
    await expect(restoreLatestWorkspace(false)).resolves.toBeNull()
    await expect(archiveCurrentState(sample, true, false)).resolves.toBeUndefined()
  })
})
