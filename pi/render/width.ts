/**
 * Terminal column measurement, local to the pi panel layer.
 *
 * pi ships `visibleWidth`/`truncateToWidth` in `@earendil-works/pi-tui`, but
 * that package resolves only inside a running pi process. The panels need to
 * be testable from a plain node run, so the two functions the kit uses are
 * implemented here: strip ANSI, measure graphemes, count East Asian wide
 * characters as two columns, and clip while keeping escapes balanced.
 *
 * Only SGR (colour) sequences are produced by this layer, but CSI, OSC and
 * APC are all stripped because panel text can carry hyperlinks from log text.
 */

const ANSI_PATTERN = /\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[_^][^\x07\x1b]*(?:\x07|\x1b\\)/g

// Combining marks, zero-width joiners, variation selectors: no column.
const ZERO_WIDTH = /^[\p{Mn}\p{Me}\p{Cf}\u200b-\u200f\ufe00-\ufe0f\ufe20-\ufe2f]$/u

// East Asian Wide / Fullwidth blocks that terminal fonts draw twice as wide.
const WIDE = [
  [0x1100, 0x115f],
  [0x2e80, 0x303e],
  [0x3041, 0x33ff],
  [0x3400, 0x4dbf],
  [0x4e00, 0x9fff],
  [0xa000, 0xa4cf],
  [0xac00, 0xd7a3],
  [0xf900, 0xfaff],
  [0xfe30, 0xfe6f],
  [0xff00, 0xff60],
  [0xffe0, 0xffe6],
  [0x1f300, 0x1f64f],
  [0x1f900, 0x1f9ff],
  [0x20000, 0x2fffd],
  [0x30000, 0x3fffd],
] as const

function codePointWidth(codePoint: number): number {
  if (codePoint === 0) return 0
  if (codePoint < 32 || (codePoint >= 0x7f && codePoint < 0xa0)) return 0
  for (const [low, high] of WIDE) {
    if (codePoint >= low && codePoint <= high) return 2
  }
  return 1
}

function segmenter(): Intl.Segmenter | undefined {
  if (typeof Intl === 'undefined' || typeof Intl.Segmenter !== 'function') return undefined
  return new Intl.Segmenter(undefined, { granularity: 'grapheme' })
}

let cachedSegmenter: Intl.Segmenter | undefined | null = null

/** Split into user-perceived characters where the runtime can, by code point otherwise. */
export function graphemes(text: string): string[] {
  if (cachedSegmenter === null) cachedSegmenter = segmenter()
  if (cachedSegmenter === undefined) return [...text]
  return [...cachedSegmenter.segment(text)].map(part => part.segment)
}

export function stripAnsi(text: string): string {
  return text.replace(ANSI_PATTERN, '')
}

/** Columns a single grapheme occupies. */
export function graphemeWidth(grapheme: string): number {
  if (ZERO_WIDTH.test(grapheme)) return 0
  let width = 0
  for (const char of grapheme) {
    const codePoint = char.codePointAt(0) ?? 0
    width = Math.max(width, codePointWidth(codePoint))
  }
  return width
}

/** Printed columns of `text`, ignoring escape sequences. */
export function visibleWidth(text: string): number {
  let width = 0
  for (const grapheme of graphemes(stripAnsi(text))) {
    width += graphemeWidth(grapheme)
  }
  return width
}

/**
 * Clip `text` to `width` columns.
 *
 * Escape sequences are copied through untouched and never counted, so a
 * styled line clipped here keeps its colouring; a reset is appended when an
 * escape was seen, matching what the terminal renderer does per line.
 */
export function truncateToWidth(text: string, width: number): string {
  if (width <= 0) return ''
  if (visibleWidth(text) <= width) return text

  let out = ''
  let used = 0
  let sawEscape = false
  let index = 0

  while (index < text.length) {
    if (text[index] === '\x1b') {
      ANSI_PATTERN.lastIndex = index
      const match = ANSI_PATTERN.exec(text)
      if (match !== null && match.index === index) {
        out += match[0]
        sawEscape = true
        index += match[0].length
        continue
      }
    }

    // Take one grapheme at a time so a wide character is never split.
    let size = 1
    let cluster = text[index] as string
    const remainder = text.slice(index)
    for (const candidate of graphemes(remainder)) {
      if (candidate.length === 0) break
      cluster = candidate
      size = candidate.length
      break
    }

    const columns = graphemeWidth(cluster)
    if (used + columns > width) break
    out += cluster
    used += columns
    index += size
  }

  return sawEscape ? `${out}\x1b[0m` : out
}

/** Pad on the right to `columns` printed columns. */
export function padTo(text: string, columns: number): string {
  const gap = columns - visibleWidth(text)
  return gap > 0 ? text + ' '.repeat(gap) : text
}

/** Pad on the left to `columns` printed columns. */
export function padStartTo(text: string, columns: number): string {
  const gap = columns - visibleWidth(text)
  return gap > 0 ? ' '.repeat(gap) + text : text
}