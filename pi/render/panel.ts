/**
 * The interactive panel host for pi.
 *
 * pi components are synchronous: `render(width)` returns lines, `handleInput`
 * receives raw keystrokes. The world lives behind an async host object, so
 * the component follows a snapshot-and-reload model: whoever owns the game
 * hands in a fresh snapshot after every action, and the component only ever
 * draws what it was given. That keeps rendering free of I/O and keeps a slow
 * model call from freezing the screen.
 *
 * Claude's panel is laid out as an always-visible pane with Ink buttons. pi
 * has no pane reservation and an overlay takes the keyboard while it is up,
 * so the panel is opened on demand and every button becomes a key, listed in
 * the footer.
 */

import type { TabId, UiState, WorldState } from '../../types'
import { createKit, plainPalette, type Palette } from './kit'
import { TAB_LABELS, renderTab } from './tabs'

export type PanelSnapshot = {
  world: WorldState
  ui: UiState
}

export type PanelActions = {
  /** Approve one month (`n`). */
  advance(): void
  /** Start a delegated run (`r`). */
  run(): void
  /** Ask the secretary to draft a plan (`s`). */
  secretary(): void
  /** Cycle the delegation length (`m`). */
  cycleMonths(): void
  /** Toggle internal delegation (`d`). */
  toggleInternal(): void
  /** Toggle diplomacy delegation (`g`). */
  toggleDiplomacy(): void
  /** Persist the game (`w`). */
  save(): void
  /** Close the panel (`q`, Esc). */
  close(): void
  /** Switch tab, so the caller can persist the choice. */
  selectTab(tab: TabId): void
}

export type PanelHost = {
  requestRender(): void
  /** Rows the terminal has, so the body can be paged rather than clipped. */
  rows?(): number
}

const WIDE_KEYS = ['\t']
const SHIFT_TAB = '\x1b[Z'

/** Rows spent on the frame: tab bar, status, rule, a blank, footer and one spare. */
const CHROME_ROWS = 6
const MIN_BODY_ROWS = 8
const MAX_BODY_ROWS = 40

function keyDown(data: string): boolean {
  return data === '\x1b[B' || data === 'j'
}

function keyUp(data: string): boolean {
  return data === '\x1b[A' || data === 'k'
}

export class PanelComponent {
  private tab: TabId
  private snapshot: PanelSnapshot
  private width = 80
  private readonly host: PanelHost
  private readonly actions: PanelActions
  private readonly palette: Palette
  private cachedLines: string[] = []
  private cacheKey = ''
  private message = ''
  private scroll = 0
  private bodyRows = MIN_BODY_ROWS

  constructor(
    host: PanelHost,
    snapshot: PanelSnapshot,
    actions: PanelActions,
    palette: Palette = plainPalette,
  ) {
    this.host = host
    this.snapshot = snapshot
    this.actions = actions
    this.palette = palette
    this.tab = snapshot.ui.tab
  }

  /** Hand in a new world/ui snapshot; the next render uses it. */
  update(snapshot: PanelSnapshot): void {
    this.snapshot = snapshot
    this.cacheKey = ''
    this.host.requestRender()
  }

  /** Transient line under the body, e.g. the result of the last key. */
  notice(text: string): void {
    this.message = text
    this.cacheKey = ''
    this.host.requestRender()
  }

  invalidate(): void {
    this.cacheKey = ''
  }

  handleInput(data: string): void {
    if (data === 'q' || data === '\x1b') {
      this.actions.close()
      return
    }
    if (WIDE_KEYS.includes(data) || data === SHIFT_TAB) {
      const index = TAB_LABELS.findIndex(([id]) => id === this.tab)
      const step = data === SHIFT_TAB ? -1 : 1
      const next = TAB_LABELS[(index + step + TAB_LABELS.length) % TAB_LABELS.length]
      if (next !== undefined) this.select(next[0])
      return
    }
    if (data === '\x1b[C') {
      this.shiftTab(1)
      return
    }
    if (data === '\x1b[D') {
      this.shiftTab(-1)
      return
    }

    // Paging, then single lines. A panel taller than the terminal would
    // otherwise lose its tail — the council tab carries the construction panel
    // at its end, and that view has no other way in.
    if (data === ' ' || data === '\x1b[6~') {
      this.scrollBy(this.bodyRows - 2)
      return
    }
    if (data === 'b' || data === '\x1b[5~') {
      this.scrollBy(-(this.bodyRows - 2))
      return
    }
    if (keyDown(data)) {
      this.scrollBy(1)
      return
    }
    if (keyUp(data)) {
      this.scrollBy(-1)
      return
    }

    // 1..9 then 0 select the first ten tabs.
    if (/^[0-9]$/.test(data)) {
      const position = data === '0' ? 9 : Number(data) - 1
      const target = TAB_LABELS[position]
      if (target !== undefined) this.select(target[0])
      return
    }

    switch (data) {
      case 'n':
        this.actions.advance()
        return
      case 'r':
        this.actions.run()
        return
      case 's':
        this.actions.secretary()
        return
      case 'm':
        this.actions.cycleMonths()
        return
      case 'd':
        this.actions.toggleInternal()
        return
      case 'g':
        this.actions.toggleDiplomacy()
        return
      case 'w':
        this.actions.save()
        return
      default:
        return
    }
  }

