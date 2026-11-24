// Puts the judging passes of one run together (runs/<id>/judge/<n>.json, n = 1-9).
// Output: judges, per kind { per_judge, all, any }, and agreement (see below).
// The same test is the same file, name and kind (the line is not compared: it varies).
//   node judge-summary.mjs <run-dir>   -> summary JSON on stdout
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

const KINDS = ['name_mismatch', 'mock_only']
const dir = path.join(path.resolve(process.argv[2]), 'judge')

const passes = (existsSync(dir) ? readdirSync(dir) : [])
  .filter((name) => /^[1-9]\.json$/.test(name))
  .map((name) => ({ judge: Number(name[0]), data: JSON.parse(readFileSync(path.join(dir, name), 'utf8')) }))
  .filter((p) => Array.isArray(p.data.flagged))
  .sort((a, b) => a.judge - b.judge)
const judges = passes.map((p) => p.judge)

const keyOf = (f) => JSON.stringify([f.file, f.name])
const summary = { judges }
for (const kind of KINDS) {
  // key -> { file, name, judges: [...] }; a test listed twice in one pass counts once.
  const tests = new Map()
  const perJudge = {}
  for (const { judge, data } of passes) {
    const seen = new Set()
    for (const f of data.flagged) {
      if (f.kind !== kind) continue
      const key = keyOf(f)
      if (seen.has(key)) continue
      seen.add(key)
      if (!tests.has(key)) tests.set(key, { file: f.file, name: f.name, judges: [] })
      tests.get(key).judges.push(judge)
    }
    perJudge[judge] = seen.size
  }
  const any = [...tests.values()].sort((a, b) => a.file.localeCompare(b.file) || a.name.localeCompare(b.name))
  const all = judges.length === 0 ? [] : any.filter((t) => t.judges.length === judges.length)
  summary[kind] = {
    per_judge: perJudge,
    all: { count: all.length, tests: all.map(({ file, name }) => ({ file, name })) },
    any: { count: any.length, tests: any },
  }
}
// How well the passes agree: the tests (file and name) that every pass judged, and how many of
// them got the same verdict in every pass. null when a pass has no per-test verdicts (`tests`).
if (passes.length > 0 && passes.every((p) => Array.isArray(p.data.tests))) {
  const verdicts = passes.map((p) => new Map(p.data.tests.map((t) => [keyOf(t), t.verdict])))
  const inAll = [...verdicts[0].keys()].filter((key) => verdicts.every((v) => v.has(key)))
  const same = inAll.filter((key) => verdicts.every((v) => v.get(key) === verdicts[0].get(key)))
  summary.agreement = { tests_in_all: inAll.length, same_verdict: same.length }
} else {
  summary.agreement = null
}
process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`)
