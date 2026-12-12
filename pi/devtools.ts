/**
 * Development-only tools, registered from `index.ts` when `PI_LEGEND_DEV=1`.
 *
 * They are registered from the same module graph as the game, not loaded as a
 * second `-e` entry: pi gives each `-e` its own module instances, so a separate
 * entry file would get its own copy of `pi/dollar.ts` and therefore its own
 * plugin state — a soak started there would advance a world no tool could see.
 *
 * Nothing here is part of the player surface; it exists so a long autonomous
 * run can be started, measured and diagnosed without a human at the keyboard.
 */

import { Type } from 'typebox'
import type { ExtensionAPI } from '@earendil-works/pi-coding-agent'
import type { WorldState } from '../types'
import { initialUi } from '../engine/data'
import { newWorld } from '../engine/sim'
import { loadGame } from '../engine/save'
import { getWorld, setUi, setWorld } from '../hooks/internal'
import { advanceGame } from '../hooks/council'
import * as tools from '../hooks/tools'
import { createDollar } from './dollar'

type Violation = { month: string; rule: string; detail: string }

/** Every number the world carries, for the NaN/Infinity sweep. */
function allNumbers(value: unknown, path: string, out: { path: string; value: number }[]): void {
  if (typeof value === 'number') {
    out.push({ path, value })
    return
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => {
      allNumbers(item, `${path}[${index}]`, out)
    })
    return
  }
  if (typeof value === 'object' && value !== null) {
    for (const [key, inner] of Object.entries(value)) {
      // `history` holds bounded series; sampling it keeps the sweep cheap.
      if (key === 'history') continue
      allNumbers(inner, `${path}.${key}`, out)
    }
  }
}

const stampOf = (date: { year: number; month: number }): string =>
  `${date.year}.${String(date.month).padStart(2, '0')}`
const stamp = (world: WorldState): string => stampOf(world.date)

/**
 * Consecutive unchanged months per queued project. A queue entry whose
 * `progress` never moves is the failure worth catching; a slow one is not.
 */
const stuck = new Map<string, { progress: number; months: number }>()

function checkQueue(world: WorldState, month: string): Violation[] {
  const violations: Violation[] = []
  const player = world.countries[world.playerId]
  const queue = player?.econ.constructionQueue ?? []
  const live = new Set<string>()

  for (const project of queue) {
    live.add(project.id)
    const seen = stuck.get(project.id)
    if (seen === undefined || seen.progress !== project.progress) {
      stuck.set(project.id, { progress: project.progress, months: 1 })
      continue
    }
    seen.months += 1
    if (seen.months >= 12) {
      violations.push({
        month,
        rule: 'queue-stuck',
        detail: `${project.building} #${project.id} progress ${project.progress.toFixed(3)} unchanged for ${seen.months} months`,
      })
    }
  }

  for (const id of [...stuck.keys()]) {
    if (!live.has(id)) stuck.delete(id)
  }
  return violations
}

/**
 * The six invariants the acceptance run is judged by. Each one is computed
 * from the world alone, so a failing month can be reported without screenshots.
 */
function checkWorld(world: WorldState, previous: WorldState | undefined): Violation[] {
  void previous
  const violations: Violation[] = []
  const month = stamp(world)

  const numbers: { path: string; value: number }[] = []
  allNumbers(world, 'world', numbers)
  for (const entry of numbers) {
    if (!Number.isFinite(entry.value)) {
      violations.push({ month, rule: 'finite', detail: `${entry.path} = ${entry.value}` })
    }
    if (violations.length > 20) return violations
  }

  const player = world.countries[world.playerId]
  if (player === undefined) {
    violations.push({ month, rule: 'player', detail: `playerId ${world.playerId} missing` })
    return violations
  }
  if (player.pops.total < 0 || player.pops.peasants < 0 || player.pops.workers < 0) {
    violations.push({ month, rule: 'pops-negative', detail: `total ${player.pops.total}` })
  }
  if (player.econ.gdp < 0) {
    violations.push({ month, rule: 'gdp-negative', detail: `gdp ${player.econ.gdp}` })
  }
  const oneYear = Math.max(1, Math.abs(player.econ.income) * 12)
  if (player.econ.treasury < -oneYear) {
    violations.push({
      month,
      rule: 'treasury-unbounded',
      detail: `treasury ${player.econ.treasury.toFixed(1)} beyond one year of income (${oneYear.toFixed(1)})`,
    })
  }

  // A queued project that neither advances nor completes for twelve months is
  // a stuck queue, not a slow one.
  violations.push(...checkQueue(world, month))

  const lastLog = world.log.filter(entry => stampOf(entry.date) === month)
  const seen = new Set<string>()
  for (const entry of lastLog) {
    // PT-121: two modifiers can share a label (one event's effects each become
    // their own modifier), so two identical 「到期」 lines are correct state, not
    // a double append. The reading problem is recorded in the playtest log.
    if (entry.kind === 'politics' && /「[^」]+」到期$/.test(entry.text)) continue
    const key = `${entry.kind}|${entry.countryId ?? ''}|${entry.text}`
    if (seen.has(key)) {
      violations.push({ month, rule: 'log-duplicate', detail: entry.text.slice(0, 60) })
      break
    }
    seen.add(key)
  }

  const aiCountries = Object.values(world.countries).filter(country => !country.isPlayer)
  const leaderNotes = lastLog.filter(entry => entry.kind === 'leader').length
  if (aiCountries.length > 0 && leaderNotes === 0) {
    violations.push({ month, rule: 'ai-stalled', detail: 'no leader decisions this month' })
  }

  return violations
}

