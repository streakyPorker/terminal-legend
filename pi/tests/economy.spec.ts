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
import { renderEconomy, tierShares } from '../render/panels/economy'
import { fmtNumber } from '../../view/format'

const SECTIONS = ['支出法 GDP', '建筑与基础设施', '官僚效能', '国库收支', '支出编制']

const cases: TestCase[] = [
  {
    name: 'renders every section in the Claude panel order',
    fn: () => {
      const lines = renderEconomy(makeWorld(), createKit(100))
      const text = lines.join('\n')
      assert(lines.length > 20, `expected a full panel, got ${lines.length} lines`)
      let previous = -1
      for (const section of SECTIONS) {
        const at = text.indexOf(section)
        assert(at >= 0, `missing section ${section}`)
        assert(at > previous, `${section} is out of order`)
        previous = at
      }
      assertNoNaN(lines, 'economy')
    },
  },
  {
    name: 'prints the player numbers, not placeholders',
    fn: () => {
      const world = makeWorld()
      const player = world.countries[world.playerId]
      assert(player !== undefined, 'the seed must seat a player')
      const text = renderEconomy(world, createKit(100)).join('\n')
      assertIncludes(text, fmtNumber(player.econ.gdp), 'GDP value')
      assertIncludes(text, `行动预算 ${player.bureaucracy.actionBudget} 项/月`, 'action budget')
      assertIncludes(text, `${Math.round(player.bureaucracy.score)} / `, 'bureaucracy score')
      assertIncludes(text, `${player.econ.spending.army.toFixed(1)}`, 'army spending')
    },
  },
  {
    name: 'lists every ledger source before its total',
    fn: () => {
      const text = renderEconomy(makeWorld(), createKit(120)).join('\n')
      const income = [
        '土地税',
        '企业税',
        '消费税',
        '关税',
        '基建',
        '基金收益',
        '赔款/转移',
        // The 10-cell label column clips 「其他（建造力出租）」.
        '其他（建…',
        '收入合计',
      ]
      const expense = [
        '陆军',
        '海军',
        '行政',
        '教育',
        '福利',
        '债息',
        '市场损耗',
        '设施维护',
        '国有建设',
        '建设补贴',
        '支出合计',
        '国库净额',
      ]
      let previous = text.indexOf('财政收入')
      assert(previous >= 0, 'income block')
      for (const label of income) {
        const at = text.indexOf(label, previous)
        assert(at > previous, `${label} is missing or out of order`)
        previous = at
      }
      previous = text.indexOf('财政支出')
      assert(previous >= 0, 'expense block')
      for (const label of expense) {
        const at = text.indexOf(label, previous)
        assert(at > previous, `${label} is missing or out of order`)
        previous = at
      }
    },
  },
  {
    name: 'fits every width it is given',
    fn: () => {
      const world = makeWorld()
      for (const width of [40, 60, 100, 160]) {
        const lines = renderEconomy(world, createKit(width))
        assertWithinWidth(lines, width, `economy@${width}`)
        assertNoNaN(lines, `economy@${width}`)
      }
    },
  },
  {
    name: 'reads one seat share per building tier',
    fn: () => {
      const world = makeWorld()
      const player = world.countries[world.playerId]
      assert(player !== undefined, 'the seed must seat a player')
      const econ = player.econ
      const shares = tierShares(econ, 'farms')
      assert(shares.length > 0, 'farms must report a tier')
      const single = shares[0]
      assert(single !== undefined, 'farms must report a tier')
      assertEqual(single.tier, 1, 'the seeded farms sit in tier I')
      assertEqual(single.total, econ.buildings.farms, 'the total is the seat count')
      assertEqual(single.percent, 100, 'one tier holds every seat')

      // A pre-plan-0015 save has no `buildingTiers`; the seat count then reads
      // as a single tier-I entry rather than dropping the row.
      const legacy = { ...econ, buildingTiers: {} } as typeof econ
      const fallback = tierShares(legacy, 'farms')[0]
      assert(fallback !== undefined, 'the fallback must still report a tier')
      assertEqual(fallback.count, econ.buildings.farms, 'the fallback counts the seats')
      assertEqual(fallback.tier, 1, 'the fallback reads tier I')
    },
  },
  {
    name: 'shows a schedule only when it touches the player',
    fn: () => {
      const world = makeWorld()
      const player = world.countries[world.playerId]
      assert(player !== undefined, 'the seed must seat a player')
      const scheduleLines = (lines: readonly string[]): string[] =>
        lines.filter(line => line.includes('付给') || line.includes('收自'))
      assertEqual(
        scheduleLines(renderEconomy(world, createKit(120))).length,
        0,
        'a fresh world has no schedules',
      )

      world.indemnities.push({
        id: 'indemnity:1',
        from: player.id,
        to: 'GBR',
        monthlyAmount: 10,
        monthsLeft: 12,
        remaining: 120,
        startsAtTick: 1,
        startedAt: { year: 1836, month: 1 },
      })
      world.indemnities.push({
        id: 'indemnity:2',
        from: 'FRA',
        to: 'GBR',
        monthlyAmount: 5,
        monthsLeft: 6,
        remaining: 30,
        startsAtTick: 1,
        startedAt: { year: 1836, month: 1 },
      })
      world.transfers = [
        {
          id: 'transfer:1',
          from: 'GBR',
          to: player.id,
          monthlyAmount: 4,
          monthsLeft: 3,
          remaining: 12,
          startsAtTick: 1,
          startedAt: { year: 1836, month: 1 },
          label: '对英贷款 · 12期',
        },
      ]

      const text = renderEconomy(world, createKit(120)).join('\n')
      assertIncludes(text, '赔款支出：付给英国 每月 10.0金，剩余 12 月（余 120金）', 'payer line')
      assertIncludes(text, '转移收入：收自英国 每月 4.0金，剩余 3 月（余 12.0金）｜对英贷款 · 12期', 'receiver line')
      assert(!text.includes('每月 5.0金'), 'a third-party indemnity stays off the pane')
    },
  },
  {
    name: 'is deterministic for a fixed seed',
    fn: () => {
      const first = renderEconomy(makeWorld(4242), createKit(90)).join('\n')
      const second = renderEconomy(makeWorld(4242), createKit(90)).join('\n')
      assert(first === second, 'same seed renders the same screen')
    },
  },
]

export default cases