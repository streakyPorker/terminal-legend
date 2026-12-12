/**
 * Tab registry for the pi panel host.
 *
 * Each entry renders one tab to lines. A tab that has not been ported yet
 * renders a placeholder rather than throwing, so the panel stays usable while
 * the port is in progress and a missing renderer is impossible to load.
 */

import type { CouncilState, TabId, WorldState } from '../../types'
import type { Kit } from './kit'
import { renderCouncil } from './panels/council'
import { renderConstruction } from './panels/construction'
import { renderDiplomacy } from './panels/diplomacy'
import { renderEconomy } from './panels/economy'
import { renderEvents } from './panels/events'
import { renderLog } from './panels/log'
import { renderMarket } from './panels/market'
import { renderMilitary } from './panels/military'
import { renderOverview } from './panels/overview'
import { renderPops } from './panels/pops'
import { renderRankings } from './panels/rankings'
import { renderTech } from './panels/tech'

export type TabContext = {
  council: CouncilState
}

export type TabRenderer = (world: WorldState, kit: Kit, context: TabContext) => string[]

export const TAB_LABELS: [TabId, string][] = [
  ['council', '御前'],
  ['overview', '概览'],
  ['rankings', '排名'],
  ['market', '市场'],
  ['economy', '经济'],
  ['pops', '人口'],
  ['diplomacy', '外交'],
  ['military', '军事'],
  ['tech', '科技'],
  ['events', '事件'],
  ['log', '日志'],
]

const renderers: Record<TabId, TabRenderer> = {
  // Claude's CouncilPanel ends by embedding the construction panel, so the
  // council tab carries it here too. Without this the construction view would
  // exist but be unreachable from the panel.
  council: (world, kit, context) => [
    ...renderCouncil(world, kit, { council: context.council }),
    '',
    ...renderConstruction(world, kit),
  ],
  overview: (world, kit) => renderOverview(world, kit),
  rankings: (world, kit) => renderRankings(world, kit),
  market: (world, kit) => renderMarket(world, kit),
  economy: (world, kit) => renderEconomy(world, kit),
  pops: (world, kit) => renderPops(world, kit),
  diplomacy: (world, kit) => renderDiplomacy(world, kit),
  military: (world, kit) => renderMilitary(world, kit),
  tech: (world, kit) => renderTech(world, kit),
  events: (world, kit) => renderEvents(world, kit),
  log: (world, kit) => renderLog(world, kit),
}

export function renderTab(tab: TabId, world: WorldState, kit: Kit, context: TabContext): string[] {
  const renderer = renderers[tab]
  if (renderer === undefined) {
    return [
      kit.heading(TAB_LABELS.find(([id]) => id === tab)?.[1] ?? tab),
      '',
      kit.palette.dim('该面板尚未移植到 pi。'),
    ]
  }
  return renderer(world, kit, context)
}

/** True when every tab has a renderer; the host shows a notice otherwise. */
export function isPorted(tab: TabId): boolean {
  return renderers[tab] !== undefined
}