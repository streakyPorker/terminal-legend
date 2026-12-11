/**
 * Runs every `*.spec.ts` under pi/tests through jiti.
 *
 * The suffix is `.spec.ts`, not `.test.ts`: `claude plugin test .` runs every
 * `*.test.ts` it finds in the repo, and these cases do not import Claude's test
 * kit, so a `.test.ts` here is reported as a file that failed to load.
 *
 *   node pi/tests/run.mjs            # all tests
 *   node pi/tests/run.mjs width      # only files whose path contains "width"
 *
 * Exits 1 on the first failing case, printing which one and why.
 */

import { readdir } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const jitiPath = process.env.JITI_PATH
if (jitiPath === undefined || jitiPath === '') {
  console.error('JITI_PATH must point at jiti.mjs (it ships inside the pi package)')
  process.exit(2)
}

const { createJiti } = await import(jitiPath)
const jiti = createJiti(import.meta.url, { interopDefault: true })

const filter = process.argv[2]
const entries = await readdir(here, { withFileTypes: true })
const files = entries
  .filter(entry => entry.isFile() && entry.name.endsWith('.spec.ts'))
  .map(entry => entry.name)
  .filter(name => filter === undefined || name.includes(filter))
  .sort()

if (files.length === 0) {
  console.error('no test files matched')
  process.exit(2)
}

let passed = 0
let failed = 0

for (const file of files) {
  const module = await jiti.import(resolve(join(here, file)))
  const cases = module.default
  if (!Array.isArray(cases)) {
    console.error(`${file}: does not export a default array of cases`)
    failed += 1
    continue
  }
  for (const testCase of cases) {
    try {
      await testCase.fn()
      passed += 1
    } catch (error) {
      failed += 1
      console.error(`FAIL ${file} :: ${testCase.name}`)
      console.error(`     ${error instanceof Error ? error.message : String(error)}`)
    }
  }
}

console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed === 0 ? 0 : 1)