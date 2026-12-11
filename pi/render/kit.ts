/**
 * The panel kit for pi.
 *
 * Claude's panels draw with Ink elements (`Box`, `Text`, `Button`) resolved
 * from the host surface; pi's components return lines. Rather than emulate
 * Ink, this kit offers the handful of layout primitives the panels actually
 * use — a heading, a label/value row, a meter, a table, a rule — each of
 * which returns finished lines already clipped to the panel width.
 *
 * Width is measured with `visibleWidth`, never `String.length`: CJK names
 * ("大清", "东瀛水师") occupy two columns each and a length-based pad would
 * shear every box.
 */

import { padStartTo, padTo, truncateToWidth, visibleWidth } from './width'

/** Semantic colours; the host supplies a theme-backed implementation. */
export type Palette = {
  dim(text: string): string
  bold(text: string): string
  accent(text: string): string
  good(text: string): string
  warn(text: string): string
  bad(text: string): string
  info(text: string): string
}

export const plainPalette: Palette = {
  dim: (text) => text,
  bold: (text) => text,
  accent: (text) => text,
  good: (text) => text,
  warn: (text) => text,
  bad: (text) => text,
  info: (text) => text,
}

export type Kit = {
  width: number
  palette: Palette
  /** Clip a finished line to the panel width. */
  fit(line: string): string
  blank(): string
  rule(character?: string): string
  heading(text: string, hint?: string): string
  /** `label` padded to `labelWidth` columns, then the value. */
  stat(label: string, value: string, color?: keyof Palette, labelWidth?: number): string
  meter(label: string, value: number, max: number, color?: keyof Palette, cells?: number): string
  /** Right-pad to a column count, CJK-safe. */
  pad(text: string, columns: number): string
  /** Left-pad to a column count, CJK-safe. */
  padStart(text: string, columns: number): string
  columns(row: readonly string[], widths: readonly number[]): string
  table(headers: readonly string[], rows: readonly (readonly string[])[], aligns?: ('l' | 'r')[]): string[]
}

const BLOCKS = [' ', '░', '▒', '▓', '█']

export function createKit(width: number, palette: Palette = plainPalette): Kit {
  const safeWidth = Math.max(20, width)

  const pad = (text: string, columns: number): string => padTo(text, columns)

  const padStart = (text: string, columns: number): string => padStartTo(text, columns)

  const colored = (color: keyof Palette | undefined, text: string): string =>
    color === undefined ? text : palette[color](text)

  const kit: Kit = {
    width: safeWidth,
    palette,

    fit: (line) => truncateToWidth(line, safeWidth),
    blank: () => '',
    rule: (character = '─') => palette.dim(character.repeat(safeWidth)),
    heading: (text, hint) =>
      palette.bold(text) + (hint === undefined ? '' : ` ${palette.dim(hint)}`),

    stat: (label, value, color, labelWidth = 8) =>
      `${palette.dim(pad(label, labelWidth))} ${colored(color, value)}`,

    meter: (label, value, max, color, cells = 12) => {
      const ratio = max <= 0 ? 0 : Math.max(0, Math.min(1, value / max))
      const filled = Math.round(ratio * cells)
      const body = '█'.repeat(filled) + '░'.repeat(Math.max(0, cells - filled))
      const shown = `${Math.round(value)}/${Math.round(max)}`
      return `${palette.dim(pad(label, 8))} ${colored(color, body)} ${shown}`
    },

    pad,
    padStart,

    columns: (row, widths) =>
      row
        .map((cell, index) => {
          const colWidth = widths[index] ?? visibleWidth(cell)
          return index === row.length - 1 ? cell : pad(cell, colWidth)
        })
        .join(''),

    table: (headers, rows, aligns) => {
      const columns = headers.length
      const widths: number[] = []
      for (let index = 0; index < columns; index++) {
        let widest = visibleWidth(headers[index] ?? '')
        for (const row of rows) {
          widest = Math.max(widest, visibleWidth(row[index] ?? ''))
        }
        widths.push(widest)
      }

      const renderRow = (row: readonly string[], paint: (text: string) => string): string =>
        kit.fit(
          row
            .map((cell, index) => {
              const colWidth = widths[index] ?? 0
              // The last column keeps its natural width so a long tail is
              // clipped by `fit` instead of being padded to nothing.
              if (index === row.length - 1) return paint(cell)
              return aligns?.[index] === 'r' ? padStart(paint(cell), colWidth) : pad(paint(cell), colWidth)
            })
            .join('  '),
        )

      return [renderRow(headers, palette.dim), ...rows.map((row) => renderRow(row, (text) => text))]
    },
  }

  return kit
}

/** `███░░░` — used where a number needs a shape rather than a value. */
export function blockBar(ratio: number, cells = 10): string {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(ratio) ? ratio : 0))
  const level = Math.round(clamped * 4)
  return BLOCKS[level]!.repeat(cells)
}