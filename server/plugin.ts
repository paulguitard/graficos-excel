import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Plugin } from 'vite'
import {
  archiveStoredState,
  currentSqlitePath,
  listStoredHistory,
  listStoredWorkspaces,
  loadStoredWorkspace,
  openStore,
  saveStoredWorkspace,
  type StoredWorkspace,
} from './store.ts'

const MAX_BODY = 50_000_000

function send(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json')
  res.end(JSON.stringify(body))
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    req.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > MAX_BODY) {
        reject(new Error('El archivo es demasiado grande para la base local.'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

function workspaceIdFromUrl(url: string): string | null {
  const match = url.match(/^\/api\/workspaces\/([^/?]+)/)
  if (!match?.[1] || match[1] === 'undefined') return null
  return decodeURIComponent(match[1])
}

export function localDbPlugin(root = process.cwd()): Plugin {
  return {
    name: 'local-sqlite',
    apply: 'serve',
    async configureServer(server) {
      await openStore(root)
      server.middlewares.use(async (req, res, next) => {
        const url = req.url?.split('?')[0] ?? ''
        if (!url.startsWith('/api/')) {
          next()
          return
        }
        try {
          if (req.method === 'GET' && url === '/api/db') {
            send(res, 200, { path: currentSqlitePath(), count: listStoredWorkspaces().length })
            return
          }
          if (req.method === 'GET' && url === '/api/workspaces') {
            send(res, 200, { workspaces: listStoredWorkspaces() })
            return
          }
          const id = workspaceIdFromUrl(url)
          const historyUrl = Boolean(id && /^\/api\/workspaces\/[^/]+\/history$/.test(url))
          if (req.method === 'GET' && historyUrl && id) {
            send(res, 200, { history: listStoredHistory(id) })
            return
          }
          if (req.method === 'POST' && historyUrl && id) {
            const payload = JSON.parse(await readBody(req)) as { state?: StoredWorkspace; force?: boolean }
            if (!payload.state || payload.state.id !== id) {
              send(res, 400, { error: 'Falta el estado a archivar.' })
              return
            }
            archiveStoredState(payload.state, Date.now(), Boolean(payload.force))
            send(res, 200, { ok: true, history: listStoredHistory(id) })
            return
          }
          if (req.method === 'GET' && id) {
            const loaded = loadStoredWorkspace(id)
            if (!loaded) {
              send(res, 404, { error: 'No está en la base local.' })
              return
            }
            send(res, 200, {
              state: loaded.state,
              fileBase64: Buffer.from(loaded.buffer).toString('base64'),
            })
            return
          }
          if (req.method === 'PUT' && id) {
            const payload = JSON.parse(await readBody(req)) as {
              state?: unknown
              fileBase64?: string
            }
            const state = payload.state as StoredWorkspace | undefined
            if (!state || state.id !== id || !payload.fileBase64) {
              send(res, 400, { error: 'Falta el estado o el archivo.' })
              return
            }
            const file = Buffer.from(payload.fileBase64, 'base64')
            saveStoredWorkspace(state, new Uint8Array(file))
            send(res, 200, { ok: true, path: currentSqlitePath() })
            return
          }
          send(res, 404, { error: 'Ruta no encontrada.' })
        } catch (error) {
          send(res, 500, { error: error instanceof Error ? error.message : 'Error de la base local.' })
        }
      })
    },
  }
}
