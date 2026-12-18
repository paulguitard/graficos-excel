import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChartDeck } from './components/ChartDeck.tsx'
import { DropZone } from './components/DropZone.tsx'
import { SlideDeck } from './components/SlideDeck.tsx'
import { buildGroups, flattenGroups } from './lib/candidates.ts'
import { parseWorkbook } from './lib/excel.ts'
import { DEFAULT_PALETTE_ID } from './lib/palettes.ts'
import { exportSlidesPdf } from './lib/pdf.ts'
import { DEFAULT_TYPE_ID } from './lib/typepacks.ts'
import { profileSheet } from './lib/profile.ts'
import { sampleWorkbook } from './lib/sample.ts'
import { missingRecoveredSlides, restoreRecoveredSlides } from './lib/recoveredDocentes.ts'
import { appendChart, createSlide, normalizeSlide, slideAnalysisIds, type Slide } from './lib/slides.ts'
import type { Analysis, ChartGroup, WorkbookData } from './lib/types.ts'
import { formatHistoryOption, type WorkspaceSnapshot } from './lib/history.ts'
import { archiveCurrentState, listAllHistory, listAllWorkspaces, loadAnyWorkspace, persistWorkspace, persistentStorageEnabled, restoreLatestWorkspace } from './lib/persist.ts'
import {
  backupState,
  formatWorkspaceOption,
  resolveLoadIntent,
  type LoadMode,
  type WorkspaceMeta,
  type WorkspaceState,
} from './lib/workspace.ts'

type View = 'charts' | 'slides'

