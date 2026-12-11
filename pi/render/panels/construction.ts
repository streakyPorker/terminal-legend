/**
 * Construction panel — the pi twin of `view/panels/construction.tsx`.
 *
 * Read-only by design: the Claude panel carries 取消 / ↑ / ↓ / 置顶 `Button`s
 * per queue row, and the pi host drives interaction for its whole surface, so
 * this render emits the same labels, numbers and ordering without any control.
 * Ordering still happens in the dialogue (`v3_action build` / `v3_action upgrade`).
 *
 * Layout mechanics that differ, because pi draws lines rather than Ink boxes:
 *  - a queue row is two lines: the fixed columns (`#1`, label, progress bar),
 *    then the detail sentence wrapped under them. The detail is where the
 *    numbers live, so it must not be clipped away in a narrow pane;
 *  - the long dim paragraphs are wrapped instead of being clipped mid-sentence;
 *  - a heading hint that does not fit next to its title moves onto its own
 *    wrapped lines rather than losing its tail.
 */

import type { BuildingId, ConstructionProject, WorldState } from '../../../types'
import { BUILDINGS, BUILDING_IDS, INFRA_BUILDING_IDS } from '../../../engine/data'
import {
  CAPACITY_COST,
  CONSTRUCTION_COST_PER_POINT,
  CONSTRUCTION_RENT_PER_POINT,
  WORKLOAD_MULTIPLIER,
  constructionLoad,
  constructionSchedule,
  constructionTotalCost,
  projectKind,
  projectWorkload,
} from '../../../engine/sim'
import { applyModifiers } from '../../../engine/modifiers'
import { bar, fmtMoney, fmtNumber, padEnd, tierName } from '../../../view/format'
import { fromName } from '../../palette'
import type { Kit, Palette } from '../../kit'
import { graphemes, visibleWidth } from '../../width'

/**
 * Player-facing queue-row label: a new build reads `农场×2`, an upgrade reads
 * `钢铁厂 I→II ×12` from the project's `fromTier`/`toTier`.
 */
function projectLabel(project: ConstructionProject): string {
  const name = BUILDINGS[project.building].name
  if (projectKind(project) === 'upgrade') {
    return `${name} ${tierName((project.fromTier ?? 0) + 1)}→${tierName((project.toTier ?? 0) + 1)} ×${project.count}`
  }
  return `${name}×${project.count}`
}

/** Queue-row label column: fits `海军营地 III→IV ×12` without truncation. */
const QUEUE_LABEL_WIDTH = 20

type BuildingGroup = { label: string; ids: BuildingId[] }

/** One compact stat cell in a buildable-building row. */
type StatCell = { key: string; width: number; text: string; color?: string }

/**
 * Cells a roster row's fixed columns occupy: the 8-cell name, the gaps and the
 * tech-tier column. No buttons remain, so no button width is reserved.
 */
const STAT_ROW_RESERVED = 12

/**
 * Drops stat cells until the row fits `width` cells (PT-059). The row keeps
 * what fits, sacrificing the least useful columns first — 利 → 存 → 量, then
 * 造价 and 月耗 last, because those two are what a player compares.
 */
function fitStatCells(cells: StatCell[], width: number): StatCell[] {
  const priority = ['upkeep', 'cost', 'volume', 'stock', 'profit']
  let available = Math.max(0, width - STAT_ROW_RESERVED)
  const keep = new Set<string>()
  for (const key of priority) {
    const cell = cells.find(entry => entry.key === key)
    if (cell === undefined) continue
    // +1 for the gap that follows the cell.
    if (available >= cell.width + 1) {
      keep.add(key)
      available -= cell.width + 1
    }
  }
  return cells.filter(cell => keep.has(cell.key))
}

const BUILDING_GROUPS: BuildingGroup[] = [
  { label: '采掘', ids: ['farms', 'coalMines', 'ironMines', 'lumberMills'] },
  { label: '轻工', ids: ['textileMills', 'furnitureWorks', 'distilleries', 'luxuryWorks'] },
  { label: '重工', ids: ['machineryWorks', 'steelMills'] },
  { label: '服务', ids: ['schools', 'universities', 'offices'] },
  { label: '军事', ids: ['arsenals', 'barracks', 'forts', 'navalYards', 'navalBases'] },
  { label: '基建', ids: [...INFRA_BUILDING_IDS, 'workshops'] },
]

/** Groups the full roster so a new building type can never drop out of the list. */
function buildingGroups(): BuildingGroup[] {
  const grouped = new Set<BuildingId>(BUILDING_GROUPS.flatMap(group => group.ids))
  const rest = BUILDING_IDS.filter(id => !grouped.has(id))
  return rest.length > 0 ? [...BUILDING_GROUPS, { label: '其他', ids: rest }] : BUILDING_GROUPS
}

