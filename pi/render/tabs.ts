/**
 * Tab registry for the pi panel host.
 *
 * Each entry renders one tab to lines. A tab that has not been ported yet
 * renders a placeholder rather than throwing, so the panel stays usable while
 * the port is in progress and a missing file is impossible to load.
 */

import type { CouncilState, TabId, WorldState } from '../../types'
import type { Kit } from './kit'
import { renderOverview } from './panels/overview'
import { renderCouncil } from './panels/council'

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

const renderers: Partial<Record<TabId, TabRenderer>> = {
  council: (world, kit, context) => renderCouncil(world, kit, { council: context.council }),
  overview: (world, kit) => renderOverview(world, kit),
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

/** Used by the host to know which tabs are real. */
export function isPorted(tab: TabId): boolean {
  return renderers[tab] !== undefined
}