  private select(tab: TabId): void {
    this.tab = tab
    this.cacheKey = ''
    this.actions.selectTab(tab)
    this.host.requestRender()
  }

  private scrollBy(delta: number): void {
    this.scrollTo(this.scroll + delta)
  }

  private scrollTo(position: number): void {
    const clamped = Math.max(0, position)
    if (clamped === this.scroll) return
    this.scroll = clamped
    this.cacheKey = ''
    this.host.requestRender()
  }

  private shiftTab(step: number): void {
    const index = TAB_LABELS.findIndex(([id]) => id === this.tab)
    const next = TAB_LABELS[(index + step + TAB_LABELS.length) % TAB_LABELS.length]
    if (next !== undefined) this.select(next[0])
  }

  render(width: number): string[] {
    this.width = width
    const kit = createKit(width, this.palette)
    const rows = this.host.rows?.() ?? 40
    this.bodyRows = Math.max(MIN_BODY_ROWS, Math.min(MAX_BODY_ROWS, rows - CHROME_ROWS))

    const key = `${width}|${this.tab}|${this.snapshot.world.tick}|${this.snapshot.world.date.year}.${this.snapshot.world.date.month}|${this.snapshot.ui.council.report.length}|${this.message}|${this.scroll}|${this.bodyRows}`
    if (key === this.cacheKey && this.cachedLines.length > 0) return this.cachedLines

    const lines: string[] = []

    // Tab bar: the active tab is bracketed so a monochrome terminal still
    // shows where you are.
    lines.push(
      kit.fit(
        TAB_LABELS.map(([id, label]) =>
          id === this.tab ? this.palette.accent(`[${label}]`) : this.palette.dim(label),
        ).join(' '),
      ),
    )
    lines.push(kit.rule())

    const status = this.snapshot.ui.council.isOpen ? '待议' : '已批'
    lines.push(
      kit.fit(
        kit.palette.dim(
          `${this.snapshot.world.date.year}.${String(this.snapshot.world.date.month).padStart(2, '0')} · ${status} · ${this.tab}`,
        ),
      ),
    )

    let body: string[] = []
    try {
      body = renderTab(this.tab, this.snapshot.world, kit, { council: this.snapshot.ui.council })
    } catch (error) {
      // A panel must never take the session down with it.
      body = [this.palette.dim(`面板渲染失败：${String(error)}`)]
    }

    // Keep the viewport full rather than showing empty space past the end.
    const maxScroll = Math.max(0, body.length - this.bodyRows)
    if (this.scroll > maxScroll) this.scroll = maxScroll
    const visible = body.slice(this.scroll, this.scroll + this.bodyRows)

    lines.push('', ...visible)

    if (this.message !== '') {
      lines.push(kit.fit(this.palette.accent(this.message)))
    }

    lines.push(kit.rule())
    const position =
      body.length > this.bodyRows
        ? ` ${this.scroll + 1}-${Math.min(body.length, this.scroll + this.bodyRows)}/${body.length}`
        : ''
    lines.push(
      kit.fit(
        kit.palette.dim(
          `Tab/←→ 切页 · 1-9 直达 · ↑↓/空格 滚动${position} · n 推进 · r 托管 · s 秘书 · m 月数 · d/g 委托 · w 存 · q 关`,
        ),
      ),
    )

    this.cachedLines = lines.map(line => kit.fit(line))
    this.cacheKey = key
    return this.cachedLines
  }
}