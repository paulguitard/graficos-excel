import { PalettePicker } from './PalettePicker.tsx'
import { SlideCard } from './SlideCard.tsx'
import { TypePackPicker } from './TypePackPicker.tsx'
import { getPalette } from '../lib/palettes.ts'
import { profileSheet } from '../lib/profile.ts'
import { moveSlides, type Slide } from '../lib/slides.ts'
import { getTypePack } from '../lib/typepacks.ts'
import type { WorkbookData } from '../lib/types.ts'

type SlideDeckProps = {
  slides: Slide[]
  workbook: WorkbookData
  paletteId: string
  typeId: string
  exporting: boolean
  onPalette: (id: string) => void
  onType: (id: string) => void
  onSlides: (slides: Slide[]) => void
  onExport: () => void
  visible: boolean
}

export function SlideDeck({
  slides,
  workbook,
  paletteId,
  typeId,
  exporting,
  onPalette,
  onType,
  onSlides,
  onExport,
  visible,
}: SlideDeckProps) {
  const palette = getPalette(paletteId)
  const typePack = getTypePack(typeId)
  return (
    <section
      className="slide-deck"
      style={{
        background: palette.bg,
        ['--slide-bg' as string]: palette.bg,
        ['--slide-card' as string]: palette.card,
        ['--slide-ink' as string]: palette.ink,
        ['--slide-muted' as string]: palette.muted,
        ['--slide-line' as string]: palette.line,
        ['--slide-accent' as string]: palette.accent,
        ['--slide-title-font' as string]: typePack.titleFamily,
        ['--slide-text-font' as string]: typePack.textFamily,
        ['--slide-title-weight' as string]: String(typePack.titleWeight),
      }}
    >
      <div className="slide-head">
        <div className="slide-choosers">
          <PalettePicker value={paletteId} onChange={onPalette} />
          <TypePackPicker value={typeId} onChange={onType} />
        </div>
        <button type="button" className="primary" disabled={slides.length === 0 || exporting} onClick={onExport}>
          {exporting ? 'Exportando…' : 'Exportar a PDF'}
        </button>
      </div>
      {slides.length === 0 ? (
        <p className="muted" style={{ color: palette.muted }}>
          Pulsa PPT junto a un gráfico para armar una diapositiva.
        </p>
      ) : (
        slides.map((slide) => {
          const sheet = workbook.sheets[slide.sheetName]
          const table = profileSheet(slide.sheetName, sheet?.headers ?? [], sheet?.rows ?? [])
          return (
            <SlideCard
              key={slide.id}
              slide={slide}
              table={table}
              paletteId={paletteId}
              typeId={typeId}
              visible={visible}
              onChange={(next) => onSlides(slides.map((item) => (item.id === next.id ? next : item)))}
              onMove={(direction) => onSlides(moveSlides(slides, slide.id, direction))}
              onRemove={() => onSlides(slides.filter((item) => item.id !== slide.id))}
            />
          )
        })
      )}
    </section>
  )
}
