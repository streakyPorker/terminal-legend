/**
 * Events panel — the pi twin of `view/panels/events.tsx`.
 *
 * Same labels, same order, same numbers. Two layout mechanics differ, because
 * pi's surface is plain lines rather than Ink elements:
 *  - Claude renders one `Button` per option; the pi host owns all interaction,
 *    so an option becomes a numbered token (`1=开仓赈济`) that keeps the order
 *    and lets a player name a choice.
 *  - Paragraphs are wrapped here (`wrapText`) instead of by `Text wrap="wrap"`,
 *    so a long event body survives a narrow panel instead of being clipped.
 */

import type { WorldState } from '../../../types'
import { fmtDate } from '../../../view/format'
import type { Kit } from '../../kit'
import { graphemes, visibleWidth } from '../../width'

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

export function renderEvents(world: WorldState, kit: Kit): string[] {
  const player = world.countries[world.playerId]
  const pending = world.events.filter(
    event => event.countryId === world.playerId && !event.isResolved,
  )
  const resolved = world.events
    .filter(event => event.countryId === world.playerId && event.isResolved)
    .slice(-5)

  const lines: string[] = [
    kit.heading('待决事件', pending.length === 0 ? '（无）' : `（${pending.length}）`),
  ]

  if (pending.length === 0) {
    lines.push(kit.palette.dim('风平浪静。用 /v3 next 推进时间等待新事件。'))
  }

  for (const event of pending) {
    lines.push('', kit.palette.bold(kit.palette.warn(event.title)))
    if (event.text !== '') lines.push(...wrapText(event.text, kit.width))
    const options = event.options
      .map((option, index) => `${index + 1}=${option.label}`)
      .join('  ')
    if (options !== '') lines.push(...wrapText(options, kit.width))
  }

  if (player !== undefined && resolved.length > 0) {
    lines.push('', kit.heading('最近处理'))
    for (const event of resolved) {
      const chosen = event.options.find(option => option.id === event.resolvedOption)?.label ?? ''
      lines.push(kit.palette.dim(`${fmtDate(event.date)} ${event.title} · ${chosen}`))
    }
  }

  lines.push(kit.palette.dim('也可以用自然语言抉择，例如「开仓赈济」。'))
  return lines.map(line => kit.fit(line))
}