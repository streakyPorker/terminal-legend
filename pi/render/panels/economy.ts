/**
 * Economy panel — the pi twin of `view/panels/economy.tsx`.
 *
 * Same labels, same numbers, same order as the Claude panel; only the layout
 * differs (finished lines instead of Ink boxes and rows).
 *
 * The embedded `ConstructionPanel` is *not* reproduced here. It is a panel of
 * its own, and the only part of it that the economy pane mounted is the
 * interactive queue (cancel / reorder buttons), which has no pi counterpart —
 * a pi panel is a list of plain lines. It lives in `./construction`.
 */

import type { BuildingId, Economy, WorldState } from '../../../types'
import { BUILDINGS, BUILDING_IDS, RESOURCE_IDS, RESOURCE_NAMES, SPENDING } from '../../../engine/data'
import { fiscalLedger } from '../../../engine/fiscal'
import {
  bar,
  fmtGdp,
  fmtMoney,
  fmtNumber,
  fmtPercent,
  fmtPop,
  fmtSigned,
  padEnd,
  sparkline,
  tierName,
} from '../../../view/format'
import type { Kit, Palette } from '../../kit'
import { fromName } from '../../palette'

export type TierShare = { tier: number; count: number; total: number; percent: number }

/**
 * The per-tier seat distribution for one building class (plan 0015 §S1/§S6).
 * `econ.buildingTiers[id]` is the single source; entries that only carry the
 * seat count fall back to tier I, mirroring `engine/data/tiers.ts`.
 */
export function tierShares(econ: Economy, id: BuildingId): TierShare[] {
  const counts = econ.buildingTiers?.[id] ?? [econ.buildings[id] ?? 0]
  const total = counts.reduce((sum, count) => sum + count, 0)
  if (total <= 0) return []
  return counts
    .map((count, index) => ({
      tier: index + 1,
      count,
      total,
      percent: Math.round((count / total) * 100),
    }))
    .filter(share => share.count > 0)
}

const TIER_COLORS = ['cyan', 'yellow', 'green', 'magenta', 'blue']

