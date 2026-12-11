/**
 * Overview panel — the pi twin of `view/panels/overview.tsx`.
 *
 * Same numbers, same labels, same order: a player moving between hosts should
 * read the same screen. Only the layout mechanics differ (lines instead of
 * Ink elements), and the side-by-side split collapses below 74 columns because
 * pi hands the panel whatever width the terminal has.
 */

import type { WorldState } from '../../../types'
import { GOODS, GOOD_IDS, techNodeName } from '../../../engine/data'
import { fiscalLedger } from '../../../engine/fiscal'
import {
  bar,
  countryTag,
  fmtDate,
  fmtGdp,
  fmtMoney,
  fmtNumber,
  fmtPercent,
  fmtSigned,
  legitimacyColor,
  logKindMark,
  moodLabel,
  radicalColor,
  relationColor,
  shortLeader,
  sparkline,
  trend,
} from '../../../view/format'
import { fromName } from '../../palette'
import type { Kit } from '../../kit'
import { visibleWidth } from '../../width'

export function renderOverview(world: WorldState, kit: Kit): string[] {
  const player = world.countries[world.playerId]
  if (player === undefined) return [kit.palette.dim('无进行中的游戏。')]

  const econ = player.econ
  const atWar = world.wars.some(
    war => war.attackers.includes(player.id) || war.defenders.includes(player.id),
  )
  const ledger = fiscalLedger(player, { atWar, tick: world.tick })
  const surplus = ledger.net
  const sideBySide = kit.width >= 74

  const left: string[] = [
    kit.heading('经济'),
    kit.stat(
      '国库净资产',
      `${fmtMoney(econ.treasury)} (${fmtSigned(surplus)}金/月)`,
      surplus >= 0 ? 'good' : 'bad',
    ),
    kit.stat('收支', `收 ${fmtMoney(ledger.income.total)} · 支 ${fmtMoney(ledger.expense.total)}`),
    kit.stat(
      ledger.debt > 0 ? '国债' : '主权基金',
      `${fmtMoney(ledger.debt > 0 ? ledger.debt : ledger.fund)} · 月息 ${(
        (ledger.debt > 0 ? ledger.debtRate : ledger.fundRate) * 100
      ).toFixed(2)}%`,
      ledger.debt > econ.gdp ? 'bad' : ledger.debt > 0 ? 'warn' : 'good',
    ),
    kit.stat('GDP', `${fmtGdp(econ.gdp)} ${sparkline(econ.history.gdp, 12)} ${trend(econ.history.gdp)}`),
    kit.stat(
      'GDP构成',
      `${fmtNumber(econ.gdpComponents.c)} 消费 + ${fmtNumber(econ.gdpComponents.i)} 投资 + ${fmtNumber(
        econ.gdpComponents.g,
      )} 政府（金/月）`,
    ),
    kit.stat(
      '私人资本',
      `${fmtNumber(econ.privateCapital)} 金 · 投资信心 ${econ.investmentConfidence >= 0 ? '+' : ''}${Math.round(
        econ.investmentConfidence,
      )} 点`,
    ),
    kit.stat(
      '税基税率',
      `土地 ${econ.taxes.land}% · 企业 ${econ.taxes.profit}% · 消费 ${econ.taxes.consumption}%  进口关税 ${
        econ.tariff
      }% / 出口关税 ${econ.exportTariff ?? econ.tariff}%`,
    ),
    kit.stat(
      '物价',
      GOOD_IDS.slice(0, 5)
        .map(id => `${GOODS[id].name}${econ.prices[id]!.toFixed(1)}`)
        .join(' '),
    ),
    kit.meter('生活水平', player.pops.sol, 100, 'info'),
    kit.meter('合法性', player.government.legitimacy, 100, fromName(kit.palette, legitimacyColor(player.government.legitimacy))),
    kit.meter('激进', player.pops.radicals, 100, fromName(kit.palette, radicalColor(player.pops.radicals))),
  ]

  const right: string[] = [
    kit.heading('社会与军力'),
    kit.stat('人口', `${fmtNumber(player.pops.total)} 万`),
    kit.stat('识字率', fmtPercent(player.pops.literacy)),
    kit.stat('陆军', `${fmtNumber(player.military.army)} 万  士气 ${Math.round(player.military.morale)}`),
    kit.stat('海军', `${fmtNumber(player.military.navy)} 艘  人力 ${fmtNumber(player.military.manpower)}`),
    kit.stat('科技', `时代 ${player.tech.era} · 已解锁 ${player.tech.unlocked.length} 项`),
    kit.stat(
      '研究',
      `${player.tech.researching === '' ? '待选' : techNodeName(player.tech.researching)} (${fmtNumber(
        player.tech.pointsPerMonth,
      )}/月)`,
    ),
    kit.stat('威望', String(Math.round(player.diplo.prestige))),
    kit.stat(
      '战争',
      world.wars.length === 0 ? '无' : world.wars.map(war => war.name).join('，'),
      world.wars.length > 0 ? 'bad' : undefined,
    ),
  ]

  const lines: string[] = []
  if (sideBySide) {
    const rows = Math.max(left.length, right.length)
    const leftWidth = Math.max(...left.map(line => visibleWidth(line)), 34)
    for (let index = 0; index < rows; index++) {
      lines.push(kit.fit(`${kit.pad(left[index] ?? '', leftWidth)}    ${right[index] ?? ''}`))
    }
  } else {
    lines.push(...left, ...right)
  }

  lines.push('', kit.heading('列强关系', '（对玩家）'))
  const majors = Object.values(world.countries)
    .filter(country => country.isMajor && !country.isPlayer)
    .map(country => ({ country, value: Math.round(player.diplo.relations[country.id] ?? 0) }))
    .sort((a, b) => b.value - a.value)

  for (const row of majors) {
    const color = fromName(kit.palette, relationColor(row.value))
    const shape = bar(row.value + 100, 200, 10)
    lines.push(
      kit.fit(
        kit.pad(countryTag(row.country), 12) +
          kit.pad(color === undefined ? shape : kit.palette[color](shape), 11) +
          kit.pad(`${row.value >= 0 ? '+' : ''}${row.value}`, 5) +
          kit.palette.dim(`${shortLeader(row.country)} · ${moodLabel(row.country.leader.mood)}`),
      ),
    )
  }

  lines.push('', kit.heading('最新动态'))
  for (const entry of world.log.slice(-5)) {
    lines.push(
      kit.fit(kit.palette.dim(`${fmtDate(entry.date)} ${logKindMark(entry.kind)} ${entry.text}`)),
    )
  }

  const pending = world.events.filter(event => event.countryId === player.id && !event.isResolved)
  if (pending.length > 0) {
    lines.push(
      '',
      kit.fit(
        kit.palette.warn(
          `待决事件：${pending.map(event => event.title).join('、')}（/v3 events 查看）`,
        ),
      ),
    )
  }

  return lines.map(line => kit.fit(line))
}