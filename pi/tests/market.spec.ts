import type { TestCase } from './harness'
import {
  assert,
  assertEqual,
  assertIncludes,
  assertNoNaN,
  assertWithinWidth,
  makeWorld,
} from './harness'
import { createKit } from '../render/kit'
import { marketRows, renderMarket } from '../render/panels/market'
import { GOODS, GOOD_IDS } from '../../engine/data'
import { inspectEconomy } from '../../engine/sim'
import type { TradeFlow } from '../../types'

/** A minimal import flow: only the fields the pane reads have to be plausible. */
const importFlow = (good: TradeFlow['good'], from: string, to: string, quantity: number): TradeFlow => ({
  good,
  from,
  to,
  quantity,
  unitPrice: 1,
  landedPrice: 1,
  tariffPaid: 0,
  exportDuty: 0,
  value: quantity,
})

const cases: TestCase[] = [
  {
    name: 'renders one row per good in the data order',
    fn: () => {
      const lines = renderMarket(makeWorld(), createKit(120))
      const text = lines.join('\n')
      let previous = text.indexOf('商品')
      assert(previous >= 0, 'the table header is missing')
      for (const id of GOOD_IDS) {
        const at = text.indexOf(GOODS[id].name, previous)
        assert(at > previous, `${id} (${GOODS[id].name}) is missing or out of order`)
        previous = at
      }
      assertIncludes(text, '鸦片依存 进口', 'opium line')
      assertIncludes(text, '贸易路线', 'route section')
      assertNoNaN(lines, 'market')
    },
  },
  {
    name: 'marks each good from its satisfaction ratio',
    fn: () => {
      const world = makeWorld()
      const player = world.countries[world.playerId]
      assert(player !== undefined, 'the seed must seat a player')
      const rows = marketRows(player, inspectEconomy(player))
      assertEqual(rows.length, GOOD_IDS.length, 'one row per good')
      for (const row of rows) {
        const expected = row.ratio >= 1.15 ? '盈余' : row.ratio >= 0.9 ? '平衡' : '短缺'
        assertEqual(row.state, expected, `${row.id} state at ratio ${row.ratio}`)
      }
      const text = renderMarket(world, createKit(120)).join('\n')
      for (const state of ['盈余', '平衡', '短缺']) {
        assertIncludes(text, state, `the seeded surplus/deficit spread must show ${state}`)
      }
    },
  },
  {
    name: 'judges supply on output plus imports (PT-057)',
    fn: () => {
      const world = makeWorld()
      const player = world.countries[world.playerId]
      assert(player !== undefined, 'the seed must seat a player')
      const snapshot = inspectEconomy(player)
      const before = marketRows(player, snapshot).find(row => row.state === '短缺')
      assert(before !== undefined, 'the seeded world must run one good short')

      player.trade.imports.push(importFlow(before.id, 'GBR', player.id, before.demand))
      const after = marketRows(player, snapshot).find(row => row.id === before.id)
      assert(after !== undefined, 'the row must survive the import')
      assertEqual(after.imports, before.demand, 'the import lands in the imports column')
      assertEqual(
        after.supply,
        before.production + before.demand,
        'supply is output plus imports, minus exports',
      )
      assert(after.ratio > before.ratio, 'the import must raise the satisfaction ratio')
      assert(after.state !== '短缺', `${before.id} must stop reading 短缺 once the cargo is in port`)
    },
  },
  {
    name: 'shows the partner table only once a flow exists',
    fn: () => {
      const world = makeWorld()
      const player = world.countries[world.playerId]
      assert(player !== undefined, 'the seed must seat a player')
      assertIncludes(
        renderMarket(world, createKit(120)).join('\n'),
        '本月暂无贸易往来。',
        'empty trade history',
      )

      player.trade.imports.push(importFlow('grain', 'GBR', player.id, 5))
      const text = renderMarket(world, createKit(120)).join('\n')
      assert(!text.includes('本月暂无贸易往来。'), 'the partner table replaces the placeholder')
      assertIncludes(text, '合计', 'partner header')
      assertIncludes(text, '[英]英国', 'partner row')
    },
  },
  {
    name: 'fits every width it is given',
    fn: () => {
      const world = makeWorld()
      for (const width of [40, 60, 100, 160]) {
        const lines = renderMarket(world, createKit(width))
        assertWithinWidth(lines, width, `market@${width}`)
        assertNoNaN(lines, `market@${width}`)
        // 满足 and 状态 are the verdict; narrowing must never cost them.
        const text = lines.join('\n')
        assertIncludes(text, '满足', `market@${width} keeps the ratio column`)
        assertIncludes(text, '状态', `market@${width} keeps the state column`)
      }
    },
  },
  {
    name: 'is deterministic for a fixed seed',
    fn: () => {
      const first = renderMarket(makeWorld(4242), createKit(90)).join('\n')
      const second = renderMarket(makeWorld(4242), createKit(90)).join('\n')
      assert(first === second, 'same seed renders the same screen')
    },
  },
]

export default cases