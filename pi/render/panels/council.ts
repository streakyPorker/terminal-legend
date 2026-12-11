/**
 * Council panel — the pi twin of `view/panels/council.tsx`.
 *
 * Read-only by design: Claude's version draws `Button` elements and reports
 * presses through per-element callbacks. pi has no such element tree, so the
 * same actions are listed as keys and handled once in the panel host. Nothing
 * the panel *shows* changes because of that.
 */

import type { CouncilState, WorldState } from '../../../types'
import { MODIFIER_STAT_NAMES, describeModifier } from '../../../engine/modifiers'
import {
  situationStanceName,
  situationStateText,
  situationTitleOf,
  stanceSummary,
} from '../../../engine/situations'
import { bar, fmtPercent } from '../../../view/format'
import type { Kit } from '../../kit'

const DELEGATION_MONTHS = [1, 3, 6, 12]

export type CouncilRenderOptions = {
  council: CouncilState
}

export function renderCouncil(
  world: WorldState,
  kit: Kit,
  options: CouncilRenderOptions,
): string[] {
  const player = world.countries[world.playerId]
  if (player === undefined) return [kit.palette.dim('无进行中的游戏。')]

  const council = options.council
  const delegation = world.secretary.delegation
  const bureaucracy = player.bureaucracy
  const lines: string[] = []

  const status = council.isOpen ? '· 待议' : '· 已批'
  const running = world.secretary.isRunning
    ? ' 秘书拟旨中…'
    : council.isRunning
      ? ' 托管推进中…'
      : ''
  lines.push(
    kit.fit(
      `${kit.heading('御前会议')} ${kit.palette[council.isOpen ? 'warn' : 'good'](status)}${kit.palette.dim(running)}`,
    ),
  )

  lines.push('', kit.heading('本月月报'))
  const report = council.report.split('\n').filter(line => line !== '')
  if (report.length === 0) {
    lines.push(kit.palette.dim('尚无月报。批准推进一月后生成。'))
  } else {
    for (const line of report) lines.push(kit.fit(line))
  }

  const pending = world.events.filter(event => event.countryId === player.id && !event.isResolved)
  lines.push('', kit.heading('待决事件', pending.length === 0 ? '（无）' : `${pending.length} 件`))
  if (pending.length === 0) {
    lines.push(kit.palette.dim('没有待你裁决的事件。'))
  } else {
    for (const event of pending) {
      lines.push(kit.fit(`${kit.palette.bold(event.title)} — ${event.text}`))
      event.options.forEach((option, index) => {
        lines.push(kit.fit(kit.palette.dim(`  ${index + 1}. ${option.label}`)))
      })
    }
    lines.push(kit.palette.dim('按键 e<事件序号> 后按选项序号裁决，或用 /v3 resolve。'))
  }

  if (world.situations.length > 0) {
    lines.push('', kit.heading('局势', '提案 · 倒计时 · 结果'))
    for (const situation of world.situations) {
      lines.push(
        kit.fit(`${situationTitleOf(situation)} · ${situationStateText(situation)}`),
      )
      if (!situation.resolved) {
        for (const countryId of situation.countries) {
          const proposal = situation.proposals.find(one => one.countryId === countryId)
          const label =
            proposal === undefined
              ? '待定'
              : `${situationStanceName(proposal.stance)}${
                  proposal.narrative === '' ? '' : `：${proposal.narrative}`
                }`
          lines.push(kit.fit(kit.palette.dim(`- ${countryId} ${label}`)))
        }
      }
      lines.push(kit.fit(kit.palette.dim(stanceSummary(situation))))
    }
  }

  lines.push(
    '',
    kit.heading('秘书报告', council.secretaryReport === '' ? '（尚未呈报）' : undefined),
  )
  if (council.secretaryReport === '') {
    lines.push(kit.palette.dim('秘书尚未呈报。按 s 召见秘书拟旨，或在对话里让秘书拟旨。'))
  } else {
    for (const line of council.secretaryReport.split('\n')) lines.push(kit.fit(line))
  }

  lines.push(
    '',
    kit.heading('官僚效能', `行动预算 ${bureaucracy.actionBudget} 项/月`),
    kit.fit(
      `${kit.pad('效能', 8)} ${kit.palette.info(kit.pad(bar(bureaucracy.score, bureaucracy.ceiling, 14), 15))}${Math.round(
        bureaucracy.score,
      )} / ${Math.round(bureaucracy.ceiling)}`,
    ),
    kit.fit(
      kit.palette.dim(
        `资金效率 ${fmtPercent(bureaucracy.fundEfficiency)} · 延迟 ${fmtPercent(
          bureaucracy.delayChance,
        )} · 失真 ${fmtPercent(bureaucracy.infoDistortion)}`,
      ),
    ),
  )

  lines.push(
    '',
    kit.heading('国策修正', player.modifiers.length === 0 ? '（无）' : `${player.modifiers.length} 项`),
  )
  if (player.modifiers.length === 0) {
    lines.push(kit.palette.dim('没有生效中的增益或减益。'))
  } else {
    for (const modifier of player.modifiers.slice(-12)) {
      lines.push(
        kit.fit(
          `${describeModifier(modifier)} ${kit.palette.dim(
            `· ${MODIFIER_STAT_NAMES[modifier.stat]} · ${modifier.source}`,
          )}`,
        ),
      )
    }
  }

  lines.push(
    '',
    kit.heading('委托', `托管 ${delegation.months} 月`),
    kit.fit(
      `内政委托：${delegation.internal ? '开' : '关'}   外交委托：${delegation.diplomacy ? '开' : '关'}`,
    ),
    kit.fit(
      `托管月数 ${DELEGATION_MONTHS.map(one =>
        one === delegation.months ? kit.palette.accent(`▸${one}`) : String(one),
      ).join('  ')}`,
    ),
    '',
    kit.palette.dim(
      'n 推进一月 · r 托管 · m 切换托管月数 · s 召见秘书 · d 内政委托 · g 外交委托 · q 关闭',
    ),
  )

  return lines.map(line => kit.fit(line))
}