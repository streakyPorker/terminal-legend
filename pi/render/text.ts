/**
 * Text reflow for panels.
 *
 * pi returns lines, so prose has to be broken here: the Claude side handed the
 * work to Ink's `Text wrap="wrap"`. The three panels that show event text,
 * chronicle entries and construction details all need it, and a second copy of
 * this logic would drift into three different wrapping rules.
 */

import { graphemes, visibleWidth } from './width'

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
export function wrapText(text: string, width: number): string[] {
  const limit = Math.max(1, width)
  const lines: string[] = []
  for (const paragraph of text.split('\n')) {
    let line = ''
    for (const chunk of textChunks(paragraph)) {
      // A wrapped line neither starts nor ends with the separator space.
      if (chunk === ' ' && line === '') continue
      if (visibleWidth(line + chunk) <= limit) {
        line += chunk
        continue
      }
      if (line !== '') lines.push(line.trimEnd())
      line = ''
      if (chunk === ' ') continue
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
    lines.push(line.trimEnd())
  }
  return lines
}