export default function App() {
  const [workbook, setWorkbook] = useState<WorkbookData | null>(null)
  const [fileBuffer, setFileBuffer] = useState<ArrayBuffer | null>(null)
  const [sheetName, setSheetName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [groups, setGroups] = useState<ChartGroup[]>([])
  const [suggested, setSuggested] = useState<ChartGroup[]>([])
  const [custom, setCustom] = useState<Analysis[]>([])
  const [view, setView] = useState<View>('charts')
  const [sawSlides, setSawSlides] = useState(false)
  const [slides, setSlides] = useState<Slide[]>([])
  const [paletteId, setPaletteId] = useState(DEFAULT_PALETTE_ID)
  const [typeId, setTypeId] = useState(DEFAULT_TYPE_ID)
  const [workspaceId, setWorkspaceId] = useState<string | null>(null)
  const [workspaces, setWorkspaces] = useState<WorkspaceMeta[]>([])
  const [exporting, setExporting] = useState(false)
  const [saveHint, setSaveHint] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [history, setHistory] = useState<WorkspaceSnapshot[]>([])
  const saveTimer = useRef<number>(0)
  const skipSave = useRef(true)
  const snapshotRef = useRef<{ state: WorkspaceState; file: ArrayBuffer } | null>(null)
  const saveChain = useRef(Promise.resolve())

  const table = useMemo(() => {
    if (!workbook || !sheetName) return null
    const sheet = workbook.sheets[sheetName]
    if (!sheet) return null
    return profileSheet(sheetName, sheet.headers, sheet.rows)
  }, [workbook, sheetName])

  const generated = useMemo(() => flattenGroups(groups), [groups])
  const all = useMemo(() => {
    const seen = new Set(generated.map((item) => item.id))
    const extras = custom.filter((item) => !seen.has(item.id))
    return [...generated, ...extras]
  }, [generated, custom])

  const applyWorkspace = (state: WorkspaceState, buffer: ArrayBuffer) => {
    const parsed = parseWorkbook(buffer, state.fileName)
    setFileBuffer(buffer)
    setWorkbook(parsed)
    setSheetName(state.sheetName || parsed.sheetNames[0] || '')
    setGroups(state.groups)
    setSuggested(state.suggested)
    setCustom(state.custom)
    setSlides(state.slides.map(normalizeSlide))
    setPaletteId(state.paletteId || DEFAULT_PALETTE_ID)
    setTypeId(state.typeId || DEFAULT_TYPE_ID)
    setWorkspaceId(state.id)
    setError(null)
    if (state.slides.length > 0) setSawSlides(true)
  }

  const persistIdb = useCallback(() => {
    if (!persistentStorageEnabled()) return saveChain.current
    const pending = snapshotRef.current
    if (!pending) return saveChain.current
    setSaveHint('saving')
    saveChain.current = saveChain.current
      .then(async () => {
        const latest = snapshotRef.current
        if (!latest) return
        const where = await persistWorkspace(latest.state, latest.file)
        setWorkspaces(await listAllWorkspaces())
        setHistory(await listAllHistory(latest.state.id))
        setSaveHint(where === 'session' ? 'idle' : where === 'repo' ? 'saved' : 'error')
      })
      .catch(() => {
        setSaveHint('error')
      })
    return saveChain.current
  }, [])

  useEffect(() => {
    void (async () => {
      try {
        const latest = await restoreLatestWorkspace()
        setWorkspaces(await listAllWorkspaces())
        if (!latest) {
          skipSave.current = false
          return
        }
        applyWorkspace(latest.state, latest.buffer)
        setHistory(await listAllHistory(latest.state.id))
        skipSave.current = false
      } catch {
        skipSave.current = false
      }
    })()
  }, [])

  useEffect(() => {
    if (skipSave.current || !workspaceId || !fileBuffer || !workbook) return
    const state: WorkspaceState = {
      id: workspaceId,
      name: workbook.fileName,
      updatedAt: Date.now(),
      fileName: workbook.fileName,
      sheetName,
      groups,
      custom,
      suggested,
      paletteId,
      typeId,
      slides,
    }
    snapshotRef.current = { state, file: fileBuffer }
    if (persistentStorageEnabled()) backupState(state)
    window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(() => {
      void persistIdb()
    }, 250)
    return () => window.clearTimeout(saveTimer.current)
  }, [workspaceId, fileBuffer, workbook, sheetName, groups, custom, suggested, paletteId, typeId, slides, persistIdb])

  useEffect(() => {
    const flush = () => {
      window.clearTimeout(saveTimer.current)
      void persistIdb()
    }
    const onHidden = () => {
      if (document.visibilityState === 'hidden') flush()
    }
    window.addEventListener('pagehide', flush)
    window.addEventListener('beforeunload', flush)
    document.addEventListener('visibilitychange', onHidden)
    return () => {
      window.removeEventListener('pagehide', flush)
      window.removeEventListener('beforeunload', flush)
      document.removeEventListener('visibilitychange', onHidden)
    }
  }, [persistIdb])

  const loadFile = async (file: File, mode: LoadMode = 'open') => {
    const buffer = await file.arrayBuffer()
    await loadBuffer(buffer, file.name, mode)
  }

  const loadBuffer = async (buffer: ArrayBuffer, fileName: string, mode: LoadMode = 'open') => {
    setBusy(true)
    setError(null)
    try {
      const parsed = parseWorkbook(buffer, fileName)
      const first = parsed.sheetNames[0]
      if (!first) {
        setError('El archivo no tiene hojas.')
        if (mode !== 'refresh') setWorkbook(null)
        return
      }
      const { target, source, keepView } = resolveLoadIntent(
        mode,
        fileName,
        workspaceId,
        workspaces,
        workbook?.fileName ?? null,
      )
      if (workspaceId && workspaceId !== target.id && snapshotRef.current) {
        await persistWorkspace(snapshotRef.current.state, snapshotRef.current.file)
      }
      let nextSlides = source === 'memory' ? slides : []
      let nextCustom = source === 'memory' ? custom : []
      let nextPalette = source === 'memory' ? paletteId : DEFAULT_PALETTE_ID
      let nextType = source === 'memory' ? typeId : DEFAULT_TYPE_ID
      let nextSheet = source === 'memory' && sheetName && parsed.sheetNames.includes(sheetName) ? sheetName : first
      if (source === 'stored') {
        const loaded = await loadAnyWorkspace(target.id)
        if (loaded) {
          nextSlides = loaded.state.slides.map(normalizeSlide)
          nextCustom = loaded.state.custom
          nextPalette = loaded.state.paletteId || DEFAULT_PALETTE_ID
          nextType = loaded.state.typeId || DEFAULT_TYPE_ID
          if (parsed.sheetNames.includes(loaded.state.sheetName)) nextSheet = loaded.state.sheetName
        }
      }
      const currentSheet = parsed.sheets[nextSheet]
      const profiled = profileSheet(nextSheet, currentSheet?.headers ?? [], currentSheet?.rows ?? [])
      const next = buildGroups(profiled)
      const state: WorkspaceState = {
        id: target.id,
        name: fileName,
        updatedAt: Date.now(),
        fileName,
        sheetName: nextSheet,
        groups: next,
        custom: nextCustom,
        suggested: next,
        paletteId: nextPalette,
        typeId: nextType,
        slides: nextSlides,
      }
      skipSave.current = true
      setFileBuffer(buffer)
      setWorkbook(parsed)
      setSheetName(nextSheet)
      setCustom(nextCustom)
      setSuggested(next)
      setGroups(next)
      setSlides(nextSlides)
      setPaletteId(nextPalette)
      setTypeId(nextType)
      setWorkspaceId(target.id)
      if (!keepView) setView('charts')
      setSawSlides(nextSlides.length > 0)
      snapshotRef.current = { state, file: buffer }
      if (persistentStorageEnabled()) backupState(state)
      const where = await persistWorkspace(state, buffer)
      setWorkspaces(await listAllWorkspaces())
      setHistory(await listAllHistory(target.id))
      setSaveHint(where === 'session' ? 'idle' : where === 'repo' ? 'saved' : 'error')
      skipSave.current = false
    } catch {
      setError('No se pudo leer el Excel.')
      if (mode !== 'refresh') setWorkbook(null)
    } finally {
      setBusy(false)
    }
  }

  const openWorkspace = async (id: string) => {
    const loaded = await loadAnyWorkspace(id)
    if (!loaded) return
    skipSave.current = true
    applyWorkspace(loaded.state, loaded.buffer)
    setHistory(await listAllHistory(id))
    skipSave.current = false
  }

  const restoreSnapshot = async (snapshotId: string) => {
    if (!snapshotId || !workspaceId || !fileBuffer || !snapshotRef.current) return
    const picked = history.find((item) => item.id === snapshotId)
    if (!picked) return
    const current = snapshotRef.current
    const restored = {
      ...picked.state,
      id: workspaceId,
      name: current.state.name,
      fileName: current.state.fileName,
      updatedAt: Date.now(),
    }
    skipSave.current = true
    await persistWorkspace(current.state, current.file)
    await archiveCurrentState(current.state, true)
    applyWorkspace(restored, fileBuffer)
    snapshotRef.current = { state: restored, file: fileBuffer }
    await persistWorkspace(restored, fileBuffer)
    setHistory(await listAllHistory(workspaceId))
    skipSave.current = false
  }

  const changeSheet = (name: string) => {
    if (!workbook) return
    const sheet = workbook.sheets[name]
    const profiled = profileSheet(name, sheet?.headers ?? [], sheet?.rows ?? [])
    const next = buildGroups(profiled)
    setSheetName(name)
    setCustom([])
    setSuggested(next)
    setGroups(next)
  }

  const replaceSlot = (groupId: string, rowIndex: number, side: 'left' | 'right', analysis: Analysis) => {
    setGroups((current) =>
      current.map((group) => {
        if (group.id !== groupId) return group
        return {
          ...group,
          rows: group.rows.map((row, index) => {
            if (index !== rowIndex) return row
            return { ...row, [side]: analysis }
          }),
        }
      }),
    )
  }

  const slideIds = useMemo(() => slideAnalysisIds(slides), [slides])
  const recoveredMissing = useMemo(
    () => (workbook ? missingRecoveredSlides(workbook.fileName, slides) : []),
    [workbook, slides],
  )

  const addSlide = (analysis: Analysis) => {
    if (!table) return
    setSawSlides(true)
    if (slideIds.has(analysis.id)) {
      setView('slides')
      return
    }
    setSlides((current) =>
      slideAnalysisIds(current).has(analysis.id) ? current : [...current, createSlide(analysis, table)],
    )
    setView('slides')
  }

  const appendToSlide = (slideId: string, analysis: Analysis) => {
    if (!table) return
    setSawSlides(true)
    if (slideIds.has(analysis.id)) {
      setView('slides')
      return
    }
    setSlides((current) => current.map((slide) => (slide.id === slideId ? appendChart(slide, analysis) : slide)))
    setView('slides')
  }

  return (
    <div className="page">
      <header className="top">
        <div>
          <p className="eyebrow">Panel exploratorio</p>
          <h1>{workbook?.fileName ?? 'Carga un Excel'}</h1>
          {table ? (
            <p className="meta">
              {table.rows.length} filas · {table.columns.length} columnas
            </p>
          ) : (
            <p className="meta">Gráficos exploratorios a partir de una planilla local.</p>
          )}
          <p className="privacy">
            {persistentStorageEnabled() ? (
              <>
                El Excel y las diapositivas se guardan en data/graficos.sqlite de este proyecto, además del navegador.
                Quedan hasta 10 guardados anteriores para volver atrás.
                {saveHint === 'saving' ? ' Guardando…' : null}
                {saveHint === 'saved' ? ' Guardado en la base local.' : null}
                {saveHint === 'error' ? (
                  <>
                    {' '}
                    No se pudo escribir la base del proyecto. Revisa que esté corriendo npm run dev.
                    <button type="button" className="link" onClick={() => void persistIdb()}>
                      Reintentar
                    </button>
                  </>
                ) : null}
              </>
            ) : (
              <>El Excel y las diapositivas viven solo en esta pestaña. Al recargar se pierden.</>
            )}
          </p>
        </div>
        <div className="top-actions">
          {workspaces.length > 0 ? (
            <label className="sheet-select">
              Espacio
              <select value={workspaceId ?? ''} onChange={(event) => void openWorkspace(event.target.value)}>
                {!workspaceId ? <option value="">Elegir…</option> : null}
                {workspaces.map((item) => (
                  <option key={item.id} value={item.id}>
                    {formatWorkspaceOption(item)}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {workspaceId ? (
            <label className="sheet-select history-select">
              Historial
              <select
                value=""
                disabled={history.length === 0}
                onChange={(event) => {
                  const id = event.target.value
                  event.target.value = ''
                  if (id) void restoreSnapshot(id)
                }}
              >
                <option value="">{history.length === 0 ? 'Aún no hay guardados' : 'Volver a un guardado…'}</option>
                {history.map((item) => (
                  <option key={item.id} value={item.id}>
                    {formatHistoryOption(item)}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {workbook ? (
            <>
              {workbook.sheetNames.length > 1 ? (
                <label className="sheet-select">
                  Hoja
                  <select value={sheetName} onChange={(event) => changeSheet(event.target.value)}>
                    {workbook.sheetNames.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              <DropZone onFile={(file) => void loadFile(file, 'refresh')} busy={busy} compact label="Actualizar datos" />
              <DropZone onFile={(file) => void loadFile(file, 'open')} busy={busy} compact />
            </>
          ) : null}
        </div>
      </header>

      {workbook ? (
        <div className="view-tabs">
          <button type="button" className={view === 'charts' ? 'tab is-on' : 'tab'} onClick={() => setView('charts')}>
            Todos los gráficos
          </button>
          <button
            type="button"
            className={view === 'slides' ? 'tab is-on' : 'tab'}
            onClick={() => {
              setSawSlides(true)
              setView('slides')
            }}
          >
            Diapositivas
          </button>
        </div>
      ) : null}

      {error ? <p className="error">{error}</p> : null}
      {workbook && table && recoveredMissing.length > 0 ? (
        <p className="privacy">
          Quedó una copia anterior de este archivo con 5 diapositivas. En esta versión faltan {recoveredMissing.length}.
          Los recuadros y colores pintados no se pueden reconstruir igual.
          <button
            type="button"
            className="link"
            onClick={() => {
              setSlides((current) => restoreRecoveredSlides(current, all, table))
              setSawSlides(true)
              setView('slides')
            }}
          >
            Restaurar textos que faltan
          </button>
        </p>
      ) : null}

      {!workbook ? (
        <div className="empty">
          <DropZone onFile={loadFile} busy={busy} />
          <button
            type="button"
            className="link example"
            onClick={() => {
              const sample = sampleWorkbook()
              void loadBuffer(sample.buffer, sample.name)
            }}
          >
            Abrir planilla de ejemplo
          </button>
        </div>
      ) : (
        <>
          {table && groups.length > 0 ? (
            <div className={view === 'charts' ? 'view-pane' : 'view-pane is-off'}>
              <ChartDeck
                table={table}
                groups={groups}
                suggested={suggested}
                all={all}
                visible={view === 'charts'}
                onAddSlide={addSlide}
                onAppendSlide={appendToSlide}
                slides={slides.map((slide) => ({ id: slide.id, title: slide.title }))}
                slideIds={slideIds}
                onReplace={(groupId, rowIndex, side, id) => {
                  const analysis = all.find((item) => item.id === id)
                  if (analysis) replaceSlot(groupId, rowIndex, side, analysis)
                }}
                onCustom={(groupId, rowIndex, side, analysis) => {
                  setCustom((current) =>
                    current.some((item) => item.id === analysis.id) ? current : [...current, analysis],
                  )
                  replaceSlot(groupId, rowIndex, side, analysis)
                }}
                onReset={(groupId, rowIndex, side) => {
                  const analysis = suggested.find((group) => group.id === groupId)?.rows[rowIndex]?.[side]
                  if (analysis) replaceSlot(groupId, rowIndex, side, analysis)
                }}
              />
            </div>
          ) : view === 'charts' ? (
            <p className="muted">No se encontraron columnas para graficar en esta hoja.</p>
          ) : null}
          {sawSlides || view === 'slides' ? (
            <div className={view === 'slides' ? 'view-pane' : 'view-pane is-off'}>
              <SlideDeck
                slides={slides}
                workbook={workbook}
                paletteId={paletteId}
                typeId={typeId}
                visible={view === 'slides'}
                exporting={exporting}
                onPalette={setPaletteId}
                onType={setTypeId}
                onSlides={setSlides}
                onExport={() => {
                  if (slides.length === 0) return
                  setExporting(true)
                  void exportSlidesPdf(slides, workbook, paletteId, typeId, workbook.fileName).finally(() => setExporting(false))
                }}
              />
            </div>
          ) : null}
        </>
      )}
    </div>
  )
}
