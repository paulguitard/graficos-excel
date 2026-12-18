import type { WorkspaceSnapshot } from './history.ts'
import type { WorkspaceMeta, WorkspaceState } from './workspace.ts'

export type RepoWorkspace = {
  state: WorkspaceState
  buffer: ArrayBuffer
}

function bufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  let binary = ''
  const step = 0x8000
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step))
  }
  return btoa(binary)
}

function base64ToBuffer(value: string): ArrayBuffer {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return bytes.buffer
}

async function readJson<T>(response: Response): Promise<T> {
  if (!response.ok) throw new Error('La base local no respondió.')
  return (await response.json()) as T
}

export async function repoStatus(): Promise<{ path: string; count: number } | null> {
  try {
    const response = await fetch('/api/db')
    if (!response.ok) return null
    return (await response.json()) as { path: string; count: number }
  } catch {
    return null
  }
}

export async function listRepoWorkspaces(): Promise<WorkspaceMeta[] | null> {
  try {
    const data = await readJson<{ workspaces: WorkspaceMeta[] }>(await fetch('/api/workspaces'))
    return data.workspaces
  } catch {
    return null
  }
}

export async function loadRepoWorkspace(id: string): Promise<RepoWorkspace | null> {
  try {
    const response = await fetch(`/api/workspaces/${id}`)
    if (response.status === 404) return null
    const data = await readJson<{ state: WorkspaceState; fileBase64: string }>(response)
    return { state: data.state, buffer: base64ToBuffer(data.fileBase64) }
  } catch {
    return null
  }
}

export async function listRepoHistory(id: string): Promise<WorkspaceSnapshot[] | null> {
  try {
    const data = await readJson<{ history: WorkspaceSnapshot[] }>(await fetch(`/api/workspaces/${id}/history`))
    return data.history
  } catch {
    return null
  }
}

export async function archiveRepoState(state: WorkspaceState, force = false): Promise<boolean> {
  try {
    const response = await fetch(`/api/workspaces/${state.id}/history`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ state, force }),
    })
    return response.ok
  } catch {
    return false
  }
}

export async function saveRepoWorkspace(state: WorkspaceState, file: ArrayBuffer): Promise<boolean> {
  try {
    const response = await fetch(`/api/workspaces/${state.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ state, fileBase64: bufferToBase64(file) }),
    })
    return response.ok
  } catch {
    return false
  }
}

export async function latestRepoWorkspace(): Promise<RepoWorkspace | null> {
  const list = await listRepoWorkspaces()
  const first = list?.[0]
  if (!first) return null
  return loadRepoWorkspace(first.id)
}
