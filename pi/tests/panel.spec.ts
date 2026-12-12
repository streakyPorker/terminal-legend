import type { TestCase } from './harness'
import { assert, assertEqual, assertIncludes, assertNoNaN, assertWithinWidth, makeWorld } from './harness'
import { initialUi } from '../../engine/data'
import { PanelComponent, type PanelActions } from '../render/panel'

type Recorder = PanelActions & { calls: string[] }

function recorder(): Recorder {
  const calls: string[] = []
  return {
    calls,
    advance: () => calls.push('advance'),
    run: () => calls.push('run'),
    secretary: () => calls.push('secretary'),
    cycleMonths: () => calls.push('cycleMonths'),
    toggleInternal: () => calls.push('toggleInternal'),
    toggleDiplomacy: () => calls.push('toggleDiplomacy'),
    save: () => calls.push('save'),
    close: () => calls.push('close'),
    selectTab: (tab) => calls.push(`selectTab:${tab}`),
  }
}

function makePanel(
  width = 80,
  tab: 'council' | 'overview' = 'council',
  rows = 40,
): {
  panel: PanelComponent
  actions: Recorder
  renders: () => number
} {
  const world = makeWorld()
  let renders = 0
  const actions = recorder()
  const panel = new PanelComponent(
    { requestRender: () => { renders += 1 }, rows: () => rows },
    { world, ui: { ...initialUi(), tab } },
    actions,
  )
  panel.render(width)
  return { panel, actions, renders: () => renders }
}

const cases: TestCase[] = [
  {
    name: 'draws a tab bar and the active tab body',
    fn: () => {
      const { panel } = makePanel()
      const lines = panel.render(80)
      const text = lines.join('\n')
      assertIncludes(text, '御前', 'council tab label')
      assertIncludes(text, '御前会议', 'council body')
      assertNoNaN(lines, 'panel')
    },
  },
  {
    name: 'fits every width it is given',
    fn: () => {
      const { panel } = makePanel()
      for (const width of [40, 60, 80, 120]) {
        assertWithinWidth(panel.render(width), width, `panel@${width}`)
      }
    },
  },
  {
    name: 'ignores keys it does not own',
    fn: () => {
      const { panel, actions } = makePanel()
      panel.handleInput('z')
      panel.handleInput('\x1b[1;5A')
      assertEqual(actions.calls.length, 0, 'no action fired')
    },
  },
  {
    name: 'maps game keys to actions',
    fn: () => {
      const { panel, actions } = makePanel()
      for (const key of ['n', 'r', 's', 'm', 'd', 'g', 'w']) panel.handleInput(key)
      assertEqual(
        actions.calls.join(','),
        'advance,run,secretary,cycleMonths,toggleInternal,toggleDiplomacy,save',
        'key order',
      )
      panel.handleInput('q')
      assert(actions.calls.includes('close'), 'q closes')
    },
  },
  {
    name: 'switches tabs by digit, tab key and arrows',
    fn: () => {
      const { panel, actions } = makePanel()
      panel.handleInput('2')
      panel.handleInput('\t')
      panel.handleInput('\x1b[D')
      assertEqual(
        actions.calls.join(','),
        'selectTab:overview,selectTab:rankings,selectTab:overview',
        'tab navigation',
      )
    },
  },
  {
    name: 'renders every tab within width and without leaking numbers',
    fn: () => {
      const { panel } = makePanel()
      const tabs = ['council', 'overview', 'rankings', 'market', 'economy', 'pops', 'diplomacy', 'military', 'tech', 'events', 'log']
      for (const tab of tabs) {
        panel.handleInput(String((tabs.indexOf(tab) + 1) % 10))
        for (const width of [40, 80, 120]) {
          const lines = panel.render(width)
          assertWithinWidth(lines, width, `panel:${tab}@${width}`)
          assertNoNaN(lines, `panel:${tab}@${width}`)
          const text = lines.join('\n')
          assert(
            !text.includes('尚未移植'),
            `tab ${tab} still renders the not-ported placeholder`,
          )
        }
      }
    },
  },
  {
    name: 'shows a notice line',
    fn: () => {
      const { panel } = makePanel()
      panel.notice('已保存')
      assertIncludes(panel.render(80).join('\n'), '已保存', 'notice visible')
    },
  },
  {
    name: 'pages a body taller than the terminal instead of clipping it',
    fn: () => {
      // The council tab carries the construction panel at its end, so it can be
      // taller than a short terminal. Scrolling is the only way to reach it.
      const { panel } = makePanel(80, 'council', 20)
      const top = panel.render(80)
      assert(top.length <= 20, `frame is ${top.length} rows, more than the terminal`)
      const topText = top.join('\n')
      panel.handleInput(' ')
      const paged = panel.render(80).join('\n')
      assert(paged !== topText, 'space pages the body')
    },
  },
  {
    name: 'scrolls by line and stops at the end',
    fn: () => {
      const { panel } = makePanel(80, 'council', 20)
      panel.render(80)
      for (let step = 0; step < 200; step++) panel.handleInput('\x1b[B')
      const lines = panel.render(80)
      assert(lines.length <= 20, 'frame stays within the terminal')
      // Scrolling past the end must clamp, not blank the body.
      assert(lines.join('\n').trim() !== '', 'body is still drawn')
      panel.handleInput('\x1b[A')
      assert(panel.render(80).length <= 20, 'scrolls back up')
    },
  },
]

export default cases