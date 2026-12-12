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
import { visibleWidth } from '../../width'
import { wrapText } from '../../text'

/** Entries the Claude panel shows by default (`world.log.slice(-22)`). */
const DEFAULT_LIMIT = 22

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