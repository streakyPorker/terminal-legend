import type { TestCase } from './harness'
import { assert, assertIncludes, assertNoNaN, assertWithinWidth, makeWorld } from './harness'
import { createKit } from '../render/kit'
import { renderPops } from '../render/panels/pops'

const strata = ['农民', '工人', '手工业者', '教士', '贵族', '资本家']

const cases: TestCase[] = [
  {
    name: 'renders every stratum and the four meters',
    fn: () => {
      const lines = renderPops(makeWorld(), createKit(100))
      const text = lines.join('\n')
      assert(lines.length >= 12, `expected strata plus meters, got ${lines.length} lines`)
      assertIncludes(text, '人口结构', 'heading')
      assertIncludes(text, '总人口 40.0k 万', 'total population hint')
      for (const stratum of strata) assertIncludes(text, stratum, `stratum ${stratum}`)
      assertIncludes(text, '36.0k', 'peasant count')
      assertIncludes(text, '90.0%', 'peasant share of the population')
      const meter = (label: string, reading: string): void => {
        const line = lines.find(one => one.includes(label))
        assert(line !== undefined, `meter ${label} is missing`)
        assertIncludes(line, reading, `${label} meter reading`)
      }
      meter('生活水平', '28/100')
      // `literacy` is the 0..1 fraction 0.12, shown as the 0..100 reading 12.
      meter('识字率', '12/100')
      meter('激进', '8/100')
      meter('忠诚', '55/100')
      assertIncludes(text, '失业 6%', 'unemployment footnote')
      assertNoNaN(lines, 'pops')
    },
  },
  {
    name: 'fits every width it is given',
    fn: () => {
      const world = makeWorld()
      for (const width of [40, 60, 100]) {
        const lines = renderPops(world, createKit(width))
        assertWithinWidth(lines, width, `pops@${width}`)
        assertNoNaN(lines, `pops@${width}`)
      }
    },
  },
  {
    name: 'is deterministic for a fixed seed',
    fn: () => {
      const first = renderPops(makeWorld(4242), createKit(90)).join('\n')
      const second = renderPops(makeWorld(4242), createKit(90)).join('\n')
      assert(first === second, 'same seed renders the same screen')
    },
  },
  {
    name: 'reports a missing player instead of throwing',
    fn: () => {
      const world = makeWorld()
      world.playerId = 'NOPE'
      const lines = renderPops(world, createKit(60))
      assert(lines.length === 1, `expected a single notice, got ${lines.length} lines`)
      assertIncludes(lines.join('\n'), '无进行中的游戏。', 'no-game notice')
    },
  },
]

export default cases