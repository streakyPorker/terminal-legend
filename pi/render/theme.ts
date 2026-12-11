/**
 * Maps pi's active theme onto the panel palette.
 *
 * The panel layer must not know about pi's `Theme` type (it is also rendered
 * in tests, where no theme exists), so this is the only place that touches it.
 * Unknown tokens fall back to unstyled text rather than throwing: a theme that
 * renames a token should cost colour, not the panel.
 */

import type { Palette } from './kit'

export type ThemeLike = {
  fg(token: string, text: string): string
  style?(text: string, style: Record<string, unknown>): string
}

export function themePalette(theme: ThemeLike): Palette {
  const paint = (token: string, text: string): string => {
    try {
      return theme.fg(token, text)
    } catch {
      return text
    }
  }

  const bold = (text: string): string => {
    try {
      if (typeof theme.style === 'function') return theme.style(text, { bold: true })
      return `\x1b[1m${text}\x1b[22m`
    } catch {
      return text
    }
  }

  return {
    dim: (text) => paint('dim', text),
    bold,
    accent: (text) => paint('accent', text),
    good: (text) => paint('success', text),
    warn: (text) => paint('warning', text),
    bad: (text) => paint('error', text),
    info: (text) => paint('accent', text),
  }
}