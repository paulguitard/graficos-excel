import { pushHistory, type WorkspaceSnapshot } from './history.ts'
import type { Analysis, ChartGroup } from './types.ts'
import type { Slide } from './slides.ts'

export type WorkspaceState = {
  id: string
  name: string
  updatedAt: number
  fileName: string
  sheetName: string
  groups: ChartGroup[]
  custom: Analysis[]
  suggested: ChartGroup[]
  paletteId: string
  typeId?: string
  slides: Slide[]
}

export type WorkspaceMeta = {
  id: string
  name: string
  updatedAt: number
  fileName: string
  slideCount: number
}

export type StorageLike = {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

const DB_NAME = 'graficos-excel'
const DB_VERSION = 2
export const BACKUP_KEY = 'graficos-excel-backup'
export const LAST_ID_KEY = 'graficos-excel-last-id'

let dbPromise: Promise<IDBDatabase> | null = null

function memoryStorage(): StorageLike {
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

export function defaultStorage(): StorageLike {
  try {
    if (typeof localStorage !== 'undefined') return localStorage
  } catch {
    /* private mode */
  }
  return memoryStorage()
}

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains('workspaces')) db.createObjectStore('workspaces', { keyPath: 'id' })
      if (!db.objectStoreNames.contains('files')) db.createObjectStore('files', { keyPath: 'id' })
      if (!db.objectStoreNames.contains('history')) {
        const history = db.createObjectStore('history', { keyPath: 'id' })
        history.createIndex('workspaceId', 'workspaceId', { unique: false })
      }
    }
    request.onsuccess = () => {
      const db = request.result
      db.onclose = () => {
        dbPromise = null
      }
      resolve(db)
    }
    request.onerror = () => {
      dbPromise = null
      reject(request.error)
    }
  })
  return dbPromise
}

function req<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function waitTx(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error ?? new Error('Transacción abortada'))
  })
}

export function parseBackup(raw: string | null): WorkspaceState | null {
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as WorkspaceState
    if (!parsed || typeof parsed.id !== 'string' || !Array.isArray(parsed.slides)) return null
    return parsed
  } catch {
    return null
  }
}

export function readBackup(storage: StorageLike = defaultStorage()): WorkspaceState | null {
  return parseBackup(storage.getItem(BACKUP_KEY))
}

export function readLastId(storage: StorageLike = defaultStorage()): string | null {
  return storage.getItem(LAST_ID_KEY)
}

export function backupState(state: WorkspaceState, storage: StorageLike = defaultStorage()): void {
  try {
    storage.setItem(BACKUP_KEY, JSON.stringify(state))
    storage.setItem(LAST_ID_KEY, state.id)
  } catch {
    /* quota */
  }
}

export function chooseRestoredState(stored: WorkspaceState, backup: WorkspaceState | null): WorkspaceState {
  if (!backup) return stored
  if (backup.id !== stored.id) return stored
  return backup.updatedAt >= stored.updatedAt ? backup : stored
}

export function restoreCandidateIds(list: WorkspaceMeta[], backup: WorkspaceState | null, lastId: string | null): string[] {
  const ids: string[] = []
  const push = (id: string | null | undefined) => {
    if (!id || ids.includes(id)) return
    ids.push(id)
  }
  push(backup?.id)
  push(lastId)
  for (const item of list) push(item.id)
  return ids
}

