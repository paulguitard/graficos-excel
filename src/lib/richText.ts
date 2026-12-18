export type TextRun = {
  text: string
  bold: boolean
}

export function parseMarkdownRuns(source: string): TextRun[] {
  const runs: TextRun[] = []
  const pattern = /\*\*([\s\S]+?)\*\*/g
  let last = 0
  let match: RegExpExecArray | null
  while ((match = pattern.exec(source))) {
    if (match.index > last) runs.push({ text: source.slice(last, match.index), bold: false })
    const inner = match[1] ?? ''
    if (inner) runs.push({ text: inner, bold: true })
    last = match.index + match[0].length
  }
  if (last < source.length) runs.push({ text: source.slice(last), bold: false })
  return runs.filter((run) => run.text.length > 0)
}

export function stripMarkdown(source: string): string {
  return source.replace(/\*\*([\s\S]+?)\*\*/g, '$1')
}

export function markdownToHtml(source: string): string {
  return escapeHtml(source)
    .replace(/\*\*([\s\S]+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\n/g, '<br>')
}

export function htmlToMarkdown(html: string): string {
  let text = html.replace(/\r\n?/g, '\n')
  text = text.replace(/<br\s*\/?>/gi, '\n')
  text = text.replace(/<\/(?:div|p)>\s*<(?:div|p)[^>]*>/gi, '\n')
  text = text.replace(/<\/?(?:div|p)[^>]*>/gi, '')
  for (let i = 0; i < 6; i += 1) {
    const next = text.replace(/<span([^>]*)>([\s\S]*?)<\/span>/gi, (_all, attrs: string, inner: string) =>
      isBoldAttr(attrs) ? `**${inner}**` : inner,
    )
    if (next === text) break
    text = next
  }
  text = text.replace(/<(strong|b)(?:\s[^>]*)?>/gi, '**')
  text = text.replace(/<\/(strong|b)>/gi, '**')
  text = text.replace(/<[^>]+>/g, '')
  text = decodeEntities(text)
  text = text.replace(/\*\*\s*\*\*/g, '')
  return text
}

export function wrapMeasuredLines<T extends { text: string }>(
  measure: (item: T) => number,
  runs: T[],
  maxWidth: number,
): T[][] {
  const tokens: T[] = []
  for (const run of runs) {
    for (const part of run.text.split(/(\n|[^\S\n]+)/)) {
      if (part) tokens.push({ ...run, text: part })
    }
  }
  const lines: T[][] = []
  let line: T[] = []
  let width = 0

  const flush = () => {
    lines.push(line)
    line = []
    width = 0
  }

  for (const token of tokens) {
    if (token.text === '\n') {
      flush()
      continue
    }
    const tokenWidth = measure(token)
    const space = /^[^\S\n]+$/.test(token.text)
    if (space && line.length === 0) continue
    if (line.length > 0 && width + tokenWidth > maxWidth) {
      flush()
      if (space) continue
    }
    const last = line[line.length - 1]
    if (last && sameStyle(last, token)) last.text += token.text
    else line.push({ ...token })
    width += tokenWidth
  }
  if (line.length > 0 || lines.length === 0) lines.push(line)
  return lines
}

function sameStyle<T extends { text: string }>(left: T, right: T): boolean {
  const restLeft = { ...left, text: '' }
  const restRight = { ...right, text: '' }
  return JSON.stringify(restLeft) === JSON.stringify(restRight)
}

function isBoldAttr(attrs: string): boolean {
  return /font-weight\s*:\s*(bold|[6-9]00)/i.test(attrs)
}

function escapeHtml(source: string): string {
  return source.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function decodeEntities(source: string): string {
  return source
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_all, code: string) => String.fromCharCode(Number(code)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
}
