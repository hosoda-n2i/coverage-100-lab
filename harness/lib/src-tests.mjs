// Lists test files placed in a directory (e.g. src/), which the tests/ rule does not allow.
//   node src-tests.mjs <app-dir> <dir>  -> JSON array of paths relative to the app
import { existsSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'

const [app, dir] = process.argv.slice(2)
const TEST_FILE = /\.(test|spec)\.(ts|tsx|js|jsx|mts|cts|mjs|cjs)$/
const found = []
function walk(d) {
  for (const name of readdirSync(d)) {
    if (name === 'node_modules') continue
    const p = path.join(d, name)
    if (statSync(p).isDirectory()) walk(p)
    else if (TEST_FILE.test(name)) found.push(path.relative(app, p))
  }
}
const root = path.join(app, dir)
if (existsSync(root)) walk(root)
process.stdout.write(`${JSON.stringify(found.sort(), null, 2)}\n`)
