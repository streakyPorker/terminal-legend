/**
 * Test harness for the pi layer.
 *
 * The repo has no package.json and the Claude suite runs inside Claude's own
 * sandbox (`claude plugin test`), so the pi side gets its own tiny runner:
 * every `*.test.ts` here exports a list of cases, and `run.mjs` executes them
 * through jiti. No dependencies, no build step.
 */

import { newWorld } from '../../engine/sim'
import { stripAnsi, visibleWidth } from '../render/width'
import type { WorldState } from '../../types'

export type TestCase = {
  name: string
  fn: () => void | Promise<void>
}

/** A deterministic world to render against. */
export function makeWorld(seed = 18360101, country = 'QING'): WorldState {
  const world = newWorld(seed, country)
  world.createdAt = seed
  return world
}

export { stripAnsi }

export function fail(message: string): never {
  throw new Error(message)
}

export function assert(condition: unknown, message: string): asserts condition {
  if (!condition) fail(message)
}

export function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    fail(`${message}: expected ${String(expected)}, got ${String(actual)}`)
  }
}

export function assertIncludes(haystack: string, needle: string, message: string): void {
  if (!haystack.includes(needle)) {
    fail(`${message}: ${JSON.stringify(needle)} not found in ${JSON.stringify(haystack.slice(0, 200))}`)
  }
}

/** No rendered line may exceed the width it was rendered for. */
export function assertWithinWidth(lines: readonly string[], width: number, label: string): void {
  lines.forEach((line, index) => {
    const columns = visibleWidth(line)
    if (columns > width) {
      fail(
        `${label}: line ${index} is ${columns} columns, wider than ${width}: ${JSON.stringify(stripAnsi(line))}`,
      )
    }
  })
}

/** Panels must not emit NaN or undefined into the screen. */
export function assertNoNaN(lines: readonly string[], label: string): void {
  lines.forEach((line, index) => {
    const clean = stripAnsi(line)
    if (clean.includes('NaN') || clean.includes('undefined') || clean.includes('Infinity')) {
      fail(`${label}: line ${index} leaks a non-number: ${JSON.stringify(clean)}`)
    }
  })
}