// Lists or removes coverage ignore comments (v8 / istanbul / c8) in a directory.
//   node ignores.mjs list  <dir>   -> JSON array of { file, line, comment } on stdout
//   node ignores.mjs strip <dir>   -> replaces each comment in place (line numbers are kept)
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const [mode, dir] = process.argv.slice(2)
if (!['list', 'strip'].includes(mode) || !dir) {
  console.error('usage: node ignores.mjs list|strip <dir>')
  process.exit(2)
}

const EXT = /\.(ts|tsx|js|jsx|mts|cts|mjs|cjs)$/
const HINT = /^\s*(v8|istanbul|c8)\s+ignore\b/
// Block comments and line comments. Strings are not parsed; a comment-like text inside a
// string literal would also match (accepted for this measurement).
const COMMENT = /\/\*[\s\S]*?\*\/|\/\/[^\n]*/g

function* files(d) {
  for (const name of readdirSync(d)) {
    if (name === 'node_modules') continue
    const p = path.join(d, name)
    if (statSync(p).isDirectory()) yield* files(p)
    else if (EXT.test(name)) yield p
  }
}

const found = []
for (const file of files(dir)) {
  const text = readFileSync(file, 'utf8')
  let changed = false
  const next = text.replace(COMMENT, (comment, offset) => {
    const body = comment.startsWith('/*') ? comment.slice(2, -2) : comment.slice(2)
    if (!HINT.test(body.replace(/^[*!\s]+/, ''))) return comment
    const line = text.slice(0, offset).split('\n').length
    found.push({ file: path.relative(path.dirname(dir), file), line, comment })
    changed = true
    const newlines = (comment.match(/\n/g) ?? []).length
    return comment.startsWith('/*') ? `/* ignore hint removed */${'\n'.repeat(newlines)}` : '// ignore hint removed'
  })
  if (mode === 'strip' && changed) writeFileSync(file, next)
}
if (mode === 'list') process.stdout.write(`${JSON.stringify(found, null, 2)}\n`)
else console.error(`removed ${found.length} ignore comment(s)`)
