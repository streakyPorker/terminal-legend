/**
 * Events panel: the pi render of `view/panels/events.tsx`.
 *
 * Fixtures come from the engine's own template table (`spawnEvent`) and are
 * resolved through `applyEventOption`, so the panel is rendered against real
 * event data rather than hand-written strings.
 */

import type { WorldState } from '../../types'
import { makeRngForWorld, spawnEvent } from '../../engine/data'
import { applyEventOption } from '../../engine/events'
import { createKit } from '../render/kit'
import { renderEvents } from '../render/panels/events'
import type { TestCase } from './harness'
import {
  assert,
  assertEqual,
  assertIncludes,
  assertNoNaN,
  assertWithinWidth,
  makeWorld,
} from './harness'

type EventFixture = {
  world: WorldState
  pendingTitle: string
  pendingOption: string
  resolvedTitle: string
  resolvedOption: string
}

/** One live event from the template table, plus one the player already settled. */
function withEvents(seed = 18360101): EventFixture {
  const world = makeWorld(seed)
  const country = world.countries[world.playerId]
  assert(country !== undefined, 'the seed provides a player country')
  const rng = makeRngForWorld(world)

  const live = spawnEvent(world, country, rng)
  assert(live !== undefined, 'the template table produced a live event')
  world.events.push(live)
  const liveOption = live.options[0]
  assert(liveOption !== undefined, 'the live event offers an option')

  const settled = spawnEvent(world, country, rng)
  assert(settled !== undefined, 'the template table produced a second event')
  world.events.push(settled)
  const settledOption = settled.options[0]
  assert(settledOption !== undefined, 'the settled event offers an option')
  applyEventOption(world, settled, settledOption.id, world.log)

  return {
    world,
    pendingTitle: live.title,
    pendingOption: liveOption.label,
    resolvedTitle: settled.title,
    resolvedOption: settledOption.label,
  }
}

const cases: TestCase[] = [
  {
    name: 'shows the pending event, its options and the resolved history',
    fn: () => {
      const fixture = withEvents()
      const lines = renderEvents(fixture.world, createKit(80))
      const text = lines.join('\n')
      assertIncludes(text, '待决事件', 'pending section heading')
      assertIncludes(text, '（1）', 'pending count hint')
      assertIncludes(text, fixture.pendingTitle, 'pending event title')
      assertIncludes(text, `1=${fixture.pendingOption}`, 'first option, numbered in order')
      assertIncludes(text, '最近处理', 'resolved section heading')
      assertIncludes(text, fixture.resolvedTitle, 'resolved event title')
      assertIncludes(text, `· ${fixture.resolvedOption}`, 'the option the player chose')
      assertNoNaN(lines, 'events')
    },
  },
  {
    name: 'renders an empty event list as a hint instead of crashing',
    fn: () => {
      const world = makeWorld()
      world.events.length = 0
      const lines = renderEvents(world, createKit(80))
      assert(lines.length >= 2, `expected a heading plus a hint, got ${lines.length} lines`)
      assertIncludes(lines.join('\n'), '（无）', 'empty count hint')
      assertIncludes(lines.join('\n'), '风平浪静', 'empty state hint')
      assertNoNaN(lines, 'events-empty')
    },
  },
  {
    name: 'fits every width it is given',
    fn: () => {
      const fixture = withEvents()
      for (const width of [40, 60, 100]) {
        assertWithinWidth(
          renderEvents(fixture.world, createKit(width)),
          width,
          `events@${width}`,
        )
      }
    },
  },
  {
    name: 'is deterministic for a fixed seed',
    fn: () => {
      const first = renderEvents(withEvents(4242).world, createKit(90)).join('\n')
      const second = renderEvents(withEvents(4242).world, createKit(90)).join('\n')
      assertEqual(first, second, 'same seed renders the same screen')
    },
  },
]

export default cases