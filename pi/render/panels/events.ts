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
import { visibleWidth } from '../../width'
import { wrapText } from '../../text'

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