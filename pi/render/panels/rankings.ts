/**
 * Rankings panel — the pi twin of `view/panels/rankings.tsx`.
 *
 * Five tables, each sorted by its own key. The kit's `table` pads every cell
 * with `pad`/`padStart` against the measured column width, so CJK country tags
 * and right-aligned numbers line up under any font.
 *
 * Claude colours the player's tag with the country's own hex colour
 * (`player.color ?? 'cyan'`); the pi palette has semantic slots only, so the
 * highlight is `info`, the slot `cyan` maps to.
 */

import type { Country, WorldState } from '../../../types'
import { techTier } from '../../../engine/data'
import { nationalDebt } from '../../../engine/fiscal'
import { countryTag, fmtNumber, fmtPercent, fmtPop } from '../../../view/format'
import type { Kit } from '../kit'

type RankColumn = {
  label: string
  value: (country: Country) => string
}

export function renderRankings(world: WorldState, kit: Kit): string[] {
  const all = Object.values(world.countries)
  const majors = all.filter(country => country.isMajor)
  // A world with fewer than three majors ranks everyone; otherwise majors only.
  const countries = majors.length >= 3 ? majors : all
  const by = (key: (country: Country) => number): Country[] =>
    [...countries].sort((a, b) => key(b) - key(a))

  const table = (
    title: string,
    hint: string,
    rows: Country[],
    columns: RankColumn[],
  ): string[] => [
    kit.blank(),
    kit.heading(title, hint),
    ...kit.table(
      ['国家', ...columns.map(column => column.label)],
      rows.map(country => [
        country.isPlayer ? kit.palette.info(countryTag(country)) : countryTag(country),
        ...columns.map(column => column.value(country)),
      ]),
      ['l', ...columns.map((): 'r' => 'r')],
    ),
  ]

  const lines = [
    kit.heading('列强排名', `${countries.length} 国 · 各维度从高到低`),
    kit.palette.dim('高亮行为你扮演的国家。单位：金（净资产/GDP）、万（人口/陆军）、%（比率）。'),

    ...table('经济', '按 GDP 排序', by(country => country.econ.gdp), [
      { label: 'GDP(金/月)', value: country => fmtNumber(country.econ.gdp) },
      { label: '净资产(金)', value: country => fmtNumber(country.econ.treasury) },
      { label: '收入(金/月)', value: country => fmtNumber(country.econ.income) },
      { label: '国债(金)', value: country => fmtNumber(nationalDebt(country)) },
    ]),

    ...table('人口与社会', '按人口排序', by(country => country.pops.total), [
      { label: '人口', value: country => fmtPop(country.pops.total) },
      { label: '识字率', value: country => fmtPercent(country.pops.literacy) },
      { label: '生活水平', value: country => String(Math.round(country.pops.sol)) },
      { label: '失业', value: country => `${country.econ.unemployment.toFixed(1)}%` },
      { label: '激进', value: country => String(Math.round(country.pops.radicals)) },
    ]),

    ...table(
      '军事',
      '按陆军战力排序',
      by(country => country.military.army * country.military.quality),
      [
        { label: '陆军(万)', value: country => fmtNumber(country.military.army) },
        { label: '海军', value: country => fmtNumber(country.military.navy) },
        { label: '士气', value: country => String(Math.round(country.military.morale)) },
        {
          label: '陆军战力',
          value: country => fmtNumber(country.military.army * country.military.quality),
        },
      ],
    ),

    ...table('科技与行政', '按科技层级排序', by(country => techTier(country.tech)), [
      {
        label: '科技',
        value: country => `时代${country.tech.era}·${country.tech.unlocked.length}项`,
      },
      {
        label: '官僚效能',
        value: country =>
          `${Math.round(country.bureaucracy.score)}/${Math.round(country.bureaucracy.ceiling)}`,
      },
      { label: '合法性', value: country => String(Math.round(country.government.legitimacy)) },
      { label: '权威', value: country => String(Math.round(country.government.authority)) },
    ]),

    ...table('外交与威望', '按威望排序', by(country => country.diplo.prestige), [
      { label: '威望', value: country => String(Math.round(country.diplo.prestige)) },
      { label: '恶名', value: country => String(Math.round(country.diplo.infamy)) },
      { label: '盟友', value: country => String(country.diplo.alliances.length) },
      { label: '对手', value: country => String(country.diplo.rivals.length) },
      {
        label: '战争',
        value: country =>
          String(
            world.wars.filter(
              war => war.attackers.includes(country.id) || war.defenders.includes(country.id),
            ).length,
          ),
      },
    ]),
  ]

  return lines.map(line => kit.fit(line))
}