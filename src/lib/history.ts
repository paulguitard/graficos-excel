import type { WorkspaceState } from './workspace.ts'

export const HISTORY_LIMIT = 10
export const HISTORY_COALESCE_MS = 30_000

export type WorkspaceSnapshot = {
  id: string
  workspaceId: string
  savedAt: number
  state: WorkspaceState
}

export function historyFingerprint(state: WorkspaceState): string {
  return JSON.stringify({
    sheetName: state.sheetName,
    groups: state.groups,
    custom: state.custom,
    suggested: state.suggested,
    paletteId: state.paletteId,
    typeId: state.typeId,
    slides: state.slides,
  })
}

export function pushHistory(
  entries: WorkspaceSnapshot[],
  previous: WorkspaceState,
  now = Date.now(),
  options?: { force?: boolean },
): WorkspaceSnapshot[] {
  const mine = entries
    .filter((item) => item.workspaceId === previous.id)
    .sort((left, right) => right.savedAt - left.savedAt)
  const others = entries.filter((item) => item.workspaceId !== previous.id)
  const fingerprint = historyFingerprint(previous)
  const last = mine[0]
  if (last && historyFingerprint(last.state) === fingerprint) return entries
  if (!options?.force && last && now - last.savedAt < HISTORY_COALESCE_MS) return entries
  const next: WorkspaceSnapshot = {
    id: crypto.randomUUID(),
    workspaceId: previous.id,
    savedAt: now,
    state: previous,
  }
  return [next, ...mine].slice(0, HISTORY_LIMIT).concat(others)
}

export function mergeHistory(left: WorkspaceSnapshot[], right: WorkspaceSnapshot[]): WorkspaceSnapshot[] {
  const map = new Map<string, WorkspaceSnapshot>()
  for (const item of [...left, ...right]) {
    const key = `${item.workspaceId}:${historyFingerprint(item.state)}`
    const prev = map.get(key)
    if (!prev || item.savedAt >= prev.savedAt) map.set(key, item)
  }
  return [...map.values()].sort((a, b) => b.savedAt - a.savedAt).slice(0, HISTORY_LIMIT)
}

export function formatHistoryOption(item: WorkspaceSnapshot, locale = 'es-CL'): string {
  const when = new Date(item.savedAt).toLocaleString(locale, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
  const n = item.state.slides.length
  const slides = n === 1 ? '1 diapositiva' : `${n} diapositivas`
  return `${when} · ${slides}`
}
