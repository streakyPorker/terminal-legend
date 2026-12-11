/**
 * Tech panel — the pi twin of `view/panels/tech.tsx`.
 *
 * The branch columns stay stacked: pi lines are clipped, never wrapped, so
 * three side-by-side columns would shear every effect line. Stacking keeps
 * Claude's document order — the general era line, then industry / admin /
 * military — so the read order is unchanged.
 *
 * The name column is measured from the tree instead of hard-coding Claude's
 * `padEnd(name, 10)`: two node names are wider than ten cells, and `pad` never
 * truncates, so a fixed width would push those rows out of alignment.
 */

import type { Country, TechNodeDef, WorldState } from '../../../types'
import {
  BUILDINGS,
  GOODS,
  TECH_NODES,
  canResearchNode,
  techNode,
  techNodeName,
  techTier,
} from '../../../engine/data'
import { techDiffusionBonus, techSpillRate } from '../../../engine/tech'
import { MODIFIER_STAT_NAMES } from '../../../engine/modifiers'
import { bar, fmtNumber, fmtPercent } from '../../../view/format'
import type { Kit, Palette } from '../kit'
import { visibleWidth } from '../width'

const BRANCH_LABELS: Record<TechNodeDef['branch'], string> = {
  general: '通用时代线',
  industry: '工业',
  admin: '行政',
  military: '军事',
}

/** Claude's `era`/`cost` column widths, kept so the status stays a column. */
const ERA_COLUMNS = 5
const COST_COLUMNS = 6

/** Wide enough for `跨分支溢出`, the longest label in the summary block. */
const LABEL_COLUMNS = 10

/** A node's effects as one line: permanent modifiers and one-time stocks. */
function effectText(node: TechNodeDef): string {
  const text = node.effects
    .map(effect => {
      switch (effect.kind) {
        case 'modifier':
          return `${MODIFIER_STAT_NAMES[effect.stat]}${effect.value >= 0 ? '+' : ''}${effect.value}${effect.stack === 'flat' ? '' : '%'}`
        case 'immediate':
          return Object.entries(effect)
            .filter(([key, value]) => key !== 'kind' && typeof value === 'number')
            .map(([key, value]) => `${key}${(value as number) >= 0 ? '+' : ''}${value}`)
            .join(' ')
        case 'unlockTier':
          return `解锁${BUILDINGS[effect.building].name}等级${effect.tier}`
        case 'unlockBuilding':
          return `解锁新建筑：${BUILDINGS[effect.building].name}`
        case 'unlockLaw':
          return `解锁法案：${effect.law}`
        case 'demandShift':
          return `${GOODS[effect.good].name}需求 ${effect.percent >= 0 ? '+' : ''}${effect.percent}%`
      }
    })
    .join('，')
  return text === '' ? '无额外效果' : text
}

function prereqText(node: TechNodeDef): string {
  const parts: string[] = []
  if (node.prerequisites.length > 0) parts.push(node.prerequisites.map(techNodeName).join('＋'))
  if (node.requiresAnyBranch !== undefined) {
    parts.push(`任一分支 ${node.requiresAnyBranch} 项`)
  }
  return parts.length > 0 ? `前置：${parts.join('，')}` : '前置：无'
}

function statusOf(
  player: Country,
  node: TechNodeDef,
): { text: string; color: keyof Palette | undefined } {
  const tech = player.tech
  if (tech.unlocked.includes(node.id)) return { text: '已解锁', color: 'good' }
  if (tech.researching === node.id) return { text: '进行中', color: 'warn' }
  if (canResearchNode(tech, node)) return { text: '可研究', color: 'info' }
  return { text: '锁定', color: undefined }
}

/** Claude's four-row `NodeCard`: identity, progress, effects, prerequisites. */
function nodeLines(kit: Kit, player: Country, node: TechNodeDef, nameColumns: number): string[] {
  const status = statusOf(player, node)
  const progress = player.tech.nodes[node.id] ?? 0
  const paint = (text: string): string =>
    status.color === undefined ? text : kit.palette[status.color](text)
  const identity = [
    kit.pad(paint(node.name), nameColumns),
    kit.pad(kit.palette.dim(`时代${node.era}`), ERA_COLUMNS),
    kit.pad(kit.palette.dim(`${node.cost}点`), COST_COLUMNS),
    paint(status.text),
  ].join(' ')
  return [
    identity,
    `${kit.palette.info(bar(progress, 1, 10))} ${kit.palette.dim(fmtPercent(progress))}`,
    kit.palette.dim(effectText(node)),
    kit.palette.dim(prereqText(node)),
  ]
}

export function renderTech(world: WorldState, kit: Kit): string[] {
  const player = world.countries[world.playerId]
  if (player === undefined) return [kit.palette.dim('无进行中的游戏。')]

  const tech = player.tech
  const current = techNode(tech.researching)
  const progress = current === undefined ? 0 : tech.points / current.cost
  const nameColumns = Math.max(...TECH_NODES.map(node => visibleWidth(node.name)))

  const lines: string[] = [
    kit.heading('科技', `时代 ${tech.era}/4 · 已解锁 ${tech.unlocked.length}/${TECH_NODES.length}`),
    `${kit.palette.dim(kit.pad('当前研究', LABEL_COLUMNS))} ${kit.palette.info(bar(progress, 1, 20))} ${
      current === undefined ? '待选' : current.name
    } ${fmtNumber(tech.points)} / ${current === undefined ? '—' : fmtNumber(current.cost)}`,
    kit.stat('月产出', `${fmtNumber(tech.pointsPerMonth)} 点`, undefined, LABEL_COLUMNS),
    kit.stat('跨分支溢出', fmtPercent(techSpillRate(player)), undefined, LABEL_COLUMNS),
    kit.stat(
      '国际扩散',
      `+${fmtPercent(techDiffusionBonus(world, player))}`,
      undefined,
      LABEL_COLUMNS,
    ),
    kit.stat('科技层级', techTier(tech).toFixed(2), undefined, LABEL_COLUMNS),
    kit.palette.dim('面板只读；研究请在对话中下令（v3_action research）。'),
  ]

  for (const branch of ['general', 'industry', 'admin', 'military'] as const) {
    lines.push(kit.blank(), kit.heading(BRANCH_LABELS[branch]))
    for (const node of TECH_NODES.filter(one => one.branch === branch)) {
      lines.push(...nodeLines(kit, player, node, nameColumns))
    }
  }

  return lines.map(line => kit.fit(line))
}