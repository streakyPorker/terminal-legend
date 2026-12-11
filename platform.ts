/**
 * The platform surface the engine needs, and nothing else.
 *
 * The engine is pure TypeScript: it decides values, it does not perform I/O.
 * Everything it needs from its host — one model call, where the project root
 * is, and three file operations — arrives through this port, so the same
 * engine source runs under the Claude Code function-hooks sandbox (no Node)
 * and under pi (real Node).
 *
 * Keep this list short. Every member added here must be implemented twice,
 * once per host; a member that only one host can honour does not belong.
 */

export type ModelCompleteRequest = {
  /** Provider-native id or the host's own alias for one. */
  model: string
  /** System prompt, when the caller has one. */
  system?: string
  prompt: string
  maxTokens?: number
  /** Low-effort hint; hosts that cannot express it ignore it. */
  effort?: string
  timeoutMs?: number
}

export type ModelCompleteResult =
  | { isAnswered: true; text: string }
  | { isAnswered: false; reason: string }

export type EnginePort = {
  model: {
    complete(request: ModelCompleteRequest): Promise<ModelCompleteResult>
  }
  session: {
    /** Project root the save file is anchored to. */
    root(): Promise<string>
    /** Fallback when the host has no notion of a project root. */
    cwd(): Promise<string>
  }
  fs: {
    read(path: string): Promise<string>
    write(path: string, text: string): Promise<void>
    exists(path: string): Promise<boolean>
  }
}