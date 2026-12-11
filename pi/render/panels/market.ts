/**
 * Market panel — the pi twin of `view/panels/market.tsx`.
 *
 * Same labels, same numbers, same order as the Claude panel; only the layout
 * differs. The goods table is the one place where width matters: it carries
 * ten fixed columns (65 cells), so a narrow pi pane drops the least actionable
 * ones instead of shearing the row — the same tactic `fitStatCells` uses in
 * `view/panels/construction.tsx` (PT-059). 满足 and 状态 are the verdict and are
 * never dropped.
 */

import type { Country, GoodId, WorldState } from '../../../types'
import { GOODS, GOOD_IDS, RESOURCE_NAMES } from '../../../engine/data'
import { effectiveSupplyFor, tradeFlows } from '../../../engine/inspect/shared'
import { inspectEconomy } from '../../../engine/sim'
import {
  bar,
  countryTag,
  fmtMoney,
  fmtNumber,
  fmtPercent,
  fmtSigned,
  padEnd,
  sparkline,
} from '../../../view/format'
import type { Kit, Palette } from '../../kit'

export type MarketRow = {
  id: GoodId
  /** This month's domestic price per unit. */
  price: number
  production: number
  imports: number
  exports: number
  /** 产出 + 进口 − 出口 — the same basis the price engine prices on. */
  supply: number
  demand: number
  /** Resource availability factor behind the price (1.00 = no shortage). */
  multiplier: number
  ratio: number
  state: '盈余' | '平衡' | '短缺'
}

/**
 * One row per good, judged on **effective supply**, not domestic output alone.
 * PT-057: the pane used `production / demand`, so coal and iron read 短缺 while
 * the imported cargo was already in port.
 */
export function marketRows(
  player: Country,
  snapshot: ReturnType<typeof inspectEconomy>,
): MarketRow[] {
  const flows = tradeFlows(player)
  const effective = effectiveSupplyFor(snapshot.production, player)
  return GOOD_IDS.map(id => {
    const production = snapshot.production[id]
    const demand = snapshot.demand[id]
    const imports = flows.imports[id]
    const exports = flows.exports[id]
    const supply = effective[id]
    const ratio = demand <= 0 ? 2 : supply / demand
    const state: MarketRow['state'] = ratio >= 1.15 ? '盈余' : ratio >= 0.9 ? '平衡' : '短缺'
    return {
      id,
      price: player.econ.prices[id],
      production,
      imports,
      exports,
      supply,
      demand,
      multiplier: snapshot.resources[id],
      ratio,
      state,
    }
  })
}

const stateColor = (row: MarketRow): keyof Palette =>
  row.state === '短缺' ? 'bad' : row.state === '盈余' ? 'good' : 'warn'

export type MarketColumn = {
  label: string
  width: number
  /** Removal order as the pane narrows; 0 is never dropped. */
  drop: number
  cell(row: MarketRow): string
  color?(row: MarketRow): keyof Palette
}

/** The Claude table's column order and widths. */
const COLUMNS: readonly MarketColumn[] = [
  { label: '商品', width: 6, drop: 0, cell: row => GOODS[row.id].name },
  { label: '价格', width: 5, drop: 2, cell: row => row.price.toFixed(1) },
  { label: '产出', width: 7, drop: 4, cell: row => fmtNumber(row.production) },
  { label: '进口', width: 6, drop: 3, cell: row => fmtNumber(row.imports) },
  { label: '出口', width: 6, drop: 3, cell: row => fmtNumber(row.exports) },
  { label: '总量', width: 7, drop: 5, cell: row => fmtNumber(row.supply) },
  { label: '需求', width: 6, drop: 6, cell: row => fmtNumber(row.demand) },
  { label: '乘数', width: 4, drop: 1, cell: row => row.multiplier.toFixed(2) },
  { label: '满足', width: 7, drop: 0, cell: row => `${Math.round(row.ratio * 100)}%`, color: stateColor },
  {
    label: '状态',
    width: 11,
    drop: 0,
    cell: row => `${row.state} ${bar(Math.min(row.ratio, 1.5), 1.5, 6)}`,
    color: stateColor,
  },
]

const DROP_ORDER = [1, 2, 3, 4, 5, 6] as const
const TRADE_WIDTHS = [12, 8, 8, 8] as const

const totalWidth = (columns: readonly MarketColumn[]): number =>
  columns.reduce((sum, column) => sum + column.width, 0)

function visibleColumns(width: number): readonly MarketColumn[] {
  let visible = COLUMNS
  for (const rank of DROP_ORDER) {
    if (totalWidth(visible) <= width) break
    visible = visible.filter(column => column.drop !== rank)
  }
  return visible
}

/**
 * `view/panels/shared.tsx` owns `partnerTotals`, but that module is Ink-coupled
 * (it returns JSX), so the pi layer rebuilds the seven lines instead of
 * importing the whole Claude panel surface.
 */
