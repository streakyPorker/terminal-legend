/**
 * Pops panel — the pi twin of `view/panels/pops.tsx`.
 *
 * Same strata, same labels, same numbers, same order. Ink laid the rows out
 * with `columnGap={1}` over cells padded to 8/15/8 columns; here each gutter is
 * folded into the preceding cell's width so the table reads identically
 * without Ink.
 */

import type { WorldState } from '../../../types'
import { bar, fmtNumber, radicalColor } from '../../../view/format'
import { fromName } from '../../palette'
import type { Kit } from '../../kit'

export function renderPops(world: WorldState, kit: Kit): string[] {
  const player = world.countries[world.playerId]
  if (player === undefined) return [kit.palette.dim('无进行中的游戏。')]

  const pops = player.pops
  const strata: [string, number][] = [
    ['农民', pops.peasants],
    ['工人', pops.workers],
    ['手工业者', pops.artisans],
    ['教士', pops.clergy],
    ['贵族', pops.aristocrats],
    ['资本家', pops.capitalists],
  ]

  const lines: string[] = [kit.heading('人口结构', `总人口 ${fmtNumber(pops.total)} 万`)]

  for (const [name, value] of strata) {
    const share = `${((value / Math.max(1, pops.total)) * 100).toFixed(1)}%`
    lines.push(
      kit.fit(
        kit.columns(
          [
            name,
            kit.palette.info(bar(value, pops.total, 14)),
            fmtNumber(value),
            kit.palette.dim(share),
          ],
          // name 8, bar 15, count 8 — each plus one gutter column.
          [9, 16, 9],
        ),
      ),
    )
  }

  lines.push(
    '',
    kit.meter('生活水平', pops.sol, 100, 'info', 16),
    // `literacy` is a 0..1 fraction and the meter takes a 0..100 reading, so the
    // source scaled it the same way; the meter prints the reading, so the
    // source's `12%` suffix has no slot here.
    kit.meter('识字率', pops.literacy * 100, 100, 'warn', 16),
    kit.meter('激进', pops.radicals, 100, fromName(kit.palette, radicalColor(pops.radicals)), 16),
    kit.meter('忠诚', pops.loyalists, 100, 'good', 16),
    kit.fit(
      kit.palette.dim(
        `月人口增长 ${(pops.growth * 100).toFixed(2)}% · 失业 ${player.econ.unemployment}% · 识字提升靠教育与大学`,
      ),
    ),
  )

  return lines.map(line => kit.fit(line))
}