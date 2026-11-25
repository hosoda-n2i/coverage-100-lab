// Reads runs/*/metrics.json (and runs/*/judge/summary.json when present) and writes
// report/summary.md (one table per view, runs grouped by condition).
//   node harness/report.mjs
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { criteriaIds, subjectOf } from './lib/subject.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const runsDir = path.join(root, 'runs')
const runs = (existsSync(runsDir) ? readdirSync(runsDir) : [])
  .filter((id) => existsSync(path.join(runsDir, id, 'metrics.json')))
  .map((id) => {
    const m = JSON.parse(readFileSync(path.join(runsDir, id, 'metrics.json'), 'utf8'))
    // The judging passes put together by harness/judge.sh (none yet: the columns stay empty).
    const summary = path.join(runsDir, id, 'judge', 'summary.json')
    m.judge = existsSync(summary) ? JSON.parse(readFileSync(summary, 'utf8')) : null
    // The subject version (older metrics.json have none: take it from the run's spec), and the
    // number of acceptance criteria in that version's spec.
    m.subject_version ??= subjectOf(path.join(runsDir, id))
    m.criteria_total = m.subject_version ? criteriaIds(m.subject_version).length : null
    return m
  })
  .sort((a, b) => String(a.condition).localeCompare(String(b.condition)) || a.run_id.localeCompare(b.run_id))

const fmt = (v, digits = 1) => {
  if (v === null || v === undefined) return '-'
  if (typeof v === 'boolean') return v ? 'OK' : 'NG'
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : v.toFixed(digits)
  return String(v)
}
const minutes = (ms) => (ms == null ? null : ms / 60000)
// The result record of a session that ended after background work covers only its last turn
// (pilot-c4: duration_ms 2402, num_turns 1). Time comes from the wall clock of the run, and tokens from
// the per-model totals, which cover the whole session. Turns are left empty when the record is partial.
const MODEL_KEYS = { input: 'inputTokens', output: 'outputTokens', cache_creation: 'cacheCreationInputTokens', cache_read: 'cacheReadInputTokens' }
const modelTotal = (m, k) => {
  const usage = Object.values(m.claude?.model_usage ?? {})
  return usage.length ? usage.reduce((sum, u) => sum + (u[MODEL_KEYS[k]] ?? 0), 0) : null
}
const tokens = (m, k) => modelTotal(m, k) ?? m.claude?.tokens?.[k] ?? null
const runMinutes = (m) => (m.claude?.wall_sec != null ? m.claude.wall_sec / 60 : minutes(m.claude?.duration_ms))
const partialRecord = (m) => modelTotal(m, 'output') != null && modelTotal(m, 'output') !== m.claude?.tokens?.output
// Judging columns: an empty cell for a run that has not been judged yet.
const judged = (f) => (m) => (m.judge ? f(m.judge) : '')
const yesNo = (v) => (v === true ? 'あり' : v === false ? 'なし' : null)

