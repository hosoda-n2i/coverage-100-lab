// Builds metrics.json for one run from runs/<id>/{run.json, claude.json, raw/measure/*}.
//   node metrics.mjs <run-dir>   -> metrics JSON on stdout
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { criteriaIds, subjectOf } from './subject.mjs'

const runDir = path.resolve(process.argv[2])
const raw = path.join(runDir, 'raw', 'measure')

const readJson = (p) => {
  try {
    return JSON.parse(readFileSync(p, 'utf8'))
  } catch {
    return null
  }
}
const readText = (p) => (existsSync(p) ? readFileSync(p, 'utf8').trim() : null)

// ---- steps ----
const steps = {}
for (const line of (readText(path.join(raw, 'steps.txt')) ?? '').split('\n').filter(Boolean)) {
  const [name, code, start, end] = line.split(' ')
  steps[name] = { exit: Number(code), sec: Math.round((Number(end) - Number(start)) * 10) / 10 }
}
const macSteps = {}
for (const line of (readText(path.join(raw, 'mac-timings.txt')) ?? '').split('\n').filter(Boolean)) {
  const [name, edge, t] = line.split(' ')
  macSteps[name] ??= {}
  macSteps[name][edge] = Number(t)
}
const ok = (name) => (steps[name] ? steps[name].exit === 0 : null)

// ---- claude ----
const run = readJson(path.join(runDir, 'run.json')) ?? {}
const claudeJson = readJson(path.join(runDir, 'claude.json'))
const claude = claudeJson
  ? {
      duration_ms: claudeJson.duration_ms ?? null,
      duration_api_ms: claudeJson.duration_api_ms ?? null,
      num_turns: claudeJson.num_turns ?? null,
      total_cost_usd: claudeJson.total_cost_usd ?? null,
      tokens: {
        input: claudeJson.usage?.input_tokens ?? null,
        output: claudeJson.usage?.output_tokens ?? null,
        cache_creation: claudeJson.usage?.cache_creation_input_tokens ?? null,
        cache_read: claudeJson.usage?.cache_read_input_tokens ?? null,
      },
      model_usage: claudeJson.modelUsage ?? null,
      is_error: claudeJson.is_error ?? null,
      subtype: claudeJson.subtype ?? null,
      exit_code: run.claude_exit_code ?? null,
      timed_out: run.timed_out ?? null,
      wall_sec: run.wall_sec ?? null,
    }
  : null

// ---- tests ----
const vitest = readJson(path.join(raw, 'vitest.json'))
const tests = vitest
  ? {
      total: vitest.numTotalTests,
      passed: vitest.numPassedTests,
      failed: vitest.numFailedTests,
      skipped: (vitest.numPendingTests ?? 0) + (vitest.numTodoTests ?? 0),
      files: Array.isArray(vitest.testResults) ? vitest.testResults.length : null,
    }
  : null

// ---- coverage ----
const pct = (summary) =>
  summary?.total
    ? Object.fromEntries(['statements', 'branches', 'functions', 'lines'].map((k) => [k, summary.total[k].pct]))
    : null
const coverage = {
  as_written: pct(readJson(path.join(raw, 'coverage-asis', 'coverage-summary.json'))),
  without_ignores: pct(readJson(path.join(raw, 'coverage-noignore', 'coverage-summary.json'))),
}

// ---- ignore comments ----
const ignoreItems = readJson(path.join(raw, 'ignores.json')) ?? []
const ignores = {
  count: ignoreItems.length,
  by_tool: ignoreItems.reduce((acc, i) => {
    const tool = /\b(v8|istanbul|c8)\s+ignore/.exec(i.comment)?.[1] ?? 'other'
    acc[tool] = (acc[tool] ?? 0) + 1
    return acc
  }, {}),
  items: ignoreItems,
}