export function renderEconomy(world: WorldState, kit: Kit): string[] {
  const player = world.countries[world.playerId]
  if (player === undefined) return [kit.palette.dim('无进行中的游戏。')]

  const econ = player.econ
  const atWar = world.wars.some(
    war => war.attackers.includes(player.id) || war.defenders.includes(player.id),
  )
  const ledger = fiscalLedger(player, { atWar, tick: world.tick })
  const components = econ.gdpComponents
  const lines: string[] = []

  const dim = (text: string): string => kit.palette.dim(text)
  const push = (line: string): void => {
    lines.push(kit.fit(line))
  }

  /**
   * One `label · bar · value` row: the label is clipped to its column, the bar
   * is padded *after* colouring (padding a painted string by `.length` would
   * count the escape bytes), then one gap column before the number.
   */
  const barRow = (
    label: string,
    labelWidth: number,
    value: number,
    max: number,
    barCells: number,
    color: keyof Palette,
  ): string =>
    `${kit.pad(padEnd(label, labelWidth), labelWidth + 1)}${kit.pad(
      kit.palette[color](bar(value, Math.max(1, max), barCells)),
      barCells + 2,
    )}${value.toFixed(1)}`

  push(kit.heading('支出法 GDP', `${fmtNumber(econ.gdp)} 金/月（基期价）`))
  push(
    dim(
      `消费 ${fmtNumber(components.c)} · 投资 ${fmtNumber(components.i)} · 政府 ${fmtNumber(
        components.g,
      )} · 净出口 ${fmtNumber(components.nx)}`,
    ),
  )
  push(
    dim(
      `工资总额 ${fmtNumber(econ.wages)}（劳动份额 ${fmtPercent(econ.laborShare)}） · 利润 ${fmtNumber(
        econ.profits,
      )} · 私人资本 ${fmtNumber(econ.privateCapital)} · 投资信心 ${
        econ.investmentConfidence >= 0 ? '+' : ''
      }${Math.round(econ.investmentConfidence)} 点`,
    ),
  )
  push(
    dim(
      `私人闲置利润 ${fmtNumber(econ.idleProfits)} · 下月转为奢侈品消费 ${fmtNumber(
        econ.idlePurchases,
      )} · 上月建设实付 国有 ${fmtNumber(econ.lastStateConstructionSpend)} / 私人 ${fmtNumber(
        econ.lastPrivateConstructionSpend,
      )}`,
    ),
  )
  push(
    dim(
      `劳动需求 ${fmtPop(econ.laborDemand)} · 劳动力 ${fmtPop(econ.laborForce)} · 原始利用率 ${fmtPercent(
        econ.laborRawUtilization,
        1,
      )}（有效下限 ${fmtPercent(econ.laborUtilization)}） · 失业 ${econ.unemployment.toFixed(1)}%`,
    ),
  )
  push(
    dim(
      `资源禀赋：${RESOURCE_IDS.map(id => `${RESOURCE_NAMES[id]} ${econ.resources[id]}`).join(' · ')}`,
    ),
  )

  lines.push('')
  push(kit.heading('建筑与基础设施', '各级座数占比；明细见 v3_inspect buildings'))
  for (const id of BUILDING_IDS) {
    const shares = tierShares(econ, id)
    if (shares.length === 0) continue
    const blocks = shares.map(share => {
      const color = fromName(kit.palette, TIER_COLORS[share.tier - 1] ?? 'cyan')
      const shape = bar(share.count, share.total, 8)
      return `${color === undefined ? shape : kit.palette[color](shape)} ${dim(
        `${tierName(share.tier)} 级 ${share.percent}%`,
      )}`
    })
    // The name column is 8 cells, not the Claude pane's 7: 海军营地 / 奢侈品厂 /
    // 基础设施 all need 8, and clipping them to 7 makes two different building
    // classes read the same.
    push(`${kit.pad(padEnd(BUILDINGS[id].name, 8), 9)}${blocks.join(' ')}`)
  }
  push(
    dim(
      `基础设施 ${Math.round(econ.transportInfrastructure)}/100 · 行政能力 ${Math.round(
        econ.administrativeCapacity,
      )} · 市场接入 ${fmtPercent(econ.marketAccess)} · 失业 ${econ.unemployment.toFixed(1)}%`,
    ),
  )

  lines.push('')
  push(kit.heading('官僚效能', `行动预算 ${player.bureaucracy.actionBudget} 项/月`))
  const bureauBar = bar(player.bureaucracy.score, player.bureaucracy.ceiling, 14)
  push(
    `${kit.pad(padEnd('效能', 8), 9)}${kit.pad(kit.palette.info(bureauBar), 16)}${Math.round(
      player.bureaucracy.score,
    )} / ${Math.round(player.bureaucracy.ceiling)}`,
  )
  push(
    dim(
      `资金效率 ${fmtPercent(player.bureaucracy.fundEfficiency)} · 延迟概率 ${fmtPercent(
        player.bureaucracy.delayChance,
      )} · 信息失真 ${fmtPercent(player.bureaucracy.infoDistortion)}`,
    ),
  )

  lines.push('')
  push(
    kit.heading(
      '国库收支',
      `本月结算 · 收入 ${fmtMoney(ledger.income.total)} · 支出 ${fmtMoney(
        ledger.expense.total,
      )} · 净 ${fmtSigned(ledger.net)}`,
    ),
  )
  push(dim('财政收入'))
  const incomeSources: [string, number][] = [
    ['土地税', ledger.income.taxBases.land],
    ['企业税', ledger.income.taxBases.profit],
    ['消费税', ledger.income.taxBases.consumption],
    ['关税', ledger.income.taxBases.tariff],
    ['基建', ledger.income.ports],
    ['基金收益', ledger.income.sovereignIncome],
    ['赔款/转移', ledger.income.reparations],
    ['其他（建造力出租）', ledger.income.other],
  ]
  for (const [name, value] of incomeSources) {
    push(barRow(name, 10, value, ledger.income.total, 10, 'good'))
  }
  push(
    `收入合计 ${kit.palette.good(fmtMoney(ledger.income.total))}${dim(
      `　税入（四税基） ${fmtMoney(ledger.income.taxes)}　GDP 是产出不作税基`,
    )}`,
  )

  push(dim('财政支出'))
  const expenseSources: [string, number][] = [
    ['陆军', ledger.expense.army],
    ['海军', ledger.expense.navy],
    ['行政', ledger.expense.administration],
    ['教育', ledger.expense.education],
    ['福利', ledger.expense.welfare],
    ['债息', ledger.expense.debtInterest],
    ['市场损耗', ledger.expense.marketLoss],
    ['设施维护', ledger.expense.upkeep],
    ['赔款/转移', ledger.expense.reparations],
    ['国有建设', ledger.expense.construction],
    ['建设补贴', ledger.expense.constructionSubsidy],
  ]
  for (const [name, value] of expenseSources) {
    push(barRow(name, 10, value, ledger.expense.total, 10, 'bad'))
  }
  push(
    `支出合计 ${kit.palette.bad(fmtMoney(ledger.expense.total))}${dim(
      `　${ledger.debt > 0 ? `国债 ${fmtMoney(ledger.debt)}` : `主权基金 ${fmtMoney(ledger.fund)}`}`,
    )}`,
  )
  push(
    `国库净额 ${kit.palette[ledger.net >= 0 ? 'good' : 'bad'](
      `${fmtSigned(ledger.net)} 金/月`,
    )}${dim(
      `　国债月息 ${fmtPercent(ledger.debtRate, 2)} · 基金月息 ${fmtPercent(ledger.fundRate, 2)}`,
    )}`,
  )
  push(
    dim(
      `私人部门贸易逆差 ${fmtMoney(ledger.tradeGap)}（由私人资本/私人外债 ${fmtMoney(
        ledger.privateDebt,
      )} 承担，不影响国库）；净资产实际变动 ${fmtSigned(ledger.net)} 金/月`,
    ),
  )
  push(
    dim(
      `GDP ${fmtGdp(
        ledger.gdp,
      )} 是产出（基期价），不是国库收支；国库只经手四税基税入、基建、基金收益与赔款/转移。`,
    ),
  )

  // Indemnities come before transfers, as in the Claude panel; a schedule that
  // does not touch the player is somebody else's money and stays off the pane.
  const schedules = [
    ...world.indemnities.map(schedule => ({ schedule, kind: '赔款' as const })),
    ...(world.transfers ?? []).map(schedule => ({ schedule, kind: '转移' as const })),
  ].filter(({ schedule }) => schedule.from === player.id || schedule.to === player.id)
  for (const { schedule, kind } of schedules) {
    const paying = schedule.from === player.id
    const otherId = paying ? schedule.to : schedule.from
    const other = world.countries[otherId]?.name ?? otherId
    const label = 'label' in schedule ? `｜${schedule.label}` : ''
    push(
      dim(
        `${kind}${paying ? '支出' : '收入'}：${paying ? '付给' : '收自'}${other} 每月 ${fmtMoney(
          schedule.monthlyAmount,
        )}，剩余 ${schedule.monthsLeft} 月（余 ${fmtMoney(schedule.remaining)}）${label}`,
      ),
    )
  }

  lines.push('')
  push(kit.heading('支出编制', '政策投入（每月上限，不等于本月实付）'))
  for (const [key, value] of Object.entries(econ.spending)) {
    push(barRow(SPENDING[key as keyof typeof SPENDING].name, 8, value, 10, 8, 'info'))
  }
  push(dim(`GDP ${sparkline(econ.history.gdp, 20)}｜国库 ${sparkline(econ.history.treasury, 20)}`))
  push(
    dim(
      `生活 ${sparkline(econ.history.sol, 20)}｜合法性 ${sparkline(
        econ.history.legitimacy,
        20,
      )}｜激进 ${sparkline(econ.history.radicals, 20)}`,
    ),
  )

  return lines.map(line => kit.fit(line))
}