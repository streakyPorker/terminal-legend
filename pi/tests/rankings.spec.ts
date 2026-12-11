/**
 * `renderRankings` — the pi twin of the Claude rankings panel: five tables,
 * each sorted by its own key.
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
import { techTier } from '../../engine/data'
import type { Country, WorldState } from '../../types'
import { countryTag, fmtNumber, fmtPop } from '../../view/format'
import { createKit, plainPalette, type Palette } from '../render/kit'
import { renderRankings } from '../render/panels/rankings'

const TABLES = ['经济', '人口与社会', '军事', '科技与行政', '外交与威望'] as const

function playerOf(world: WorldState): Country {
  const player = world.countries[world.playerId]
  assert(player !== undefined, 'the fixture world has a player')
  return player
}

/** The ranked rows under a table's heading, styling stripped. */
function tableRows(lines: readonly string[], title: string): string[] {
  const plain = lines.map(line => stripAnsi(line))
  const start = plain.findIndex(line => line.startsWith(title))
  assert(start >= 0, `table ${title} is present`)
  const rows: string[] = []
  // Skip the heading and the column header; a blank line ends the table.
  for (const line of plain.slice(start + 2)) {
    if (line === '') break
    rows.push(line)
  }
  return rows
}

const cases: TestCase[] = [
  {
    name: 'renders the five ranking tables',
    fn: () => {
      const world = makeWorld()
      const lines = renderRankings(world, createKit(140))
      const text = lines.join('\n')
      const plain = lines.map(line => stripAnsi(line))

      assertIncludes(text, '列强排名', 'heading')
      for (const title of TABLES) {
        assert(
          plain.some(line => line.startsWith(`${title} `)),
          `table ${title} has a heading with its sort key`,
        )
        assert(tableRows(lines, title).length > 0, `table ${title} has rows`)
      }
      for (const label of [
        '国家',
        'GDP(金/月)',
        '净资产(金)',
        '收入(金/月)',
        '国债(金)',
        '人口',
        '识字率',
        '生活水平',
        '失业',
        '激进',
        '陆军(万)',
        '海军',
        '士气',
        '陆军战力',
        '科技',
        '官僚效能',
        '合法性',
        '权威',
        '威望',
        '恶名',
        '盟友',
        '对手',
        '战争',
      ]) {
        assertIncludes(text, label, `column ${label}`)
      }
      assertNoNaN(lines, 'rankings')
    },
  },
  {
    name: 'shows the player row with its own numbers in every table',
    fn: () => {
      const world = makeWorld()
      const player = playerOf(world)
      const lines = renderRankings(world, createKit(140))
      const rowFor = (title: string): string => {
        const row = tableRows(lines, title).find(line => line.startsWith(countryTag(player)))
        assert(row !== undefined, `${title} lists the player`)
        return row
      }

      assertIncludes(rowFor('经济'), fmtNumber(player.econ.gdp), 'economy: GDP')
      assertIncludes(rowFor('人口与社会'), fmtPop(player.pops.total), 'society: population')
      assertIncludes(
        rowFor('军事'),
        fmtNumber(player.military.army * player.military.quality),
        'military: army power',
      )
      assertIncludes(
        rowFor('科技与行政'),
        `时代${player.tech.era}·${player.tech.unlocked.length}项`,
        'tech: era and unlocked nodes',
      )
      assertIncludes(
        rowFor('外交与威望'),
        String(Math.round(player.diplo.prestige)),
        'diplomacy: prestige',
      )
    },
  },
  {
    name: 'sorts each table by its own key',
    fn: () => {
      const world = makeWorld()
      const all = Object.values(world.countries)
      const majors = all.filter(country => country.isMajor)
      const countries = majors.length >= 3 ? majors : all
      assert(majors.length >= 3, 'the fixture world has at least three majors')
      const lines = renderRankings(world, createKit(140))
      const order = (key: (country: Country) => number): Country[] =>
        [...countries].sort((a, b) => key(b) - key(a))

      const check = (title: string, expected: Country[]): void => {
        const rows = tableRows(lines, title)
        assertEqual(rows.length, expected.length, `${title}: one row per country`)
        expected.forEach((country, index) => {
          const row = rows[index] as string
          assert(
            row.startsWith(countryTag(country)),
            `${title} row ${index} is ${country.id}: ${JSON.stringify(row)}`,
          )
        })
      }

      check('经济', order(country => country.econ.gdp))
      check('人口与社会', order(country => country.pops.total))
      check('军事', order(country => country.military.army * country.military.quality))
      check('科技与行政', order(country => techTier(country.tech)))
      check('外交与威望', order(country => country.diplo.prestige))
    },
  },
  {
    name: 'highlights the player tag and no other',
    fn: () => {
      const world = makeWorld()
      const player = playerOf(world)
      const painted: string[] = []
      const palette: Palette = {
        ...plainPalette,
        info: (text: string) => {
          painted.push(text)
          return text
        },
      }
      renderRankings(world, createKit(120, palette))
      assertEqual(painted.length, TABLES.length, 'one highlighted row per table')
      for (const text of painted) {
        assertEqual(text, countryTag(player), 'only the player tag is highlighted')
      }
    },
  },
  {
    name: 'ranks every country when fewer than three are majors',
    fn: () => {
      const world = makeWorld()
      const all = Object.values(world.countries)
      all.forEach((country, index) => {
        country.isMajor = index < 2
      })
      const lines = renderRankings(world, createKit(140))
      assertIncludes(lines.join('\n'), `${all.length} 国 · 各维度从高到低`, 'every country is ranked')
      assertEqual(tableRows(lines, '经济').length, all.length, 'one row per country')
    },
  },
  {
    name: 'fits 40, 60 and 100 columns',
    fn: () => {
      for (const width of [40, 60, 100]) {
        const lines = renderRankings(makeWorld(), createKit(width))
        assertWithinWidth(lines, width, `rankings@${width}`)
        assertNoNaN(lines, `rankings@${width}`)
      }
    },
  },
  {
    name: 'is deterministic for a fixed seed',
    fn: () => {
      const first = renderRankings(makeWorld(4242), createKit(90)).join('\n')
      const second = renderRankings(makeWorld(4242), createKit(90)).join('\n')
      assertEqual(first, second, 'same seed renders the same screen')
    },
  },
]

export default cases