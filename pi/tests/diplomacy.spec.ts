import type { WorldState } from '../../types'
import type { TestCase } from './harness'
import {
  assert,
  assertIncludes,
  assertNoNaN,
  assertWithinWidth,
  makeWorld,
} from './harness'
import { advance } from '../../engine/sim'
import { makeRng } from '../../engine/rng'
import { actionDiplomacy } from '../../engine/actions/diplomacy'
import { tickSituations } from '../../engine/situations'
import { createKit } from '../render/kit'
import { renderDiplomacy } from '../render/panels/diplomacy'

const playerOf = (world: WorldState) => {
  const player = world.countries[world.playerId]
  assert(player !== undefined, 'fixture: player country is missing')
  return player
}

/** One simulated month settles trade, so the dependence section has real rows. */
function tradedWorld(): WorldState {
  const world = makeWorld()
  advance(world, 1, [], makeRng(1))
  return world
}

/** Every section populated: trade, embargo, tension log and a war with GBR. */
function loadedWorld(): WorldState {
  const world = tradedWorld()
  const player = playerOf(world)
  actionDiplomacy(world, player, { target: 'GBR', move: 'embargo', months: 6 })
  actionDiplomacy(world, player, {
    target: 'GBR',
    move: 'tension',
    good: 'opium',
    relationDelta: -6,
    reason: '鸦片纠纷',
  })
  actionDiplomacy(world, player, { target: 'GBR', move: 'war', goal: 'openMarket', reason: '鸦片战争' })
  assert(world.wars.length === 1, 'fixture: expected one war')
  return world
}

/** The 1839 opium trigger, fed the imports it keys off. */
function opiumWorld(): WorldState {
  const world = makeWorld()
  const player = playerOf(world)
  world.date.year = 1839
  player.diplo.relations.GBR = -50
  player.trade.imports.push({
    good: 'opium',
    from: 'GBR',
    to: 'QING',
    quantity: 5,
    unitPrice: 2.5,
    landedPrice: 3,
    tariffPaid: 0,
    exportDuty: 0,
    value: 12.5,
  })
  tickSituations(world, [])
  assert(world.situations.length === 1, 'fixture: expected the opium crisis to open')
  return world
}

const cases: TestCase[] = [
  {
    name: 'renders the relation board in the source order',
    fn: () => {
      const lines = renderDiplomacy(makeWorld(), createKit(100))
      const text = lines.join('\n')
      assertIncludes(text, '外交关系', 'heading')
      assertIncludes(text, '威望 60 · 恶名 0', 'prestige and infamy hint')
      assertIncludes(text, '[英]英国', 'rival row')
      assertIncludes(text, '+10', 'best relation is Russia at +10')
      assertIncludes(text, '女王维多利亚 · 中立', 'leader and mood tail')

      const order = ['外交关系', '贸易依赖', '禁运列表', '贸易张力记录', '领袖与议程', '战争']
      for (let index = 1; index < order.length; index++) {
        const previous = text.indexOf(order[index - 1] as string)
        const current = text.indexOf(order[index] as string)
        assert(previous >= 0 && current > previous, `${order[index]} follows ${order[index - 1]}`)
      }

      // A fresh world has no situations, so the card stays off the screen.
      assert(!text.includes('局势'), 'no situation card without an open situation')
      assertNoNaN(lines, 'diplomacy')
    },
  },
  {
    name: 'falls back to the empty-state lines',
    fn: () => {
      const text = renderDiplomacy(makeWorld(), createKit(100)).join('\n')
      assertIncludes(text, '本月暂无贸易往来。', 'no trade yet')
      assertIncludes(text, '无禁运。', 'no embargoes')
      assertIncludes(text, '暂无贸易张力。', 'no tensions')
      assertIncludes(text, '世界暂时和平。', 'no wars')
    },
  },
  {
    name: 'renders trade, embargo, tension and war sections',
    fn: () => {
      const lines = renderDiplomacy(loadedWorld(), createKit(100))
      const text = lines.join('\n')
      assertIncludes(text, '往来 28.3', 'top trade partner total')
      assertIncludes(text, '依赖 91%', 'dependence share of that partner')
      assertIncludes(text, '全部商品', 'embargo scope')
      assertIncludes(text, '剩 6 月', 'embargo countdown')
      assertIncludes(text, '鸦片', 'tension good')
      assertIncludes(text, '-6.0', 'tension relation delta')
      assertIncludes(text, '鸦片纠纷', 'tension reason')
      assertIncludes(text, '大清—英国战争 · 第 0 月 · 目标开放市场', 'war headline')
      assertIncludes(text, 'QING vs GBR · 战争爆发', 'war belligerents and last event')
      assertIncludes(text, '战争分数', 'war score row')

      // GBR is a rival and a belligerent, so its relation row carries both
      // marks (战敌). Pick the row by its leader tail: 英国 also appears in the
      // trade, embargo and tension sections.
      const britain = lines.find(
        line => line.includes('[英]英国') && line.includes('女王维多利亚'),
      )
      assert(britain !== undefined, 'expected a relation row for Britain')
      assertIncludes(britain, '战敌', 'war and rival marks on the belligerent row')
      assertNoNaN(lines, 'diplomacy')
    },
  },
  {
    name: 'renders an open situation card',
    fn: () => {
      const text = renderDiplomacy(opiumWorld(), createKit(100)).join('\n')
      assertIncludes(text, '局势', 'situation heading')
      assertIncludes(text, '鸦片危机 · 等待各方（0/3 月）', 'title and countdown')
      assertIncludes(text, '- QING 待定', 'participant without a proposal')
      assertIncludes(text, 'QING:待定  GBR:待定 · 来源 situation:opium-crisis', 'stance summary and source')
    },
  },
  {
    name: 'fits every width it is given',
    fn: () => {
      for (const [label, world] of [
        ['loaded', loadedWorld()],
        ['situation', opiumWorld()],
      ] as const) {
        for (const width of [40, 60, 100]) {
          const lines = renderDiplomacy(world, createKit(width))
          assertWithinWidth(lines, width, `diplomacy/${label}@${width}`)
          assertNoNaN(lines, `diplomacy/${label}@${width}`)
        }
      }
    },
  },
  {
    name: 'is deterministic for a fixed seed',
    fn: () => {
      const first = renderDiplomacy(loadedWorld(), createKit(90)).join('\n')
      const second = renderDiplomacy(loadedWorld(), createKit(90)).join('\n')
      assert(first === second, 'same seed and moves render the same screen')
    },
  },
  {
    name: 'reports a missing player instead of throwing',
    fn: () => {
      const world = makeWorld()
      world.playerId = 'NOPE'
      const lines = renderDiplomacy(world, createKit(60))
      assert(lines.length === 1, `expected a single notice, got ${lines.length} lines`)
      assertIncludes(lines.join('\n'), '无进行中的游戏。', 'no-game notice')
    },
  },
]

export default cases