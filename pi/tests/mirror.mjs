/**
 * The reference side of the mirror gate: 36 months through the engine alone.
 *
 * The pi side reaches the same engine through `pi/dollar.ts`. If the port is
 * transparent, both sides must produce the same doubles for the same seed. Run
 * this script, then run the pi deterministic soak, and compare the four numbers
 * it prints:
 *
 *   JITI_PATH=... node pi/tests/mirror.mjs
 *   PI_LEGEND_DEV=1 pi -e ./pi/index.ts -p "调用 v3_dev_soak，months=36, seed=18360101, deterministic=true"
 *
 * The last recorded comparison (2026-12-12) was bit-identical:
 *   treasury 68.03487514324974 · gdp 670.6725333407836
 *   pops 40872.11323851758 · legitimacy 50.33982679940972
 *
 * No pi import appears here on purpose: this is what "the engine on its own"
 * means, and the comparison is only worth something if the two paths differ
 * in exactly one layer.
 */

import { mkdir, readFile, writeFile, access } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..', '..')
const jitiPath = process.env.JITI_PATH
if (jitiPath === undefined || jitiPath === '') {
  console.error('JITI_PATH must point at jiti.mjs (it ships inside the pi package)')
  process.exit(2)
}

const { createJiti } = await import(jitiPath)
const jiti = createJiti(import.meta.url, { interopDefault: true })

const data = await jiti.import(join(root, 'engine/data/index.ts'))
const sim = await jiti.import(join(root, 'engine/sim.ts'))
const internal = await jiti.import(join(root, 'hooks/internal.ts'))
const council = await jiti.import(join(root, 'hooks/council.ts'))

const SEED = 18360101
const MONTHS = 36

const store = new Map()
const state = {
  async get(entry) {
    return { value: store.get(entry.key) }
  },
  async set(entry, value) {
    store.set(entry.key, value)
  },
}

const $ = {
  state,
  model: {
    // Unanswered on purpose: the engine falls back to its deterministic policy,
    // so this side and the pi side run the same arithmetic.
    complete: async () => ({ isAnswered: false, reason: 'mirror stub' }),
  },
  session: { root: async () => '/tmp/legend-mirror', cwd: async () => '/tmp/legend-mirror' },
  fs: {
    read: (path) => readFile(path, 'utf8'),
    write: async (path, text) => {
      await mkdir(dirname(path), { recursive: true })
      await writeFile(path, text, 'utf8')
    },
    exists: async (path) => {
      try {
        await access(path)
        return true
      } catch {
        return false
      }
    },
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
      throw new Error('mirror: no subagent transport')
    },
  },
  clock: { after: () => ({ cancel() {} }) },
}

const world = sim.newWorld(SEED, 'QING')
world.createdAt = SEED
world.ai.model = 'stub'
await internal.setWorld($, world)
await internal.setUi($, { ...data.initialUi(), isActive: true, tab: 'council' })

for (let month = 0; month < MONTHS; month++) {
  await council.advanceGame($, 1, false, false, false, 'engine')
}

const final = await internal.getWorld($)
const player = final.countries.QING

console.log(
  JSON.stringify(
    {
      date: final.date,
      tick: final.tick,
      treasury: player.econ.treasury,
      gdp: player.econ.gdp,
      pops: player.pops.total,
      legitimacy: player.government.legitimacy,
      radicals: player.pops.radicals,
      logEntries: final.log.length,
      queue: player.econ.constructionQueue.length,
    },
    null,
    2,
  ),
)