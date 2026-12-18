import { useState, type DragEvent } from 'react'

type DropZoneProps = {
  onFile: (file: File) => void
  busy: boolean
  compact?: boolean
  label?: string
}

export function DropZone({ onFile, busy, compact = false, label }: DropZoneProps) {
  const [over, setOver] = useState(false)

  const take = (file: File | undefined) => {
    if (!file) return
    if (!/\.xlsx?$/i.test(file.name)) return
    onFile(file)
  }

  const onDrop = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault()
    setOver(false)
    take(event.dataTransfer.files[0])
  }

  if (compact) {
    return (
      <label className="file-btn" title={label}>
        <input
          type="file"
          accept=".xlsx,.xls"
          hidden
          disabled={busy}
          onChange={(event) => {
            take(event.target.files?.[0])
            event.target.value = ''
          }}
        />
        {label ?? 'Otro archivo'}
      </label>
    )
  }

  return (
    <label
      className={`dropzone${over ? ' is-over' : ''}`}
      onDragOver={(event) => {
        event.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={onDrop}
    >
      <input
        type="file"
        accept=".xlsx,.xls"
        hidden
        disabled={busy}
        onChange={(event) => {
          take(event.target.files?.[0])
          event.target.value = ''
        }}
      />
      <strong>Suelta un Excel aquí</strong>
      <span>o elige un archivo .xlsx / .xls. Se lee solo en este navegador.</span>
    </label>
  )
}
