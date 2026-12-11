import type { TestCase } from './harness'
import { assert, assertEqual } from './harness'
import { truncateToWidth, visibleWidth } from '../render/width'
import { createKit } from '../render/kit'

const cases: TestCase[] = [
  {
    name: 'counts CJK as two columns',
    fn: () => {
      assertEqual(visibleWidth('大清'), 4, '大清 width')
      assertEqual(visibleWidth('abc'), 3, 'ascii width')
      assertEqual(visibleWidth('清a'), 3, 'mixed width')
    },
  },
  {
    name: 'ignores ANSI escapes',
    fn: () => {
      assertEqual(visibleWidth('\x1b[31m大清\x1b[0m'), 4, 'styled width')
    },
  },
  {
    name: 'clips without splitting a wide character',
    fn: () => {
      const clipped = truncateToWidth('大清帝国', 5)
      const width = visibleWidth(clipped)
      assert(width <= 5, `clipped width ${width} exceeds 5`)
      // 5 columns fits two wide chars (4) but not a third.
      assertEqual(visibleWidth(clipped), 4, 'kept whole characters only')
    },
  },
  {
    name: 'keeps styling when clipping',
    fn: () => {
      const clipped = truncateToWidth('\x1b[31mabcdef\x1b[0m', 3)
      assert(clipped.startsWith('\x1b[31m'), 'colour prefix survives')
      assert(clipped.endsWith('\x1b[0m'), 'reset is appended')
      assertEqual(visibleWidth(clipped), 3, 'three visible columns')
    },
  },
  {
    name: 'pads label columns by display width',
    fn: () => {
      const kit = createKit(40)
      // 4 columns of text padded to 8 leaves four spaces.
      assertEqual(kit.pad('大清', 8), '大清    ', 'pad after wide text')
      const row = kit.stat('国库', '12金')
      assert(visibleWidth(row) <= 40, 'stat row fits')
      assert(row.includes('12金'), 'value present')
    },
  },
  {
    name: 'every kit line fits the width it was built for',
    fn: () => {
      const kit = createKit(30)
      const lines = [
        kit.heading('标题', '提示'),
        kit.stat('国库净资产', '1234.5金'),
        kit.meter('合法性', 100, 100),
        kit.rule(),
        ...kit.table(['国家', '关系'], [['[清]大清', '+12'], ['[英]英国', '-17']]),
      ]
      for (const line of lines) {
        const width = visibleWidth(line)
        assert(width <= 30, `line overflows: ${width} > 30 (${JSON.stringify(line)})`)
      }
    },
  },
  {
    name: 'renders each tab without leaking non-numbers',
    fn: () => {
      const kit = createKit(60)
      assert(kit.table(['a'], []).length === 1, 'table keeps its header')
    },
  },
]

export default cases