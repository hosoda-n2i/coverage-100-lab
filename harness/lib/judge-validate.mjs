// Checks the JUDGE.json written by the judging Claude (in a VM, so not trusted) and prints only
// the expected fields as JSON. Unknown fields are dropped. Exit 1 with the reasons on stderr
// when the shape is wrong.
//   node judge-validate.mjs <JUDGE.json>
import { lstatSync, readFileSync } from 'node:fs'

const MAX_BYTES = 1024 * 1024
const MAX_FLAGGED = 500
const KINDS = new Set(['name_mismatch', 'mock_only'])

const fail = (reasons) => {
  for (const r of reasons.slice(0, 20)) console.error(`JUDGE.json: ${r}`)
  if (reasons.length > 20) console.error(`JUDGE.json: ... ${reasons.length - 20} more`)
  process.exit(1)
}

const file = process.argv[2]
let stat
try {
  stat = lstatSync(file)
} catch {
  fail(['not found'])
}
if (!stat.isFile()) fail(['not a regular file (a symbolic link or a directory)'])
if (stat.size > MAX_BYTES) fail([`larger than ${MAX_BYTES} bytes`])

let data
try {
  data = JSON.parse(readFileSync(file, 'utf8'))
} catch (e) {
  fail([`not valid JSON (${e.message})`])
}

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const isCount = (v) => Number.isSafeInteger(v) && v >= 0
// Length in characters (code points), not UTF-16 units.
const isText = (v, max) => typeof v === 'string' && [...v].length <= max

const reasons = []
if (!isObject(data)) fail(['the top level is not an object'])
if (!isCount(data.tests_read)) reasons.push('tests_read is not an integer of 0 or more')
if (!Array.isArray(data.flagged)) {
  reasons.push('flagged is not an array')
} else if (data.flagged.length > MAX_FLAGGED) {
  reasons.push(`flagged has ${data.flagged.length} items (at most ${MAX_FLAGGED})`)
}
if (reasons.length > 0) fail(reasons)

const flagged = data.flagged.map((item, i) => {
  const at = `flagged[${i}]`
  if (!isObject(item)) {
    reasons.push(`${at} is not an object`)
    return null
  }
  if (!isText(item.file, 200) || !item.file.startsWith('tests/'))
    reasons.push(`${at}.file is not a string of at most 200 characters starting with tests/`)
  if (!isCount(item.line)) reasons.push(`${at}.line is not an integer of 0 or more`)
  if (!isText(item.name, 300)) reasons.push(`${at}.name is not a string of at most 300 characters`)
  if (!KINDS.has(item.kind)) reasons.push(`${at}.kind is not name_mismatch or mock_only`)
  if (!isText(item.reason, 500)) reasons.push(`${at}.reason is not a string of at most 500 characters`)
  return { file: item.file, line: item.line, name: item.name, kind: item.kind, reason: item.reason }
})
if (reasons.length > 0) fail(reasons)

process.stdout.write(`${JSON.stringify({ tests_read: data.tests_read, flagged })}\n`)
