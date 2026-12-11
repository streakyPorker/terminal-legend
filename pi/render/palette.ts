/**
 * `view/format.ts` returns ANSI colour *names* (`green`, `red`, `yellow`,
 * `cyan`, `white`) because the Claude panel layer hands them to Ink's `color`
 * prop. pi's kit paints through a palette, so the names are mapped here once
 * instead of at every call site.
 */

import type { Palette } from './kit'

export function fromName(palette: Palette, name: string | undefined): keyof Palette | undefined {
  switch (name) {
    case 'green':
      return 'good'
    case 'red':
      return 'bad'
    case 'yellow':
      return 'warn'
    case 'cyan':
    case 'blue':
    case 'magenta':
      return 'info'
    default:
      // `white` and an absent colour both mean "no styling".
      return undefined
  }
}