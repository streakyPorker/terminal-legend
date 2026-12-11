/**
 * Chronicle panel: the pi render of `view/panels/log.tsx`.
 *
 * A fresh world already has one chronicle entry (the opening scene), so the
 * tests clear it explicitly when they need the empty state and append their own
 * entries when they need a known count.
 */

import type { LogKind, WorldState } from '../../types'
import { createKit } from '../render/kit'
import { renderLog } from '../render/panels/log'
import type { TestCase } from './harness'
import {
  assert,
  assertEqual,
  assertIncludes,
  assertNoNaN,
  assertWithinWidth,
  makeWorld,
} from './harness'

/** Appends one entry per call, dated with the world's own calendar. */
function seedLog(world: WorldState, count: number, kind: LogKind = 'system'): WorldState {
  world.log.length = 0
  for (let index = 0; index < count; index += 1) {
    world.log.push({ date: { ...world.date }, kind, text: `记录${index}` })
  }
  return world
}

const cases: TestCase[] = [
  {
    name: 'lists chronicle entries with their kind marks',
    fn: () => {
      const world = makeWorld()
      world.log.length = 0
      world.log.push(
        { date: { ...world.date }, kind: 'war', text: '与英法联军开战' },
        { date: { ...world.date }, kind: 'tech', text: '蒸汽机改良' },
      )
      const lines = renderLog(world, createKit(80))
      const text = lines.join('\n')
      assertIncludes(text, '编年史', 'panel heading')
      assertIncludes(text, '2 条记录', 'entry count')
      assertIncludes(text, '⚔', 'war mark')
      assertIncludes(text, '✦', 'tech mark')
      assertIncludes(text, '与英法联军开战', 'first entry text')
      assertIncludes(text, '蒸汽机改良', 'second entry text')
      assertNoNaN(lines, 'log')
    },
  },
  {
    name: 'honours the limit option and the 22-entry default',
    fn: () => {
      const world = seedLog(makeWorld(), 30)

      const limited = renderLog(world, createKit(80), { limit: 5 })
      const limitedText = limited.join('\n')
      assertIncludes(limitedText, '记录29', 'the newest entry survives the limit')
      assert(!limitedText.includes('记录24'), 'anything older than the limit is dropped')
      assertEqual(limited.length, 6, 'a heading plus five single-line entries')

      const byDefault = renderLog(world, createKit(80)).join('\n')
      assertIncludes(byDefault, '记录8', 'the default keeps the last 22 entries')
      assert(!byDefault.includes('记录7'), 'the default drops anything older')
    },
  },
  {
    name: 'renders an empty log as a one-line hint instead of crashing',
    fn: () => {
      const world = seedLog(makeWorld(), 0)
      const lines = renderLog(world, createKit(60))
      assertEqual(lines.length, 2, 'a heading plus one hint line')
      assertIncludes(lines.join('\n'), '暂无编年史记录', 'empty state hint')
      assertIncludes(lines.join('\n'), '0 条记录', 'empty count')
      assertNoNaN(lines, 'log-empty')
    },
  },
  {
    name: 'fits every width it is given',
    fn: () => {
      const world = seedLog(makeWorld(), 4, 'war')
      world.log.push({
        date: { ...world.date },
        kind: 'event',
        text: '很长的记录：'.repeat(12),
      })
      for (const width of [40, 60, 100]) {
        assertWithinWidth(renderLog(world, createKit(width)), width, `log@${width}`)
      }
    },
  },
  {
    name: 'is deterministic for a fixed seed',
    fn: () => {
      const first = renderLog(seedLog(makeWorld(4242), 8), createKit(90)).join('\n')
      const second = renderLog(seedLog(makeWorld(4242), 8), createKit(90)).join('\n')
      assertEqual(first, second, 'same seed renders the same screen')
    },
  },
]

export default cases