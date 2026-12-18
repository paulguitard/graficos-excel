import { mergeHistory, type WorkspaceSnapshot } from './history.ts'
import {
  archiveRepoState,
  latestRepoWorkspace,
  listRepoHistory,
  listRepoWorkspaces,
  loadRepoWorkspace,
  saveRepoWorkspace,
} from './repoApi.ts'
import {
  archiveWorkspaceState,
  latestWorkspace,
  listWorkspaceHistory,
  listWorkspaces,
  loadWorkspace,
  saveWorkspace,
  type WorkspaceMeta,
  type WorkspaceState,
} from './workspace.ts'

export function mergeWorkspaceList(a: WorkspaceMeta[], b: WorkspaceMeta[]): WorkspaceMeta[] {
  const map = new Map<string, WorkspaceMeta>()
  for (const item of [...a, ...b]) {
    const prev = map.get(item.id)
    if (!prev || item.updatedAt >= prev.updatedAt) map.set(item.id, item)
  }
  return [...map.values()].sort((left, right) => right.updatedAt - left.updatedAt)
}

export function persistentStorageEnabled(dev = import.meta.env.DEV): boolean {
  return dev
}

export async function persistWorkspace(
  state: WorkspaceState,
  file: ArrayBuffer,
  enabled = import.meta.env.DEV,
): Promise<'repo' | 'browser' | 'session'> {
  if (!enabled) return 'session'
  await saveWorkspace(state, file)
  const saved = await saveRepoWorkspace(state, file)
  return saved ? 'repo' : 'browser'
}

export async function listAllWorkspaces(enabled = import.meta.env.DEV): Promise<WorkspaceMeta[]> {
  if (!enabled) return []
  const [repo, local] = await Promise.all([listRepoWorkspaces(), listWorkspaces().catch(() => [] as WorkspaceMeta[])])
  return mergeWorkspaceList(repo ?? [], local)
}

export async function loadAnyWorkspace(
  id: string,
  enabled = import.meta.env.DEV,
): Promise<{ state: WorkspaceState; buffer: ArrayBuffer } | null> {
  if (!enabled) return null
  return (await loadRepoWorkspace(id)) ?? loadWorkspace(id)
}

export async function listAllHistory(
  workspaceId: string,
  enabled = import.meta.env.DEV,
): Promise<WorkspaceSnapshot[]> {
  if (!enabled) return []
  const [repo, local] = await Promise.all([
    listRepoHistory(workspaceId),
    listWorkspaceHistory(workspaceId).catch(() => [] as WorkspaceSnapshot[]),
  ])
  return mergeHistory(repo ?? [], local)
}

export async function archiveCurrentState(
  state: WorkspaceState,
  force = false,
  enabled = import.meta.env.DEV,
): Promise<void> {
  if (!enabled) return
  await archiveWorkspaceState(state, Date.now(), force)
  await archiveRepoState(state, force)
}

export async function restoreLatestWorkspace(
  enabled = import.meta.env.DEV,
): Promise<{ state: Parameters<typeof saveWorkspace>[0]; buffer: ArrayBuffer } | null> {
  if (!enabled) return null
  const [repo, local] = await Promise.all([latestRepoWorkspace(), latestWorkspace().catch(() => null)])
  if (repo && local) {
    const chosen = repo.state.updatedAt >= local.state.updatedAt ? repo : local
    await persistWorkspace(chosen.state, chosen.buffer, enabled)
    return chosen
  }
  if (repo) {
    await saveWorkspace(repo.state, repo.buffer)
    return repo
  }
  if (local) {
    await saveRepoWorkspace(local.state, local.buffer)
    return local
  }
  return null
}
