import type { TestCase } from './harness'
import { assert, assertEqual } from './harness'
import { wrapText } from '../render/text'
import { visibleWidth } from '../render/width'

const cases: TestCase[] = [
  {
    name: 'keeps every line within the limit',
    fn: () => {
      const text = '列国舆论谓：清日交战，清舰既扼长崎，东征之师不可久悬，然沿海被兵州县亦有饥户。'
      for (const width of [8, 12, 20, 40]) {
        for (const line of wrapText(text, width)) {
          assert(
            visibleWidth(line) <= width,
            `line ${visibleWidth(line)} wide exceeds ${width}: ${JSON.stringify(line)}`,
          )
        }
      }
    },
  },
  {
    name: 'never splits an ASCII word',
    fn: () => {
      const lines = wrapText('call v3_action then wait', 12)
      for (const word of ['v3_action']) {
        assert(
          lines.some(line => line.includes(word)),
          `token ${word} was split across lines: ${JSON.stringify(lines)}`,
        )
      }
    },
  },
  {
    name: 'breaks CJK anywhere, since it has no word boundaries',
    fn: () => {
      const lines = wrapText('国库净资产', 4)
      // Five wide characters are ten columns; four columns per line means
      // 4 + 4 + 2, so three lines.
      assertEqual(lines.length, 3, 'ten columns at four per line')
      assert(lines.every(line => visibleWidth(line) <= 4), 'each line fits')
      assertEqual(lines.join(''), '国库净资产', 'nothing dropped')
    },
  },
  {
    name: 'preserves explicit paragraph breaks',
    fn: () => {
      const lines = wrapText('第一段\n第二段', 20)
      assertEqual(lines.length, 2, 'one line per paragraph')
      assertEqual(lines[0], '第一段', 'first paragraph intact')
      assertEqual(lines[1], '第二段', 'second paragraph intact')
    },
  },
  {
    name: 'hard-splits a token wider than the whole line',
    fn: () => {
      const lines = wrapText('supercalifragilistic', 6)
      assert(lines.length > 1, 'long token is broken')
      for (const line of lines) {
        assert(visibleWidth(line) <= 6, `chunk too wide: ${JSON.stringify(line)}`)
      }
      assertEqual(lines.join(''), 'supercalifragilistic', 'nothing dropped')
    },
  },
  {
    name: 'does not leave separator spaces at line edges',
    fn: () => {
      for (const line of wrapText('alpha beta gamma delta', 11)) {
        assert(!line.startsWith(' '), `leading space: ${JSON.stringify(line)}`)
        assert(!line.endsWith(' '), `trailing space: ${JSON.stringify(line)}`)
      }
    },
  },
  {
    name: 'returns one empty line for empty input',
    fn: () => {
      assertEqual(wrapText('', 10).length, 1, 'single empty line')
    },
  },
]

export default cases