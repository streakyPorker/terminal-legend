/**
 * Diplomacy panel — the pi twin of `view/panels/diplomacy.tsx`.
 *
 * Sections keep the source order: relations, trade dependence, embargoes, the
 * trade-tension log, situations, leaders, wars. Ink reflowed long tails with
 * `wrap="wrap"`; a pi line cannot reflow, so `fit` clips them at the panel edge
 * instead. Column widths carry the source's `columnGap={1}` gutters, keeping
 * every row aligned at the same offsets.
 *
 * `partnerTotals` and the situation card live in `view/panels/shared.tsx`; the
 * pi layer has no shared panel module yet, so the two pieces this panel needs
 * are reproduced here verbatim rather than imported from the Ink layer.
 */

import type { Country, WorldState } from '../../../types'
import { GOODS, WAR_GOAL_NAMES } from '../../../engine/data'
import {
  situationStateText,
  situationStanceName,
  situationTitleOf,
  stanceSummary,
} from '../../../engine/situations'
import {
  bar,
  countryTag,
  fmtNumber,
  fmtPercent,
  fmtSigned,
  moodLabel,
  relationColor,
  shortLeader,
} from '../../../view/format'
import { fromName } from '../../palette'
import type { Kit } from '../../kit'

/** Bilateral trade total per partner, biggest first; ties fall back to the id. */
function partnerTotals(player: Country): { id: string; total: number }[] {
  const merged = new Map<string, number>()
  const add = (id: string, value: number): void => {
    merged.set(id, (merged.get(id) ?? 0) + value)
  }
  for (const flow of player.trade.imports) add(flow.from, flow.value)
  for (const flow of player.trade.exports) add(flow.to, flow.value)
  return Array.from(merged.entries())
    .map(([id, total]) => ({ id, total }))
    .sort((a, b) => b.total - a.total || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}

export function renderDiplomacy(world: WorldState, kit: Kit): string[] {
  const player = world.countries[world.playerId]
  if (player === undefined) return [kit.palette.dim('无进行中的游戏。')]

  const paint = (name: string, text: string): string => {
    const color = fromName(kit.palette, name)
    return color === undefined ? text : kit.palette[color](text)
  }

  const others = Object.values(world.countries)
    .filter(country => country.id !== player.id)
    .map(country => ({ country, value: Math.round(player.diplo.relations[country.id] ?? 0) }))
    .sort((a, b) => b.value - a.value)

  const lines: string[] = [
    kit.heading(
      '外交关系',
      `威望 ${Math.round(player.diplo.prestige)} · 恶名 ${Math.round(player.diplo.infamy)}`,
    ),
  ]

  for (const row of others) {
    const war = world.wars.find(
      one =>
        (one.attackers.includes(player.id) && one.defenders.includes(row.country.id)) ||
        (one.defenders.includes(player.id) && one.attackers.includes(row.country.id)),
    )
    const marks = [
      war === undefined ? '' : '战',
      player.diplo.alliances.includes(row.country.id) ? '盟' : '',
      player.diplo.rivals.includes(row.country.id) ? '敌' : '',
    ]
      .filter(mark => mark !== '')
      .join('')
    const shown = `${row.value >= 0 ? '+' : ''}${row.value}`
    lines.push(
      kit.fit(
        kit.columns(
          [
            countryTag(row.country),
            paint(relationColor(row.value), bar(row.value + 100, 200, 10)),
            paint(relationColor(row.value), shown),
            paint(marks === '战' ? 'red' : 'yellow', marks),
            kit.palette.dim(`${shortLeader(row.country)} · ${moodLabel(row.country.leader.mood)}`),
          ],
          // tag 12, bar 11, sign 5, marks 3 — each plus one gutter column.
          [13, 12, 6, 4],
        ),
      ),
    )
  }

  lines.push('', kit.heading('贸易依赖', 'Top-6 · 双边贸易额 · 伙伴依赖度'))
  const partners = partnerTotals(player).slice(0, 6)
  if (partners.length === 0) lines.push(kit.palette.dim('本月暂无贸易往来。'))
  for (const row of partners) {
    const partner = world.countries[row.id]
    const partnerTrade =
      partner === undefined ? 0 : partner.trade.exportValue + partner.trade.importValue
    const dependency = partnerTrade > 0 ? fmtPercent(row.total / partnerTrade) : '—'
    lines.push(
      kit.fit(
        kit.columns(
          [
            partner === undefined ? row.id : countryTag(partner),
            `往来 ${fmtNumber(row.total)}`,
            kit.palette.dim(`依赖 ${kit.pad(dependency, 6)}`),
          ],
          // tag 12, trade 11 — each plus one gutter column.
          [13, 12],
        ),
      ),
    )
  }

  lines.push('', kit.heading('禁运列表', '玩家施加 · 范围 · 剩余'))
  if (player.embargoes.length === 0) lines.push(kit.palette.dim('无禁运。'))
  for (const embargo of player.embargoes) {
    const target = world.countries[embargo.target]
    const scope =
      embargo.goods === 'all' ? '全部商品' : embargo.goods.map(good => GOODS[good].name).join('、')
    const duration = embargo.months === undefined ? '永久' : `剩 ${embargo.months} 月`
    lines.push(
      kit.fit(
        kit.columns(
          [
            target === undefined ? embargo.target : countryTag(target),
            scope,
            kit.palette.dim(duration),
          ],
          // tag 12, scope 22 — each plus one gutter column.
          [13, 23],
        ),
      ),
    )
  }

  lines.push('', kit.heading('贸易张力记录', '近 5 条 · 最新在前'))
  if (world.tradeTensions.length === 0) lines.push(kit.palette.dim('暂无贸易张力。'))
  for (const tension of world.tradeTensions.slice(-5).reverse()) {
    const from = world.countries[tension.from]
    const partner = world.countries[tension.partner]
    lines.push(
      kit.fit(
        kit.columns(
          [
            from === undefined ? tension.from : countryTag(from),
            kit.palette.dim('→'),
            partner === undefined ? tension.partner : countryTag(partner),
            GOODS[tension.good].name,
            paint(relationColor(tension.relationDelta), fmtSigned(tension.relationDelta)),
            kit.palette.dim(tension.reason),
          ],
          // from 10, arrow 1, partner 10, good 6, delta 6 — plus gutters.
          [11, 2, 11, 7, 7],
        ),
      ),
    )
  }

  if (world.situations.length > 0) {
    lines.push('', kit.heading('局势', '提案 · 倒计时 · 结果 · 来源'))
    for (const situation of world.situations) {
      lines.push(kit.fit(`${situationTitleOf(situation)} · ${situationStateText(situation)}`))
      if (!situation.resolved) {
        for (const id of situation.countries) {
          const proposal = situation.proposals.find(one => one.countryId === id)
          const label =
            proposal === undefined
              ? '待定'
              : `${situationStanceName(proposal.stance)}${
                  proposal.narrative === '' ? '' : `：${proposal.narrative}`
                }`
          lines.push(kit.fit(kit.palette.dim(`- ${id} ${label}`)))
        }
      }
      lines.push(
        kit.fit(kit.palette.dim(`${stanceSummary(situation)} · 来源 situation:${situation.id}`)),
      )
    }
  }

  lines.push('', kit.heading('领袖与议程'))
  for (const row of others) {
    if (row.country.isMajor) {
      lines.push(kit.fit(`${countryTag(row.country)} · ${row.country.leader.persona}`))
    }
  }

  lines.push('', kit.heading('战争'))
  if (world.wars.length === 0) lines.push(kit.palette.dim('世界暂时和平。'))
  for (const war of world.wars) {
    lines.push(
      kit.fit(
        kit.palette.bad(`${war.name} · 第 ${war.months} 月 · 目标${WAR_GOAL_NAMES[war.goal]}`),
      ),
    )
    lines.push(
      kit.fit(
        kit.palette.dim(
          `${war.attackers.join(',')} vs ${war.defenders.join(',')} · ${war.lastEvent}`,
        ),
      ),
    )
    lines.push(
      kit.fit(
        kit.columns(
          [
            kit.palette.dim('战争分数'),
            paint(war.warScore >= 0 ? 'red' : 'cyan', bar(war.warScore + 100, 200, 16)),
            String(Math.round(war.warScore)),
          ],
          // label 8, bar 17 — each plus one gutter column.
          [9, 18],
        ),
      ),
    )
  }

  return lines.map(line => kit.fit(line))
}