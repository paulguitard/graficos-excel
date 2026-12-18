import { useEffect, useMemo, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { formatCssColor, hsvToRgb, parseCssColor, rgbToHsv, type Hsv, type Rgba } from '../lib/color.ts'

type ColorPickerProps = {
  value: string
  onChange: (color: string) => void
}

const FALLBACK: Rgba = { r: 47, g: 93, b: 86, a: 1 }

export function ColorPicker({ value, onChange }: ColorPickerProps) {
  const parsed = parseCssColor(value) ?? FALLBACK
  const [hsv, setHsv] = useState<Hsv>(() => rgbToHsv(parsed.r, parsed.g, parsed.b))
  const [alpha, setAlpha] = useState(parsed.a)
  const [hexText, setHexText] = useState(formatCssColor(parsed))

  useEffect(() => {
    const next = parseCssColor(value)
    if (!next) return
    setHsv(rgbToHsv(next.r, next.g, next.b))
    setAlpha(next.a)
    setHexText(formatCssColor(next))
  }, [value])

  const rgb = useMemo(() => hsvToRgb(hsv.h, hsv.s, hsv.v), [hsv])
  const css = formatCssColor({ ...rgb, a: alpha })
  const opaque = `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`
  const hueColor = `hsl(${hsv.h}, 100%, 50%)`

  const emit = (nextHsv: Hsv, nextAlpha: number) => {
    const nextRgb = hsvToRgb(nextHsv.h, nextHsv.s, nextHsv.v)
    const next = formatCssColor({ ...nextRgb, a: nextAlpha })
    setHexText(next)
    onChange(next)
  }

  const pickPad = (event: ReactPointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    const s = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width))
    const v = Math.min(1, Math.max(0, 1 - (event.clientY - box.top) / box.height))
    const next = { ...hsv, s, v }
    setHsv(next)
    emit(next, alpha)
  }

  return (
    <div className="color-picker">
      <div
        className="color-sv"
        style={{
          backgroundColor: hueColor,
          backgroundImage: 'linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, transparent)',
        }}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId)
          pickPad(event)
        }}
        onPointerMove={(event) => {
          if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
          pickPad(event)
        }}
      >
        <span className="color-sv-thumb" style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, background: opaque }} />
      </div>
      <label className="color-slider">
        <span>Tono</span>
        <input
          type="range"
          min={0}
          max={360}
          value={Math.round(hsv.h)}
          className="color-hue"
          onChange={(event) => {
            const next = { ...hsv, h: Number(event.target.value) }
            setHsv(next)
            emit(next, alpha)
          }}
        />
      </label>
      <label className="color-slider">
        <span>Opacidad ({Math.round(alpha * 100)} %)</span>
        <input
          type="range"
          min={0}
          max={100}
          value={Math.round(alpha * 100)}
          className="color-alpha"
          style={{ ['--color-opaque' as string]: opaque }}
          onChange={(event) => {
            const nextAlpha = Number(event.target.value) / 100
            setAlpha(nextAlpha)
            emit(hsv, nextAlpha)
          }}
        />
      </label>
      <label className="color-hex">
        <span>RGBA</span>
        <input
          value={hexText}
          onChange={(event) => setHexText(event.target.value)}
          onBlur={() => {
            const next = parseCssColor(hexText)
            if (!next) {
              setHexText(css)
              return
            }
            const nextHsv = rgbToHsv(next.r, next.g, next.b)
            setHsv(nextHsv)
            setAlpha(next.a)
            emit(nextHsv, next.a)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur()
          }}
          spellCheck={false}
          aria-label="Color RGBA"
        />
      </label>
    </div>
  )
}