export function formatWorkspaceOption(item: WorkspaceMeta, locale = 'es-CL'): string {
  const when = new Date(item.updatedAt).toLocaleString(locale, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
  const slides = item.slideCount === 1 ? '1 diapositiva' : `${item.slideCount} diapositivas`
  return `${item.name} · ${slides} · ${when}`
}

export function resolveOpenWorkspace(
  fileName: string,
  currentId: string | null,
  list: WorkspaceMeta[],
  currentFileName: string | null = null,
): { id: string; reuse: boolean } {
  if (currentId && currentFileName === fileName) return { id: currentId, reuse: true }
  const current = currentId ? list.find((item) => item.id === currentId) : undefined
  if (currentId && current?.fileName === fileName) return { id: currentId, reuse: true }
  const match = list.find((item) => item.fileName === fileName)
  if (match) return { id: match.id, reuse: true }
  return { id: crypto.randomUUID(), reuse: false }
}

export function workspaceSessionSource(
  target: { id: string; reuse: boolean },
  currentId: string | null,
): 'memory' | 'stored' | 'empty' {
  if (!target.reuse) return 'empty'
  if (currentId === target.id) return 'memory'
  return 'stored'
}

export type LoadMode = 'open' | 'refresh'

export function resolveLoadIntent(
  mode: LoadMode,
  fileName: string,
  currentId: string | null,
  list: WorkspaceMeta[],
  currentFileName: string | null = null,
): { target: { id: string; reuse: boolean }; source: 'memory' | 'stored' | 'empty'; keepView: boolean } {
  if (mode === 'refresh' && currentId) {
    return { target: { id: currentId, reuse: true }, source: 'memory', keepView: true }
  }
  const target = resolveOpenWorkspace(fileName, currentId, list, currentFileName)
  return { target, source: workspaceSessionSource(target, currentId), keepView: false }
}

export async function listWorkspaces(): Promise<WorkspaceMeta[]> {
  const db = await openDb()
  const rows = await req<WorkspaceState[]>(db.transaction('workspaces').objectStore('workspaces').getAll())
  return rows
    .map((row) => ({
      id: row.id,
      name: row.name,
      updatedAt: row.updatedAt,
      fileName: row.fileName,
      slideCount: Array.isArray(row.slides) ? row.slides.length : 0,
    }))
    .sort((a, b) => b.updatedAt - a.updatedAt)
}

function hasHistoryStore(db: IDBDatabase): boolean {
  return db.objectStoreNames.contains('history')
}

export async function listWorkspaceHistory(id: string): Promise<WorkspaceSnapshot[]> {
  const db = await openDb()
  if (!hasHistoryStore(db)) return []
  const rows = await req<WorkspaceSnapshot[]>(
    db.transaction('history').objectStore('history').index('workspaceId').getAll(id),
  )
  return rows.sort((left, right) => right.savedAt - left.savedAt)
}

export async function archiveWorkspaceState(
  state: WorkspaceState,
  now = Date.now(),
  force = false,
): Promise<void> {
  const db = await openDb()
  if (!hasHistoryStore(db)) return
  const tx = db.transaction('history', 'readwrite')
  const existing = await req<WorkspaceSnapshot[]>(
    tx.objectStore('history').index('workspaceId').getAll(state.id),
  )
  const next = pushHistory(existing, state, now, { force }).filter((item) => item.workspaceId === state.id)
  const keep = new Set(next.map((item) => item.id))
  for (const row of existing) {
    if (!keep.has(row.id)) tx.objectStore('history').delete(row.id)
  }
  for (const row of next) tx.objectStore('history').put(row)
  await waitTx(tx)
}

export async function saveWorkspace(state: WorkspaceState, file?: ArrayBuffer): Promise<void> {
  backupState(state)
  const db = await openDb()
  const previous = await req<WorkspaceState | undefined>(
    db.transaction('workspaces').objectStore('workspaces').get(state.id),
  )
  const hasFile = Boolean(file && file.byteLength > 0)
  const tx = db.transaction(hasFile ? ['workspaces', 'files'] : ['workspaces'], 'readwrite')
  tx.objectStore('workspaces').put(state)
  if (hasFile && file) tx.objectStore('files').put({ id: state.id, buffer: file.slice(0) })
  await waitTx(tx)
  if (previous) await archiveWorkspaceState(previous, state.updatedAt)
}

export async function loadWorkspace(id: string): Promise<{ state: WorkspaceState; buffer: ArrayBuffer } | null> {
  const db = await openDb()
  const state = await req<WorkspaceState | undefined>(db.transaction('workspaces').objectStore('workspaces').get(id))
  const file = await req<{ id: string; buffer: ArrayBuffer } | undefined>(
    db.transaction('files').objectStore('files').get(id),
  )
  if (!state || !file?.buffer || file.buffer.byteLength === 0) return null
  const backup = readBackup()
  return { state: chooseRestoredState(state, backup?.id === id ? backup : null), buffer: file.buffer }
}

export async function latestWorkspace(): Promise<{ state: WorkspaceState; buffer: ArrayBuffer } | null> {
  const list = await listWorkspaces()
  const backup = readBackup()
  const ids = restoreCandidateIds(list, backup, readLastId())
  for (const id of ids) {
    const loaded = await loadWorkspace(id)
    if (loaded) return loaded
  }
  return null
}
