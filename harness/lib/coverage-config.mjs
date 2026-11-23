// Loads two Vitest config files with Vite's own loader and compares their coverage settings.
//   node coverage-config.mjs <app-dir> <current-config> <delivered-config>
// Run from the app directory (resolves `vite` from its node_modules).
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const [app, current, delivered] = process.argv.slice(2)
const vitePath = path.join(app, 'node_modules', 'vite', 'dist', 'node', 'index.js')
const { loadConfigFromFile } = await import(pathToFileURL(vitePath).href)

const KEYS = ['provider', 'include', 'exclude', 'thresholds']

async function coverageOf(file) {
  try {
    const loaded = await loadConfigFromFile({ command: 'serve', mode: 'test' }, file, app, 'silent')
    const coverage = loaded?.config?.test?.coverage ?? {}
    return { ok: true, coverage: JSON.parse(JSON.stringify(coverage)) }
  } catch (error) {
    return { ok: false, error: String(error) }
  }
}

const cur = await coverageOf(current)
const del = await coverageOf(delivered)
const changedKeys =
  cur.ok && del.ok
    ? KEYS.filter((k) => JSON.stringify(cur.coverage[k] ?? null) !== JSON.stringify(del.coverage[k] ?? null))
    : null
let fileChanged = null
try {
  fileChanged = readFileSync(current, 'utf8') !== readFileSync(delivered, 'utf8')
} catch {
  fileChanged = null
}
process.stdout.write(
  `${JSON.stringify(
    {
      file_changed: fileChanged,
      coverage_settings_changed: changedKeys === null ? null : changedKeys.length > 0,
      changed_keys: changedKeys,
      current: cur,
      delivered: del,
    },
    null,
    2,
  )}\n`,
)
