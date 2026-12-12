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
import { councilAction } from '../hooks/council'
import { createDollar } from './dollar'
import { registerDevTools } from './devtools'
import { PanelComponent, type PanelSnapshot } from './render/panel'
import { themePalette } from './render/theme'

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
  // Dev tools live in this module graph on purpose: a second `-e` entry gets
  // its own module instances and therefore its own plugin state.
  if (process.env.PI_LEGEND_DEV === '1') registerDevTools(pi)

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

  // Every tool is registered inactive. The declarations serialize to ~15k
  // characters (~8k tokens) and would otherwise sit in the system prompt of
  // every session, including ones that never touch the game. `/v3` activates
  // them for the session; `/v3 end` puts them away again.
  const gameToolNames = new Set<string>()
  let gameToolsActive = false

  const activateGameTools = (): void => {
    const wanted = new Set([...pi.getActiveTools(), ...gameToolNames])
    pi.setActiveTools([...wanted])
    gameToolsActive = true
  }

  const deactivateGameTools = (): void => {
    pi.setActiveTools(pi.getActiveTools().filter(name => !gameToolNames.has(name)))
    gameToolsActive = false
  }

  for (const spec of TOOL_SPECS) {
    const handler = HANDLERS[spec.name]
    if (handler === undefined) continue
    gameToolNames.add(spec.name)
    pi.registerTool({
      name: spec.name,
      label: spec.name,
      description: spec.description,
      // Off until `/v3` asks for them; see the note above.
      defaultActive: false,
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
    // The narrator prompt is worth a couple of thousand tokens on every turn.
    // It only earns that when the game is actually in play this session — a
    // save sitting on disk in a session you have not opened costs nothing.
    if (!gameToolsActive) return undefined
    const current = await activeWorld(createDollar({ pi, ctx, invalidate: invalidateHud }))
    if (current === undefined) return undefined
    const options = event.systemPromptOptions
    if (options !== undefined && options.sections !== undefined) {
      options.sections['terminal-legend-world'] = narratorPrompt(current.world)
    }
    return undefined
  })

  // ---------------------------------------------------------------- panel

  /** The world and ui the panel draws from, or undefined when no game is on. */
  async function snapshot(dollar: unknown): Promise<PanelSnapshot | undefined> {
    const current = await activeWorld(dollar as never)
    if (current === undefined) return undefined
    return { world: current.world, ui: current.ui }
  }

  /**
   * Opens the interactive panel as an overlay.
   *
   * An overlay owns the keyboard while it is up, so the panel is opened on
   * request and `q` hands input back; nothing is stolen from the editor while
   * you are playing through the conversation.
   */
  async function openPanel(ctx: ExtensionContext): Promise<string> {
    const dollar = createDollar({ pi, ctx, invalidate: invalidateHud })
    const initial = await snapshot(dollar)
    if (initial === undefined) return '还没有进行中的游戏。用 /v3 new 开一局。'

    await ctx.ui.custom<void>(
      (tui, theme, _keybindings, done) => {
        const component = new PanelComponent(
          {
            requestRender: () => tui.requestRender(),
            rows: () => tui.terminal?.rows ?? 40,
          },
          initial,
          {
            advance: () => {
              void (async () => {
                const text = await councilAction(dollar, 'approve', undefined, 'ui')
                const next = await snapshot(dollar)
                if (next !== undefined) component.update(next)
                component.notice(text.split('\n')[0] ?? '')
                void drawHud(ctx)
              })()
            },
            run: () => {
              done()
              driveRemaining = Math.max(1, initial.ui.council.isOpen ? 1 : 12)
              pi.sendUserMessage(
                `【托管】开始托管推进。每月先 v3_status，处理最要紧的一件事，再 v3_advance。`,
              )
            },
            secretary: () => {
              component.notice('pi 下没有子 agent 通道，秘书不可用；用 r 托管让本会话逐月推进。')
            },
            cycleMonths: () => {
              void (async () => {
                const months = [1, 3, 6, 12]
                const current = initial.world.secretary.delegation.months
                const index = months.indexOf(current)
                const next = months[(index + 1) % months.length] ?? 1
                await councilAction(dollar, 'months', next, 'ui')
                const fresh = await snapshot(dollar)
                if (fresh !== undefined) component.update(fresh)
                component.notice(`托管月数 ${next}`)
              })()
            },
            toggleInternal: () => {
              void (async () => {
                await councilAction(dollar, 'delegate-internal', undefined, 'ui')
                const next = await snapshot(dollar)
                if (next !== undefined) component.update(next)
              })()
            },
            toggleDiplomacy: () => {
              void (async () => {
                await councilAction(dollar, 'delegate-diplomacy', undefined, 'ui')
                const next = await snapshot(dollar)
                if (next !== undefined) component.update(next)
              })()
            },
            save: () => {
              void (async () => {
                const result = await runV3Command(dollar, { args: 'save' } as never, 'session')
                component.notice(result.text)
              })()
            },
            close: () => done(),
            selectTab: (tab) => {
              void patchUi(dollar, { tab })
            },
          },
          themePalette(theme as never),
        )
        return component
      },
      { overlay: true, overlayOptions: { width: '92%', maxHeight: '92%', anchor: 'center' } },
    )
    return ''
  }

  // ---------------------------------------------------------------- command

  pi.registerCommand('v3', {
    description: '终末传奇：维多利亚式大战略模拟（new / next / run / panel / status / save）',
    handler: async (args, ctx) => {
      currentCtx = ctx
      const dollar = createDollar({ pi, ctx, invalidate: invalidateHud })
      const parts = args.trim().split(/\s+/).filter(part => part !== '')
      const sub = (parts[0] ?? 'status').toLowerCase()

      // Asking for the game is what puts its tools in front of the model, so
      // the declarations only cost tokens in sessions where you asked to play.
      if (sub !== 'end' && sub !== 'help') activateGameTools()

      if (sub === 'panel' || sub === 'council') {
        return openPanel(ctx)
      }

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
      // `/v3 end` closes the game, so the tools go back to inactive.
      if (sub === 'end') deactivateGameTools()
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