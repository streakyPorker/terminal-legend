/**
 * `renderTech` — the pi twin of the Claude tech panel: the research summary,
 * then every node of every branch in tree order.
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
import { TECH_NODES, techNode, techTier } from '../../engine/data'
import { techDiffusionBonus, techSpillRate } from '../../engine/tech'
import type { Country, WorldState } from '../../types'
import { fmtNumber, fmtPercent } from '../../view/format'
import { createKit } from '../render/kit'
import { renderTech } from '../render/panels/tech'

function playerOf(world: WorldState): Country {
  const player = world.countries[world.playerId]
  assert(player !== undefined, 'the fixture world has a player')
  return player
}

/** The line that names a node: its name, era and cost share one row. */
function identityLine(lines: readonly string[], name: string, era: number, cost: number): string {
  const line = lines.find(
    candidate =>
      candidate.trimStart().startsWith(name) &&
      candidate.includes(`时代${era}`) &&
      candidate.includes(`${cost}点`),
  )
  assert(line !== undefined, `${name} has an identity line`)
  return line
}

const cases: TestCase[] = [
  {
    name: 'renders the research summary',
    fn: () => {
      const world = makeWorld()
      const player = playerOf(world)
      const tech = player.tech
      const current = techNode(tech.researching)
      assert(current !== undefined, 'the fixture is researching a node')

      const lines = renderTech(world, createKit(100))
      const text = lines.join('\n')

      assertIncludes(
        text,
        `时代 ${tech.era}/4 · 已解锁 ${tech.unlocked.length}/${TECH_NODES.length}`,
        'era and unlocked count',
      )
      assertIncludes(text, '当前研究', 'current research label')
      assertIncludes(
        text,
        `${current.name} ${fmtNumber(tech.points)} / ${fmtNumber(current.cost)}`,
        'research progress of the current node',
      )
      assertIncludes(text, `${fmtNumber(tech.pointsPerMonth)} 点`, 'monthly point output')
      assertIncludes(text, fmtPercent(techSpillRate(player)), 'cross-branch spill')
      assertIncludes(text, `+${fmtPercent(techDiffusionBonus(world, player))}`, 'diffusion')
      assertIncludes(text, techTier(tech).toFixed(2), 'tech tier')
      assertIncludes(text, 'v3_action research', 'the read-only note')
      assertNoNaN(lines, 'tech')
    },
  },
  {
    name: 'lists all nodes in tree order with era, cost and status',
    fn: () => {
      const world = makeWorld()
      const player = playerOf(world)
      const plain = renderTech(world, createKit(120)).map(line => stripAnsi(line))

      // Name, era and cost share a row, so the identity rows read tree order.
      const identityRows = plain.filter(
        line => line.includes('点') && TECH_NODES.some(node => line.trimStart().startsWith(node.name)),
      )
      assertEqual(
        identityRows.map(line => line.trimStart().split(' ')[0]).join('|'),
        TECH_NODES.map(node => node.name).join('|'),
        'every node appears once, in tree order',
      )

      for (const node of TECH_NODES) identityLine(plain, node.name, node.era, node.cost)

      // Statuses are counted against the world, not against the panel's rule.
      const statused = (text: string): number =>
        identityRows.filter(line => line.includes(text)).length
      assertEqual(statused('已解锁'), player.tech.unlocked.length, 'one 已解锁 per unlocked node')
      assertEqual(
        statused('进行中'),
        player.tech.researching === '' ? 0 : 1,
        '进行中 marks the node under research',
      )
      assert(statused('可研究') > 0, 'at least one node is researchable')
      assert(statused('锁定') > 0, 'later nodes are locked')
    },
  },
  {
    name: 'stacks the branches in Claude document order',
    fn: () => {
      const plain = renderTech(makeWorld(), createKit(120)).map(line => stripAnsi(line))
      const order = ['通用时代线', '工业', '行政', '军事'].map(label => {
        const index = plain.indexOf(label)
        assert(index >= 0, `branch heading ${label}`)
        return index
      })
      for (let index = 1; index < order.length; index++) {
        assert(
          (order[index - 1] as number) < (order[index] as number),
          `branch headings are out of order: ${order.join(',')}`,
        )
      }
    },
  },
  {
    name: 'fits 40, 60 and 100 columns',
    fn: () => {
      for (const width of [40, 60, 100]) {
        const lines = renderTech(makeWorld(), createKit(width))
        assertWithinWidth(lines, width, `tech@${width}`)
        assertNoNaN(lines, `tech@${width}`)
      }
    },
  },
  {
    name: 'is deterministic for a fixed seed',
    fn: () => {
      const first = renderTech(makeWorld(4242), createKit(90)).join('\n')
      const second = renderTech(makeWorld(4242), createKit(90)).join('\n')
      assertEqual(first, second, 'same seed renders the same screen')
    },
  },
]

export default cases