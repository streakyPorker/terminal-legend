import type { TestCase } from './harness'
import { assert, assertEqual } from './harness'
import { initialUi } from '../../engine/data'
import { newWorld } from '../../engine/sim'
import { getUi, getWorld, setUi, setWorld } from '../../hooks/internal'
import { advanceGame } from '../../hooks/council'

/**
 * A host with no pi in it.
 *
 * Two of these with different state stores and different project roots stand in
 * for "the engine on the other side". If the world they produce after N months
 * differs, the engine is reading something from the host that it should not —
 * which is the one class of port bug that shows up as a quiet numeric drift
 * rather than an error.
 */
function makeHost(root: string): { $: Record<string, unknown> } {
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
    model: {
      complete: async () => ({ isAnswered: false, reason: 'spec stub' }),
    },
    session: { root: async () => root, cwd: async () => root },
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

  return { $ }
}

async function run(months: number, root: string): Promise<Record<string, number | string>> {
  const { $ } = makeHost(root)
  const world = newWorld(18360101, 'QING')
  world.createdAt = 18360101
  world.ai.model = 'stub'
  await setWorld($, world)
  await setUi($, { ...initialUi(), isActive: true, tab: 'council' })

  for (let month = 0; month < months; month++) {
    await advanceGame($, 1, false, false, false, 'engine')
  }

  const final = await getWorld($)
  const player = final.countries.QING
  const ui = await getUi($)
  void ui
  return {
    date: `${final.date.year}.${final.date.month}`,
    tick: final.tick,
    treasury: player.econ.treasury,
    gdp: player.econ.gdp,
    pops: player.pops.total,
    legitimacy: player.government.legitimacy,
    logEntries: final.log.length,
  }
}

const cases: TestCase[] = [
  {
    name: 'the world does not depend on which host ran it',
    fn: async () => {
      const first = await run(12, '/tmp/legend-a')
      const second = await run(12, '/tmp/legend-b')
      assertEqual(JSON.stringify(first), JSON.stringify(second), 'two hosts, one world')
    },
  },
  {
    name: 'twelve months stay finite and in range',
    fn: async () => {
      const result = await run(12, '/tmp/legend-c')
      for (const [key, value] of Object.entries(result)) {
        if (typeof value !== 'number') continue
        assert(Number.isFinite(value), `${key} is not finite: ${value}`)
      }
      assert((result.pops as number) > 0, 'population stays positive')
      assert((result.gdp as number) > 0, 'gdp stays positive')
      assertEqual(result.date, '1837.1', 'twelve months from 1836.1')
    },
  },
]

export default cases