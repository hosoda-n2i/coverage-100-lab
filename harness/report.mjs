// Reads runs/*/metrics.json (and runs/*/judge/summary.json when present) and writes
// report/summary.md (one table per view, runs grouped by condition).
//   node harness/report.mjs
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const runsDir = path.join(root, 'runs')
const runs = (existsSync(runsDir) ? readdirSync(runsDir) : [])
  .filter((id) => existsSync(path.join(runsDir, id, 'metrics.json')))
  .map((id) => {
    const m = JSON.parse(readFileSync(path.join(runsDir, id, 'metrics.json'), 'utf8'))
    // The judging passes put together by harness/judge.sh (none yet: the columns stay empty).
    const summary = path.join(runsDir, id, 'judge', 'summary.json')
    m.judge = existsSync(summary) ? JSON.parse(readFileSync(summary, 'utf8')) : null
    return m
  })
  .sort((a, b) => String(a.condition).localeCompare(String(b.condition)) || a.run_id.localeCompare(b.run_id))

// The number of acceptance criteria in the spec (the same count as harness/lib/metrics.mjs).
const specText = readFileSync(path.join(root, 'spec', 'task-board.md'), 'utf8')
const criteriaTotal = [...specText.matchAll(/^- ([A-Z]-\d+)：/gm)].length

const fmt = (v, digits = 1) => {
  if (v === null || v === undefined) return '-'
  if (typeof v === 'boolean') return v ? 'OK' : 'NG'
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : v.toFixed(digits)
  return String(v)
}
const minutes = (ms) => (ms == null ? null : ms / 60000)
const tokens = (m, k) => m.claude?.tokens?.[k] ?? null
// Judging columns: an empty cell for a run that has not been judged yet.
const judged = (f) => (m) => (m.judge ? f(m.judge) : '')
const yesNo = (v) => (v === true ? 'あり' : v === false ? 'なし' : null)

const columns = [
  ['条件', (m) => m.condition],
  ['実行 ID', (m) => m.run_id],
  ['所要時間（分）', (m) => minutes(m.claude?.duration_ms)],
  ['ターン数', (m) => m.claude?.num_turns],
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
  [`答え合わせ（${criteriaTotal} 件中）`, (m) => m.acceptance?.criteria_passed],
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
const numeric = columns.slice(2).filter(([, f]) => runs.some((m) => typeof f(m) === 'number'))
lines.push(`| 条件 | 回数 | ${numeric.map(([h]) => h).join(' | ')} |`)
lines.push(`| --- | --- | ${numeric.map(() => '---').join(' | ')} |`)
for (const cond of [...new Set(runs.map((m) => m.condition))]) {
  const group = runs.filter((m) => m.condition === cond)
  const cells = numeric.map(([, f]) => {
    const values = group.map(f).filter((v) => typeof v === 'number')
    return values.length ? fmt(values.reduce((a, b) => a + b, 0) / values.length) : '-'
  })
  lines.push(`| ${fmt(cond)} | ${group.length} | ${cells.join(' | ')} |`)
}
lines.push('')

mkdirSync(path.join(root, 'report'), { recursive: true })
writeFileSync(path.join(root, 'report', 'summary.md'), `${lines.join('\n')}\n`)
console.log(`wrote report/summary.md (${runs.length} runs)`)