export function registerDevTools(pi: ExtensionAPI): void {
  /**
   * Every tool handler, called with empty input.
   *
   * A `deny` is a pass: it means the handler validated and returned, so every
   * `$` member it touches exists. An exception is the failure this looks for —
   * the shape that cost a soak run eight months of progress (`$.ui.toast` was
   * missing while the first seven months touched nothing that used it).
   */
  pi.registerTool({
    name: 'v3_dev_smoke',
    label: 'v3_dev_smoke',
    description:
      '开发用：对全部 v3_* 处理器做一次空参烟测，报告哪些抛异常（用于发现 $ 缺成员）。',
    parameters: Type.Object({}) as never,
    async execute(_toolCallId, _params, _signal, _onUpdate, ctx) {
      const dollar = createDollar({ pi, ctx, invalidate: () => undefined })
      const handlers: Record<string, ($: unknown, e: unknown) => Promise<unknown>> = {
        v3_status: tools.handleV3Status,
        v3_inspect: tools.handleV3Inspect,
        v3_manual: tools.handleV3Manual,
        v3_forecast: tools.handleV3Forecast,
        v3_advance: tools.handleV3Advance,
        v3_cheat: tools.handleV3Cheat,
        v3_action: tools.handleV3Action,
        v3_policy: tools.handleV3Policy,
        v3_diplomacy: tools.handleV3Diplomacy,
        v3_situation: tools.handleV3Situation,
        v3_event: tools.handleV3Event,
        v3_leader: tools.handleV3Leader,
        v3_save: tools.handleV3Save,
        v3_control: tools.handleV3Control,
        v3_play: tools.handleV3Play,
      }

      const report: { tool: string; outcome: string }[] = []
      for (const [name, handler] of Object.entries(handlers)) {
        try {
          const out = (await handler(dollar, {})) as { result?: string; deny?: string }
          report.push({
            tool: name,
            outcome: out.deny !== undefined ? `deny: ${out.deny.slice(0, 40)}` : 'ok',
          })
        } catch (error) {
          report.push({ tool: name, outcome: `THREW: ${String(error).slice(0, 120)}` })
        }
      }

      const failures = report.filter(entry => entry.outcome.startsWith('THREW'))
      return {
        content: [
          {
            type: 'text' as const,
            text: JSON.stringify({ failures, report }, null, 2),
          },
        ],
        isError: failures.length > 0,
      }
    },
  })

  pi.registerTool({
    name: 'v3_dev_soak',
    label: 'v3_dev_soak',
    description:
      '开发用：自动推进 N 个月，每月检查不变量（NaN、负数人口、国库失控、日志重复、AI 停摆），返回 JSON 报告。',
    parameters: Type.Object({
      months: Type.Integer({ minimum: 1, maximum: 120 }),
      seed: Type.Optional(Type.Integer()),
      liveEvents: Type.Optional(Type.Boolean({ description: '每月是否调用模型生成 live event，缺省 true' })),
      announce: Type.Optional(Type.Boolean({ description: '是否把每月小结写进日志，缺省 false' })),
      deterministic: Type.Optional(
        Type.Boolean({
          description:
            '不调用模型：AI 国家走引擎自带的确定性政策，live event 关闭。用于纯数值稳定性 soak，秒级跑完。',
        }),
      ),
    }) as never,
    async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
      const input = params as {
        months: number
        seed?: number
        liveEvents?: boolean
        announce?: boolean
        deterministic?: boolean
      }
      const dollar = createDollar({ pi, ctx, invalidate: () => undefined })

      // A deterministic run replaces the model with an unanswered reply, which
      // is the engine's documented signal to use its own fallback policy. It
      // makes a 36-month stability run cost nothing and stay reproducible.
      if (input.deterministic === true) {
        dollar.model = { complete: async () => ({ isAnswered: false, reason: 'deterministic soak' }) }
      }

      let world = await getWorld(dollar)
      if (world === undefined) {
        const loaded = await loadGame(dollar).catch(() => undefined)
        if (loaded !== undefined && loaded.resumeOnStart) {
          world = loaded
        } else {
          world = newWorld(input.seed ?? Date.now(), 'QING')
          world.ai.model = ctx.model?.id ?? 'session'
        }
        await setWorld(dollar, world)
        await setUi(dollar, { ...initialUi(), isActive: true, tab: 'council' })
      }

      const started = stamp(world)
      const violations: Violation[] = []
      const summaries: string[] = []
      const monthly: { month: string; gdp: number; treasury: number; ai: number }[] = []

      for (let index = 0; index < input.months; index++) {
        const previous = await getWorld(dollar)
        const text = await advanceGame(
          dollar,
          1,
          input.announce === true,
          false,
          input.deterministic !== true && input.liveEvents !== false,
          'engine',
        )
        summaries.push(text.split('\n')[0] ?? '')
        const current = await getWorld(dollar)
        if (current === undefined) {
          violations.push({ month: stamp(previous ?? world), rule: 'world-lost', detail: 'advance dropped the world' })
          break
        }
        violations.push(...checkWorld(current, previous))
        const player = current.countries[current.playerId]
        monthly.push({
          month: stamp(current),
          gdp: Number((player?.econ.gdp ?? Number.NaN).toFixed(2)),
          treasury: Number((player?.econ.treasury ?? Number.NaN).toFixed(2)),
          ai: current.log.filter(entry => entry.kind === 'leader').length,
        })
      }

      const final = await getWorld(dollar)
      const report = {
        started,
        ended: final === undefined ? null : stamp(final),
        months: input.months,
        violations,
        monthly,
        first: summaries[0] ?? '',
        last: summaries[summaries.length - 1] ?? '',
      }
      return {
        content: [{ type: 'text' as const, text: JSON.stringify(report, null, 2) }],
        isError: false,
      }
    },
  })
}