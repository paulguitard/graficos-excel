import { forwardRef, useImperativeHandle, useLayoutEffect, useRef, type CSSProperties } from 'react'
import { htmlToMarkdown, markdownToHtml } from '../lib/richText.ts'

type RichFooterProps = {
  value: string
  onChange: (next: string) => void
  onBoldChange?: (on: boolean) => void
  style?: CSSProperties
}

export type RichFooterHandle = {
  toggleBold: () => void
}

export const RichFooter = forwardRef<RichFooterHandle, RichFooterProps>(function RichFooter(
  { value, onChange, onBoldChange, style },
  handle,
) {
  const ref = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el || document.activeElement === el) return
    const html = markdownToHtml(value)
    if (el.innerHTML !== html) el.innerHTML = html
  }, [value])

  const refreshBold = () => {
    try {
      onBoldChange?.(document.queryCommandState('bold'))
    } catch {
      onBoldChange?.(false)
    }
  }

  const emit = () => {
    const el = ref.current
    if (!el) return
    onChange(htmlToMarkdown(el.innerHTML))
    refreshBold()
  }

  const toggleBold = () => {
    const el = ref.current
    if (!el) return
    el.focus()
    try {
      document.execCommand('styleWithCSS', false, 'false')
      document.execCommand('bold')
    } catch {
      return
    }
    emit()
  }

  useImperativeHandle(handle, () => ({ toggleBold }))

  return (
    <div
      ref={ref}
      className="slide-footer"
      contentEditable
      role="textbox"
      aria-multiline="true"
      aria-label="Texto inferior"
      suppressContentEditableWarning
      style={style}
      onFocus={refreshBold}
      onBlur={emit}
      onInput={emit}
      onKeyUp={refreshBold}
      onMouseUp={refreshBold}
      onKeyDown={(event) => {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'b') {
          event.preventDefault()
          toggleBold()
        }
      }}
      onPaste={(event) => {
        event.preventDefault()
        const html = event.clipboardData.getData('text/html')
        const text = event.clipboardData.getData('text/plain')
        const next = html ? htmlToMarkdown(html) : text
        document.execCommand('insertHTML', false, markdownToHtml(next))
        emit()
      }}
    />
  )
})
