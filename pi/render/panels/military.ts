/**
 * Military panel — the pi twin of `view/panels/military.tsx`.
 *
 * Same labels, same numbers, same order. Only the layout mechanics differ:
 * meters go through `kit.meter`, which prints `filled/max` beside the bar
 * instead of Claude's bare value, because that is the shape the pi host's
 * overview already reads as a meter.
 */

import type { WorldState } from '../../../types'
import { bar, countryTag, fmtNumber, fmtPercent } from '../../../view/format'
import type { Kit } from '../kit'

/** The fixed ceiling `view/panels/military.tsx` scales the army bars against. */
const ARMY_POWER_SCALE = 130

export function renderMilitary(world: WorldState, kit: Kit): string[] {
  const player = world.countries[world.playerId]
  if (player === undefined) return [kit.palette.dim('无进行中的游戏。')]

  const military = player.military
  const wars = world.wars.filter(
    war => war.attackers.includes(player.id) || war.defenders.includes(player.id),
  )

  const lines: string[] = [
    kit.heading('武装力量'),
    kit.stat('陆军', `${fmtNumber(military.army)} 万 · 质量 ${fmtPercent(military.quality)}`),
    kit.meter('士气', military.morale, 100, 'good', 18),
    kit.meter('战争疲劳', military.exhaustion, 100, 'bad', 18),
    kit.stat('海军', `${fmtNumber(military.navy)} 艘`),
    kit.stat('人力池', fmtNumber(military.manpower)),
    kit.stat('军费', `${fmtNumber(player.econ.spending.army)} / 月`),
    kit.palette.dim('征兵与军费可通过 /v3 action conscript 或 /v3 action spending 调整。'),
    kit.blank(),
    kit.heading('战事'),
  ]

  if (wars.length === 0) {
    lines.push(kit.palette.dim('当前没有战争。'))
  } else {
    for (const war of wars) {
      lines.push(
        kit.palette.bad(`${war.name} · 分数 ${Math.round(war.warScore)} · ${war.battles} 次交锋`),
        kit.palette.dim(`${war.reason}｜${war.lastEvent}`),
      )
    }
  }

  lines.push(kit.blank(), kit.heading('列强军力对比'))

  const majors = Object.values(world.countries)
    .filter(country => country.isMajor)
    .sort((a, b) => b.military.army * b.military.quality - a.military.army * a.military.quality)

  // Column widths fold in the one-space gap Claude gets from `columnGap={1}`.
  for (const country of majors) {
    const shape = bar(country.military.army * country.military.quality, ARMY_POWER_SCALE, 12)
    lines.push(
      kit.pad(countryTag(country), 13) +
        kit.pad(country.isPlayer ? kit.palette.info(shape) : shape, 13) +
        kit.palette.dim(
          `陆 ${fmtNumber(country.military.army)} 海 ${fmtNumber(country.military.navy)} 质 ${fmtPercent(country.military.quality)}`,
        ),
    )
  }

  return lines.map(line => kit.fit(line))
}