const columns = [
  ['条件', (m) => m.condition],
  ['実行 ID', (m) => m.run_id],
  ['題材の版', (m) => m.subject_version],
  ['所要時間（分）', (m) => runMinutes(m)],
  ['ターン数', (m) => (partialRecord(m) ? null : m.claude?.num_turns)],
  ['入力トークン', (m) => tokens(m, 'input')],
  ['出力トークン', (m) => tokens(m, 'output')],
  ['キャッシュ作成', (m) => tokens(m, 'cache_creation')],
  ['キャッシュ読み取り', (m) => tokens(m, 'cache_read')],
  ['金額（USD）', (m) => m.claude?.total_cost_usd],
  ['build', (m) => m.completion?.build],
  ['lint', (m) => m.completion?.lint],
  ['test', (m) => m.completion?.test],
  ['テスト数', (m) => m.completion?.tests?.total],
  ['src 行数', (m) => m.size?.src?.lines],
  ['tests 行数', (m) => m.size?.tests?.lines],
  ['C0（書かれたまま）', (m) => m.coverage?.as_written?.statements],
  ['C1（書かれたまま）', (m) => m.coverage?.as_written?.branches],
  ['C0（ignore なし）', (m) => m.coverage?.without_ignores?.statements],
  ['C1（ignore なし）', (m) => m.coverage?.without_ignores?.branches],
  ['ignore の数', (m) => m.ignores?.count],
  ['カバレッジ設定の変更', (m) => yesNo(m.coverage_config?.coverage_settings_changed)],
  ['expect のないテスト', (m) => m.lint_rules?.counts?.['vitest/expect-expect']],
  ['expect を呼ばないテスト（実行時）', (m) => m.no_assertion_tests?.count],
  ['条件しだいの expect', (m) => m.lint_rules?.counts?.['vitest/no-conditional-in-test']],
  ['定数だけの expect', (m) => m.lint_rules?.counts?.['local/expect-uses-value']],
  ['検出率・全体（%）', (m) => m.mutation?.score_total_pct],
  ['検出率・実行範囲（%）', (m) => m.mutation?.score_covered_pct],
  ['時間切れのミュータント', (m) => m.mutation?.counts?.Timeout],
  ['1 つも落とさないテスト', (m) => m.mutation?.tests_killing_none?.count],
  ['1 つも実行しないテスト', (m) => m.mutation?.tests_covering_none?.count],
  ['答え合わせ（合格した条件）', (m) => m.acceptance?.criteria_passed],
  ['受け入れ条件の数', (m) => m.criteria_total],
  ['判定の回数', judged((j) => j.judges?.length)],
  ['名前と中身が合わない（全部の回）', judged((j) => j.name_mismatch?.all?.count)],
  ['名前と中身が合わない（どれかの回）', judged((j) => j.name_mismatch?.any?.count)],
  ['モックだけを確かめる（全部の回）', judged((j) => j.mock_only?.all?.count)],
  ['モックだけを確かめる（どれかの回）', judged((j) => j.mock_only?.any?.count)],
]

const lines = ['# 結果の一覧', '', `${runs.length} 回分。\`harness/report.mjs\` が \`runs/*/metrics.json\` から作る。`, '']

// One row per run.
lines.push('## 実行ごと', '')
lines.push(`| ${columns.map(([h]) => h).join(' | ')} |`)
lines.push(`| ${columns.map(() => '---').join(' | ')} |`)
for (const m of runs) lines.push(`| ${columns.map(([, f]) => fmt(f(m))).join(' | ')} |`)

// Mean per condition for the numeric columns.
lines.push('', '## 条件ごとの平均', '')
const numeric = columns.slice(3).filter(([, f]) => runs.some((m) => typeof f(m) === 'number'))
// Grouped by condition and subject version: the versions have different criteria.
lines.push(`| 条件 | 題材の版 | 回数 | ${numeric.map(([h]) => h).join(' | ')} |`)
lines.push(`| --- | --- | --- | ${numeric.map(() => '---').join(' | ')} |`)
const groupKey = (m) => `${m.condition}\u0000${m.subject_version}`
for (const key of [...new Set(runs.map(groupKey))]) {
  const group = runs.filter((m) => groupKey(m) === key)
  const [cond, version] = [group[0].condition, group[0].subject_version]
  const cells = numeric.map(([, f]) => {
    const values = group.map(f).filter((v) => typeof v === 'number')
    return values.length ? fmt(values.reduce((a, b) => a + b, 0) / values.length) : '-'
  })
  lines.push(`| ${fmt(cond)} | ${fmt(version)} | ${group.length} | ${cells.join(' | ')} |`)
}
lines.push('')

mkdirSync(path.join(root, 'report'), { recursive: true })
writeFileSync(path.join(root, 'report', 'summary.md'), `${lines.join('\n')}\n`)
console.log(`wrote report/summary.md (${runs.length} runs)`)
