/**
 * Chronicle panel — the pi twin of `view/panels/log.tsx`.
 *
 * Same heading, same `N 条记录` count, same entry order (newest last), same
 * `date ⚔ text` shape. The two Ink-only mechanics are replaced:
 *  - the kind mark is painted through the kit palette (`war` red, `tech` cyan,
 *    everything else uncoloured), matching the source's `color` prop;
 *  - `Text wrap="wrap"` becomes an explicit wrap with a hanging indent under
 *    the date/mark prefix, so a long entry stays readable in a narrow pane.
 */

import type { LogEntry, WorldState } from '../../../types'
import { fmtDate, logKindMark } from '../../../view/format'
import type { Kit, Palette } from '../../kit'
import { graphemes, visibleWidth } from '../../width'

/** Entries the Claude panel shows by default (`world.log.slice(-22)`). */
const DEFAULT_LIMIT = 22

/**
 * Segments a paragraph so wrapping never splits a word: an ASCII run (a number,
 * `v3_action`) stays one chunk, while a wide character breaks on its own —
 * Chinese has no word boundaries, so it may wrap anywhere.
 */
function textChunks(paragraph: string): string[] {
  const chunks: string[] = []
  let word = ''
  for (const grapheme of graphemes(paragraph)) {
    if (/^[\x21-\x7e]+$/.test(grapheme)) {
      word += grapheme
      continue
    }
    if (word !== '') {
      chunks.push(word)
      word = ''
    }
    chunks.push(grapheme)
  }
  if (word !== '') chunks.push(word)
  return chunks
}

/**
 * Fills `width` columns from `textChunks`; a chunk wider than a whole line (a
 * long Latin token) is the only thing that gets hard-split. The panel returns
 * lines, so long prose has to be broken here rather than by the host.
 */
function wrapText(text: string, width: number): string[] {
  const limit = Math.max(1, width)
  const lines: string[] = []
  for (const paragraph of text.split('\n')) {
    let line = ''
    for (const chunk of textChunks(paragraph)) {
      // A wrapped line never starts with the separator space.
      if (chunk === ' ' && line === '') continue
      if (visibleWidth(line + chunk) <= limit) {
        line += chunk
        continue
      }
      if (line !== '') lines.push(line)
      line = ''
      for (let rest = chunk; rest !== ''; ) {
        let head = ''
        for (const grapheme of graphemes(rest)) {
          if (head !== '' && visibleWidth(head + grapheme) > limit) break
          head += grapheme
        }
        rest = rest.slice(head.length)
        if (rest === '') line = head
        else lines.push(head)
      }
    }
    lines.push(line)
  }
  return lines
}
/** `war` red and `tech` cyan; every other kind renders uncoloured. */
function markColor(kind: LogEntry['kind']): keyof Palette | undefined {
  if (kind === 'war') return 'bad'
  if (kind === 'tech') return 'info'
  return undefined
}

export function renderLog(
  world: WorldState,
  kit: Kit,
  options?: { limit?: number },
): string[] {
  const requested = options?.limit ?? DEFAULT_LIMIT
  const limit = Number.isFinite(requested) ? Math.max(1, Math.floor(requested)) : DEFAULT_LIMIT
  const entries = world.log.slice(-limit)

  const lines: string[] = [kit.heading('编年史', `${world.log.length} 条记录`)]
  if (entries.length === 0) {
    lines.push(kit.palette.dim('暂无编年史记录。'))
    return lines.map(line => kit.fit(line))
  }

  for (const entry of entries) {
    const mark = logKindMark(entry.kind)
    const color = markColor(entry.kind)
    const paintedMark = color === undefined ? mark : kit.palette[color](mark)
    const date = kit.palette.dim(fmtDate(entry.date))
    // Continuation lines hang under the text, not under the date: the prefix is
    // decoration, the entry is what is being read.
    const indent = visibleWidth(`${fmtDate(entry.date)} ${mark} `)
    const [first = '', ...rest] = wrapText(entry.text, Math.max(1, kit.width - indent))
    lines.push(first === '' ? `${date} ${paintedMark}` : `${date} ${paintedMark} ${first}`)
    for (const chunk of rest) lines.push(`${' '.repeat(indent)}${chunk}`)
  }

  return lines.map(line => kit.fit(line))
}