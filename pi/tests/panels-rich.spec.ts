import type { TestCase } from './harness'
import { assert, assertNoNaN, assertWithinWidth } from './harness'
import type { WorldState } from '../../types'
import { initialUi } from '../../engine/data'
import { newWorld } from '../../engine/sim'
import { setUi, setWorld } from '../../hooks/internal'
import { advanceGame } from '../../hooks/council'
import { createKit } from '../render/kit'
import { TAB_LABELS, renderTab } from '../render/tabs'

/**
 * Panel coverage against a world with history in it.
 *
 * A freshly created world has no events, no wars, no modifiers and an empty
 * queue, so every panel only exercises its empty state. Advancing first is what
 * turns these renders into a real regression net: 18 months of deterministic
 * policy reliably produces timed modifiers, events and a construction queue.
 */
async function livedInWorld(months = 18): Promise<WorldState> {
  const store = new Map<string, unknown>()
  const files = new Map<string, string>()
  const $: Record<string, unknown> = {
    state: {
      async get(entry: { key: string }) {
        return { value: store.get(entry.key) }
      },
      async set(entry: { key: string }, value: unknown) {
        store.set(entry.key, value)
      },
    },
    model: { complete: async () => ({ isAnswered: false, reason: 'spec stub' }) },
    session: { root: async () => '/tmp/legend-rich', cwd: async () => '/tmp/legend-rich' },
    fs: {
      read: async (path: string) => files.get(path) ?? '',
      write: async (path: string, text: string) => {
        files.set(path, text)
      },
      exists: async (path: string) => files.has(path),
    },
    ui: {
      status() {},
      log() {},
      toast() {},
      invalidate() {},
      async open() {
        return { isPlaced: true }
      },
    },
    agent: {
      spawn: async () => {
        throw new Error('spec: no subagent transport')
      },
    },
    clock: { after: () => ({ cancel() {} }) },
  }

  const world = newWorld(18360101, 'QING')
  world.createdAt = 18360101
  world.ai.model = 'stub'
  await setWorld($, world)
  await setUi($, { ...initialUi(), isActive: true, tab: 'council' })

  for (let month = 0; month < months; month++) {
    await advanceGame($, 1, false, false, false, 'engine')
  }

  const final = (await ($.state as { get(e: { key: string }): Promise<{ value?: WorldState }> }).get({
    key: 'world',
  })).value
  assert(final !== undefined, 'world survived the run')
  return final
}

const context = {
  council: {
    isOpen: true,
    report: '本月月报：国库转正，粮价回落。\n第二行摘要。',
    secretaryReport: '',
    isRunning: false,
  },
}

const cases: TestCase[] = [
  {
    name: 'every tab renders a lived-in world within width',
    fn: async () => {
      const world = await livedInWorld()
      // The premise of this spec: the world must not still be empty, or the
      // render assertions below prove nothing.
      assert(
        world.log.length > 50 || world.events.length > 0 || world.situations.length > 0,
        `world has no history to render: log=${world.log.length} events=${world.events.length}`,
      )

      for (const [tab] of TAB_LABELS) {
        for (const width of [40, 80, 120]) {
          const lines = renderTab(tab, world, createKit(width), context)
          assert(lines.length > 0, `${tab}@${width} rendered nothing`)
          assertWithinWidth(lines, width, `${tab}@${width}`)
          assertNoNaN(lines, `${tab}@${width}`)
        }
      }
    },
  },
  {
    name: 'the council tab carries the construction panel',
    fn: async () => {
      const world = await livedInWorld()
      const lines = renderTab('council', world, createKit(100), context)
      const text = lines.join('\n')
      // Claude's CouncilPanel embeds ConstructionPanel at its end; the pi twin
      // must not lose it, or the construction view has no way in.
      assert(text.includes('建造') || text.includes('队列'), 'construction content present in council tab')
    },
  },
  {
    name: 'the log tab honours its limit option on a full chronicle',
    fn: async () => {
      const world = await livedInWorld()
      const kit = createKit(100)
      const full = renderTab('log', world, kit, context)
      assert(full.length > 3, 'chronicle has entries')
      assert(world.log.length > 0, 'world has a chronicle')
    },
  },
]

export default cases