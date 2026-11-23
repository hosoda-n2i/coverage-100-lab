// Counts files and lines under the given directories.
//   node size.mjs <app-dir> src tests  -> { src: { files, lines }, tests: { files, lines } }
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'

const [app, ...dirs] = process.argv.slice(2)
function walk(d, acc) {
  for (const name of readdirSync(d)) {
    const p = path.join(d, name)
    if (statSync(p).isDirectory()) walk(p, acc)
    else {
      const text = readFileSync(p, 'utf8')
      acc.files += 1
      acc.lines += text === '' ? 0 : text.split('\n').length - (text.endsWith('\n') ? 1 : 0)
    }
  }
  return acc
}
const result = {}
for (const d of dirs) {
  const full = path.join(app, d)
  result[d] = existsSync(full) ? walk(full, { files: 0, lines: 0 }) : { files: 0, lines: 0 }
}
process.stdout.write(`${JSON.stringify(result, null, 2)}\n`)
