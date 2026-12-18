import { PALETTES } from '../lib/palettes.ts'

type PalettePickerProps = {
  value: string
  onChange: (id: string) => void
}

export function PalettePicker({ value, onChange }: PalettePickerProps) {
  return (
    <div className="palette-picker">
      <p className="chooser-label">Paleta de las diapositivas</p>
      <div className="palette-row">
        {PALETTES.map((palette) => (
          <button
            key={palette.id}
            type="button"
            className={palette.id === value ? 'palette-chip is-on' : 'palette-chip'}
            onClick={() => onChange(palette.id)}
            style={{ background: palette.card, color: palette.ink, borderColor: palette.line }}
          >
            <span>{palette.name}</span>
            <span className="palette-dots">
              {palette.series.slice(0, 6).map((color) => (
                <i key={color} style={{ background: color }} />
              ))}
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}
