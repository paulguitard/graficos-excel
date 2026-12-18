import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
import { pushHistory, type WorkspaceSnapshot } from '../src/lib/history.ts'
import type { WorkspaceState } from '../src/lib/workspace.ts'

export type StoredWorkspace = {
  id: string
  name: string
  updatedAt: number
  fileName: string
  slides?: unknown[]
}

export type StoredMeta = {
  id: string
  name: string
  updatedAt: number
  fileName: string
  slideCount: number
}

type SqlDatabase = {
  run(sql: string, params?: unknown[]): void
  prepare(sql: string): {
    bind(params: unknown[]): void
    step(): boolean
    getAsObject(): Record<string, unknown>
    free(): void
  }
  export(): Uint8Array
}

type SqlModule = {
  Database: new (data?: ArrayLike<number>) => SqlDatabase
}

const require = createRequire(import.meta.url)

let SQL: SqlModule | null = null
let db: SqlDatabase | null = null
let filePath = ''

export function sqlitePath(root: string): string {
  return path.join(root, 'data', 'graficos.sqlite')
}

async function loadSql(): Promise<SqlModule> {
  if (SQL) return SQL
  const initSqlJs = (await import('sql.js')).default as (opts: {
    locateFile: (file: string) => string
  }) => Promise<SqlModule>
  const wasmDir = path.dirname(require.resolve('sql.js/dist/sql-wasm.js'))
  SQL = await initSqlJs({ locateFile: (file) => path.join(wasmDir, file) })
  return SQL
}

function persist(): void {
  if (!db || !filePath) return
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  fs.writeFileSync(filePath, Buffer.from(db.export()))
}

export async function openStore(root: string): Promise<void> {
  filePath = sqlitePath(root)
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  const sql = await loadSql()
  if (fs.existsSync(filePath)) {
    db = new sql.Database(fs.readFileSync(filePath))
  } else {
    db = new sql.Database()
  }
  db.run(`CREATE TABLE IF NOT EXISTS workspaces (
    id TEXT PRIMARY KEY,
    updated_at INTEGER NOT NULL,
    state_json TEXT NOT NULL,
    file_blob BLOB NOT NULL
  )`)
  db.run(`CREATE TABLE IF NOT EXISTS workspace_history (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL,
    saved_at INTEGER NOT NULL,
    state_json TEXT NOT NULL
  )`)
  persist()
}

function requireDb(): SqlDatabase {
  if (!db) throw new Error('La base local no está abierta.')
  return db
}

export function listStoredWorkspaces(): StoredMeta[] {
  const stmt = requireDb().prepare('SELECT id, state_json, updated_at FROM workspaces ORDER BY updated_at DESC')
  const rows: StoredMeta[] = []
  while (stmt.step()) {
    const row = stmt.getAsObject()
    const state = JSON.parse(String(row.state_json)) as StoredWorkspace
    rows.push({
      id: String(row.id),
      name: state.name,
      updatedAt: Number(row.updated_at),
      fileName: state.fileName,
      slideCount: Array.isArray(state.slides) ? state.slides.length : 0,
    })
  }
  stmt.free()
  return rows
}

export function loadStoredWorkspace(id: string): { state: StoredWorkspace; buffer: ArrayBuffer } | null {
  const stmt = requireDb().prepare('SELECT state_json, file_blob FROM workspaces WHERE id = ?')
  stmt.bind([id])
  if (!stmt.step()) {
    stmt.free()
    return null
  }
  const row = stmt.getAsObject()
  stmt.free()
  const state = JSON.parse(String(row.state_json)) as StoredWorkspace
  const blob = row.file_blob
  const bytes = blob instanceof Uint8Array ? blob : Array.isArray(blob) ? Uint8Array.from(blob) : new Uint8Array()
  if (bytes.byteLength === 0) return null
  return { state, buffer: bytes.slice().buffer }
}

function asWorkspaceState(raw: StoredWorkspace): WorkspaceState {
  const full = raw as StoredWorkspace & Partial<WorkspaceState>
  return {
    id: raw.id,
    name: raw.name,
    updatedAt: raw.updatedAt,
    fileName: raw.fileName,
    sheetName: full.sheetName ?? '',
    groups: full.groups ?? [],
    custom: full.custom ?? [],
    suggested: full.suggested ?? [],
    paletteId: full.paletteId ?? '',
    typeId: full.typeId,
    slides: Array.isArray(raw.slides) ? (raw.slides as WorkspaceState['slides']) : [],
  }
}

function writeHistory(workspaceId: string, entries: WorkspaceSnapshot[]): void {
  requireDb().run('DELETE FROM workspace_history WHERE workspace_id = ?', [workspaceId])
  for (const item of entries) {
    if (item.workspaceId !== workspaceId) continue
    requireDb().run(
      'INSERT INTO workspace_history (id, workspace_id, saved_at, state_json) VALUES (?, ?, ?, ?)',
      [item.id, item.workspaceId, item.savedAt, JSON.stringify(item.state)],
    )
  }
}

export function listStoredHistory(workspaceId: string): WorkspaceSnapshot[] {
  const stmt = requireDb().prepare(
    'SELECT id, workspace_id, saved_at, state_json FROM workspace_history WHERE workspace_id = ? ORDER BY saved_at DESC',
  )
  stmt.bind([workspaceId])
  const rows: WorkspaceSnapshot[] = []
  while (stmt.step()) {
    const row = stmt.getAsObject()
    rows.push({
      id: String(row.id),
      workspaceId: String(row.workspace_id),
      savedAt: Number(row.saved_at),
      state: asWorkspaceState(JSON.parse(String(row.state_json)) as StoredWorkspace),
    })
  }
  stmt.free()
  return rows
}

export function archiveStoredState(raw: StoredWorkspace, now = Date.now(), force = false): void {
  const state = asWorkspaceState(raw)
  writeHistory(state.id, pushHistory(listStoredHistory(state.id), state, now, { force }))
  persist()
}

export function saveStoredWorkspace(state: StoredWorkspace, file: Uint8Array): void {
  const previous = loadStoredWorkspace(state.id)
  if (previous) archiveStoredState(previous.state, state.updatedAt)
  requireDb().run('INSERT OR REPLACE INTO workspaces (id, updated_at, state_json, file_blob) VALUES (?, ?, ?, ?)', [
    state.id,
    state.updatedAt,
    JSON.stringify(state),
    Array.from(file),
  ])
  persist()
}

export function currentSqlitePath(): string {
  return filePath
}
