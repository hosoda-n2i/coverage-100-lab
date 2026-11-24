// The versions of the subject (spec + acceptance tests), and which one a run was given.
//   node subject.mjs <run-dir>              -> prints the version ("v1" or "v2"); exit 1 when the
//                                              run's app/docs/spec.md matches neither spec
//   node subject.mjs --test-dir <version>   -> prints the version's test directory (under acceptance/)
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

// Paths relative to the repository root. testDir is relative to acceptance/.
export const SUBJECTS = {
  v1: { spec: 'spec/task-board-v1.md', testDir: './tests-v1' },
  v2: { spec: 'spec/task-board.md', testDir: './tests' },
}

const read = (p) => {
  try {
    return readFileSync(p, 'utf8')
  } catch {
    return null
  }
}

/** The version whose spec is byte-for-byte the run's app/docs/spec.md, or null. */
export function subjectOf(runDir) {
  const given = read(path.join(runDir, 'app', 'docs', 'spec.md'))
  if (given === null) return null
  for (const [version, { spec }] of Object.entries(SUBJECTS)) {
    if (read(path.join(root, spec)) === given) return version
  }
  return null
}

/** The acceptance criteria IDs of a version's spec. */
export function criteriaIds(version) {
  const text = readFileSync(path.join(root, SUBJECTS[version].spec), 'utf8')
  return [...text.matchAll(/^- ([A-Z]-\d+)：/gm)].map((m) => m[1])
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === '--test-dir') {
    const subject = SUBJECTS[process.argv[3]]
    if (!subject) {
      console.error(`unknown subject version: ${process.argv[3]}`)
      process.exit(1)
    }
    console.log(subject.testDir)
    process.exit(0)
  }
  const version = subjectOf(path.resolve(process.argv[2]))
  if (!version) {
    console.error(`app/docs/spec.md of ${process.argv[2]} matches none of: ${Object.values(SUBJECTS).map((s) => s.spec).join(', ')}`)
    process.exit(1)
  }
  console.log(version)
}
