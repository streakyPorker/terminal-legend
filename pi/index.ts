/**
 * terminal-legend for pi.
 *
 * The game itself lives in `engine/` (pure simulation) and `hooks/` (the tool
 * and command surface written against a host object named `$`). Both are
 * shared with the Claude Code plugin: nothing here re-derives game logic, it
 * only supplies pi's half of the host — UI, state, model calls, file access —
 * and registers the same tool and command names.
 *
 * Deliberate differences from the Claude side:
 *  - model selection follows the session's model (`pi/dollar.ts`); there is
 *    no `aiModel` option to configure;
 *  - delegated runs (`/v3 run N`) drive the session forward with
 *    `pi.sendUserMessage` instead of spawning a subagent, because pi has no
 *    in-process subagent transport.
 */

import { Type } from 'typebox'
import type { ExtensionAPI, ExtensionContext } from '@earendil-works/pi-coding-agent'
import { initialUi } from '../engine/data'
import { loadGame } from '../engine/save'
import { statusLine } from '../view/format'
import { narratorPrompt } from '../hooks/prompt'
import {
  activeWorld,
  getUi,
  getWorld,
  patchUi,
  refreshStatus,
  setUi,
  setWorld,
} from '../hooks/internal'
import {
  TOOL_SPECS,
  handleV3Action,
  handleV3Advance,
  handleV3Cheat,
  handleV3Control,
  handleV3Diplomacy,
  handleV3Event,
  handleV3Forecast,
  handleV3Inspect,
  handleV3Leader,
  handleV3Manual,
  handleV3Play,
  handleV3Policy,
  handleV3Save,
  handleV3Situation,
  handleV3Status,
} from '../hooks/tools'
import { runV3Command } from '../hooks/commands'
import { createDollar } from './dollar'

const HUD_ID = 'terminal-legend'

type Handler = ($: unknown, e: unknown) => Promise<unknown>

/** The tool surface, by the bare names the narrator prompt already uses. */
const HANDLERS: Record<string, Handler> = {
  v3_status: handleV3Status,
  v3_inspect: handleV3Inspect,
  v3_manual: handleV3Manual,
  v3_forecast: handleV3Forecast,
  v3_advance: handleV3Advance,
  v3_cheat: handleV3Cheat,
  v3_action: handleV3Action,
  v3_policy: handleV3Policy,
  v3_diplomacy: handleV3Diplomacy,
  v3_situation: handleV3Situation,
  v3_event: handleV3Event,
  v3_leader: handleV3Leader,
  v3_save: handleV3Save,
  v3_control: handleV3Control,
  v3_play: handleV3Play,
}

/** Months still to run in a delegated session, and who should not advance it. */
let driveRemaining = 0

