import { useEffect, useMemo, useState } from 'react'
import { CHART_KIND_LABELS, columnSlots, makeCustomAnalysis } from '../lib/candidates.ts'
import { buildChartOption, chartCanvasHeight } from '../lib/charts.ts'
import { buildNarrative } from '../lib/narrative.ts'
import type { Analysis, ChartKind, SheetTable } from '../lib/types.ts'
import { EChart } from './EChart.tsx'

const KINDS: ChartKind[] = [
  'bar-category',
  'bar-multi',
  'cooccurrence',
  'histogram',
  'boxplot',
  'scatter',
  'time-count',
  'time-avg',
  'time-share',
  'correlation',
  'crosstab',
  'completeness',
]

type ChartCardProps = {
  analysis: Analysis
  table: SheetTable
  alternatives: Analysis[]
  replaced: boolean
  onReplace: (id: string) => void
  onCustom: (analysis: Analysis) => void
  onReset: () => void
  onAddSlide: () => void
  onAppendSlide: (slideId: string) => void
  slides: { id: string; title: string }[]
  inSlides: boolean
  visible: boolean
}

export function ChartCard({
  analysis,
  table,
  alternatives,
  replaced,
  onReplace,
  onCustom,
  onReset,
  onAddSlide,
  onAppendSlide,
  slides,
  inSlides,
  visible,
}: ChartCardProps) {
  const [open, setOpen] = useState(false)
  const [pptOpen, setPptOpen] = useState(false)
  const [picking, setPicking] = useState(false)
  const [choosing, setChoosing] = useState(false)
  const [kind, setKind] = useState<ChartKind>(analysis.kind)
  const [picked, setPicked] = useState<string[]>(analysis.columns.slice(0, columnSlots(analysis.kind).length))

  useEffect(() => {
    setOpen(false)
    setPptOpen(false)
    setPicking(false)
    setChoosing(false)
    setKind(analysis.kind)
    setPicked(analysis.columns.slice(0, columnSlots(analysis.kind).length))
  }, [analysis])
  const option = useMemo(() => buildChartOption(analysis, table), [analysis, table])
  const narrative = useMemo(() => buildNarrative(analysis, table), [analysis, table])
  const height = useMemo(() => chartCanvasHeight(analysis, table), [analysis, table])
  const slots = columnSlots(kind)

  const applyCustom = () => {
    const next = makeCustomAnalysis(kind, picked, table)
    if (!next) return
    onCustom(next)
    setOpen(false)
    setChoosing(false)
  }

  return (
    <article className="card">
      <header className="card-head">
        <div>
          <h2>{analysis.title}</h2>
        </div>
        <div className="card-actions">
          <div className="ppt-wrap">
            <button
              type="button"
              className={inSlides || pptOpen ? 'ghost is-on' : 'ghost'}
              aria-pressed={inSlides}
              aria-expanded={pptOpen}
              onClick={() => {
                setOpen(false)
                setPptOpen((value) => !value)
                setPicking(false)
              }}
            >
              PPT
            </button>
            {pptOpen ? (
              <>
                <div
                  className="ppt-back"
                  onPointerDown={() => {
                    setPptOpen(false)
                    setPicking(false)
                  }}
                />
                <div className="ppt-menu">
                  <button
                    type="button"
                    className="ghost"
                    onClick={() => {
                      onAddSlide()
                      setPptOpen(false)
                      setPicking(false)
                    }}
                  >
                    Nueva diapositiva
                  </button>
                  <button
                    type="button"
                    className="ghost"
                    disabled={inSlides || slides.length === 0}
                    onClick={() => setPicking(true)}
                  >
                    Agregar a existente
                  </button>
                  {picking ? (
                    <ul className="ppt-slides">
                      {slides.map((item) => (
                        <li key={item.id}>
                          <button
                            type="button"
                            onClick={() => {
                              onAppendSlide(item.id)
                              setPptOpen(false)
                              setPicking(false)
                            }}
                          >
                            {item.title.trim() || 'Sin título'}
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              </>
            ) : null}
          </div>
          <button type="button" className="ghost" onClick={() => setOpen((value) => !value)}>
            Cambiar
          </button>
        </div>
      </header>

      {open ? (
        <div className="chooser">
          <p className="chooser-label">Otros análisis</p>
          <ul>
            {alternatives.length === 0 ? (
              <li className="muted">No hay más análisis calculados.</li>
            ) : (
              alternatives.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onReplace(item.id)
                      setOpen(false)
                    }}
                  >
                    <strong>{item.title}</strong>
                    <span>{CHART_KIND_LABELS[item.kind]}</span>
                  </button>
                </li>
              ))
            )}
          </ul>
          <button type="button" className="link" onClick={() => setChoosing((value) => !value)}>
            Elegir columnas
          </button>
          {choosing ? (
            <div className="custom-form">
              <label>
                Tipo de gráfico
                <select
                  value={kind}
                  onChange={(event) => {
                    const next = event.target.value as ChartKind
                    setKind(next)
                    setPicked(Array.from({ length: columnSlots(next).length }, () => ''))
                  }}
                >
                  {KINDS.map((item) => (
                    <option key={item} value={item}>
                      {CHART_KIND_LABELS[item]}
                    </option>
                  ))}
                </select>
              </label>
              {slots.map((slot, index) => (
                <label key={slot.label}>
                  {slot.label}
                  <select
                    value={picked[index] ?? ''}
                    onChange={(event) => {
                      const next = [...picked]
                      next[index] = event.target.value
                      setPicked(next)
                    }}
                  >
                    <option value="">Elegir…</option>
                    {table.columns
                      .filter((column) => slot.kinds.includes(column.kind))
                      .map((column) => (
                        <option key={column.name} value={column.name}>
                          {column.name}
                        </option>
                      ))}
                  </select>
                </label>
              ))}
              <button type="button" className="primary" onClick={applyCustom}>
                Mostrar
              </button>
            </div>
          ) : null}
          {replaced ? (
            <button type="button" className="link" onClick={onReset}>
              Volver a la sugerencia
            </button>
          ) : null}
        </div>
      ) : option ? (
        <>
          <EChart option={option} height={height} visible={visible} />
          {narrative.text ? <p className="analysis">{narrative.text}</p> : null}
        </>
      ) : (
        <p className="muted empty-chart">No hay datos suficientes para este gráfico.</p>
      )}
    </article>
  )
}
