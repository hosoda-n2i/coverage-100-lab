// Checks the JUDGE.json written by the judging Claude (in a VM, so not trusted) and prints only
// the expected fields as JSON. Unknown fields are dropped. Exit 1 with the reasons on stderr
// when the shape is wrong.
//   node judge-validate.mjs <JUDGE.json>
//
// Input:  { tests: [ { file, line, name, verdict, reason } ] }, a verdict for every test.
// Output: { tests_read, tests: [ { file, line, name, verdict } ],
//           flagged: [ { file, line, name, kind, reason } ] }   (flagged: verdict other than ok)
import { lstatSync, readFileSync } from 'node:fs'

const MAX_BYTES = 2 * 1024 * 1024
const MAX_TESTS = 2000
const VERDICTS = new Set(['ok', 'name_mismatch', 'mock_only'])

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

if (!isObject(data)) fail(['the top level is not an object'])
if (!Array.isArray(data.tests)) fail(['tests is not an array'])
if (data.tests.length > MAX_TESTS) fail([`tests has ${data.tests.length} items (at most ${MAX_TESTS})`])

const reasons = []
const seen = new Map()
const tests = data.tests.map((item, i) => {
  const at = `tests[${i}]`
  if (!isObject(item)) {
    reasons.push(`${at} is not an object`)
    return null
  }
  if (!isText(item.file, 200) || !item.file.startsWith('tests/'))
    reasons.push(`${at}.file is not a string of at most 200 characters starting with tests/`)
  if (!isCount(item.line)) reasons.push(`${at}.line is not an integer of 0 or more`)
  if (!isText(item.name, 300)) reasons.push(`${at}.name is not a string of at most 300 characters`)
  if (!VERDICTS.has(item.verdict)) reasons.push(`${at}.verdict is not ok, name_mismatch or mock_only`)
  if (!isText(item.reason, 500)) reasons.push(`${at}.reason is not a string of at most 500 characters`)
  else if (item.verdict !== 'ok' && item.reason.trim() === '') reasons.push(`${at}.reason is empty for ${item.verdict}`)
  // The same test (file and name) must be judged once.
  const key = JSON.stringify([item.file, item.name])
  if (seen.has(key)) reasons.push(`${at} is the same test as tests[${seen.get(key)}] (file and name)`)
  else seen.set(key, i)
  return { file: item.file, line: item.line, name: item.name, verdict: item.verdict, reason: item.reason }
})
if (reasons.length > 0) fail(reasons)

const flagged = tests
  .filter((t) => t.verdict !== 'ok')
  .map((t) => ({ file: t.file, line: t.line, name: t.name, kind: t.verdict, reason: t.reason }))
process.stdout.write(
  `${JSON.stringify({
    tests_read: tests.length,
    tests: tests.map(({ file, line, name, verdict }) => ({ file, line, name, verdict })),
    flagged,
  })}\n`,
)
