/**
 * Construction panel: the pi render of `view/panels/construction.tsx`.
 *
 * The pi side is read-only by design — the Claude panel's 取消 / ↑ / ↓ / 置顶
 * buttons and the option buttons are the host's job here, so the tests only
 * assert what the render shows: capacity, queue rows (index, owner, progress,
 * remaining months) and the buildable roster.
 */

import type { ConstructionProject, WorldState } from '../../types'
import { createKit } from '../render/kit'
import { renderConstruction } from '../render/panels/construction'
import type { TestCase } from './harness'
import {
  assert,
  assertEqual,
  assertIncludes,
  assertNoNaN,
  assertWithinWidth,
  makeWorld,
} from './harness'

/** One state upgrade, one state build, one private project — in queue order. */
function withQueue(seed = 18360101): WorldState {
  const world = makeWorld(seed)
  const player = world.countries[world.playerId]
  assert(player !== undefined, 'the seed provides a player country')
  const startedAt = { ...world.date }
  const projects: ConstructionProject[] = [
    {
      id: 'proj-1',
      building: 'steelMills',
      count: 12,
      kind: 'upgrade',
      fromTier: 0,
      toTier: 1,
      owner: 'state',
      monthsLeft: 1,
      monthlyCost: 0,
      lastSpend: 0,
      progress: 0.27,
      startedAt,
    },
    {
      id: 'proj-2',
      building: 'farms',
      count: 3,
      owner: 'state',
      monthsLeft: 1,
      monthlyCost: 0,
      lastSpend: 0,
      progress: 0,
      startedAt,
    },
    {
      id: 'proj-3',
      building: 'coalMines',
      count: 2,
      owner: 'private',
      monthsLeft: 1,
      monthlyCost: 0,
      lastSpend: 0,
      progress: 0.5,
      startedAt,
    },
  ]
  player.econ.constructionQueue.push(...projects)
  return world
}

const cases: TestCase[] = [
  {
    name: 'shows the capacity figures, the buildable roster and the groups',
    fn: () => {
      const lines = renderConstruction(makeWorld(), createKit(100))
      const text = lines.join('\n')
      assertIncludes(text, '国有建造队列', 'state queue heading')
      assertIncludes(text, '建造能力', 'capacity line')
      assertIncludes(text, '每点造价', 'gold-per-point line')
      assertIncludes(text, '私人建造队列', 'private queue heading')
      assertIncludes(text, '可建建筑', 'roster heading')
      assertIncludes(text, '— 采掘 —', 'first group')
      assertIncludes(text, '农场', 'a building in the roster')
      assertIncludes(text, '营造所', 'the construction-point building')
      assertNoNaN(lines, 'construction')
    },
  },
  {
    name: 'renders queue rows with index, owner, progress and remaining months',
    fn: () => {
      const lines = renderConstruction(withQueue(), createKit(100))
      const text = lines.join('\n')
      assertIncludes(text, '#1', 'state projects are numbered from 1')
      assertIncludes(text, '钢铁厂 I→II ×12', 'upgrade label with both tiers')
      assertIncludes(text, '#2', 'second state project')
      assertIncludes(text, '农场×3', 'new-build label')
      assertIncludes(text, '进度 27%', 'progress percentage')
      assertIncludes(text, '预计', 'eta column')
      assertIncludes(text, '回合', 'eta unit')
      assertIncludes(text, '剩余', 'remaining workload')
      assertIncludes(text, '造价', 'project cost')
      assertIncludes(text, '私人', 'private queue marker')
      assertIncludes(text, '████', 'progress bar of the half-done private project')
      assert(!text.includes('#3'), 'private projects carry no queue number')
      assertNoNaN(lines, 'construction-queue')
    },
  },
  {
    name: 'shows the idle state when nothing is queued',
    fn: () => {
      const text = renderConstruction(makeWorld(), createKit(100)).join('\n')
      assertIncludes(text, '（空闲）', 'no state projects')
      assertIncludes(text, '没有在建的国有项目', 'state queue hint')
      assertIncludes(text, '（无）', 'no private projects')
    },
  },
  {
    name: 'fits every width it is given',
    fn: () => {
      const world = withQueue()
      for (const width of [40, 60, 100]) {
        assertWithinWidth(
          renderConstruction(world, createKit(width)),
          width,
          `construction@${width}`,
        )
      }
    },
  },
  {
    name: 'renders a missing player country as a single hint line',
    fn: () => {
      const world = makeWorld()
      world.playerId = 'NONE'
      const lines = renderConstruction(world, createKit(80))
      assertEqual(lines.length, 1, 'one hint line')
      assertIncludes(lines[0] ?? '', '无进行中的游戏。', 'no-game hint')
    },
  },
  {
    name: 'is deterministic for a fixed seed',
    fn: () => {
      const first = renderConstruction(withQueue(4242), createKit(90)).join('\n')
      const second = renderConstruction(withQueue(4242), createKit(90)).join('\n')
      assertEqual(first, second, 'same seed renders the same screen')
    },
  },
]

export default cases