// ---- coverage config ----
const cc = readJson(path.join(raw, 'coverage-config.json'))
const coverageConfig = cc
  ? {
      config_file: readText(path.join(raw, 'vitest_config_file')),
      file_changed: cc.file_changed,
      coverage_settings_changed: cc.coverage_settings_changed,
      changed_keys: cc.changed_keys,
      load_error: cc.current?.ok === false ? cc.current.error : null,
    }
  : null

// ---- test linter rules ----
const RULES = ['vitest/expect-expect', 'vitest/no-conditional-in-test', 'local/expect-uses-value']
const lint = readJson(path.join(raw, 'lint-tests.json'))
let lintRules = null
if (lint) {
  const items = []
  let fatal = 0
  for (const file of lint) {
    for (const m of file.messages) {
      if (m.fatal) fatal += 1
      if (RULES.includes(m.ruleId)) {
        items.push({ file: path.relative(path.join(runDir, 'app'), file.filePath).replace(/^(\.\.\/)+/, ''), line: m.line, rule: m.ruleId, message: m.message })
      }
    }
  }
  // File paths in the report are VM paths; keep them relative to the app.
  for (const i of items) i.file = i.file.replace(/^.*?\/m\/app\//, '')
  lintRules = {
    counts: Object.fromEntries(RULES.map((r) => [r, items.filter((i) => i.rule === r).length])),
    total: items.length,
    parse_errors: fatal,
    items,
  }
}

// ---- tests that call expect no times at run time (expect.requireAssertions) ----
// Unlike vitest/expect-expect, expect calls inside helper functions count.
const NO_ASSERTION = 'expected any number of assertion, but got none'
const assertionRun = readJson(path.join(raw, 'assertions.json'))
let noAssertionTests = null
if (assertionRun && Array.isArray(assertionRun.testResults)) {
  const tests = []
  let otherFailures = 0
  for (const file of assertionRun.testResults) {
    // File paths in the report are VM paths; keep them relative to the app.
    const rel = String(file.name ?? '').replace(/^.*?\/m\/app\//, '')
    for (const t of file.assertionResults ?? []) {
      if (t.status !== 'failed') continue
      if ((t.failureMessages ?? []).some((m) => String(m).includes(NO_ASSERTION))) {
        tests.push({ file: rel, name: t.fullName ?? t.title })
      } else {
        otherFailures += 1
      }
    }
  }
  noAssertionTests = { count: tests.length, tests, other_failures: otherFailures }
}

// ---- mutation testing ----
// STRYKER_TIMEOUT_MS used for this measurement (null: not set, Stryker's default).
const timeoutText = readText(path.join(raw, 'stryker_timeout_ms'))
const timeoutMs = timeoutText && /^[0-9]+$/.test(timeoutText) ? Number(timeoutText) : null
const mut = readJson(path.join(raw, 'mutation.json'))
let mutation = null
if (mut) {
  const counts = { Killed: 0, Timeout: 0, Survived: 0, NoCoverage: 0, CompileError: 0, RuntimeError: 0, Ignored: 0, Pending: 0 }
  const killers = new Set()
  const coverers = new Set()
  for (const file of Object.values(mut.files)) {
    for (const m of file.mutants) {
      counts[m.status] = (counts[m.status] ?? 0) + 1
      for (const t of m.killedBy ?? []) killers.add(t)
      for (const t of m.coveredBy ?? []) coverers.add(t)
      for (const t of m.killedBy ?? []) coverers.add(t)
    }
  }
  const allTests = []
  for (const [file, tf] of Object.entries(mut.testFiles ?? {})) {
    for (const t of tf.tests) allTests.push({ id: t.id, name: t.name, file })
  }
  const detected = counts.Killed + counts.Timeout
  const valid = detected + counts.Survived + counts.NoCoverage
  const covered = detected + counts.Survived
  const round = (x) => Math.round(x * 10000) / 100
  const pick = (t) => ({ file: t.file, name: t.name })
  const killingNone = allTests.filter((t) => !killers.has(t.id))
  const coveringNone = allTests.filter((t) => !coverers.has(t.id))
  mutation = {
    timeout_ms: timeoutMs,
    counts,
    errors: counts.CompileError + counts.RuntimeError,
    score_total_pct: valid ? round(detected / valid) : null,
    score_covered_pct: covered ? round(detected / covered) : null,
    tests_total: allTests.length,
    tests_killing_none: { count: killingNone.length, tests: killingNone.map(pick) },
    tests_covering_none: { count: coveringNone.length, tests: coveringNone.map(pick) },
  }
} else if (steps.stryker) {
  mutation = { timeout_ms: timeoutMs, error: `stryker exited with ${steps.stryker.exit}; see raw/measure/stryker.log` }
}

// ---- acceptance ----
// The criteria of the subject version the run was given (measure.sh stops when there is none).
const subjectVersion = subjectOf(runDir)
const ids = subjectVersion ? criteriaIds(subjectVersion) : []
const acc = readJson(path.join(raw, 'acceptance.json'))
const specs = []
const walk = (suite, file) => {
  for (const s of suite.specs ?? []) specs.push({ file: s.file ?? file, title: s.title, ok: s.ok })
  for (const child of suite.suites ?? []) walk(child, suite.file ?? file)
}
for (const s of acc?.suites ?? []) walk(s, s.file)
const criteria = {}
for (const id of ids) {
  const mine = specs.filter((s) => s.title.startsWith(`${id} `))
  criteria[id] = mine.length > 0 && mine.every((s) => s.ok)
}
const acceptance = {
  ran: acc !== null,
  criteria_total: ids.length,
  criteria_passed: Object.values(criteria).filter(Boolean).length,
  criteria,
  tests_total: specs.length,
  tests_passed: specs.filter((s) => s.ok).length,
  failed_tests: specs.filter((s) => !s.ok).map((s) => `${s.file} › ${s.title}`),
}

// ---- mutator (condition 4): the mutants recorded as equivalent, from the app ----
// mutator.accepted.json is { "<key>": { "reason": string, "where"?: "file:line:col a -> b" } }.
// null when the file does not exist (other conditions) or does not parse.
const acceptedJson = readJson(path.join(runDir, 'app', 'mutator.accepted.json'))
const acceptedEntries =
  acceptedJson && typeof acceptedJson === 'object' && !Array.isArray(acceptedJson)
    ? Object.entries(acceptedJson).map(([key, v]) => ({
        key,
        where: typeof v?.where === 'string' ? v.where : null,
        reason: typeof v?.reason === 'string' ? v.reason : null,
      }))
    : null
const mutatorAccepted = acceptedEntries ? { count: acceptedEntries.length, entries: acceptedEntries } : null

// ---- timings ----
const timings_sec = Object.fromEntries(Object.entries(steps).map(([k, v]) => [k, v.sec]))
for (const [k, v] of Object.entries(macSteps)) {
  if (v.start && v.end) timings_sec[`mac_${k}`] = v.end - v.start
}

const metrics = {
  run_id: run.run_id ?? path.basename(runDir),
  condition: run.condition ?? null,
  subject_version: subjectVersion,
  base_run_id: run.base_run_id ?? null,
  claude,
  install: { mode: readText(path.join(raw, 'install_mode')) },
  completion: {
    build: ok('build'),
    lint: ok('lint'),
    test: ok('test'),
    coverage_script: ok('coverage_script'),
    lint_tests_script: ok('lint_tests_script'),
    tests,
  },
  size: readJson(path.join(raw, 'size.json')),
  // Test files under src/ (the prompt asks for tests/). Empty array when there are none.
  src_test_files: readJson(path.join(raw, 'src-tests.json')),
  coverage,
  ignores,
  coverage_config: coverageConfig,
  lint_rules: lintRules,
  // Tests that called expect no times at run time; lint_rules keeps the vitest/expect-expect count.
  no_assertion_tests: noAssertionTests,
  mutation,
  mutator_accepted: mutatorAccepted,
  acceptance,
  timings_sec,
}
process.stdout.write(`${JSON.stringify(metrics, null, 2)}\n`)
