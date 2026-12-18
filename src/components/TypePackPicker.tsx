import { TYPE_PACKS } from '../lib/typepacks.ts'

type TypePackPickerProps = {
  value: string
  onChange: (id: string) => void
}

export function TypePackPicker({ value, onChange }: TypePackPickerProps) {
  return (
    <div className="palette-picker">
      <p className="chooser-label">Tipografía de las diapositivas</p>
      <div className="palette-row">
        {TYPE_PACKS.map((pack) => (
          <button
            key={pack.id}
            type="button"
            className={pack.id === value ? 'palette-chip is-on' : 'palette-chip'}
            onClick={() => onChange(pack.id)}
          >
            <span>{pack.name}</span>
            <span className="type-preview">
              <b style={{ fontFamily: pack.titleFamily, fontWeight: pack.titleWeight }}>Ag</b>
              <i style={{ fontFamily: pack.textFamily, fontStyle: 'normal' }}>texto</i>
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}
