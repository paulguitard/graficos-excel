import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { HISTORY_COALESCE_MS, HISTORY_LIMIT } from '../src/lib/history.ts'
import { listStoredHistory, listStoredWorkspaces, loadStoredWorkspace, openStore, saveStoredWorkspace, type StoredWorkspace } from './store.ts'

const dirs: string[] = []

afterEach(() => {
  for (const dir of dirs) fs.rmSync(dir, { recursive: true, force: true })
  dirs.length = 0
})

describe('sqlite local', () => {
  it('guarda y reabre un espacio con el Excel', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'graficos-db-'))
    dirs.push(root)
    await openStore(root)
    const state: StoredWorkspace = {
      id: 'abc',
      name: 'datos.xlsx',
      updatedAt: 10,
      fileName: 'datos.xlsx',
      slides: [{ id: 's1', title: 'Uno' }],
    }
    const file = new Uint8Array([80, 75, 3, 4])
    saveStoredWorkspace(state, file)
    const listed = listStoredWorkspaces()
    expect(listed[0]?.slideCount).toBe(1)
    const loaded = loadStoredWorkspace('abc')
    expect((loaded?.state.slides?.[0] as { title?: string } | undefined)?.title).toBe('Uno')
    expect(new Uint8Array(loaded?.buffer ?? new ArrayBuffer(0))[0]).toBe(80)
    await openStore(root)
    expect(loadStoredWorkspace('abc')?.state.slides).toHaveLength(1)
  })

  it('guarda hasta 10 estados anteriores al pisar un espacio', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'graficos-db-'))
    dirs.push(root)
    await openStore(root)
    const file = new Uint8Array([80, 75, 3, 4])
    const row = (title: string, updatedAt: number): StoredWorkspace => ({
      id: 'abc',
      name: 'datos.xlsx',
      updatedAt,
      fileName: 'datos.xlsx',
      slides: [{ id: 's1', title }],
    })
    saveStoredWorkspace(row('Uno', 10), file)
    expect(listStoredHistory('abc')).toHaveLength(0)
    saveStoredWorkspace(row('Dos', 10 + HISTORY_COALESCE_MS + 1), file)
    expect(listStoredHistory('abc')[0]?.state.slides[0]).toMatchObject({ title: 'Uno' })
    for (let i = 2; i <= HISTORY_LIMIT + 2; i += 1) {
      saveStoredWorkspace(row(`v${i}`, 10 + i * (HISTORY_COALESCE_MS + 1)), file)
    }
    const titles = listStoredHistory('abc').map((item) => (item.state.slides[0] as { title?: string } | undefined)?.title)
    expect(titles).toHaveLength(HISTORY_LIMIT)
    expect(titles[0]).toBe(`v${HISTORY_LIMIT + 1}`)
    expect(loadStoredWorkspace('abc')?.state.slides).toEqual([{ id: 's1', title: `v${HISTORY_LIMIT + 2}` }])
  })
})