export default function terminalLegend(pi: ExtensionAPI): void {
  const hudCells: { lines: string[] } = { lines: [] }
  let currentCtx: ExtensionContext | undefined

  const invalidateHud = (): void => {
    if (currentCtx === undefined) return
    void drawHud(currentCtx)
  }

  /** One line of live world state above the editor, or nothing when idle. */
  async function drawHud(ctx: ExtensionContext): Promise<void> {
    const world = await getWorld(createDollar({ pi, ctx, invalidate: invalidateHud }))
    const ui =
      world === undefined
        ? undefined
        : await getUi(createDollar({ pi, ctx, invalidate: invalidateHud }))
    if (world === undefined || ui === undefined || !ui.isActive) {
      hudCells.lines = []
      ctx.ui.setWidget(HUD_ID, undefined)
      return
    }
    const council = ui.council?.isOpen === true ? ' · 待议' : ' · 已批'
    const drive = driveRemaining > 0 ? ` · 托管剩 ${driveRemaining} 月` : ''
    hudCells.lines = [`${statusLine(world)}${council}${drive}`]
    ctx.ui.setWidget(HUD_ID, hudCells.lines, { placement: 'aboveEditor' })
  }

  // ---------------------------------------------------------------- tools

  for (const spec of TOOL_SPECS) {
    const handler = HANDLERS[spec.name]
    if (handler === undefined) continue
    pi.registerTool({
      name: spec.name,
      label: spec.name,
      description: spec.description,
      // Claude's manifests carry plain JSON Schema; `Type.Unsafe` adopts it
      // verbatim so both hosts validate against the same contract.
      parameters: Type.Unsafe(spec.inputSchema) as never,
      async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
        const dollar = createDollar({ pi, ctx, invalidate: invalidateHud })
        const out = (await handler(dollar, params)) as { result?: string; deny?: string }
        void drawHud(ctx)
        if (out.deny !== undefined) {
          return { content: [{ type: 'text' as const, text: out.deny }], isError: true }
        }
        return { content: [{ type: 'text' as const, text: out.result ?? '' }], isError: false }
      },
    })
  }

  // ---------------------------------------------------------------- session

  pi.on('session_start', async (_event, ctx) => {
    currentCtx = ctx
    const dollar = createDollar({ pi, ctx, invalidate: invalidateHud })

    const existing = await getWorld(dollar)
    if (existing !== undefined) {
      await refreshStatus(dollar)
      await drawHud(ctx)
      return
    }

    let loaded: Awaited<ReturnType<typeof loadGame>> | undefined
    try {
      loaded = await loadGame(dollar)
    } catch {
      loaded = undefined
    }

    if (loaded !== undefined && loaded.resumeOnStart) {
      await setWorld(dollar, loaded)
      await setUi(dollar, {
        ...initialUi(),
        isActive: true,
        tab: 'council',
        council: { isOpen: true, report: '', secretaryReport: '', isRunning: false },
      })
      await refreshStatus(dollar)
      ctx.ui.notify(`终末传奇：已载入 ${loaded.date.year} 年 ${loaded.date.month} 月的存档`, 'info')
    }
    await drawHud(ctx)
  })

  // ---------------------------------------------------------------- prompt

  pi.on('before_agent_start', async (event, ctx) => {
    currentCtx = ctx
    const current = await activeWorld(createDollar({ pi, ctx, invalidate: invalidateHud }))
    if (current === undefined) return undefined
    const options = event.systemPromptOptions
    if (options !== undefined && options.sections !== undefined) {
      options.sections['terminal-legend-world'] = narratorPrompt(current.world)
    }
    return undefined
  })

  // ---------------------------------------------------------------- command

  pi.registerCommand('v3', {
    description: '终末传奇：维多利亚式大战略模拟（new / next / run / panel / status / save）',
    handler: async (args, ctx) => {
      currentCtx = ctx
      const dollar = createDollar({ pi, ctx, invalidate: invalidateHud })
      const parts = args.trim().split(/\s+/).filter(part => part !== '')
      const sub = (parts[0] ?? 'status').toLowerCase()

      if (sub === 'run') {
        const months = Math.max(1, Math.min(24, Math.floor(Number(parts[1] ?? 1))))
        driveRemaining = months
        await drawHud(ctx)
        pi.sendUserMessage(
          `【托管】开始连续推进 ${months} 个月。每月：先 v3_status 看局势，再用 v3_action / v3_policy / v3_diplomacy 处理最要紧的一件事，然后 v3_advance 推进一月。全部完成后回报结果。`,
        )
        return `托管开始：连续推进 ${months} 个月。`
      }

      if (sub === 'stop') {
        driveRemaining = 0
        await drawHud(ctx)
        return '托管已停止。'
      }

      const result = await runV3Command(dollar, { args } as never, ctx.model?.id ?? 'session')
      await drawHud(ctx)
      return result.text
    },
  })

  // ---------------------------------------------------------------- drive loop

  pi.on('agent_settled', async (_event, ctx) => {
    currentCtx = ctx
    if (driveRemaining <= 0) return
    const current = await activeWorld(createDollar({ pi, ctx, invalidate: invalidateHud }))
    if (current === undefined) {
      driveRemaining = 0
      return
    }
    driveRemaining -= 1
    await drawHud(ctx)
    if (driveRemaining <= 0) {
      pi.sendMessage(
        { customType: 'terminal-legend:drive', content: '【托管】本月已推进完毕，托管结束。', display: true },
        { deliverAs: 'nextTurn' },
      )
      return
    }
    pi.sendUserMessage(
      `【托管】继续推进下一月（剩余 ${driveRemaining} 个月）：先 v3_status，处理最要紧的一件事，再 v3_advance。`,
    )
  })
}