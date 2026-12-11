/**
 * `renderMilitary` — the pi twin of the Claude military panel: labels, numbers
 * and row order must match `view/panels/military.tsx`.
 */

import type { TestCase } from './harness'
import {
  assert,
  assertEqual,
  assertIncludes,
  assertNoNaN,
  assertWithinWidth,
  makeWorld,
  stripAnsi,
} from './harness'
import { declareWar } from '../../engine/diplomacy'
import type { Country, WorldState } from '../../types'
import { countryTag, fmtNumber, fmtPercent } from '../../view/format'
import { createKit } from '../render/kit'
import { renderMilitary } from '../render/panels/military'

function playerOf(world: WorldState): Country {
  const player = world.countries[world.playerId]
  assert(player !== undefined, 'the fixture world has a player')
  return player
}

/** The tag rows of a section, in rendered order, with styling stripped. */
function rowsAfter(lines: readonly string[], marker: string): string[] {
  const plain = lines.map(line => stripAnsi(line))
  const start = plain.findIndex(line => line.includes(marker))
  assert(start >= 0, `section ${marker} is present`)
  return plain.slice(start + 1).filter(line => line !== '')
}

const cases: TestCase[] = [
  {
    name: 'renders the player armed forces',
    fn: () => {
      const world = makeWorld()
      const player = playerOf(world)
      const military = player.military
      const lines = renderMilitary(world, createKit(100))
      const text = lines.join('\n')

      assertIncludes(text, '武装力量', 'heading')
      assertIncludes(
        text,
        `${fmtNumber(military.army)} 万 · 质量 ${fmtPercent(military.quality)}`,
        'army size and quality',
      )
      assertIncludes(text, `${Math.round(military.morale)}/100`, 'morale meter value')
      assertIncludes(text, `${Math.round(military.exhaustion)}/100`, 'exhaustion meter value')
      assertIncludes(text, `${fmtNumber(military.navy)} 艘`, 'navy')
      assertIncludes(text, fmtNumber(military.manpower), 'manpower pool')
      assertIncludes(text, `${fmtNumber(player.econ.spending.army)} / 月`, 'army spending')
      assertIncludes(text, '/v3 action conscript', 'the adjustment hint')
      assertNoNaN(lines, 'military')
    },
  },
  {
    name: 'lists the major powers by army strength, strongest first',
    fn: () => {
      const world = makeWorld()
      const lines = renderMilitary(world, createKit(120))
      const rows = rowsAfter(lines, '列强军力对比')
      const majors = Object.values(world.countries)
        .filter(country => country.isMajor)
        .sort(
          (a, b) => b.military.army * b.military.quality - a.military.army * a.military.quality,
        )

      assertEqual(rows.length, majors.length, 'one row per major power')
      majors.forEach((country, index) => {
        const row = rows[index] as string
        assert(
          row.startsWith(countryTag(country)),
          `row ${index} belongs to ${country.id}: ${JSON.stringify(row)}`,
        )
        assertIncludes(
          row,
          `陆 ${fmtNumber(country.military.army)} 海 ${fmtNumber(country.military.navy)} 质 ${fmtPercent(country.military.quality)}`,
          `${country.id} military detail`,
        )
      })
    },
  },
  {
    name: 'reports a war the player is fighting',
    fn: () => {
      const world = makeWorld()
      const player = playerOf(world)
      // Engine-produced war, so the fields the panel prints are the real ones.
      const war = declareWar(world, player.id, 'GBR', 'humiliation', '边境冲突')
      assert(war !== undefined, 'the fixture war was created')

      const lines = renderMilitary(world, createKit(120))
      const text = lines.join('\n')

      assertIncludes(text, '战事', 'war section')
      assertIncludes(text, war.name, 'war name')
      assertIncludes(
        text,
        `分数 ${Math.round(war.warScore)} · ${war.battles} 次交锋`,
        'war score and battle count',
      )
      assertIncludes(text, `${war.reason}｜${war.lastEvent}`, 'reason and last event')
      assert(!text.includes('当前没有战争。'), 'the empty state is replaced by the war')
      assertNoNaN(lines, 'military-war')
    },
  },
  {
    name: 'fits 40, 60 and 100 columns',
    fn: () => {
      for (const width of [40, 60, 100]) {
        const lines = renderMilitary(makeWorld(), createKit(width))
        assertWithinWidth(lines, width, `military@${width}`)
        assertNoNaN(lines, `military@${width}`)
      }
    },
  },
  {
    name: 'is deterministic for a fixed seed',
    fn: () => {
      const first = renderMilitary(makeWorld(4242), createKit(90)).join('\n')
      const second = renderMilitary(makeWorld(4242), createKit(90)).join('\n')
      assertEqual(first, second, 'same seed renders the same screen')
    },
  },
]

export default cases