function partnerTotals(
  player: Country,
): { id: string; imports: number; exports: number; total: number }[] {
  const merged = new Map<string, { imports: number; exports: number }>()
  const add = (id: string, key: 'imports' | 'exports', value: number): void => {
    const entry = merged.get(id) ?? { imports: 0, exports: 0 }
    entry[key] += value
    merged.set(id, entry)
  }
  for (const flow of player.trade.imports) add(flow.from, 'imports', flow.value)
  for (const flow of player.trade.exports) add(flow.to, 'exports', flow.value)
  return Array.from(merged.entries())
    .map(([id, entry]) => ({
      id,
      imports: entry.imports,
      exports: entry.exports,
      total: entry.imports + entry.exports,
    }))
    .sort((a, b) => b.total - a.total || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}

export function renderMarket(world: WorldState, kit: Kit): string[] {
  const player = world.countries[world.playerId]
  if (player === undefined) return [kit.palette.dim('无进行中的游戏。')]

  const econ = player.econ
  const snapshot = inspectEconomy(player)
  const rows = marketRows(player, snapshot)
  const columns = visibleColumns(kit.width)
  const lines: string[] = []

  const dim = (text: string): string => kit.palette.dim(text)
  const push = (line: string): void => {
    lines.push(kit.fit(line))
  }

  /**
   * Every cell is clipped to its column first, then coloured: a number that
   * outgrew its column must not push the rest of the row right (PT-058), and
   * padding a painted cell would count the escape bytes.
   */
  const renderRow = (row: MarketRow): string =>
    columns
      .map(column => {
        const text = padEnd(column.cell(row), column.width)
        return column.color === undefined ? text : kit.palette[column.color(row)](text)
      })
      .join('')

  push(
    kit.heading(
      '商品市场',
      '总量 = 产出 + 进口 − 出口；满足 = 总量 ÷ 需求；状态按满足判定',
    ),
  )
  push(dim(columns.map(column => padEnd(column.label, column.width)).join('')))
  for (const row of rows) push(renderRow(row))

  lines.push('')
  push(kit.heading('对外贸易', 'Top-6 伙伴 · 进口/出口值 · NX · 鸦片依存'))
  push(
    dim(
      `出口 ${fmtMoney(player.trade.exportValue)} · 进口 ${fmtMoney(
        player.trade.importValue,
      )} · NX ${fmtSigned(player.trade.nx)}金 ${sparkline(player.trade.history.nx, 16)}`,
    ),
  )

  const partners = partnerTotals(player).slice(0, 6)
  if (partners.length === 0) {
    push(dim('本月暂无贸易往来。'))
  } else {
    push(
      dim(
        ['伙伴', '进口', '出口', '合计']
          .map((label, index) => padEnd(label, TRADE_WIDTHS[index] ?? 0))
          .join(''),
      ),
    )
    for (const partner of partners) {
      const country = world.countries[partner.id]
      push(
        [
          country === undefined ? partner.id : countryTag(country),
          fmtNumber(partner.imports),
          fmtNumber(partner.exports),
          fmtNumber(partner.total),
        ]
          .map((cell, index) => padEnd(cell, TRADE_WIDTHS[index] ?? 0))
          .join(''),
      )
    }
  }

  const playerRoutes = world.tradeRoutes
    .filter(route => route.from === player.id || route.to === player.id)
    .sort((a, b) => b.lastQty - a.lastQty || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .slice(0, 6)
  if (playerRoutes.length > 0) {
    push(dim('贸易路线（等级 · 上月运量 · 进口方单位利差）'))
    for (const route of playerRoutes) {
      push(
        dim(
          `${GOODS[route.good].name} ${route.from}→${route.to} · L${route.level} · ${fmtNumber(
            route.lastQty,
          )} · ${fmtSigned(route.lastMargin)}金`,
        ),
      )
    }
  }

  const opiumImports = player.trade.imports
    .filter(flow => flow.good === 'opium')
    .reduce((sum, flow) => sum + flow.quantity, 0)
  const opiumDemand = snapshot.demand.opium
  push(
    dim(
      `鸦片依存 进口 ${fmtNumber(opiumImports)} / 需求 ${fmtNumber(opiumDemand)}（${
        opiumDemand > 0 ? fmtPercent(opiumImports / opiumDemand) : '—'
      }）`,
    ),
  )
  push(
    dim(
      `关税收入（进+出） ${fmtMoney(econ.lastTariffRevenue)} · 贸易容量 ${fmtNumber(
        player.trade.capacity,
      )} · 贸易收支 ${fmtSigned(econ.lastTradeBalance)}金`,
    ),
  )

  const importedResources = (['coal', 'iron', 'timber'] as const).map(id => ({
    name: RESOURCE_NAMES[id],
    value: econ.resourceImports[id] ?? 0,
  }))
  push(
    dim(
      importedResources.some(entry => entry.value > 0)
        ? `资源进口 ${importedResources
            .map(entry => `${entry.name} ${fmtNumber(entry.value)}`)
            .join(' · ')}`
        : '本月无资源进口',
    ),
  )

  return lines.map(line => kit.fit(line))
}