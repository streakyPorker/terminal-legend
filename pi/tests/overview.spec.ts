import type { TestCase } from './harness'
import { assert, assertIncludes, assertNoNaN, assertWithinWidth, makeWorld } from './harness'
import { createKit } from '../render/kit'
import { renderOverview } from '../render/panels/overview'

const cases: TestCase[] = [
  {
    name: 'renders the player economy and society',
    fn: () => {
      const world = makeWorld()
      const kit = createKit(100)
      const lines = renderOverview(world, kit)
      const text = lines.join('\n')
      assert(lines.length > 10, `expected a full panel, got ${lines.length} lines`)
      assertIncludes(text, '国库净资产', 'treasury line')
      assertIncludes(text, 'GDP', 'gdp line')
      assertIncludes(text, '列强关系', 'relations section')
      assertNoNaN(lines, 'overview')
    },
  },
  {
    name: 'fits every width it is given',
    fn: () => {
      const world = makeWorld()
      for (const width of [40, 60, 74, 100, 160]) {
        const lines = renderOverview(world, createKit(width))
        assertWithinWidth(lines, width, `overview@${width}`)
      }
    },
  },
  {
    name: 'collapses to one column below 74 columns',
    fn: () => {
      const world = makeWorld()
      const narrow = renderOverview(world, createKit(60)).join('\n')
      const wide = renderOverview(world, createKit(100)).join('\n')
      // Both carry the same labels; only the arrangement differs.
      assertIncludes(narrow, '社会与军力', 'narrow keeps the second block')
      assert(!narrow.includes('社会与军力人口'), 'narrow does not merge the columns')
      assert(wide.includes('经济'), 'wide layout present')
    },
  },
  {
    name: 'is deterministic for a fixed seed',
    fn: () => {
      const first = renderOverview(makeWorld(4242), createKit(90)).join('\n')
      const second = renderOverview(makeWorld(4242), createKit(90)).join('\n')
      assert(first === second, 'same seed renders the same screen')
    },
  },
]

export default cases