/**
 * Segments a paragraph so wrapping never splits a word: an ASCII run (a number,
 * `v3_action`) stays one chunk, while a wide character breaks on its own —
 * Chinese has no word boundaries, so it may wrap anywhere.
 */
function textChunks(paragraph: string): string[] {
  const chunks: string[] = []
  let word = ''
  for (const grapheme of graphemes(paragraph)) {
    if (/^[\x21-\x7e]+$/.test(grapheme)) {
      word += grapheme
      continue
    }
    if (word !== '') {
      chunks.push(word)
      word = ''
    }
    chunks.push(grapheme)
  }
  if (word !== '') chunks.push(word)
  return chunks
}

/**
 * Fills `width` columns from `textChunks`; a chunk wider than a whole line (a
 * long Latin token) is the only thing that gets hard-split. The panel returns
 * lines, so long prose has to be broken here rather than by the host.
 */
function wrapText(text: string, width: number): string[] {
  const limit = Math.max(1, width)
  const lines: string[] = []
  for (const paragraph of text.split('\n')) {
    let line = ''
    for (const chunk of textChunks(paragraph)) {
      // A wrapped line never starts with the separator space.
      if (chunk === ' ' && line === '') continue
      if (visibleWidth(line + chunk) <= limit) {
        line += chunk
        continue
      }
      if (line !== '') lines.push(line)
      line = ''
      for (let rest = chunk; rest !== ''; ) {
        let head = ''
        for (const grapheme of graphemes(rest)) {
          if (head !== '' && visibleWidth(head + grapheme) > limit) break
          head += grapheme
        }
        rest = rest.slice(head.length)
        if (rest === '') line = head
        else lines.push(head)
      }
    }
    lines.push(line)
  }
  return lines
}
export function renderConstruction(world: WorldState, kit: Kit): string[] {
  const player = world.countries[world.playerId]
  if (player === undefined) return [kit.fit(kit.palette.dim('无进行中的游戏。'))]

  const econ = player.econ
  // Both read through `econ.constructionQueue`, and normalize it first, so the
  // queue is read after them — the same order the Claude panel uses.
  const load = constructionLoad(player)
  const schedule = constructionSchedule(player)
  const queue = econ.constructionQueue
  const stateQueue = queue.filter(project => (project.owner ?? 'state') !== 'private')
  const privateQueue = queue.filter(project => (project.owner ?? 'state') === 'private')
  const goldPerPoint = applyModifiers(player, 'constructionCost', CONSTRUCTION_COST_PER_POINT)

  const lines: string[] = []

  // Painted by palette key rather than by passing `kit.palette.dim` around: a
  // theme-backed palette may implement its colours as methods.
  const pushParagraph = (text: string, color: keyof Palette): void => {
    for (const chunk of wrapText(text, kit.width)) lines.push(kit.palette[color](chunk))
  }

  /**
   * A hint that does not fit next to its title is wrapped onto its own dim lines
   * instead of being clipped by `fit`: at 40 columns the private-queue hint loses
   * the 不可取消 warning otherwise.
   */
  const pushHeading = (text: string, hint?: string): void => {
    if (hint === undefined || visibleWidth(`${text} ${hint}`) <= kit.width) {
      lines.push(kit.heading(text, hint))
      return
    }
    lines.push(kit.heading(text))
    pushParagraph(hint, 'dim')
  }

  pushHeading(
    '国有建造队列',
    stateQueue.length === 0
      ? '（空闲）'
      : `${stateQueue.length} 个项目 · 建造力 ${fmtNumber(load.capacity)}/月`,
  )

  pushParagraph(
    [
      `建造能力 ${fmtNumber(load.capacity)} 点/月`,
      `队列剩余工程量 ${fmtNumber(load.requested)}`,
      `已分配 ${fmtNumber(load.allocated)}`,
      `剩余 ${fmtNumber(load.remaining)}`,
      `每点造价 ${fmtNumber(goldPerPoint)} 金`,
    ].join(' · ') +
      (econ.lastConstructionRent > 0
        ? ` · 私人租用 +${fmtMoney(econ.lastConstructionRent)}`
        : ''),
    'dim',
  )
  pushParagraph(
    [
      '下单请在对话中下令（v3_action build / upgrade）',
      '私人项目可见、不可取消',
      `私人流转建造力 自有 ${fmtNumber(load.privateOwn)} · 租用国有 ${fmtNumber(load.privateRented)} · 市场 ${fmtNumber(load.privateMarket)} 点/月`,
      `租金 ${fmtMoney((load.privateRented + load.privateMarket) * CONSTRUCTION_RENT_PER_POINT)}`,
    ].join(' · '),
    'dim',
  )

  /** Fixed columns, then the detail wrapped and indented under them. */
  const pushRow = (
    owner: string,
    ownerColor: 'dim' | 'info',
    label: string,
    progress: number,
    detail: string,
  ): void => {
    lines.push(
      `${kit.palette[ownerColor](padEnd(owner, 4))} ${padEnd(label, QUEUE_LABEL_WIDTH)} ${kit.palette.info(
        bar(progress, 1, 8),
      )}`,
    )
    pushParagraph(detail, 'dim')
  }

  if (stateQueue.length === 0) {
    pushParagraph(
      '没有在建的国有项目。下单请在对话中下令（v3_action build / upgrade）；项目按队列顺序消耗建造点。',
      'dim',
    )
  } else {
    stateQueue.forEach((project, position) => {
      const workload = projectWorkload(project)
      pushRow(
        `#${position + 1}`,
        'dim',
        projectLabel(project),
        project.progress,
        [
          `剩余 ${fmtNumber(workload * (1 - project.progress))}/${fmtNumber(workload)} 点`,
          `进度 ${Math.round(project.progress * 100)}%`,
          `本月投入 ${fmtNumber(load.byProject[project.id] ?? 0)} 点`,
          `预计 ${schedule[project.id]?.turns ?? '—'} 回合`,
          `造价 ${constructionTotalCost(project, player).toFixed(1)} 金`,
        ].join(' · '),
      )
    })
  }

  lines.push('')
  pushHeading(
    '私人建造队列',
    privateQueue.length === 0
      ? '（无）'
      : `${privateQueue.length} 个项目 · 自有 ${fmtNumber(load.privateOwn)} 点/月 · 租用国有 ${fmtNumber(load.privateRented)} 点/月 · 不可取消`,
  )
  for (const project of privateQueue) {
    const workload = projectWorkload(project)
    const byProject = load.privateByProject[project.id]
    pushRow('私人', 'info', projectLabel(project), project.progress, [
      `剩余 ${fmtNumber(workload * (1 - project.progress))}/${fmtNumber(workload)} 点`,
      `进度 ${Math.round(project.progress * 100)}%`,
      `本月自有 ${fmtNumber(byProject?.own ?? 0)} / 租用 ${fmtNumber(byProject?.rented ?? 0)} 点`,
      `预计 ${schedule[project.id]?.turns ?? '—'} 回合`,
    ].join(' · '))
  }

  lines.push('')
  pushHeading('可建建筑', '只读清单；下单请在对话中下令（v3_action build / upgrade）')
  for (const group of buildingGroups()) {
    lines.push(kit.palette.dim(`— ${group.label} —`))
    for (const id of group.ids) {
      const capacity = CAPACITY_COST[id] ?? 1
      const singleWorkload = capacity * WORKLOAD_MULTIPLIER
      // Same modifier the capacity paragraph prints, so the roster cannot
      // disagree with the header about the price of a point.
      const singleCost = singleWorkload * goldPerPoint
      const profit = econ.buildingProfits[id]?.profitPerBuilding
      const tech = BUILDINGS[id].unlock?.techLevel
      const cells: StatCell[] = [
        { key: 'stock', width: 8, text: `存${fmtNumber(econ.buildings[id])}` },
        { key: 'volume', width: 8, text: `量${fmtNumber(singleWorkload)}点` },
        { key: 'upkeep', width: 9, text: `月耗${capacity}点` },
        { key: 'cost', width: 10, text: `造价${singleCost.toFixed(1)}金` },
        {
          key: 'profit',
          width: 8,
          text: profit === undefined ? '利—' : `利${profit.toFixed(2)}`,
          ...(profit === undefined ? {} : { color: profit >= 0 ? 'green' : 'red' }),
        },
      ]
      const painted = fitStatCells(cells, kit.width).map(cell => {
        const text = padEnd(cell.text, cell.width)
        const color = fromName(kit.palette, cell.color)
        return color === undefined ? kit.palette.dim(text) : kit.palette[color](text)
      })
      const tierText = tech === undefined ? '' : ` ${kit.palette.dim(padEnd(`层${tech}`, 3))}`
      lines.push(`${padEnd(BUILDINGS[id].name, 8)} ${painted.join(' ')}${tierText}`)
    }
  }

  return lines.map(line => kit.fit(line))
}