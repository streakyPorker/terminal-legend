/**
 * The Claude-shaped `$` object, implemented on top of pi.
 *
 * `hooks/` — the tools, the council, the commands, the narrator prompt — is
 * written against one host object named `$`, and every reference to it in
 * those files is a *type-only* import. Nothing in `hooks/` imports a value
 * from `claude-code`, so the whole layer runs unchanged under pi as long as
 * this file supplies the members it reaches for at run time:
 *
 *   $.state.get/set, $.model.complete, $.session.root/cwd/append,
 *   $.fs.read/write/exists, $.ui.status/log/open/invalidate
 *
 * Reusing `hooks/` rather than re-deriving it is deliberate: the tool
 * contracts and their validation are the part most likely to drift between
 * the two hosts, and a drift there would show up as a quiet numeric
 * difference months later.
 */

import { promises as fsp } from 'node:fs'
import { dirname } from 'node:path'
import type { ExtensionAPI, ExtensionContext } from '@earendil-works/pi-coding-agent'
import type { ModelCompleteRequest, ModelCompleteResult } from '../platform'

const STATUS_ID = 'terminal-legend'

/**
 * Plugin state, shared by every `$` this extension hands out.
 *
 * It lives at module scope on purpose: `createDollar` is called once per tool
 * call and once per event, and a per-call store would drop the world between
 * them (the game would look unstarted every time a tool ran).
 */
const store = new Map<string, unknown>()

type StateEntry = { plugin: string; key: string }

export type DollarHost = {
  pi: ExtensionAPI
  ctx: ExtensionContext
  /** Ask the HUD and any open panel to redraw. */
  invalidate(site?: string): void
}

/** pi's model, or the first usable one when a context has none selected. */
function pickModel(ctx: ExtensionContext): unknown {
  if (ctx.model !== undefined) return ctx.model
  const available = ctx.modelRegistry.getAvailable()
  return available[0]
}

function textOf(message: {
  content: readonly { type: string; text?: string }[]
}): string {
  return message.content
    .filter(part => part.type === 'text')
    .map(part => part.text ?? '')
    .join('')
}

export function createDollar(host: DollarHost): any {
  const { ctx, pi } = host
  const keyOf = (entry: StateEntry): string => `${entry.plugin}/${entry.key}`

  async function complete(request: ModelCompleteRequest): Promise<ModelCompleteResult> {
    const model = pickModel(ctx)
    if (model === undefined) return { isAnswered: false, reason: 'no model available' }

    // Follow the session's model (the agreed default). `request.model` names a
    // Claude alias (`haiku`) that has no meaning here, so it is ignored on
    // purpose rather than translated into a guess.
    const controller = new AbortController()
    const timer =
      request.timeoutMs !== undefined && request.timeoutMs > 0
        ? setTimeout(() => controller.abort(), request.timeoutMs)
        : undefined

    try {
      const message = await ctx.modelRegistry.complete(
        model as never,
        {
          ...(request.system !== undefined ? { systemPrompt: request.system } : {}),
          messages: [
            {
              role: 'user',
              content: [{ type: 'text', text: request.prompt }],
              timestamp: Date.now(),
            } as never,
          ],
        },
        {
          ...(request.maxTokens !== undefined ? { maxTokens: request.maxTokens } : {}),
          signal: controller.signal,
        } as never,
      )

      const text = textOf(message as never)
      if (text.trim() === '') {
        return { isAnswered: false, reason: controller.signal.aborted ? 'aborted' : 'no_reply' }
      }
      return { isAnswered: true, text }
    } catch (error) {
      return {
        isAnswered: false,
        reason: controller.signal.aborted ? 'aborted' : String(error),
      }
    } finally {
      if (timer !== undefined) clearTimeout(timer)
    }
  }

  return {
    state: {
      async get(entry: StateEntry) {
        return { value: store.get(keyOf(entry)) }
      },
      async set(entry: StateEntry, value: unknown) {
        store.set(keyOf(entry), value)
      },
    },

    model: { complete },

    session: {
      // The save is anchored to the project you are working in, exactly as on
      // the Claude side, so one game is playable from either host.
      async root() {
        return ctx.cwd
      },
      async cwd() {
        return ctx.cwd
      },
      async append(input: {
        message: { type: string; content: readonly { type: string; text?: string }[] }
      }) {
        const text = textOf(input.message)
        if (text === '') return
        pi.sendMessage(
          { customType: 'terminal-legend:note', content: text, display: true as never },
          { deliverAs: 'nextTurn' },
        )
      },
    },

    fs: {
      async read(path: string) {
        return fsp.readFile(path, 'utf8')
      },
      async write(path: string, text: string) {
        await fsp.mkdir(dirname(path), { recursive: true })
        await fsp.writeFile(path, text, 'utf8')
      },
      async exists(path: string) {
        try {
          await fsp.access(path)
          return true
        } catch {
          return false
        }
      },
    },

    ui: {
      status(text: string | undefined) {
        ctx.ui.setStatus(STATUS_ID, text)
      },
      log(text: string, options?: { to?: string }) {
        // `to: "debug"` lines are noise the player should not have to dismiss.
        if (options?.to === 'debug') return
        ctx.ui.notify(text, 'info')
      },
      /** Claude's transient toast; pi's notify is the same affordance. */
      toast(text: string) {
        ctx.ui.notify(text, 'info')
      },
      async open() {
        // The pi HUD is a widget that is always placed; there is no pane to
        // open, so report success and let the widget draw.
        return { isPlaced: true }
      },
      invalidate(site?: string) {
        host.invalidate(site)
      },
    },

    agent: {
      async spawn(): Promise<never> {
        throw new Error(
          'terminal-legend(pi): in-process subagents are unavailable; use /v3 run for the self-drive loop',
        )
      },
      async send(): Promise<never> {
        throw new Error('terminal-legend(pi): no subagent transport')
      },
      async wait(): Promise<never> {
        throw new Error('terminal-legend(pi): no subagent transport')
      },
    },

    clock: {
      /** `$.clock.after` — a cancellable timer, used to bound the secretary wait. */
      after(ms: number, fn: () => void) {
        const handle = setTimeout(fn, ms)
        return {
          cancel() {
            clearTimeout(handle)
          },
        }
      },
    },
  }
}